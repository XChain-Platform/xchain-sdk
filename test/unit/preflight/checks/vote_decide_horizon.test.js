'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const fs = require('fs');
const path = require('path');
const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');

const HEIGHT = 200000;
const CHAINS = Object.freeze({
    BTC: Object.freeze({ name: 'bitcoin', limit: 12960, mainnet: 982200, testnet: 168720 }),
    LTC: Object.freeze({ name: 'litecoin', limit: 51840, mainnet: 3238700, testnet: 5175540 }),
    DOGE: Object.freeze({ name: 'dogecoin', limit: 129600, mainnet: 6519700, testnet: 68215100 }),
});
const LIMITS_SOURCE = path.resolve(__dirname, '../../../../../xchain-indexer/src/config/message_limits.js');
const verdict = (limit) => `invalid: END_BLOCK (more than ${limit} blocks ahead with DECIDE_THRESHOLD)`;

async function report(endBlock, { coin = 'BTC', plane = 'regtest', decide = '0.5', noHeight = false,
    height = HEIGHT } = {}) {
    const quote = { feeExempt: true };
    if (!noHeight) quote.blockIndex = height;
    const sdk = mockSdk({ network: CHAINS[coin].name + '-' + plane, explorerSpec: { getFeeQuote: () => quote } });
    sdk.explorer.coin = { mainnet: '', testnet: 'T', regtest: 'R' }[plane] + coin;
    const wire = ['VOTE', 0, 'GOV', endBlock, 'YES,NO', '', '', '', '', '', '', decide].join('|');
    return sdk.preflight(wire, { source: 'me', preflight: 'report', bypassCache: true });
}

const refusals = (result) => result.findings.filter((finding) =>
    finding.severity === 'error' && finding.message.includes('blocks ahead with DECIDE_THRESHOLD'));

describe('pre-flight VOTE early-close length refusal', function () {
    for (const [coin, { limit }] of Object.entries(CHAINS)) {
        it(`${coin} accepts exactly ${limit} blocks ahead and refuses one more`, async function () {
            expect(refusals(await report(HEIGHT + limit, { coin }))).to.deep.equal([]);
            const found = refusals(await report(HEIGHT + limit + 1, { coin }));
            expect(found).to.have.length(1);
            expect(found[0].message).to.include(verdict(limit));
        });

        it(`${coin} accepts below each public gate and refuses at it`, async function () {
            for (const plane of ['mainnet', 'testnet']) {
                const gate = CHAINS[coin][plane];
                expect(refusals(await report(gate + limit + 1, { coin, plane, height: gate - 1 })),
                    plane + ' below').to.deep.equal([]);
                expect(refusals(await report(gate + limit + 1, { coin, plane, height: gate })),
                    plane + ' at').to.have.length(1);
            }
        });
    }

    it('leaves a poll without DECIDE_THRESHOLD unlimited', async function () {
        expect(refusals(await report(HEIGHT * 100, { decide: '' }))).to.deep.equal([]);
    });

    it('judges the integer the indexer stores', async function () {
        expect(refusals(await report((HEIGHT + 12960) + '.4'))).to.deep.equal([]);
        expect(refusals(await report((HEIGHT + 12960) + '.5'))).to.have.length(1);
    });

    it('reports the check as unverified when the indexer height is unknown', async function () {
        const result = await report(HEIGHT * 100, { noHeight: true });
        expect(refusals(result)).to.deep.equal([]);
        expect(result.unverified.some((entry) => /early-close length check/.test(entry.reason))).to.equal(true);
    });

    it('carries the indexer limits by value', function () {
        if (!fs.existsSync(LIMITS_SOURCE)) this.skip();
        const config = {};
        require(LIMITS_SOURCE).applyMessageAndPollLimits(config);
        expect(require('../../../../src/preflight/constants.js').MAX_DECIDE_POLL_BLOCKS)
            .to.deep.equal(config.MAX_DECIDE_POLL_BLOCKS);
    });
});

describe('pre-flight VOTE early-close length refusal', function () {
    const OVER = HEIGHT + CHAINS.BTC.limit + 1;
    const spellings = [['a plus sign', (n) => '+' + n], ['a trailing dot', (n) => n + '.'],
        ['a zero exponent', (n) => n + 'e0'], ['a negative exponent', (n) => n + '0e-1'],
        ['a leading dot', (n) => '.' + n + 'e6']];
    for (const [label, spell] of spellings) {
        it(`judges an END_BLOCK written with ${label} on both sides of the limit`, async function () {
            expect(refusals(await report(spell(OVER - 1)))).to.deep.equal([]);
            expect(refusals(await report(spell(OVER)))).to.have.length(1);
        });
    }

    it('leaves an END_BLOCK the indexer refuses as not a future block to that rule', async function () {
        // The indexer's parseInt reads '2.12961e5' as 2, and '1e400' is not a finite number.
        for (const endBlock of ['2.12961e5', '1e400'])
            expect(refusals(await report(endBlock)), endBlock).to.deep.equal([]);
    });

    it('leaves a non-number to the END_BLOCK field check', async function () {
        const result = await report('soon');
        expect(refusals(result)).to.deep.equal([]);
        expect(result.findings.some((finding) => finding.message.includes('END_BLOCK must be a block number'))).to.equal(true);
    });
});
