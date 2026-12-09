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
 **********************************************************************
 *
 * XChain Platform SDK - Bare Gateway 502 Contract Tests
 *
 ********************************************************************/

const { expect } = require('chai');
const nock = require('nock');
const ExplorerClient = require('../../../../src/clients/explorer.js');
const { SDKExplorerError } = require('../../../../src/utils/errors.js');
const { isRetryable } = require('../../../../src/utils/retry.js');

const EXPLORER_BASE = 'http://retry-502.test:8080';

function responseError(status, data) {
    return { response: { status, data } };
}

function explorerClient() {
    return new ExplorerClient({
        network: 'bitcoin-mainnet',
        explorerUrl: 'retry-502.test',
        explorerPort: 8080,
        retry: { maxRetries: 2, baseDelay: 1, maxDelay: 2 }
    });
}

describe('bare gateway 502 retry classification', function () {
    it('treats a coded explorer 502 without retryable true as final', function () {
        const data = { error: 'x', code: 'UPSTREAM_ERROR' };
        expect(isRetryable(responseError(502, data))).to.equal(false);
        expect(isRetryable(responseError(502, JSON.stringify(data)))).to.equal(false);
    });

    it('retries a coded explorer 502 that explicitly says retryable', function () {
        const data = { error: 'x', code: 'UPSTREAM_ERROR', retryable: true };
        expect(isRetryable(responseError(502, data))).to.equal(true);
    });

    it('retries a 502 with no readable JSON object verdict', function () {
        const bodies = [undefined, '', '<html>bad gateway</html>', Buffer.from('bad gateway')];
        for (const data of bodies) expect(isRetryable(responseError(502, data))).to.equal(true);
        const response = { status: 502 };
        Object.defineProperty(response, 'data', { get() { throw new Error('unreadable'); } });
        expect(isRetryable({ response })).to.equal(true);
    });

    it('keeps 429, 503 and 504 retryable with coded JSON bodies', function () {
        const data = { error: 'x', code: 'UPSTREAM_ERROR' };
        for (const status of [429, 503, 504]) {
            expect(isRetryable(responseError(status, data))).to.equal(true);
        }
    });
});


describe('bare gateway 502 retry integration', function () {
    afterEach(() => nock.cleanAll());

    it('requests a bare explorer UPSTREAM_ERROR verdict exactly once', async function () {
        let requests = 0;
        nock(EXPLORER_BASE).persist().get('/BTC/api/status').reply(() => {
            requests += 1;
            return [502, { error: 'x', code: 'UPSTREAM_ERROR' }];
        });

        let thrown;
        try {
            await explorerClient().getStatus();
        } catch (err) {
            thrown = err;
        }
        expect(thrown).to.be.instanceOf(SDKExplorerError);
        expect(thrown).to.have.property('code', 'EXPLORER_HTTP_502');
        expect(requests).to.equal(1);
    });

    it('retries an explicitly retryable explorer 502 and succeeds', async function () {
        const scope = nock(EXPLORER_BASE)
            .get('/BTC/api/status').reply(502, { code: 'UPSTREAM_ERROR', retryable: true })
            .get('/BTC/api/status').reply(200, { ok: true });

        expect(await explorerClient().getStatus()).to.deep.equal({ ok: true });
        expect(scope.isDone()).to.equal(true);
    });

    it('retries an HTML gateway 502 and succeeds', async function () {
        const scope = nock(EXPLORER_BASE)
            .get('/BTC/api/status').reply(502, '<html>bad gateway</html>', { 'Content-Type': 'text/html' })
            .get('/BTC/api/status').reply(200, { ok: true });

        expect(await explorerClient().getStatus()).to.deep.equal({ ok: true });
        expect(scope.isDone()).to.equal(true);
    });
});
