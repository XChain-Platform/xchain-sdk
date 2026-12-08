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
const XChainSDK = require('../../../src/XChainSDK/index.js');

// Endpoint env vars the SDK consults: cleared so tests are deterministic.
const ENV_KEYS = ['NETWORK', 'EXPLORER_URL', 'EXPLORER_PORT', 'ENCODER_URL',
    'ENCODER_PORT', 'HUB_API_HOST', 'HUB_PORT', 'WEBSOCKET_URL', 'WEBSOCKET_PORT'];

const exBase = (sdk) => sdk.explorer && sdk.explorer.client.defaults.baseURL;
const enBase = (sdk) => sdk.encoder && sdk.encoder.client.defaults.baseURL;
let saved;

describe('XChainSDK config resolution', function () {
    beforeEach(function () {
        saved = {};
        for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
    });
    afterEach(function () {
        for (const k of ENV_KEYS) {
            if (saved[k] === undefined) delete process.env[k];
            else process.env[k] = saved[k];
        }
    });

    describe('zero-config public defaults', function () {
        it('mainnet resolves to public coin-path hosts', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-mainnet' });
            expect(exBase(sdk)).to.equal('https://explorer.xchain.io');   // client adds /{COIN}/api
            expect(enBase(sdk)).to.equal('https://encoder.xchain.io/BTC');
            expect(sdk.hub.url).to.equal('https://hub.xchain.io/BTC');
            expect(sdk.explorer.coin).to.equal('BTC');
        });

        it('testnet uses the T-prefixed coin', function () {
            const sdk = new XChainSDK({ network: 'litecoin-testnet' });
            expect(enBase(sdk)).to.equal('https://encoder.xchain.io/TLTC');
            expect(sdk.hub.url).to.equal('https://hub.xchain.io/TLTC');
        });

        it('regtest stays on localhost with no auto-hub', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-regtest' });
            expect(exBase(sdk)).to.equal('http://localhost:8080');
            expect(sdk.encoder).to.equal(null);
            expect(sdk.hub).to.equal(null);
        });

        it('regtest ignores an empty hub validator list', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-regtest', hubValidators: [] });
            expect(sdk.hub).to.equal(null);
        });

        it('regtest ignores hub validators that are not an array', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-regtest', hubValidators: {} });
            expect(sdk.hub).to.equal(null);
        });

        it('regtest accepts a non-empty hub validator list', function () {
            const sdk = new XChainSDK({
                network: 'bitcoin-regtest',
                hubValidators: ['127.0.0.1:10000']
            });
            expect(sdk.hub.urls).to.deep.equal(['http://127.0.0.1:10000']);
        });

        it('mainnet keeps its public hub with an empty validator list', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-mainnet', hubValidators: [] });
            expect(sdk.hub.url).to.equal('https://hub.xchain.io/BTC');
        });
    });
});

describe('XChainSDK config resolution', function () {
    beforeEach(function () {
        saved = {};
        for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
    });
    afterEach(function () {
        for (const k of ENV_KEYS) {
            if (saved[k] === undefined) delete process.env[k];
            else process.env[k] = saved[k];
        }
    });

    describe('resolution precedence', function () {
        it('explicit option beats the public default', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-mainnet', explorerUrl: 'http://localhost:9999' });
            expect(exBase(sdk)).to.equal('http://localhost:9999');
            expect(enBase(sdk)).to.equal('https://encoder.xchain.io/BTC'); // untouched
        });

        it('env var beats the public default but loses to an option', function () {
            process.env.ENCODER_URL = 'https://enc.env.example';
            const a = new XChainSDK({ network: 'bitcoin-mainnet' });
            expect(enBase(a)).to.equal('https://enc.env.example');
            const b = new XChainSDK({ network: 'bitcoin-mainnet', encoderUrl: 'https://enc.opt.example' });
            expect(enBase(b)).to.equal('https://enc.opt.example');
        });
    });
});

describe('XChainSDK config resolution', function () {
    beforeEach(function () {
        saved = {};
        for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
    });
    afterEach(function () {
        for (const k of ENV_KEYS) {
            if (saved[k] === undefined) delete process.env[k];
            else process.env[k] = saved[k];
        }
    });

    describe('lazy hub overlay (ensureReady)', function () {
        // Build an SDK whose hub returns the given endpoints, with polling stubbed.
        // discover() reaches the hub through getDiscoveryConfig() (the keyless/
        // public path added by 43c77f6), not getAllConfig(), so that is the
        // method to stub here; otherwise these calls quietly race the real network.
        function withHub(endpoints, getDiscoveryConfig) {
            const sdk = new XChainSDK({ network: 'bitcoin-mainnet' });
            sdk.hub.getDiscoveryConfig = getDiscoveryConfig || (async () => ({}));
            sdk.hub.extractServiceEndpoints = () => endpoints;
            sdk.hub.startPolling = () => {};
            return sdk;
        }

        it('overlays an https endpoint onto the live client', async function () {
            const sdk = withHub({ explorerUrl: 'https://explorer.internal', explorerPort: 9443 });
            await sdk.ensureReady();
            expect(exBase(sdk)).to.equal('https://explorer.internal');
        });

        it('is memoized: discovery runs at most once', async function () {
            let calls = 0;
            const sdk = withHub({ explorerUrl: 'https://explorer.internal' }, async () => { calls++; return {}; });
            await sdk.ensureReady();
            await sdk.ensureReady();
            expect(calls).to.equal(1);
        });

        it('swallows hub failure and keeps the hardcoded default', async function () {
            const sdk = withHub({}, async () => { throw new Error('hub down'); });
            let threw = false;
            try { await sdk.ensureReady(); } catch (e) { threw = true; }
            expect(threw).to.equal(false);
            expect(exBase(sdk)).to.equal('https://explorer.xchain.io');
        });

        it('no hub (regtest) -> ensureReady is a no-op', async function () {
            const sdk = new XChainSDK({ network: 'bitcoin-regtest' });
            await sdk.ensureReady();
            expect(exBase(sdk)).to.equal('http://localhost:8080');
        });
    });
});

describe('XChainSDK config resolution', function () {
    beforeEach(function () {
        saved = {};
        for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
    });
    afterEach(function () {
        for (const k of ENV_KEYS) {
            if (saved[k] === undefined) delete process.env[k];
            else process.env[k] = saved[k];
        }
    });

    describe('downgrade guard', function () {
        function applyHub(opts, endpoints) {
            const sdk = new XChainSDK(Object.assign({ network: 'bitcoin-mainnet' }, opts));
            sdk.hub.getDiscoveryConfig = async () => ({});
            sdk.hub.extractServiceEndpoints = () => endpoints;
            sdk.hub.startPolling = () => {};
            return sdk.ensureReady().then(() => sdk);
        }

        it('does NOT downgrade an https default to a bare host', async function () {
            const sdk = await applyHub({}, { explorerUrl: 'explorer.internal', explorerPort: 18080 });
            expect(exBase(sdk)).to.equal('https://explorer.xchain.io');
        });

        it('does NOT downgrade an https default to an http URL', async function () {
            const sdk = await applyHub({}, { explorerUrl: 'http://explorer.internal:18080' });
            expect(exBase(sdk)).to.equal('https://explorer.xchain.io');
        });

        it('allowInsecureEndpoints:true opts out of the guard', async function () {
            const sdk = await applyHub({ allowInsecureEndpoints: true }, { explorerUrl: 'explorer.internal', explorerPort: 18080 });
            expect(exBase(sdk)).to.equal('http://explorer.internal:18080');
        });
    });
});

describe('XChainSDK config resolution', function () {
    beforeEach(function () {
        saved = {};
        for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
    });
    afterEach(function () {
        for (const k of ENV_KEYS) {
            if (saved[k] === undefined) delete process.env[k];
            else process.env[k] = saved[k];
        }
    });

    describe('port option without a URL', function () {
        it('points the explorer and its WebSocket at localhost on mainnet', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-mainnet', explorerPort: 18080 });
            expect(exBase(sdk)).to.equal('http://localhost:18080');
            expect(sdk.ws.baseUrl).to.equal('localhost');
            expect(sdk.ws.port).to.equal(18080);
            expect(enBase(sdk)).to.equal('https://encoder.xchain.io/BTC');
        });

        it('points the encoder at localhost on testnet', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-testnet', encoderPort: 13003 });
            expect(enBase(sdk)).to.equal('http://localhost:13003');
            expect(exBase(sdk)).to.equal('https://explorer.xchain.io');
        });

        it('builds a localhost hub on mainnet and still builds none on regtest', function () {
            const main = new XChainSDK({ network: 'bitcoin-mainnet', hubPort: 10001 });
            expect(main.hub.url).to.equal('http://localhost:10001');
            const reg = new XChainSDK({ network: 'bitcoin-regtest', hubPort: 10001 });
            expect(reg.hub).to.equal(null);
        });

        it('keeps a URL option ahead of a port option', function () {
            const sdk = new XChainSDK({ network: 'bitcoin-mainnet', encoderUrl: 'https://enc.opt.example', encoderPort: 13003 });
            expect(enBase(sdk)).to.equal('https://enc.opt.example');
        });

        it('keeps the port-only clients on localhost after hub discovery', async function () {
            const sdk = new XChainSDK({ network: 'bitcoin-mainnet', explorerPort: 18080, encoderPort: 13003 });
            sdk.hub.getDiscoveryConfig = async () => ({});
            sdk.hub.extractServiceEndpoints = () => ({
                explorerUrl: 'https://explorer.xchain.io',
                encoderUrl: 'https://encoder.xchain.io/BTC'
            });
            sdk.hub.startPolling = () => {};
            await sdk.ensureReady();
            expect(exBase(sdk)).to.equal('http://localhost:18080');
            expect(enBase(sdk)).to.equal('http://localhost:13003');
            expect(sdk.ws.baseUrl).to.equal('localhost');
        });
    });
});
