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
const sinon = require('sinon');
const LifecycleManager = require('../../../src/carrier/lifecycle_manager.js');
const XChainSDK = require('../../../src/XChainSDK/index.js');
const { SDKConfigError } = require('../../../src/utils/errors.js');
const { assertMainnetLaunched, isMainnetNetwork, MAINNET_LAUNCH_TIME } =
    require('../../../src/protocol/mainnet_launch.js');
const { PRELAUNCH_SEED_SOURCES } = require('../../../src/protocol/prelaunch_seed_sources.js');
const { VALIDATOR_WIRE_FORMATS } = require('../../../src/protocol/validator_wire_actions.js');
const { makeSdk } = require('./lifecycle_manager.test/helpers/lifecycle_manager.js');

const BTC_SEED_SOURCE = '1XChain3M4uRwcHqt4XuhVBUQ8cL4qQsA';

function registerLaunchRuleTests() {
    it('recognises only *-mainnet networks', function () {
        assert.strictEqual(isMainnetNetwork('bitcoin-mainnet'), true);
        assert.strictEqual(isMainnetNetwork('bitcoin-testnet'), false);
        assert.strictEqual(isMainnetNetwork(undefined), false);
    });

    it('admits the listed BTC seed source immediately before launch', function () {
        assertMainnetLaunched(
            'bitcoin-mainnet', { action: 'ISSUE', params: {} }, MAINNET_LAUNCH_TIME - 1, BTC_SEED_SOURCE);
    });

    it('refuses an unlisted source before launch with MAINNET_NOT_LAUNCHED', function () {
        assert.throws(
            () => assertMainnetLaunched(
                'bitcoin-mainnet', { action: 'SEND' }, MAINNET_LAUNCH_TIME - 1, 'not-listed'),
            (e) => e instanceof SDKConfigError && e.code === 'MAINNET_NOT_LAUNCHED');
    });

    it('does not admit a BTC seed source on dogecoin mainnet', function () {
        assert.throws(
            () => assertMainnetLaunched(
                'dogecoin-mainnet', { action: 'SEND' }, MAINNET_LAUNCH_TIME - 1, BTC_SEED_SOURCE),
            (e) => e instanceof SDKConfigError && e.code === 'MAINNET_NOT_LAUNCHED');
    });

    it('admits PRICE v0 but refuses PRICE v1 from an unlisted source', function () {
        assertMainnetLaunched(
            'bitcoin-mainnet', { action: 'PRICE', version: 0, params: {} }, MAINNET_LAUNCH_TIME - 1, 'not-listed');
        assert.throws(
            () => assertMainnetLaunched(
                'bitcoin-mainnet', { action: 'PRICE', version: 1, params: {} }, MAINNET_LAUNCH_TIME - 1, 'not-listed'),
            (e) => e instanceof SDKConfigError && e.code === 'MAINNET_NOT_LAUNCHED');
    });

}

function registerExemptionTests() {
    it('admits every pinned validator wire format from an unlisted source', function () {
        for (const [action, versions] of Object.entries(VALIDATOR_WIRE_FORMATS))
            for (const version of versions)
                assertMainnetLaunched(
                    'bitcoin-mainnet', { action, version, params: {} }, MAINNET_LAUNCH_TIME - 1, 'not-listed');
    });

    it('uses the params VERSION spelling selected by the SDK', function () {
        assertMainnetLaunched(
            'bitcoin-mainnet', { action: 'PRICE', params: { version: '0' } }, MAINNET_LAUNCH_TIME - 1, 'not-listed');
        assert.throws(
            () => assertMainnetLaunched(
                'bitcoin-mainnet', { action: 'PRICE', params: { VERSION: 1 } }, MAINNET_LAUNCH_TIME - 1, 'not-listed'),
            (e) => e.code === 'MAINNET_NOT_LAUNCHED');
    });

    it('allows every action at and after the launch time', function () {
        assertMainnetLaunched('bitcoin-mainnet', { action: 'SEND' }, MAINNET_LAUNCH_TIME, 'not-listed');
        assertMainnetLaunched('bitcoin-mainnet', { action: 'SEND' }, MAINNET_LAUNCH_TIME + 1, 'not-listed');
    });

    it('allows a payment-only submit and non-mainnet networks before launch', function () {
        assertMainnetLaunched('bitcoin-mainnet', {}, 0);
        assertMainnetLaunched('bitcoin-mainnet', undefined, 0);
        assertMainnetLaunched('bitcoin-testnet', { action: 'SEND' }, 0);
    });

    it('freezes the seed map, its arrays and the validator wire table', function () {
        assert.strictEqual(Object.isFrozen(PRELAUNCH_SEED_SOURCES), true);
        Object.values(PRELAUNCH_SEED_SOURCES).forEach(value => assert.strictEqual(Object.isFrozen(value), true));
        assert.strictEqual(Object.isFrozen(VALIDATOR_WIRE_FORMATS), true);
        Object.values(VALIDATOR_WIRE_FORMATS).forEach(value => assert.strictEqual(Object.isFrozen(value), true));
    });
}

function registerLifecycleTest() {
    it('submitAction refuses before any encoder call', async function () {
        sinon.stub(Date, 'now').returns((MAINNET_LAUNCH_TIME - 100) * 1000);
        const sdk = makeSdk();
        sdk.network = 'bitcoin-mainnet';
        const lm = new LifecycleManager(sdk);
        await assert.rejects(
            lm.submitAction({ action: 'SEND', params: {} }, {}, { wif: 'x' }),
            (e) => e.code === 'MAINNET_NOT_LAUNCHED');
    });

    it('passes the submitting source address to the launch guard', async function () {
        sinon.stub(Date, 'now').returns((MAINNET_LAUNCH_TIME - 100) * 1000);
        const reachedEncoder = new Error('seed source passed launch guard');
        const createTx = sinon.stub().rejects(reachedEncoder);
        const sdk = makeSdk({}, { createTx });
        sdk.network = 'bitcoin-mainnet';
        const lm = new LifecycleManager(sdk);
        await assert.rejects(
            lm.submitAction(
                { action: 'SEND', params: {} },
                { pubkey: 'pubkey', sourceAddress: BTC_SEED_SOURCE },
                { wif: 'x' }),
            error => error === reachedEncoder);
        assert.strictEqual(createTx.calledOnce, true);
    });
}

function registerSdkTests() {
    it('refuses through a real SDK configured for mainnet', async function () {
        sinon.stub(Date, 'now').returns((MAINNET_LAUNCH_TIME - 100) * 1000);
        const sdk = new XChainSDK({
            network: 'bitcoin-mainnet',
            retry: false,
        });
        const createTx = sinon.stub(sdk.encoder, 'createTx').rejects(new Error('encoder called'));
        await assert.rejects(
            sdk.submitAction({ action: 'SEND', params: {} }, {}, { wif: 'x' }),
            (e) => e.code === 'MAINNET_NOT_LAUNCHED');
        assert.strictEqual(sdk.network, 'bitcoin-mainnet');
        assert.strictEqual(createTx.called, false);
    });

    it('refuses when mainnet comes from the environment and on the scoped UTXO path', async function () {
        const previous = process.env.NETWORK;
        process.env.NETWORK = 'bitcoin-mainnet';
        try {
            sinon.stub(Date, 'now').returns((MAINNET_LAUNCH_TIME - 100) * 1000);
            const sdk = new XChainSDK({
                retry: false,
            });
            await assert.rejects(
                sdk.submitAction({ action: 'SEND', params: {} }, { utxos: [{}] }, { wif: 'x' }),
                (e) => e.code === 'MAINNET_NOT_LAUNCHED');
            assert.strictEqual(sdk.network, 'bitcoin-mainnet');
        } finally {
            if (previous === undefined) delete process.env.NETWORK;
            else process.env.NETWORK = previous;
        }
    });
}

describe('mainnet prelaunch refusal', function () {
    afterEach(() => sinon.restore());
    registerLaunchRuleTests();
    registerExemptionTests();
    registerLifecycleTest();
    registerSdkTests();
});
