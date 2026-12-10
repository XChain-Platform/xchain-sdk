'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');
const { commandSendLegs } = require('../../../../src/preflight/checks/touched_key_cap.js');

const MAINNET_HEIGHTS = Object.freeze({ BTC: 981500, LTC: 3235500, DOGE: 6512500 });
const TESTNET_HEIGHTS = Object.freeze({ BTC: 166300, LTC: 5162100, DOGE: 68166900 });
const NETWORK_NAMES = Object.freeze({ BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin' });
const TOKEN = { getToken: () => ({ tick: 'JDOG', decimals: 8 }) };

function chainCode(coin, network) {
    if (network === 'testnet') return 'T' + coin;
    if (network === 'regtest') return 'R' + coin;
    return coin;
}

async function reportFor(wire, { coin = 'BTC', network = 'mainnet', height = 0, quote } = {}) {
    const sdk = mockSdk({
        network: NETWORK_NAMES[coin] + '-' + network,
        explorerSpec: {
            getFeeQuote: quote || (() => ({ feeExempt: true, blockIndex: height })),
            ...TOKEN,
        },
    });
    sdk.explorer.coin = chainCode(coin, network);
    return sdk.preflight(wire, { source: 'me', preflight: 'report', bypassCache: true });
}

function refusal(report, verdict) {
    return report.findings.find((finding) => finding.severity === 'error'
        && finding.data && finding.data.verdict === verdict);
}

// SEND v2 legs, each TICK|AMOUNT|DESTINATION
function fullLegs(count) {
    return Array.from({ length: count }, (_, i) => 'JDOG|1|dest' + i).join('|');
}

async function expectArmedBoundary(wire, verdict) {
    for (const [network, heights] of [['mainnet', MAINNET_HEIGHTS], ['testnet', TESTNET_HEIGHTS]]) {
        for (const [coin, height] of Object.entries(heights)) {
            const below = await reportFor(wire, { coin, network, height: height - 1 });
            expect(refusal(below, verdict), `${coin} ${network} below`).to.equal(undefined);
            const at = await reportFor(wire, { coin, network, height });
            expect(refusal(at, verdict), `${coin} ${network} at`).to.not.equal(undefined);
        }
    }
    expect(refusal(await reportFor(wire, { network: 'regtest' }), verdict), 'regtest').to.not.equal(undefined);
}

async function refusesSendOverCap() {
    await expectArmedBoundary('SEND|2|' + fullLegs(1001), 'invalid: SEND (too many legs)');
}

async function refusesBriefSendOverCap() {
    const pairs = Array.from({ length: 1001 }, (_, i) => '1|dest' + i).join('|');
    await expectArmedBoundary('SEND|1|JDOG|' + pairs, 'invalid: SEND (too many legs)');
}

function capDeclared(report) {
    return (report.unverified || []).some((u) => u.check === 'TOUCHED_KEY_CAP');
}

// A BATCH is Tier-1 denylisted, so no quote gives it a target height: refused where the
// gate is active from genesis, declared on a plane armed at a height
async function refusesBatchSendLegsTogether() {
    const wire = 'BATCH|0|SEND|2|' + fullLegs(501) + ';SEND|2|' + fullLegs(500);
    const verdict = 'invalid: BATCH (too many legs)';
    const regtest = await reportFor(wire, { network: 'regtest' });
    expect(refusal(regtest, verdict), 'regtest').to.not.equal(undefined);
    expect(refusal(regtest, 'invalid: SEND (too many legs)'), 'no sub-command runs').to.equal(undefined);
    const mainnet = await reportFor(wire, { height: MAINNET_HEIGHTS.BTC });
    expect(refusal(mainnet, verdict), 'mainnet').to.equal(undefined);
    expect(capDeclared(mainnet), 'mainnet declares').to.equal(true);
    const overCommands = 'BATCH|0|' + Array.from({ length: 1001 }, (_, i) => 'SEND|JDOG|1|dest' + i).join(';');
    expect(refusal(await reportFor(overCommands, { network: 'regtest' }), verdict), 'command cap first')
        .to.equal(undefined);
}

function countsLegsAsTheIndexerReads() {
    expect(commandSendLegs('SEND|JDOG|1|dest'), 'legacy VERSION 0').to.equal(1);
    expect(commandSendLegs('send|2|' + fullLegs(3)), 'upper-cased').to.equal(3);
    expect(commandSendLegs('SEND|2|' + fullLegs(3) + '|JDOG|1'), 'trailing short group').to.equal(4);
    expect(commandSendLegs('SEND|2|' + fullLegs(3) + '|memo'), 'trailing MEMO').to.equal(3);
    expect(commandSendLegs('SEND|3|JDOG|1|a|m1|JDOG|1|b|m2'), 'memo per leg').to.equal(2);
    expect(commandSendLegs('SEND|9|' + fullLegs(3)), 'unknown VERSION').to.equal(0);
    expect(commandSendLegs('MINT|0|JDOG|1'), 'not a SEND').to.equal(0);
}

async function keepsExactCapClear() {
    const height = MAINNET_HEIGHTS.BTC;
    const send = await reportFor('SEND|2|' + fullLegs(1000), { height });
    expect(refusal(send, 'invalid: SEND (too many legs)')).to.equal(undefined);
    expect(capDeclared(send)).to.equal(false);
    const batch = await reportFor('BATCH|0|SEND|2|' + fullLegs(500) + ';SEND|2|' + fullLegs(500),
        { network: 'regtest' });
    expect(refusal(batch, 'invalid: BATCH (too many legs)')).to.equal(undefined);
}

async function declaresWhenHeightUnknown() {
    const report = await reportFor('SEND|2|' + fullLegs(1001), { quote: () => { throw new Error('down'); } });
    expect(refusal(report, 'invalid: SEND (too many legs)')).to.equal(undefined);
    expect((report.unverified || []).some((u) => u.check === 'TOUCHED_KEY_CAP')).to.equal(true);
}

async function declaresRecipientCap() {
    const report = await reportFor('DIVIDEND|0|JDOG|JDOG|1');
    const note = (report.unverified || []).find((u) => u.check === 'DIVIDEND_DEBIT_TOTAL');
    expect(note && note.reason).to.match(/more than 1000 resolved recipients refuse the whole action/);
}

describe('pre-flight touched-key cap', function () {
    this.timeout(20000);
    it('refuses a SEND over the 1000-leg cap at each armed height', refusesSendOverCap);
    it('counts brief SEND legs as the indexer reads them', refusesBriefSendOverCap);
    it('refuses a BATCH whose SEND legs together pass the cap', refusesBatchSendLegsTogether);
    it('keeps exactly 1000 legs clear on armed mainnet', keepsExactCapClear);
    it('declares the cap when the target height is unknown', declaresWhenHeightUnknown);
    it('declares the resolved-recipient cap on a DIVIDEND', declaresRecipientCap);
    it('counts SEND wire legs as the indexer leg reader does', countsLegsAsTheIndexerReads);
});
