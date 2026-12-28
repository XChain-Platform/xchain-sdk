'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../../helpers/mock.js');
const { ACTIVATION_MIRRORS } = require('../../../../../src/preflight/activation.js');

const PLANES = Object.freeze([
    Object.freeze({ network: 'bitcoin-mainnet', coin: 'BTC', other: 'LTC', height: 982272 }),
    Object.freeze({ network: 'litecoin-mainnet', coin: 'LTC', other: 'BTC', height: 3238988 }),
    Object.freeze({ network: 'dogecoin-mainnet', coin: 'DOGE', other: 'BTC', height: 6520420 }),
    Object.freeze({ network: 'bitcoin-testnet', coin: 'BTC', other: 'LTC', height: 169121 }),
    Object.freeze({ network: 'litecoin-testnet', coin: 'LTC', other: 'BTC', height: 5206175 }),
    Object.freeze({ network: 'dogecoin-testnet', coin: 'DOGE', other: 'BTC', height: 68219171 }),
]);
const CLOSED = 'invalid: GET_COIN (cross-chain not enabled)';

async function report(action, plane, height, getCoin = plane.other) {
    const sdk = mockSdk({
        network: plane.network,
        explorerSpec: {
            getFeeQuote: () => ({ feeExempt: true, blockIndex: height }),
            getToken: (tick) => ({ info: { tick, tick_id: tick === 'ALPHA' ? 7 : 8, decimals: 0 } }),
            getBalances: () => [{ tick: 'ALPHA', amount: '10' }],
        },
    });
    sdk.explorer.coin = plane.coin;
    const wire = [action, 0, plane.coin, 'ALPHA', 1, 0, getCoin, 'BRAVO', 1, 0, '', '', '', '', 'm'].join('|');
    return sdk.preflight(wire, { source: 'me', preflight: 'report', bypassCache: true });
}

const refusals = (result) => result.findings.filter((finding) =>
    finding.severity === 'error' && finding.message.includes(CLOSED));

describe('pre-flight cross-chain offer closure', function () {
    it('pins the indexer public-network row', function () {
        expect(ACTIVATION_MIRRORS.CROSS_CHAIN_OFFERS_CLOSED.table).to.deep.equal({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988,
            'DOGE:mainnet': 6520420, testnet: 'UNARMED',
            'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 'UNARMED',
        });
    });

    it('refuses new ORDER and SWAP offers at each public-network boundary only', async function () {
        for (const plane of PLANES) {
            for (const action of ['ORDER', 'SWAP']) {
                expect(refusals(await report(action, plane, plane.height - 1)), action + ' below').to.deep.equal([]);
                const at = refusals(await report(action, plane, plane.height));
                expect(at, action + ' at').to.have.length(1);
                expect(at[0].overridable).to.equal(false);
            }
        }
    });

    it('leaves same-chain creates, cancels, and edits outside the closure', async function () {
        const plane = PLANES[0];
        for (const action of ['ORDER', 'SWAP'])
            expect(refusals(await report(action, plane, plane.height, plane.coin))).to.deep.equal([]);
    });
});
