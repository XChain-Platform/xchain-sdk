'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');
const { sendWireLegs } = require('../../../../src/preflight/checks/send_required_fields.js');

const ADDRESS = Object.freeze({ mainnet: '1BoatSLRHtKNngkdXEeobR76b53LETtpyT', testnet: 'mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn',
    regtest: 'mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn' });
const CHAIN = Object.freeze({ mainnet: 'BTC', testnet: 'TBTC', regtest: 'RBTC' });
const TOKEN = { getToken: () => ({ tick: 'JDOG', decimals: 8 }) };
const EMPTY = 'invalid: DESTINATION (required)';
const GATE = Object.freeze({ mainnet: 982200, testnet: 168720, regtest: 0 });

async function reportFor(wire, { network = 'mainnet', height = 990000, quote } = {}) {
    const sdk = mockSdk({
        network: 'bitcoin-' + network,
        explorerSpec: { getFeeQuote: quote || (() => ({ feeExempt: true, blockIndex: height })), ...TOKEN },
    });
    sdk.explorer.coin = CHAIN[network];
    return sdk.preflight(wire.replace(/@/g, ADDRESS[network]), { source: 'me', preflight: 'report', bypassCache: true });
}

const errorsFor = (report, verdict) => report.findings.filter((f) => f.severity === 'error'
    && f.data && f.data.verdict === verdict);

function readsLegsAsTheIndexerDoes() {
    expect(sendWireLegs('SEND|JDOG|1|a')).to.deep.equal([['JDOG', '1', 'a']]);
    expect(sendWireLegs('SEND|0|JDOG|1')).to.deep.equal([['JDOG', '1', undefined]]);
    expect(sendWireLegs('SEND|1|JDOG|1|a|2|')).to.deep.equal([['JDOG', '1', 'a'], ['JDOG', '2', '']]);
    expect(sendWireLegs('SEND|2|JDOG|1|a|JDOG|1|')).to.deep.equal([['JDOG', '1', 'a'], ['JDOG', '1', '']]);
    expect(sendWireLegs('SEND|2|JDOG|1|a|memo')).to.deep.equal([['JDOG', '1', 'a']]);
    expect(sendWireLegs('SEND|3|JDOG|1|a|m|JDOG|1||n')).to.deep.equal([['JDOG', '1', 'a'], ['JDOG', '1', '']]);
    expect(sendWireLegs('TRANSFER|2|JDOG|1||JDOG|1|a')).to.deep.equal([['JDOG', '1', ''], ['JDOG', '1', 'a']]);
    expect(sendWireLegs('MINT|0|JDOG|1')).to.deep.equal([]);
}

async function refusesFromTheGateOn() {
    for (const wire of ['SEND|2|JDOG|1|@|JDOG|0||JDOG|1|@', 'SEND|2|JDOG|1|@|JDOG|1|']) {
        for (const network of ['mainnet', 'testnet']) {
            const below = await reportFor(wire, { network, height: GATE[network] - 1 });
            expect(errorsFor(below, EMPTY), network + ' below ' + wire).to.have.length(0);
            expect((below.unverified || []).some((u) => u.check === 'SEND_REQUIRED_FIELDS')).to.equal(false);
            const at = errorsFor(await reportFor(wire, { network, height: GATE[network] }), EMPTY);
            expect(at, network + ' at ' + wire).to.have.length(1);
            expect(at[0].code).to.equal('VALIDATOR_SEMANTICS');
        }
        const regtest = errorsFor(await reportFor(wire, { network: 'regtest' }), EMPTY);
        expect(regtest, 'regtest ' + wire).to.have.length(1);
        expect(regtest[0].code).to.equal('VALIDATOR_SEMANTICS');
    }
}

describe('pre-flight: required SEND leg fields', function () {
    it('reads legs as the indexer pushSendLegs does', readsLegsAsTheIndexerDoes);

    it('refuses each leg with an empty DESTINATION on every network, at any height', async function () {
        for (const network of ['mainnet', 'testnet', 'regtest']) {
            for (const wire of ['SEND|2|JDOG|1|@|JDOG|1||JDOG|1|@', 'SEND|3|JDOG|1|@|m|JDOG|1||m|JDOG|1|@|m',
                'SEND|1|JDOG|1|@|1||1|@']) {
                const found = errorsFor(await reportFor(wire, { network, height: 100 }), EMPTY);
                expect(found, network + ' ' + wire).to.have.length(1);
                expect(found[0].data.leg, network + ' ' + wire).to.equal(1);
            }
        }
    });

    it('refuses it inside a BATCH sub-command', async function () {
        const report = await reportFor('BATCH|0|SEND|0|JDOG|1|@;SEND|2|JDOG|1|@|JDOG|1||JDOG|1|@');
        expect(errorsFor(report, EMPTY)).to.have.length(1);
    });

    it('adds no second error where the validator already refuses the DESTINATION', async function () {
        const report = await reportFor('SEND|2|JDOG|1||JDOG|1|@');
        expect(errorsFor(report, EMPTY)).to.have.length(0);
        expect(report.findings.filter((f) => f.code === 'DEST_ADDRESS_INVALID' && f.severity === 'error'))
            .to.have.length(1);
    });

    it('leaves a zero amount and an absent DESTINATION below the gate, then refuses it at the gate', refusesFromTheGateOn);

    it('names an absent TICK or AMOUNT where the gate is active', async function () {
        const tick = await reportFor('SEND|2|JDOG|1|@||1|@|JDOG|1|@', { network: 'regtest' });
        expect(errorsFor(tick, 'invalid: TICK (required)')).to.have.length(1);
        const amount = await reportFor('SEND|2|JDOG|1|@|JDOG||@|JDOG|1|@', { network: 'regtest' });
        expect(errorsFor(amount, 'invalid: AMOUNT (required)')).to.have.length(1);
        const below = await reportFor('SEND|2|JDOG|1|@|JDOG||@|JDOG|1|@',
            { height: GATE.mainnet - 1 });
        expect(errorsFor(below, 'invalid: AMOUNT (required)')).to.have.length(0);
        const at = await reportFor('SEND|2|JDOG|1|@|JDOG||@|JDOG|1|@', { height: GATE.mainnet });
        expect(errorsFor(at, 'invalid: AMOUNT (required)')).to.have.length(1);
    });

    it('passes a SEND whose every leg names its fields', async function () {
        for (const network of ['mainnet', 'regtest']) {
            const report = await reportFor('SEND|2|JDOG|1|@|JDOG|2|@', { network });
            expect(report.findings.filter((f) => f.data && /\(required\)$/.test(String(f.data.verdict))))
                .to.have.length(0);
        }
    });
});
