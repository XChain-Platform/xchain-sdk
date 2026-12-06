/*********************************************************************
 *
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC – https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of XChain Platform. Licensed under the GNU Affero
 * General Public License v3.0 or later; see LICENSE.md. A commercial
 * license (without AGPL source-disclosure terms) is available -
 * contact legal@dankest.llc.
 *
 **********************************************************************/

'use strict';

const { expect } = require('chai');
const nock = require('nock');
const { XChainSDK } = require('../../../../index.js');

const PUBLIC_BASE = 'http://127.0.0.1:18080';
const EXACT_BASE = 'http://127.0.0.1:18081';
const QUERY = { action: 'EXECUTE', params: '0|9|m|p', source: 'src' };
const REFUSAL = {
    supported: false,
    denied: true,
    valid: false,
    error: 'native fee quote for EXECUTE requires the authenticated feequoteexact route',
};
const EXACT_QUOTE = {
    supported: true,
    valid: true,
    requiredFeeSats: 2300,
    requiredFeeSatsExact: '2300',
    feeDestination: 'fee-destination',
};

function sdk(options = {}) {
    return new XChainSDK(Object.assign({
        network: 'litecoin-regtest',
        explorerUrl: PUBLIC_BASE,
        retry: false,
    }, options));
}

function publicRefusal() {
    return nock(PUBLIC_BASE).get('/RLTC/api/feequote').query(QUERY).reply(200, REFUSAL);
}

describe('EXECUTE exact fee quote fallback', function () {
    afterEach(function () { nock.cleanAll(); });

    it('surfaces the public refusal unchanged without exactQuoteUrl', async function () {
        const primary = publicRefusal();
        const quote = await sdk().quoteNativeFee('EXECUTE|0|9|m|p', { source: 'src' });
        expect(quote).to.deep.include(REFUSAL);
        expect(quote.actionString).to.equal('EXECUTE|0|9|m|p');
        expect(primary.isDone()).to.equal(true);
    });

    it('fetches feequoteexact after the public EXECUTE refusal', async function () {
        const primary = publicRefusal();
        const exact = nock(EXACT_BASE).get('/RLTC/api/feequoteexact').query(QUERY)
            .reply(200, EXACT_QUOTE);
        const quote = await sdk({ exactQuoteUrl: EXACT_BASE })
            .quoteNativeFee('EXECUTE|0|9|m|p', { source: 'src' });
        expect(quote).to.deep.include(EXACT_QUOTE);
        expect(primary.isDone()).to.equal(true);
        expect(exact.isDone()).to.equal(true);
    });

    it('never calls feequoteexact for a non-refusal public quote', async function () {
        const primary = nock(PUBLIC_BASE).get('/RLTC/api/feequote').query(QUERY)
            .reply(200, EXACT_QUOTE);
        const exact = nock(EXACT_BASE).get('/RLTC/api/feequoteexact').query(QUERY)
            .reply(200, EXACT_QUOTE);
        const quote = await sdk({ exactQuoteUrl: EXACT_BASE })
            .quoteNativeFee('EXECUTE|0|9|m|p', { source: 'src' });
        expect(quote).to.deep.include(EXACT_QUOTE);
        expect(primary.isDone()).to.equal(true);
        expect(exact.isDone()).to.equal(false);
    });
});

describe('EXECUTE exact fee quote fallback errors', function () {
    afterEach(function () { nock.cleanAll(); });

    const cases = [
        { status: 429, headers: { 'Retry-After': '7' }, code: 'RATE_LIMITED', text: 'HTTP 429' },
        { status: 503, headers: {}, code: 'EXPLORER_HTTP_503', text: 'HTTP 503' },
    ];

    for (const item of cases) {
        it('surfaces a clear HTTP ' + item.status + ' exact-route error', async function () {
            publicRefusal();
            nock(EXACT_BASE).get('/RLTC/api/feequoteexact').query(QUERY)
                .reply(item.status, { error: 'unavailable' }, item.headers);
            let error = null;
            try {
                await sdk({ exactQuoteUrl: EXACT_BASE })
                    .quoteNativeFee('EXECUTE|0|9|m|p', { source: 'src' });
            } catch (caught) {
                error = caught;
            }
            expect(error).to.not.equal(null);
            expect(error.code).to.equal(item.code);
            expect(error.message).to.include(item.text);
            expect(error.message).to.include('/RLTC/api/feequoteexact');
        });
    }
});
