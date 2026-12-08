// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC - https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later

'use strict';

const assert = require('assert');
const https = require('https');
const nock = require('nock');
const XChainSDK = require('../../../src/XChainSDK/index.js');
const HubConnector = require('../../../src/clients/hub.js');

let savedHubApiKey;
let savedExplorerUrl;
let savedExplorerPort;

function saveEnvironment() {
    savedHubApiKey = process.env.HUB_API_KEY;
    savedExplorerUrl = process.env.EXPLORER_URL;
    savedExplorerPort = process.env.EXPLORER_PORT;
    delete process.env.HUB_API_KEY;
    delete process.env.EXPLORER_URL;
    delete process.env.EXPLORER_PORT;
}

function restoreEnvironment() {
    if (savedHubApiKey === undefined) delete process.env.HUB_API_KEY;
    else process.env.HUB_API_KEY = savedHubApiKey;
    if (savedExplorerUrl === undefined) delete process.env.EXPLORER_URL;
    else process.env.EXPLORER_URL = savedExplorerUrl;
    if (savedExplorerPort === undefined) delete process.env.EXPLORER_PORT;
    else process.env.EXPLORER_PORT = savedExplorerPort;
    nock.cleanAll();
}

function registerSharedDiscoveryTest() {
    it('collapses discovery for many SDK instances to one hub request', async function () {
        let calls = 0;
        nock('http://127.0.0.1:39101')
            .get('/api/v1/chain-registry')
            .reply(200, () => {
                calls++;
                return {
                    descriptors: [{
                        id: 'bitcoin-mainnet',
                        coin: 'bitcoin',
                        networkKind: 'mainnet',
                        explorer: { defaultUrl: 'https://127.0.0.1:39102', defaultPort: 39102 },
                        encoder: { defaultUrl: 'https://127.0.0.1:39107/BTC', defaultPort: 39107 }
                    }]
                };
            });
        let sdks = Array.from({ length: 4 }, () => new XChainSDK({
            network: 'bitcoin-mainnet',
            hubUrl: 'http://127.0.0.1:39101/BTC',
            retry: false
        }));

        for (const sdk of sdks) {
            sdk.hub.startPolling = () => {};
        }

        try {
            await Promise.all(sdks.map(sdk => sdk.discover()));
            assert.strictEqual(calls, 1, 'four instances must share one request instead of making four');
            for (const sdk of sdks)
                assert.strictEqual(sdk.hub.configs.bitcoin.mainnet['xchain-explorer'].host,
                    'https://127.0.0.1:39102');
        } finally {
            for (const sdk of sdks) sdk.stop();
            nock.cleanAll();
        }
    });
}

function registerConfiguredExplorerTest() {
    it('does not block a configured explorer request on hub discovery', async function () {
        let releaseDiscovery;
        let discoveryCalls = 0;
        let explorerCalls = 0;
        let sdk = new XChainSDK({
            network: 'bitcoin-mainnet',
            hubUrl: 'http://127.0.0.1:39103/BTC',
            explorerUrl: 'http://127.0.0.1:39104',
            retry: false
        });
        sdk.hub.getDiscoveryConfig = () => {
            discoveryCalls++;
            return new Promise(resolve => {
                releaseDiscovery = () => {
                    sdk.hub.configs = {};
                    sdk.hub.lastFetch = Date.now();
                    resolve(sdk.hub.configs);
                };
            });
        };
        sdk.hub.startPolling = () => {};
        sdk.explorer.client.get = async () => {
            explorerCalls++;
            return { status: 200, data: { ok: true }, headers: {} };
        };

        try {
            let result = await sdk.explorer.get('/health');
            assert.deepStrictEqual(result, { ok: true });
            assert.strictEqual(explorerCalls, 1);
            assert.strictEqual(discoveryCalls, 1);
            assert.strictEqual(typeof releaseDiscovery, 'function');
            releaseDiscovery();
            await sdk.ensureReady();
        } finally {
            sdk.stop();
        }
    });
}

function registerDiscoveryWaitTests() {
    for (const source of ['environment', 'public default']) {
        it('waits for discovery before the first explorer request using the ' + source, async function () {
            if (source === 'environment') process.env.EXPLORER_URL = 'http://127.0.0.1:39108';
            let releaseDiscovery;
            let explorerCalls = 0;
            let discoveredUrl = source === 'environment'
                ? 'http://127.0.0.1:39109'
                : 'https://127.0.0.1:39110';
            let sdk = new XChainSDK({
                network: 'bitcoin-mainnet',
                hubUrl: 'http://127.0.0.1:39111/BTC',
                retry: false
            });
            sdk.hub.getDiscoveryConfig = () => new Promise(resolve => {
                releaseDiscovery = () => {
                    sdk.hub.configs = {
                        bitcoin: {
                            mainnet: {
                                'xchain-explorer': { host: discoveredUrl, port: 8080 }
                            }
                        }
                    };
                    sdk.hub.lastFetch = Date.now();
                    resolve(sdk.hub.configs);
                };
            });
            sdk.hub.startPolling = () => {};
            nock(discoveredUrl)
                .get('/BTC/api/health')
                .reply(200, () => {
                    explorerCalls++;
                    return { ok: true };
                });

            try {
                let request = sdk.explorer.get('/health');
                await new Promise(resolve => setImmediate(resolve));
                assert.strictEqual(explorerCalls, 0, 'the fallback explorer must not be read before discovery');
                assert.strictEqual(typeof releaseDiscovery, 'function');
                releaseDiscovery();
                assert.deepStrictEqual(await request, { ok: true });
                assert.strictEqual(explorerCalls, 1);
                assert.strictEqual(sdk.explorer.baseUrl, discoveredUrl);
            } finally {
                sdk.stop();
            }
        });
    }
}

function registerCustomAgentTest() {
    it('does not share discovery across a custom HTTPS agent', async function () {
        let calls = 0;
        let agent = new https.Agent({ ca: 'test-only-ca' });
        let scope = nock('https://127.0.0.1:39112')
            .get('/api/v1/chain-registry')
            .twice()
            .reply(200, () => ({
                descriptors: [{
                    id: 'bitcoin-mainnet',
                    coin: 'bitcoin',
                    networkKind: 'mainnet',
                    explorer: { defaultUrl: 'https://explorer-' + (++calls) + '.test', defaultPort: 443 },
                    encoder: { defaultUrl: 'https://encoder.test/BTC', defaultPort: 443 }
                }]
            }));
        let ordinary = new XChainSDK({
            network: 'bitcoin-mainnet',
            hubUrl: 'https://127.0.0.1:39112/BTC',
            retry: false
        });
        let strict = new XChainSDK({
            network: 'bitcoin-mainnet',
            hubUrl: 'https://127.0.0.1:39112/BTC',
            pool: { httpsAgent: agent },
            retry: false
        });
        ordinary.hub.startPolling = () => {};
        strict.hub.startPolling = () => {};

        try {
            await ordinary.discover();
            await strict.discover();
            assert.strictEqual(calls, 2, 'a custom TLS policy must perform its own discovery');
            assert.strictEqual(strict.hub.configs.bitcoin.mainnet['xchain-explorer'].host,
                'https://explorer-2.test');
            assert.ok(scope.isDone());
        } finally {
            ordinary.stop();
            strict.stop();
            agent.destroy();
        }
    });
}

function registerTimeoutPolicyTest() {
    it('does not share discovery across different timeouts', async function () {
        let calls = 0;
        let scope = nock('http://127.0.0.1:39113')
            .get('/api/v1/chain-registry')
            .twice()
            .reply(200, () => ({
                descriptors: [{
                    id: 'bitcoin-mainnet',
                    coin: 'bitcoin',
                    networkKind: 'mainnet',
                    explorer: { defaultUrl: 'https://timeout-' + (++calls) + '.test', defaultPort: 443 },
                    encoder: { defaultUrl: 'https://encoder.test/BTC', defaultPort: 443 }
                }]
            }));
        let fast = new XChainSDK({
            network: 'bitcoin-mainnet',
            hubUrl: 'http://127.0.0.1:39113/BTC',
            timeout: 1000,
            retry: false
        });
        let slow = new XChainSDK({
            network: 'bitcoin-mainnet',
            hubUrl: 'http://127.0.0.1:39113/BTC',
            timeout: 2000,
            retry: false
        });
        fast.hub.startPolling = () => {};
        slow.hub.startPolling = () => {};

        try {
            await fast.discover();
            await slow.discover();
            assert.strictEqual(calls, 2, 'each timeout policy must perform its own discovery');
            assert.strictEqual(slow.hub.configs.bitcoin.mainnet['xchain-explorer'].host,
                'https://timeout-2.test');
            assert.ok(scope.isDone());
        } finally {
            fast.stop();
            slow.stop();
        }
    });
}

function registerPollingTests() {
    it('shares one poll timer and releases it after the last connector stops', function () {
        let first = new HubConnector({ hubUrl: 'http://127.0.0.1:39105', hubPollInterval: 60000 });
        let second = new HubConnector({ hubUrl: 'http://127.0.0.1:39105', hubPollInterval: 60000 });
        first.startPolling();
        second.startPolling();

        assert.ok(first._pollTimer);
        assert.strictEqual(second._pollTimer, first._pollTimer);
        first.stopPolling();
        assert.ok(second._pollTimer, 'the shared poll remains while one connector is live');
        second.stopPolling();
        assert.strictEqual(second._pollTimer, null);
    });

    it('pauses polling while a browser document is hidden', function () {
        let previousDocument = global.document;
        let visibilityHandler;
        global.document = {
            hidden: false,
            addEventListener(event, handler) {
                if (event === 'visibilitychange') visibilityHandler = handler;
            },
            removeEventListener(event, handler) {
                if (event === 'visibilitychange' && visibilityHandler === handler) visibilityHandler = null;
            }
        };

        let hub = new HubConnector({ hubUrl: 'http://127.0.0.1:39106', hubPollInterval: 60000 });
        try {
            hub.startPolling();
            assert.ok(hub._pollTimer);
            global.document.hidden = true;
            visibilityHandler();
            assert.strictEqual(hub._pollTimer, null);
            global.document.hidden = false;
            visibilityHandler();
            assert.ok(hub._pollTimer);
        } finally {
            hub.stopPolling();
            if (previousDocument === undefined) delete global.document;
            else global.document = previousDocument;
        }
        assert.strictEqual(visibilityHandler, null);
    });
}

describe('SDK hub speed lifecycle', function () {
    beforeEach(saveEnvironment);
    afterEach(restoreEnvironment);

    registerSharedDiscoveryTest();
    registerConfiguredExplorerTest();
    registerDiscoveryWaitTests();
    registerCustomAgentTest();
    registerTimeoutPolicyTest();
    registerPollingTests();
});
