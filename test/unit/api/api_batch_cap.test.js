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
 * XChain Platform SDK - API batch fan-out cap tests
 *
 * express-json-rpc-router dispatches every element of an array body, and the
 * body-size limit bounds BYTES, not call count: one ~100KB body carries
 * thousands of {"method":"ping"} calls, so a single request amplified into
 * thousands of concurrent backend RPCs.
 *
 * These tests mount the SHIPPED middleware from src/utils/api_guards.js (the
 * same function src/api/index.js mounts) rather than a copy of it, so the cap
 * is driven alone, without the SDK or the other guards in front of it, and a
 * built-app check pins that api.js mounts it ahead of the auth gate and the
 * router. (src/api/index.js used to start a live server at require time; it now
 * exports createApp and startApi and listens only as the CLI entry.)
 *
 ********************************************************************/

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const fs     = require('fs');
const path   = require('path');
const http   = require('http');
const os     = require('os');
const acorn  = require('acorn');
const { execFile } = require('child_process');
const express = require('express');
const bodyParser = require('body-parser');
const { batchCapMiddleware, resolveMaxBatch } = require('../../../src/utils/api_guards.js');
const { mountIndexes, DISPATCH_NAME } = require('./helpers/mount_order.js');

function buildApp(maxBatch) {
    const app = express();
    app.use(bodyParser.json());
    // The shipped guard itself, not a reconstruction of it.
    app.use(batchCapMiddleware(maxBatch));
    // Stands in for the auth gate + router: reaching it means the cap let the
    // body through, which is exactly what must not happen for an oversized batch.
    app.use((req, res) => res.status(200).json({ jsonrpc: '2.0', id: null, result: 'dispatched' }));
    return app;
}

async function request(app, body) {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    try {
        const res = await fetch(`http://127.0.0.1:${port}/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        return { status: res.status, json: await res.json() };
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

function pings(n) {
    return Array.from({ length: n }, (_, i) => ({ jsonrpc: '2.0', id: i, method: 'ping' }));
}

function codeTokenDigest(source) {
    const tokenizer = acorn.tokenizer(source, { ecmaVersion: 'latest' });
    const tokens = [];
    for (;;) {
        const token = tokenizer.getToken();
        if (token.type === acorn.tokTypes.eof) break;
        tokens.push(token.type.label + ':' + source.slice(token.start, token.end));
    }
    return crypto.createHash('sha256').update(tokens.join('\0')).digest('hex');
}

describe('API guard comment constraints', function () {
    it('keeps block comments within three lines without changing code tokens', () => {
        const source = fs.readFileSync(path.join(__dirname, '../../../src/utils/api_guards.js'), 'utf8');
        const comments = [];
        acorn.parse(source, {
            ecmaVersion: 'latest', sourceType: 'script', locations: true, onComment: comments
        });
        const overlong = comments
            .filter(comment => comment.type === 'Block' && comment.loc.end.line - comment.loc.start.line >= 3)
            .map(comment => comment.loc.start.line + '-' + comment.loc.end.line);

        assert.deepStrictEqual(overlong, [], 'block comments longer than three lines: ' + overlong.join(', '));
        assert.strictEqual(codeTokenDigest(source),
            '317f2c60801806e6f4b658f7da8ef2336f5e3371460dbcf39e658154ada818a0');
    });
});

describe('API JSON-RPC batch fan-out cap', function () {
    this.timeout(10000);

    it('rejects an oversized batch before anything is dispatched', async () => {
        const r = await request(buildApp(20), pings(21));
        assert.strictEqual(r.status, 400);
        assert.strictEqual(r.json.error.code, -32600);
        assert.match(r.json.error.message, /batch of 21 calls exceeds the maximum of 20/);
    });

    it('rejects the unauthenticated ping amplification path too (cap precedes auth)', async () => {
        const r = await request(buildApp(20), pings(2000));
        assert.strictEqual(r.status, 400);
    });

    it('passes a batch at exactly the cap', async () => {
        const r = await request(buildApp(20), pings(20));
        assert.strictEqual(r.status, 200);
        assert.strictEqual(r.json.result, 'dispatched');
    });

    it('never rejects a single (non-array) call body', async () => {
        const r = await request(buildApp(1), { jsonrpc: '2.0', id: 1, method: 'create_action' });
        assert.strictEqual(r.status, 200);
    });
});

describe('API JSON-RPC batch fan-out cap', function () {
    this.timeout(10000);

    it('enforces the default cap the shipped config resolver produces', async () => {
        // Runs the real parser and the real middleware together, so a regression
        // in either the default or the comparison shows up here.
        const r = await request(buildApp(resolveMaxBatch({})), pings(21));
        assert.strictEqual(r.status, 400);
        assert.match(r.json.error.message, /exceeds the maximum of 20/);
    });

    it('falls back to the default cap on a junk or disabling env value', () => {
        // A cap that parses to NaN and is then used in a > comparison never fires,
        // so the fallback is the whole guard.
        assert.strictEqual(resolveMaxBatch({}), 20);
        assert.strictEqual(resolveMaxBatch({ SDK_API_MAX_BATCH: 'lots' }), 20);
        assert.strictEqual(resolveMaxBatch({ SDK_API_MAX_BATCH: '' }), 20);
        assert.strictEqual(resolveMaxBatch({ SDK_API_MAX_BATCH: '0' }), 20);
        assert.strictEqual(resolveMaxBatch({ SDK_API_MAX_BATCH: '-5' }), 20);
        assert.strictEqual(resolveMaxBatch({ SDK_API_MAX_BATCH: '50' }), 50);
    });

    it('src/api.js mounts the batch cap BEFORE the auth gate and the jsonRouter mount', () => {
        // Read from the BUILT app: the cap mounts inside configureBaseMiddleware, so
        // its runtime position is set by that helper's call site, not by its text.
        const at = mountIndexes(assert, ['batchCap', 'authGate', DISPATCH_NAME]);
        assert.ok(at.batchCap < at.authGate, 'the cap must run before the auth gate');
        assert.ok(at.batchCap < at[DISPATCH_NAME], 'the cap must run before the router dispatches');
    });

    it('keeps ONE implementation of the cap: api.js holds no inline copy', () => {
        const src = fs.readFileSync(path.join(__dirname, '../../../src/api/index.js'), 'utf8');
        // A second inline copy is how the behavioural tests above stop covering
        // the shipped path, so the tests refuse to let one come back.
        assert.ok(!/req\.body\.length\s*>/.test(src),
            'src/api.js re-implements the batch cap inline; it must mount batchCapMiddleware instead');
    });
});

// Loads src/api/index.js in a child process and resolves its stderr (startup warnings)
function loadApiStderr(maxBatch) {
    const env = { PATH: process.env.PATH, HOME: process.env.HOME, NETWORK: 'bitcoin-regtest',
        SDK_API_KEY: 'batch-test-key', SDK_API_MAX_BATCH: maxBatch };
    const script = 'require(' + JSON.stringify(path.join(__dirname, '../../../src/api/index.js')) + ');';
    return new Promise((resolve, reject) => {
        execFile(process.execPath, ['-e', script], { env, cwd: os.tmpdir(), timeout: 8000 },
            (err, stdout, stderr) => err ? reject(new Error(err.message + '\n' + stderr)) : resolve(stderr));
    });
}

describe('API JSON-RPC batch cap setting validation', function () {
    this.timeout(15000);

    it('a truncatable junk cap falls back to the default instead of a truncated prefix', () => {
        // parseInt() read '1e3' as a cap of 1 and '50abc' as 50, with nothing logged.
        for (const junk of ['1e3', '50abc', '2.5', '+50', '0x10', '   '])
            assert.strictEqual(resolveMaxBatch({ SDK_API_MAX_BATCH: junk }), 20,
                'a malformed cap must fall back to 20: ' + JSON.stringify(junk));
        assert.strictEqual(resolveMaxBatch({ SDK_API_MAX_BATCH: ' 50 ' }), 50);
    });

    it('warns at startup when the batch cap setting is unusable', async () => {
        assert.match(await loadApiStderr('1e3'), /SDK_API_MAX_BATCH is not a positive whole number/);
        assert.match(await loadApiStderr('0'), /SDK_API_MAX_BATCH is not a positive whole number/);
        assert.doesNotMatch(await loadApiStderr('50'), /SDK_API_MAX_BATCH/);
    });
});
