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
 *********************************************************************/

'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const LIFECYCLE_PATH = path.join(ROOT, 'src', 'XChainSDK', 'client_lifecycle.js');

async function redirectServer() {
    const targets = new Map();
    const server = http.createServer((request, response) => {
        request.resume();
        if (request.url.startsWith('/start/')) {
            response.writeHead(302, { location: request.url.replace('/start/', '/target/') });
            response.end();
            return;
        }
        targets.set(request.url, (targets.get(request.url) || 0) + 1);
        response.writeHead(204);
        response.end();
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    return {
        url: `http://127.0.0.1:${address.port}`,
        targetCount: (name) => targets.get(`/target/${name}`) || 0,
        close: () => new Promise((resolve) => server.close(resolve))
    };
}

function lifecycleClients(lifecycle, url, pool) {
    const options = {
        network: 'bitcoin-regtest', explorerUrl: url, encoderUrl: url,
        retry: false, timeout: 1000, pool
    };
    const sdk = { options, ws: null, ensureReady: () => Promise.resolve() };
    lifecycle.initClients.call(sdk, options);
    return Object.entries(sdk).filter(([, value]) => {
        const defaults = value && value.client && value.client.defaults;
        const agents = defaults || (value && value._pool) || {};
        return value && value.client && typeof value.client.get === 'function'
            && (agents.httpAgent || agents.httpsAgent);
    });
}

describe('Pattern 9 SDK client lifecycle registry', function () {
    it('drives every registered agent-bearing HTTP client and refuses redirects', async function () {
        const lifecycle = require(process.env.P9_CLIENT_LIFECYCLE_MODULE || LIFECYCLE_PATH);
        const endpoint = await redirectServer();
        const pool = { httpAgent: new http.Agent(), httpsAgent: new https.Agent() };
        try {
            const clients = lifecycleClients(lifecycle, endpoint.url, pool);
            assert.ok(clients.length >= 2, 'client lifecycle registry is unexpectedly empty');
            for (const [name, value] of clients) {
                if (value.client.defaults) value.client.defaults.baseURL = endpoint.url;
                await assert.rejects(value.client.get(`${endpoint.url}/start/${name}`), `${name} followed a redirect`);
                assert.equal(endpoint.targetCount(name), 0, `${name} reached the redirect target`);
            }
        } finally {
            pool.httpAgent.destroy();
            pool.httpsAgent.destroy();
            await endpoint.close();
        }
    });
});
