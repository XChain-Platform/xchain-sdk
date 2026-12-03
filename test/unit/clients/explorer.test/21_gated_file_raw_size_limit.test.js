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
const ExplorerClient = require('../../../../src/clients/explorer.js');

// An incompressible 64 MiB original plus the 28-byte AES-GCM envelope: the
// largest ciphertext the wallet unlocks, and well inside what the SDK writes.
const GATED_CIPHERTEXT_AT_WALLET_BOUND = 64 * 1024 * 1024 + 28;

async function rawServer(body, contentType) {
    const server = http.createServer((request, res) => {
        request.resume();
        res.writeHead(200, { 'content-type': contentType, 'content-length': body.length });
        res.end(body);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    return {
        url: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((resolve) => server.close(resolve))
    };
}

async function withExplorer(body, contentType, run) {
    const endpoint = await rawServer(body, contentType);
    try {
        const client = new ExplorerClient({
            network: 'bitcoin-regtest', explorerUrl: endpoint.url, retry: false
        });
        return await run(client);
    } finally {
        await endpoint.close();
    }
}

describe('ExplorerClient gated raw FILE size limit', function () {
    this.timeout(30000);

    it('reads a gated ciphertext larger than the JSON response cap', async function () {
        const body = Buffer.alloc(GATED_CIPHERTEXT_AT_WALLET_BOUND, 7);
        const bytes = await withExplorer(body, 'application/octet-stream',
            (client) => client.getGatedFileRaw(5));
        assert.strictEqual(bytes.length, GATED_CIPHERTEXT_AT_WALLET_BOUND);
    });

    it('refuses a raw FILE above the caller maxBytes with a size error', async function () {
        const body = Buffer.alloc(100001, 7);
        await withExplorer(body, 'application/octet-stream', async (client) => {
            await assert.rejects(client.getGatedFileRaw(5, null, { maxBytes: 100000 }),
                (error) => error.code === 'EXPLORER_RESPONSE_TOO_LARGE');
            const exact = await client.getGatedFileRaw(5, null, { maxBytes: 100001 });
            assert.strictEqual(exact.length, 100001);
        });
    });

    it('keeps the protocol bound for an unusable maxBytes', async function () {
        const body = Buffer.alloc(4096, 7);
        await withExplorer(body, 'application/octet-stream', async (client) => {
            for (const maxBytes of [0, -1, 1.5, NaN, Infinity, null, 'abc', {}]) {
                const bytes = await client.getGatedFileRaw(5, null, { maxBytes });
                assert.strictEqual(bytes.length, 4096);
            }
        });
    });

    it('reports an oversized JSON response as a size error, not a network fault', async function () {
        const body = Buffer.alloc(64 * 1024 * 1024 + 1, 32);
        await withExplorer(body, 'application/json', async (client) => {
            await assert.rejects(client.get('/status', { noRetry: true }),
                (error) => error.code === 'EXPLORER_RESPONSE_TOO_LARGE');
        });
    });
});
