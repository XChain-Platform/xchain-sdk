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
 * Unit tests for hostile WebSocket message envelopes.
 */

'use strict';

const { expect } = require('chai');
const sinon = require('sinon');
const WebSocket = require('ws');
const WebSocketClient = require('../../../../../src/clients/websocket.js');
const { SDKExplorerError } = require('../../../../../src/utils/errors.js');
const { waitFor, waitForCalls } = require('../../../../helpers/wait.js');

function createServer() {
    return new Promise((resolve) => {
        const server = new WebSocket.Server({ port: 0 }, () => {
            server.on('connection', (socket) => {
                server.client = socket;
                socket.send(JSON.stringify({
                    type: 'WELCOME',
                    data: { latest_action_index: 0, limits: {}, channels: [], types: [], features: [] }
                }));
            });
            resolve(server);
        });
    });
}

describe('WebSocketClient malformed envelopes', function () {
    let server;
    let client;

    beforeEach(async function () {
        server = await createServer();
        client = new WebSocketClient({
            network: 'bitcoin-regtest',
            websocketUrl: '127.0.0.1',
            websocketPort: server.address().port,
            retry: { maxRetries: 0 },
            pingInterval: 60000
        });
        await client.connect();
    });

    afterEach(function (done) {
        if (client) client.disconnect();
        server.close(done);
    });

    async function goodFrameBarrier() {
        const handled = sinon.spy();
        client.on('AFTER_HOSTILE_FRAME', handled);
        server.client.send(JSON.stringify({ type: 'AFTER_HOSTILE_FRAME', data: {} }));
        await waitForCalls(handled, 1, { message: 'frame after hostile input was not handled' });
    }

    it('drops non-object JSON and continues dispatching later frames', async function () {
        for (const value of [null, [], 42, 'text']) server.client.send(JSON.stringify(value));
        await goodFrameBarrier();
        expect(client.isConnected()).to.equal(true);
    });

    it('dispatches prototype-named frame types without throwing', async function () {
        const wildcard = sinon.spy();
        const constructorHandler = sinon.spy();
        client.on('*', wildcard);
        expect(() => client.on('constructor', constructorHandler)).not.to.throw();
        for (const type of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
            server.client.send(JSON.stringify({ type, data: {} }));
        }
        await waitForCalls(wildcard, 4, { message: 'prototype-named frames were not dispatched' });
        expect(constructorHandler.calledOnce).to.equal(true);
        await goodFrameBarrier();
    });

    it('rejects a pending request when an error frame omits data', async function () {
        const id = 'missing-error-data';
        const pending = client.sendWithResponse(id, { action: 'test', id }, 5000);
        await waitFor(() => client['_pending'][id] !== undefined, { message: 'request was not pending' });
        server.client.send(JSON.stringify({ type: 'error', id }));

        let error;
        try { await pending; } catch (err) { error = err; }
        expect(error).to.be.instanceOf(SDKExplorerError);
        expect(error.code).to.equal('EXPLORER_NETWORK');
        expect(client.isConnected()).to.equal(true);
    });
});
