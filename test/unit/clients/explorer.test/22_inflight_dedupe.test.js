// Copyright © 2025-2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

'use strict';

const assert = require('node:assert');
const nock = require('nock');
const XChainSDK = require('../../../../src/XChainSDK/index.js');
const ExplorerClient = require('../../../../src/clients/explorer.js');

const BASE = 'http://explorer.test:8080';

function makeClient(options = {}) {
    return new ExplorerClient(Object.assign({
        network: 'bitcoin-mainnet',
        explorerUrl: 'explorer.test',
        explorerPort: 8080,
        retry: false,
    }, options));
}

function registerRequestSeparationTests() {
    it('issues one HTTP call for two identical concurrent GETs', async function () {
        const scope = nock(BASE).get('/BTC/api/network').delay(25).reply(200, { data: { height: 12 } });
        const client = makeClient();

        const results = await Promise.all([client.get('/network'), client.get('/network')]);

        assert.deepStrictEqual(results[0], results[1]);
        assert.ok(scope.isDone());
    });

    it('issues separate HTTP calls for different query strings', async function () {
        const first = nock(BASE).get('/BTC/api/actions').query({ page: 1 }).reply(200, { page: 1 });
        const second = nock(BASE).get('/BTC/api/actions').query({ page: 2 }).reply(200, { page: 2 });
        const client = makeClient();

        const results = await Promise.all([
            client.get('/actions', { page: 1 }),
            client.get('/actions', { page: 2 }),
        ]);

        assert.deepStrictEqual(results, [{ page: 1 }, { page: 2 }]);
        assert.ok(first.isDone());
        assert.ok(second.isDone());
    });

    it('issues separate HTTP calls when relevant headers differ', async function () {
        const first = nock(BASE, { reqheaders: { 'x-reader': 'first' } })
            .get('/BTC/api/network').delay(25).reply(200, { reader: 'first' });
        const second = nock(BASE, { reqheaders: { 'x-reader': 'second' } })
            .get('/BTC/api/network').reply(200, { reader: 'second' });
        const client = makeClient();
        client.client.defaults.headers.common['X-Reader'] = 'first';

        const firstRequest = client.get('/network');
        client.client.defaults.headers.common['X-Reader'] = 'second';
        const results = await Promise.all([firstRequest, client.get('/network')]);

        assert.deepStrictEqual(results, [{ reader: 'first' }, { reader: 'second' }]);
        assert.ok(first.isDone());
        assert.ok(second.isDone());
    });
}

function registerRequestLifecycleTests() {
    it('does not cache a completed GET', async function () {
        const first = nock(BASE).get('/BTC/api/network').reply(200, { call: 1 });
        const second = nock(BASE).get('/BTC/api/network').reply(200, { call: 2 });
        const client = makeClient();

        const firstResult = await client.get('/network');
        const secondResult = await client.get('/network');

        assert.deepStrictEqual([firstResult, secondResult], [{ call: 1 }, { call: 2 }]);
        assert.ok(first.isDone());
        assert.ok(second.isDone());
    });

    it('never deduplicates POST requests', async function () {
        const first = nock(BASE).post('/BTC/api/balances/batch', { addresses: ['a'] }).reply(200, { call: 1 });
        const second = nock(BASE).post('/BTC/api/balances/batch', { addresses: ['a'] }).reply(200, { call: 2 });
        const client = makeClient();

        const results = await Promise.all([
            client.post('/balances/batch', { addresses: ['a'] }),
            client.post('/balances/batch', { addresses: ['a'] }),
        ]);

        assert.deepStrictEqual(results, [{ call: 1 }, { call: 2 }]);
        assert.ok(first.isDone());
        assert.ok(second.isDone());
    });

    it('propagates one failed request to every concurrent caller', async function () {
        const scope = nock(BASE).get('/BTC/api/network').delay(25).reply(503, { error: 'offline' });
        const client = makeClient();

        const results = await Promise.allSettled([client.get('/network'), client.get('/network')]);

        assert.deepStrictEqual(results.map(result => result.status), ['rejected', 'rejected']);
        assert.deepStrictEqual(results.map(result => result.reason.code), ['EXPLORER_HTTP_503', 'EXPLORER_HTTP_503']);
        assert.ok(scope.isDone());
    });
}

function registerResponseIsolationTests() {
    it('isolates each concurrent caller from mutations by another caller', async function () {
        nock(BASE).get('/BTC/api/network').delay(25).reply(200, { data: { nested: { height: 12 } } });
        const client = makeClient();

        const [first, second] = await Promise.all([client.get('/network'), client.get('/network')]);
        first.data.nested.height = 99;

        assert.notStrictEqual(first, second);
        assert.notStrictEqual(first.data, second.data);
        assert.strictEqual(second.data.nested.height, 12);
    });

    it('preserves per-response freshness metadata on every isolated body', async function () {
        nock(BASE).get('/BTC/api/network').delay(25).reply(200,
            { data: { height: 12 } },
            { 'XChain-Freshness': 'stale', 'XChain-Tip-Block': '12' });
        const client = makeClient();

        const [first, second] = await Promise.all([client.get('/network'), client.get('/network')]);

        assert.strictEqual(client.freshness(first).stale, true);
        assert.strictEqual(client.freshness(first).tipBlock, 12);
        assert.deepStrictEqual(client.freshness(first), client.freshness(second));
    });
}

function registerOptOutTests() {
    it('allows SDK callers to opt out', async function () {
        const first = nock(BASE).get('/RBTC/api/network').reply(200, { call: 1 });
        const second = nock(BASE).get('/RBTC/api/network').reply(200, { call: 2 });
        const sdk = new XChainSDK({
            network: 'bitcoin-regtest',
            explorerUrl: 'explorer.test',
            explorerPort: 8080,
            retry: false,
            dedupeInFlight: false,
        });

        const results = await Promise.all([sdk.explorer.get('/network'), sdk.explorer.get('/network')]);

        assert.deepStrictEqual(results, [{ call: 1 }, { call: 2 }]);
        assert.ok(first.isDone());
        assert.ok(second.isDone());
    });
}

describe('ExplorerClient in-flight GET deduplication', function () {
    afterEach(function () {
        nock.cleanAll();
    });

    registerRequestSeparationTests();
    registerRequestLifecycleTests();
    registerResponseIsolationTests();
    registerOptOutTests();
});
