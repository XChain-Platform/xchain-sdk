// Copyright © 2025-2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

'use strict';

const assert = require('assert');
const https = require('https');
const sinon = require('sinon');

const { XChainSDK } = require('../../..');
const ExplorerClient = require('../../../src/clients/explorer.js');
const AuthUtils = require('../../../src/utils/wallet/auth_entry.js');

const ENV_KEYS = ['NETWORK', 'EXPLORER_URL', 'EXPLORER_PORT', 'HUB_API_HOST', 'HUB_PORT'];
const NETWORK = 'bitcoin-mainnet';
let savedEnv;

function stubBalanceReads() {
    const clients = [];
    sinon.stub(ExplorerClient.prototype, 'getBalances').callsFake(async function () {
        clients.push(this);
        return { data: [{ tick: 'ACCESS', amount: '1' }] };
    });
    return clients;
}

function saveAndClearExplorerEnv() {
    savedEnv = {};
    for (const key of ENV_KEYS) {
        savedEnv[key] = process.env[key];
        delete process.env[key];
    }
}

function restoreExplorerEnv() {
    sinon.restore();
    for (const key of ENV_KEYS) {
        if (savedEnv[key] === undefined) delete process.env[key];
        else process.env[key] = savedEnv[key];
    }
}

async function usesConfiguredSdkExplorer() {
    const clients = stubBalanceReads();
    const httpsAgent = new https.Agent();
    const sdk = new XChainSDK({
        network: NETWORK,
        explorerUrl: 'https://127.0.0.1:1443',
        pool: { httpsAgent },
    });

    const result = await sdk.auth.holdsAtLeast('address', 'ACCESS', '1', {
        chainId: NETWORK,
    });

    assert.strictEqual(result.holds, true);
    assert.deepStrictEqual(clients, [sdk.explorer]);
    assert.strictEqual(sdk.explorer.client.defaults.baseURL, 'https://127.0.0.1:1443');
    assert.strictEqual(sdk.explorer.client.defaults.httpsAgent, httpsAgent);
    assert.strictEqual(Object.keys(sdk.auth).includes('explorer'), false);
}

function keepsSdkExplorerLinkLive() {
    const sdk = new XChainSDK({ network: NETWORK });
    const replacement = new ExplorerClient({
        network: NETWORK,
        explorerUrl: 'https://127.0.0.1:2443',
    });

    sdk.explorer = replacement;

    assert.strictEqual(sdk.auth.explorer, replacement);
}

async function usesEnvironmentExplorerForStandaloneAuth() {
    const clients = stubBalanceReads();
    process.env.EXPLORER_URL = 'https://127.0.0.1:3443';
    const auth = new AuthUtils('bitcoin-regtest');

    await auth.holdsAtLeast('address', 'ACCESS', '1', {
        chainId: 'bitcoin-regtest',
    });

    assert.strictEqual(clients.length, 1);
    assert.strictEqual(clients[0].client.defaults.baseURL, 'https://127.0.0.1:3443');
}

async function buildsChainSpecificClientWithSdkTransport() {
    const clients = stubBalanceReads();
    const hooks = {};
    const pool = { httpsAgent: {} };
    const sdk = new XChainSDK({
        network: NETWORK,
        explorerUrl: 'https://127.0.0.1:1443',
        timeout: 1234,
        hooks,
        retry: false,
        pool,
    });

    await sdk.auth.holdsAtLeast('address', 'ACCESS', '1', {
        chainId: 'litecoin-mainnet',
    });

    assert.strictEqual(clients.length, 1);
    assert.notStrictEqual(clients[0], sdk.explorer);
    assert.strictEqual(clients[0].coin, 'LTC');
    assert.strictEqual(clients[0].client.defaults.baseURL, 'https://127.0.0.1:1443');
    assert.strictEqual(clients[0]._pool, pool);
    assert.strictEqual(clients[0].hooks, hooks);
    assert.strictEqual(clients[0].retry, false);
    assert.strictEqual(clients[0].timeout, 1234);
}

async function keepsPublicExplorerForStandaloneEnvPort() {
    const clients = stubBalanceReads();
    process.env.EXPLORER_PORT = '9999';
    const expected = new XChainSDK({ network: NETWORK }).explorer.client.defaults.baseURL;
    const auth = new AuthUtils(NETWORK);

    await auth.holdsAtLeast('address', 'ACCESS', '1', { chainId: NETWORK });

    assert.strictEqual(clients.length, 1);
    assert.strictEqual(clients[0].client.defaults.baseURL, expected);
    assert.strictEqual(expected, 'https://explorer.xchain.io');
}

async function keepsPublicExplorerForCrossChainEnvPort() {
    const clients = stubBalanceReads();
    process.env.EXPLORER_PORT = '9999';
    const sdk = new XChainSDK({ network: NETWORK });
    const expected = new XChainSDK({ network: 'litecoin-mainnet' }).explorer.client.defaults.baseURL;

    await sdk.auth.holdsAtLeast('address', 'ACCESS', '1', { chainId: 'litecoin-mainnet' });

    assert.strictEqual(clients.length, 1);
    assert.notStrictEqual(clients[0], sdk.explorer);
    assert.strictEqual(clients[0].coin, 'LTC');
    assert.strictEqual(clients[0].client.defaults.baseURL, expected);
    assert.strictEqual(expected, 'https://explorer.xchain.io');
}

async function keepsLocalhostForExplorerPortOption() {
    const clients = stubBalanceReads();
    const sdk = new XChainSDK({ network: NETWORK, explorerPort: 9999 });

    await sdk.auth.holdsAtLeast('address', 'ACCESS', '1', { chainId: 'litecoin-mainnet' });

    assert.strictEqual(clients.length, 1);
    assert.notStrictEqual(clients[0], sdk.explorer);
    assert.strictEqual(clients[0].client.defaults.baseURL, 'http://localhost:9999');
}

describe('AuthUtils.holdsAtLeast() default explorer', function () {
    beforeEach(saveAndClearExplorerEnv);
    afterEach(restoreExplorerEnv);
    it('uses the configured SDK explorer and its connection pool', usesConfiguredSdkExplorer);
    it('keeps the SDK explorer link live', keepsSdkExplorerLinkLive);
    it('uses the environment explorer for standalone regtest auth', usesEnvironmentExplorerForStandaloneAuth);
    it('builds a chain-specific client with the SDK transport settings', buildsChainSpecificClientWithSdkTransport);
    it('keeps the public explorer for a standalone env port', keepsPublicExplorerForStandaloneEnvPort);
    it('keeps the public explorer for a cross-chain env port', keepsPublicExplorerForCrossChainEnvPort);
    it('keeps localhost for an explorer port option', keepsLocalhostForExplorerPortOption);
});
