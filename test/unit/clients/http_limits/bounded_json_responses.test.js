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
const zlib = require('zlib');

const { HTTP_MAX_CONTENT_BYTES, readJsonBounded } = require('../../../../src/clients/http_limits.js');
const { fetchJson, fetchProofReply } = require('../../../../src/protocol/light_client/fetch_helpers.js');
const { httpTransport } = require('../../../../src/cosigner/client.js');
const X402Client = require('../../../../src/utils/x402/client.js');

let oversizedJson;

// Valid JSON one byte past the cap, so only the size bound can refuse it.
function oversizedBody() {
    if (!oversizedJson) {
        const head = '{"code":"NOT_PROVABLE","accepts":[],"pad":"';
        const tail = '"}';
        const pad = HTTP_MAX_CONTENT_BYTES + 1 - head.length - tail.length;
        oversizedJson = Buffer.from(head + 'a'.repeat(pad) + tail);
    }
    return oversizedJson;
}

function fetchReturning(status) {
    return async () => new Response(oversizedBody(), {
        status, headers: { 'content-type': 'application/json' }
    });
}

const tooLarge = (error) => error && error.code === 'RESPONSE_TOO_LARGE';

describe('SDK fetch readers bound buffered JSON responses', function () {
    this.timeout(30000);

    it('refuses an oversized light-client explorer reply', async function () {
        await assert.rejects(fetchJson(fetchReturning(200), 'http://explorer.invalid/x'), tooLarge);
        await assert.rejects(fetchProofReply(fetchReturning(200), 'http://explorer.invalid/x'), tooLarge);
    });

    it('does not read a refusal code out of an oversized light-client error body', async function () {
        await assert.rejects(fetchProofReply(fetchReturning(409), 'http://explorer.invalid/x'),
            (error) => error.status === 409 && error.code === undefined);
    });

    it('treats an oversized co-signer reply as a transport error', async function () {
        const transport = httpTransport('http://127.0.0.1:1/sign', { fetch: fetchReturning(200) });
        await assert.rejects(transport({}), (error) => error.code === 'COSIGNER_TRANSPORT_ERROR');
    });

    it('refuses an oversized x402 payment challenge', async function () {
        const client = new X402Client({
            session: { address: 'payer', wif: 'unused' }, fetch: fetchReturning(402), maxAmount: '1'
        });
        await assert.rejects(client.fetchUrl('http://gateway.invalid/paid'), tooLarge);
    });

    it('counts decompressed bytes from a real gzip response', async function () {
        const gzipped = zlib.gzipSync(oversizedBody());
        const server = http.createServer((request, res) => {
            request.resume();
            res.writeHead(200, { 'content-encoding': 'gzip', 'content-type': 'application/json' });
            res.end(gzipped);
        });
        await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
        try {
            const res = await fetch(`http://127.0.0.1:${server.address().port}/`);
            await assert.rejects(readJsonBounded(res), tooLarge);
        } finally {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it('parses bodies within the cap and keeps a stand-in json reader', async function () {
        assert.deepStrictEqual(await readJsonBounded(new Response('{"ok":true}')), { ok: true });
        assert.deepStrictEqual(await readJsonBounded({ json: async () => ({ stub: 1 }) }), { stub: 1 });
        const exact = Buffer.from('[' + ' '.repeat(98) + ']');
        assert.deepStrictEqual(await readJsonBounded(new Response(exact), 100), []);
    });
});
