'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');

const TOKENS = Object.freeze({
    ALPHA: Object.freeze({ info: Object.freeze({ tick: 'ALPHA', tick_id: 7, decimals: 0 }) }),
    BRAVO: Object.freeze({ info: Object.freeze({ tick: 'BRAVO', tick_id: 8, decimals: 0 }) }),
});
const REGTEST = Object.freeze({ network: 'bitcoin-regtest', coin: 'RBTC' });
const VERDICT = 'invalid: GET_AMOUNT (must be positive)';

async function report(getAmount, opts = {}) {
    const plane = opts.plane || REGTEST;
    const quote = { feeExempt: true };
    if (!opts.noHeight) quote.blockIndex = 200000;
    const sdk = mockSdk({
        network: plane.network,
        explorerSpec: {
            getFeeQuote: () => quote,
            getToken: (tick) => TOKENS[tick] || null,
            getBalances: () => [{ tick: 'ALPHA', amount: '10' }],
        },
    });
    sdk.explorer.coin = plane.coin;
    const wire = [opts.action || 'SWAP', 0, 'BTC', 'ALPHA', 1, 0, opts.getCoin || 'BTC', 'BRAVO',
        getAmount, opts.ownership || 0, '', '', '', '', 'm'].join('|');
    return sdk.preflight(wire, { source: 'me', preflight: 'report', bypassCache: true });
}

const refusals = (result) => result.findings.filter((finding) =>
    finding.severity === 'error' && finding.message.includes(VERDICT));

describe('pre-flight SWAP positive GET_AMOUNT refusal', function () {
    for (const [label, amount] of [['an empty', ''], ['a zero', '0'], ['a decimal zero', '0.0']]) {
        it(`refuses ${label} GET_AMOUNT where the gate is active`, async function () {
            const found = refusals(await report(amount));
            expect(found).to.have.length(1);
            expect(found[0].overridable).to.equal(false);
        });
    }

    it('refuses without a target height where the gate is active from genesis', async function () {
        expect(refusals(await report('0', { noHeight: true }))).to.have.length(1);
    });

    it('raises no refusal on networks where the gate is unarmed', async function () {
        for (const plane of [{ network: 'bitcoin-mainnet', coin: 'BTC' }, { network: 'bitcoin-testnet', coin: 'TBTC' }]) {
            for (const amount of ['', '0'])
                expect(refusals(await report(amount, { plane })), plane.network).to.deep.equal([]);
        }
    });

    it('accepts a positive, ownership or cross-chain ask', async function () {
        expect(refusals(await report('5'))).to.deep.equal([]);
        expect(refusals(await report('', { ownership: 1 }))).to.deep.equal([]);
        expect(refusals(await report('0', { getCoin: 'LTC' }))).to.deep.equal([]);
    });

    it('leaves an ORDER to its own amount rule', async function () {
        expect(refusals(await report('0', { action: 'ORDER' }))).to.deep.equal([]);
    });
});
