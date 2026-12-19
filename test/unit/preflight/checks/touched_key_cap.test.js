'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');
const {
    commandSendLegs, checkBatchSendLegCap, touchedKeyCapActive,
} = require('../../../../src/preflight/checks/touched_key_cap.js');

const WINDOWS = Object.freeze({
    BTC: Object.freeze({ activation: 166300, deactivation: 167500 }),
    DOGE: Object.freeze({ activation: 68166900, deactivation: 68199700 }),
});
const NETWORK_NAMES = Object.freeze({ BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin' });
const LARGE_COUNTS = Object.freeze([1001, 16343]);
const TOKEN = { getToken: () => ({ tick: 'JDOG', decimals: 8 }) };

function chainCode(coin, network) {
    if (network === 'testnet') return 'T' + coin;
    if (network === 'regtest') return 'R' + coin;
    return coin;
}

function sdkFor({ coin = 'BTC', network = 'mainnet', height = 0, quote, recipientCount = 0 } = {}) {
    const recipients = Array.from({ length: recipientCount }, (_, i) => 'member' + i);
    const sdk = mockSdk({
        network: NETWORK_NAMES[coin] + '-' + network,
        explorerSpec: {
            getFeeQuote: quote || (() => ({ feeExempt: true, blockIndex: height })),
            getToken: () => ({ ...TOKEN.getToken(), holders: recipients }),
            getAction: () => ({ action: 'LIST', action_index: '55', type: 2,
                status: 'valid', state: { current_list: recipients } }),
        },
    });
    sdk.explorer.coin = chainCode(coin, network);
    return sdk;
}

async function reportFor(wire, opts = {}) {
    return sdkFor(opts).preflight(wire, { source: 'me', preflight: 'report', bypassCache: true });
}

function refusal(report, verdict) {
    return report.findings.find((finding) => finding.severity === 'error'
        && finding.data && finding.data.verdict === verdict);
}

function capDeclared(report) {
    return (report.unverified || []).some((u) => u.check === 'TOUCHED_KEY_CAP'
        || /touched-key|1000 resolved recipients/.test(String(u.reason)));
}

function fullLegs(count) {
    return Array.from({ length: count }, (_, i) => 'JDOG|1|dest' + i).join('|');
}

async function expectSendVerdict(opts, count, expected) {
    const report = await reportFor('SEND|2|' + fullLegs(count), opts);
    const found = refusal(report, 'invalid: SEND (too many legs)');
    expect(Boolean(found), JSON.stringify(opts)).to.equal(expected);
    return report;
}

function batchContext(opts, height, wire) {
    const findings = [];
    const unverified = [];
    return {
        sdk: sdkFor(opts),
        targetHeight: Promise.resolve(height),
        findings,
        unverified,
        parsed: { params: { COMMAND: wire } },
        addFinding: (code, severity, message, data) => findings.push({ code, severity, message, data }),
        addUnverified: (check, reason) => unverified.push({ check, reason }),
    };
}

async function expectBatchVerdict(opts, height, count, expected) {
    const command = 'SEND|2|' + fullLegs(count);
    const ctx = batchContext(opts, height, command);
    await checkBatchSendLegCap(ctx, [{ actionString: command }]);
    expect(Boolean(refusal(ctx, 'invalid: BATCH (too many legs)')), JSON.stringify(opts)).to.equal(expected);
}

async function mainnetNeverCaps() {
    for (const coin of Object.keys(NETWORK_NAMES)) {
        for (const count of LARGE_COUNTS) {
            const opts = { coin, network: 'mainnet', height: 999999999 };
            const report = await expectSendVerdict(opts, count, false);
            expect(capDeclared(report), `${coin} mainnet declaration`).to.equal(false);
            await expectBatchVerdict(opts, opts.height, count, false);
            const batch = await reportFor('BATCH|0|SEND|2|' + fullLegs(count), opts);
            expect(refusal(batch, 'invalid: BATCH (too many legs)'), `${coin} mainnet BATCH`).to.equal(undefined);
            expect(capDeclared(batch), `${coin} mainnet BATCH declaration`).to.equal(false);
        }
    }
}

async function mainnetResolvedActionsNeverDeclareCap() {
    const wires = Object.freeze({
        AIRDROP: 'AIRDROP|0|JDOG|1|55',
        DIVIDEND: 'DIVIDEND|0|JDOG|JDOG|1',
        SWEEP: 'SWEEP|0|destination',
    });
    for (const count of LARGE_COUNTS) {
        for (const [action, wire] of Object.entries(wires)) {
            const report = await reportFor(wire,
                { coin: 'BTC', network: 'mainnet', height: 999999999, recipientCount: count });
            expect(capDeclared(report), `${action} mainnet ${count}`).to.equal(false);
        }
    }
}

async function testnetWindowsMatch() {
    for (const [coin, window] of Object.entries(WINDOWS)) {
        for (const count of LARGE_COUNTS) {
            await expectSendVerdict({ coin, network: 'testnet', height: window.activation - 1 }, count, false);
            await expectSendVerdict({ coin, network: 'testnet', height: window.activation }, count, true);
            await expectSendVerdict({ coin, network: 'testnet', height: window.deactivation - 1 }, count, true);
            const after = await expectSendVerdict(
                { coin, network: 'testnet', height: window.deactivation }, count, false);
            expect(capDeclared(after), `${coin} after deactivation declaration`).to.equal(false);
            await expectBatchVerdict({ coin, network: 'testnet' }, window.deactivation - 1, count, true);
            await expectBatchVerdict({ coin, network: 'testnet' }, window.deactivation, count, false);
        }
    }
}

async function uncappedPlanesStayClear() {
    for (const count of LARGE_COUNTS) {
        const ltc = await expectSendVerdict(
            { coin: 'LTC', network: 'testnet', height: 999999999 }, count, false);
        expect(capDeclared(ltc), 'LTC testnet declaration').to.equal(false);
        await expectSendVerdict({ network: 'regtest', height: 0 }, count, true);
        const regtest = await expectSendVerdict({ network: 'regtest', height: 1 }, count, false);
        expect(capDeclared(regtest), 'regtest block 1 declaration').to.equal(false);
    }
}

async function recipientDisclosuresFollowWindow() {
    const wires = Object.freeze({
        AIRDROP: 'AIRDROP|0|JDOG|1|55',
        DIVIDEND: 'DIVIDEND|0|JDOG|JDOG|1',
        SWEEP: 'SWEEP|0|destination',
    });
    for (const [action, wire] of Object.entries(wires)) {
        const inside = await reportFor(wire, { coin: 'BTC', network: 'testnet', height: 167499 });
        expect(capDeclared(inside), `${action} inside BTC testnet window`).to.equal(true);
        const mainnet = await reportFor(wire, { coin: 'BTC', network: 'mainnet', height: 999999999 });
        expect(capDeclared(mainnet), `${action} mainnet`).to.equal(false);
        const after = await reportFor(wire, { coin: 'BTC', network: 'testnet', height: 167500 });
        expect(capDeclared(after), `${action} after BTC testnet window`).to.equal(false);
    }
}

function countsLegsAsTheIndexerReads() {
    expect(commandSendLegs('SEND|JDOG|1|dest'), 'legacy VERSION 0').to.equal(1);
    expect(commandSendLegs('send|2|' + fullLegs(3)), 'upper-cased').to.equal(3);
    expect(commandSendLegs('SEND|2|' + fullLegs(3) + '|JDOG|1'), 'trailing short group').to.equal(4);
    expect(commandSendLegs('SEND|2|' + fullLegs(3) + '|memo'), 'trailing MEMO').to.equal(3);
    expect(commandSendLegs('SEND|3|JDOG|1|a|m1|JDOG|1|b|m2'), 'memo per leg').to.equal(2);
    expect(commandSendLegs('SEND|9|' + fullLegs(3)), 'unknown VERSION').to.equal(0);
    expect(commandSendLegs('MINT|0|JDOG|1|dest'), 'not a SEND').to.equal(0);
}

describe('pre-flight touched-key cap interval', function () {
    this.timeout(60000);
    it('never caps 1001 or 16343 SEND and BATCH recipients on any mainnet', mainnetNeverCaps);
    it('never declares 1001 or 16343 AIRDROP, DIVIDEND and SWEEP recipients on mainnet',
        mainnetResolvedActionsNeverDeclareCap);
    it('keeps the exact BTC and DOGE testnet activation-to-deactivation windows', testnetWindowsMatch);
    it('leaves LTC testnet and regtest from block 1 uncapped', uncappedPlanesStayClear);
    it('limits resolved-recipient disclosures to the historical testnet windows', recipientDisclosuresFollowWindow);
    it('counts SEND wire legs as the indexer leg reader does', countsLegsAsTheIndexerReads);
    it('evaluates the gate predicate directly at every interval edge', function () {
        for (const [coin, window] of Object.entries(WINDOWS)) {
            const sdk = sdkFor({ coin, network: 'testnet' });
            expect(touchedKeyCapActive(sdk, window.activation - 1)).to.equal(false);
            expect(touchedKeyCapActive(sdk, window.activation)).to.equal(true);
            expect(touchedKeyCapActive(sdk, window.deactivation - 1)).to.equal(true);
            expect(touchedKeyCapActive(sdk, window.deactivation)).to.equal(false);
        }
    });
});
