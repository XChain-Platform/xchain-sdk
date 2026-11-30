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
 ********************************************************************/

'use strict';

const assert = require('node:assert/strict');
const WebSocketClient = require('../../../../src/clients/websocket.js');

function clientWithImmediateSubscriptions() {
    const client = new WebSocketClient({ network: 'bitcoin-mainnet' });
    client.sendWithResponse = () => Promise.resolve(null);
    return client;
}

function action(index, source = 'alice', destinations = ['bob']) {
    return {
        type: 'NEW_ACTION',
        data: { action_index: String(index), action: 'SEND', source, destinations },
    };
}

function subscribeThreeMatchingChannels(client, callback) {
    client.on('NEW_ACTION', callback);
    client.subscribe(['actions']);
    client.subscribe(['address'], { address: 'alice' });
    client.subscribe(['address'], { address: 'bob' });
}

function testDeliveryPerMatchingChannel() {
    const client = clientWithImmediateSubscriptions();
    const seen = [];
    subscribeThreeMatchingChannels(client, msg => seen.push(msg.data.action_index));

    client.onMessage(action(1));
    assert.deepEqual(seen, ['1', '1', '1']);

    for (let index = 2; index <= 65; index++) client.onMessage(action(index));
    assert.equal(seen.length, 195);
    client.onMessage(action(1));
    assert.equal(seen.length, 195);
}

function testRemovedChannelCanBeReadded() {
    const client = clientWithImmediateSubscriptions();
    const seen = [];
    const callback = msg => seen.push(msg.data.action_index);
    subscribeThreeMatchingChannels(client, callback);
    client.onMessage(action(9));

    client.unsubscribe(['address'], { address: 'bob' });
    client.subscribe(['address'], { address: 'bob' });
    client.onMessage(action(9));
    assert.deepEqual(seen, ['9', '9', '9', '9']);
    client.onMessage(action(9));
    assert.equal(seen.length, 4);
}

function testCallbackCanBeReaddedForAnotherChannel() {
    const client = clientWithImmediateSubscriptions();
    const seen = [];
    const callback = msg => seen.push(msg.data.action_index);
    client.on('NEW_ACTION', callback);
    client.subscribe(['actions']);
    client.subscribe(['address'], { address: 'alice' });
    client.onMessage(action(12));
    assert.equal(seen.length, 2);

    client.off('NEW_ACTION', callback);
    client.unsubscribe(['actions']);
    client.on('NEW_ACTION', callback);
    client.subscribe(['address'], { address: 'bob' });
    client.onMessage(action(12));
    assert.deepEqual(seen, ['12', '12', '12']);
    client.onMessage(action(12));
    assert.equal(seen.length, 3);
}

function testReorgReleasesInvalidatedDeliveries() {
    const client = clientWithImmediateSubscriptions();
    const seen = [];
    subscribeThreeMatchingChannels(client, msg => seen.push(msg.data.action_index));
    client.onMessage(action(20));
    client.onMessage({ type: 'REORG', data: { first_invalid_action_index: '20' } });
    client.onMessage(action(20));
    assert.equal(seen.length, 6);
}

function testWildcardReceivesEveryFrame() {
    const client = clientWithImmediateSubscriptions();
    const seen = [];
    client.on('*', msg => seen.push(msg.data.action_index));

    client.onMessage(action(21));
    client.onMessage(action(21));
    assert.deepEqual(seen, ['21', '21']);
}

describe('WebSocket message pump multi-channel action delivery', function () {
    it('delivers one incoming action once for every matching channel', testDeliveryPerMatchingChannel);
    it('releases only the removed channel delivery when re-added', testRemovedChannelCanBeReadded);
    it('re-adds a callback for another active channel', testCallbackCanBeReaddedForAnotherChannel);
    it('releases invalidated channel deliveries after a reorg', testReorgReleasesInvalidatedDeliveries);
    it('delivers repeated action frames to wildcard handlers', testWildcardReceivesEveryFrame);
});
