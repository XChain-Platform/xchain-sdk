// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

const { expect } = require('chai');
const http = require('http');
const { createCoSignerApp } = require('../../../src/cosigner/server.js');
const { createHostedCoSignerApp } = require('../../../src/cosigner/hosted_server.js');

function request(port, host, path = '/cosign') {
    return new Promise((resolve, reject) => {
        const req = http.request({
            host: '127.0.0.1', port, path, method: 'POST',
            headers: { host, 'content-type': 'application/json', 'content-length': 2 },
        }, (res) => {
            let body = '';
            res.on('data', (chunk) => { body += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(body) }));
        });
        req.on('error', reject);
        req.end('{}');
    });
}

async function withServer(app, run) {
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    try {
        await run(server.address().port);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

function coSigner() {
    return { maxCosignInputs: 1, process: () => ({ approved: false }) };
}

describe('co-signer loopback Host guard', function () {
    it('rejects a foreign Host on the local sidecar before authentication', async function () {
        const app = createCoSignerApp(coSigner(), { token: 'sidecar-secret' });
        await withServer(app, async (port) => {
            const result = await request(port, '192.0.2.1');
            expect(result.status).to.equal(421);
            expect(result.body.reason).to.equal('HOST_NOT_ALLOWED');
        });
    });

    it('rejects a foreign Host on an unauthenticated local sidecar', async function () {
        const app = createCoSignerApp(coSigner(), { allowUnauthenticated: true });
        await withServer(app, async (port) => {
            const result = await request(port, 'rebound.example:7000');
            expect(result.status).to.equal(421);
            expect(result.body.reason).to.equal('HOST_NOT_ALLOWED');
        });
    });

    it('accepts loopback Host spellings on the local sidecar', async function () {
        const app = createCoSignerApp(coSigner(), { token: 'sidecar-secret' });
        await withServer(app, async (port) => {
            for (const host of ['127.0.0.1:' + port, 'localhost', '[::1]:' + port]) {
                const result = await request(port, host);
                expect(result.status, host).to.equal(401);
            }
        });
    });

    it('lets a proxied public Host reach tenant auth on a hosted listener', async function () {
        const app = createHostedCoSignerApp({
            tenants: [{ id: 'alpha', token: 'tenant-secret-0123456789', coSigner: coSigner() }],
        });
        await withServer(app, async (port) => {
            const result = await request(port, 'cosign.example.org', '/v1/cosign');
            expect(result.status).to.equal(401);
        });
    });
});
