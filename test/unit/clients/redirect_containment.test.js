// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

'use strict';

const assert = require('assert');
const http = require('http');
const https = require('https');
const zlib = require('zlib');
const axios = require('axios');
const sinon = require('sinon');

const ExplorerClient = require('../../../src/clients/explorer.js');
const EncoderClient = require('../../../src/clients/encoder.js');
const HubConnector = require('../../../src/clients/hub.js');
const { agentOptsFor } = require('../../../src/clients/hub/config_envelope.js');
const { HTTP_MAX_CONTENT_BYTES } = require('../../../src/clients/http_limits.js');

let oversizedGzipBody;

async function redirectServer() {
    let requests = 0;
    const server = http.createServer((request, res) => {
        request.resume();
        requests++;
        res.writeHead(302, { location: 'https://127.0.0.1:1/leak' });
        res.end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    return {
        url: `http://127.0.0.1:${address.port}`,
        requestCount: () => requests,
        close: () => new Promise((resolve) => server.close(resolve))
    };
}

async function assertRedirectContained(run) {
    const endpoint = await redirectServer();
    const httpAgent = new http.Agent();
    const httpsAgent = new https.Agent();
    const injectedDial = sinon.spy(httpAgent, 'addRequest');
    const directDial = sinon.spy(https.globalAgent, 'addRequest');
    try {
        await run(endpoint.url, { httpAgent, httpsAgent });
        assert.strictEqual(endpoint.requestCount(), 1);
        assert.strictEqual(injectedDial.callCount, 1);
        assert.strictEqual(directDial.callCount, 0);
    } finally {
        directDial.restore();
        injectedDial.restore();
        httpAgent.destroy();
        httpsAgent.destroy();
        await endpoint.close();
    }
}

async function gzipServer() {
    oversizedGzipBody ||= zlib.gzipSync(Buffer.alloc(HTTP_MAX_CONTENT_BYTES + 1, 120));
    const server = http.createServer((request, res) => {
        request.resume();
        res.writeHead(200, { 'content-encoding': 'gzip', 'content-type': 'application/json' });
        res.end(oversizedGzipBody);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    return {
        url: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((resolve) => server.close(resolve))
    };
}

async function assertCompressedResponseBounded(run) {
    const endpoint = await gzipServer();
    try {
        await assert.rejects(
            run(endpoint.url),
            (error) => /maxContentLength size/.test(error.message)
        );
    } finally {
        await endpoint.close();
    }
}

describe('SDK HTTP redirect containment', function () {
    it('does not let an explorer redirect switch away from injected agents', async function () {
        await assertRedirectContained(async (url, pool) => {
            const client = new ExplorerClient({
                network: 'bitcoin-regtest', explorerUrl: url, pool, retry: false
            });
            await assert.rejects(client.get('/status', { noRetry: true }));
        });
    });

    it('does not let an encoder redirect switch away from injected agents', async function () {
        await assertRedirectContained(async (url, pool) => {
            const client = new EncoderClient({ encoderUrl: url, pool, retry: false });
            await assert.rejects(client.rpc('probe', {}, { retry: false }));
        });
    });

    it('does not let a hub redirect switch away from injected agents', async function () {
        await assertRedirectContained(async (url, pool) => {
            const client = new HubConnector({ hubUrl: url, pool, timeout: 1000 });
            assert.strictEqual(await client.ping(), false);
        });
    });

    it('caps decompressed explorer responses', async function () {
        this.timeout(15000);
        await assertCompressedResponseBounded(async (url) => {
            const client = new ExplorerClient({
                network: 'bitcoin-regtest', explorerUrl: url, retry: false
            });
            return client.client.get('/bomb');
        });
    });

    it('caps decompressed encoder responses', async function () {
        this.timeout(15000);
        await assertCompressedResponseBounded(async (url) => {
            const client = new EncoderClient({ encoderUrl: url, retry: false });
            return client.client.get('/bomb');
        });
    });

    it('caps decompressed hub responses', async function () {
        this.timeout(15000);
        await assertCompressedResponseBounded((url) => axios.get(url, agentOptsFor(url, null)));
    });
});
