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
const LifecycleManager = require('../../../../src/carrier/lifecycle_manager.js');
const feeMethods = require('../../../../src/XChainSDK/fees_and_services.js');
const coins = require('../../../../src/coins');
const { FAKE_WIF, makeSdk } = require('./helpers/lifecycle_manager.js');

const ACTION = {
    action: 'EXECUTE',
    params: { contractActionIndex: 6441, method: 'spin', params: ['10000000'] },
};
const ACTION_STRING = 'EXECUTE|0|6441|spin|10000000';
const FEE_DESTINATION = coins.getCoinConfig('LTC', 'mainnet').addresses.FEE_DESTINATION;
const FEE_OUTPUT = { address: FEE_DESTINATION, value: 123456 };
const GOOD_QUOTE = {
    supported: true, valid: true, requiredFeeSats: 123456,
    requiredFeeSatsExact: '123456', feeDestination: FEE_DESTINATION,
};

function sdkForQuote(quote, createTx) {
    const sdk = makeSdk({
        explorer: { coin: 'LTC' },
        actions: {
            createAction: sinon.spy(() => ({
                actionString: ACTION_STRING, action: 'EXECUTE', version: 0,
            })),
        },
        nativeFeeRequired: feeMethods.nativeFeeRequired,
        nativeFeeOutputs: feeMethods.nativeFeeOutputs,
        quoteNativeFee: sinon.spy(async () => quote),
    }, { createTx });
    return sdk;
}

async function stoppedSubmit(sdk, encoderOpts = {}, submitOpts = {}) {
    await assert.rejects(
        new LifecycleManager(sdk).submitAction(ACTION,
            { pubkey: 'sender', change: 'source-address', ...encoderOpts },
            { wif: FAKE_WIF, waitForIndexer: false, ...submitOpts }),
        /stop after createTx/);
}

describe('LifecycleManager submitAction(): native-coin fee output', function () {
    afterEach(() => sinon.restore());

    it('refuses a native-fee quote above the SDK default ceiling before encoding', async function () {
        const createTx = sinon.spy(async () => { throw new Error('encoder must not run'); });
        const quote = { ...GOOD_QUOTE, requiredFeeSatsExact: '500000000' };
        const sdk = sdkForQuote(quote, createTx);
        await assert.rejects(
            new LifecycleManager(sdk).submitAction(ACTION,
                { pubkey: 'sender', change: 'source-address' },
                { wif: FAKE_WIF, waitForIndexer: false }),
            error => error && error.code === 'NATIVE_FEE_OVER_CAP');
        assert.strictEqual(createTx.callCount, 0);
    });

    it('passes an EXECUTE quote above the base fee through unchanged', async function () {
        let request;
        const sdk = sdkForQuote(GOOD_QUOTE, async (params) => {
            request = params;
            throw new Error('stop after createTx');
        });

        await stoppedSubmit(sdk);

        assert.deepStrictEqual(request.customOutputs, [FEE_OUTPUT]);
        assert.strictEqual(sdk.quoteNativeFee.firstCall.args[0], ACTION_STRING);
        assert.strictEqual(sdk.quoteNativeFee.firstCall.args[1].source, 'source-address');
    });

    it('allows a deliberate maxNativeFeeSats override at or above the quote', async function () {
        let request;
        const quote = { ...GOOD_QUOTE, requiredFeeSatsExact: '500000000' };
        const sdk = sdkForQuote(quote, async (params) => {
            request = params;
            throw new Error('stop after createTx');
        });

        await stoppedSubmit(sdk, {}, { maxNativeFeeSats: '500000000' });
        assert.strictEqual(request.customOutputs[0].value, 500000000);
    });

    it('refuses malformed caps and gives submit options precedence', async function () {
        for (const maxNativeFeeSats of ['abc', -1, 1.5]) {
            const sdk = sdkForQuote(GOOD_QUOTE, sinon.spy());
            await assert.rejects(
                new LifecycleManager(sdk).submitAction(ACTION,
                    { pubkey: 'sender', change: 'source-address' },
                    { wif: FAKE_WIF, waitForIndexer: false, maxNativeFeeSats }),
                error => error && error.code === 'NATIVE_FEE_CAP_INVALID');
        }
        const sdk = sdkForQuote(GOOD_QUOTE, sinon.spy());
        await assert.rejects(
            new LifecycleManager(sdk).submitAction(ACTION,
                { pubkey: 'sender', change: 'source-address', maxNativeFeeSats: '200000' },
                { wif: FAKE_WIF, waitForIndexer: false, maxNativeFeeSats: '100000' }),
            error => error && error.code === 'NATIVE_FEE_OVER_CAP');
    });
});

describe('LifecycleManager submitAction(): native-coin fee output', function () {
    afterEach(() => sinon.restore());

    it('refuses an EXECUTE quote with no authoritative amount before encoding', async function () {
        const createTx = sinon.spy(async () => { throw new Error('encoder must not run'); });
        const sdk = sdkForQuote({ supported: true, valid: true, feeDestination: FEE_DESTINATION }, createTx);
        const broadcast = sinon.spy(sdk.requireEncoder(), 'broadcastTx');

        await assert.rejects(
            new LifecycleManager(sdk).submitAction(ACTION,
                { pubkey: 'sender', change: 'source-address' },
                { wif: FAKE_WIF, waitForIndexer: false }),
            error => error && error.code === 'NATIVE_FEE_INVALID');

        assert.strictEqual(createTx.callCount, 0);
        assert.strictEqual(broadcast.callCount, 0);
    });

    it('refuses an EXECUTE when its authoritative quote request fails', async function () {
        const createTx = sinon.spy(async () => { throw new Error('encoder must not run'); });
        const sdk = sdkForQuote(GOOD_QUOTE, createTx);
        sdk.quoteNativeFee = sinon.spy(async () => { throw new Error('fee quote unavailable'); });
        const broadcast = sinon.spy(sdk.requireEncoder(), 'broadcastTx');

        await assert.rejects(
            new LifecycleManager(sdk).submitAction(ACTION,
                { pubkey: 'sender', change: 'source-address' },
                { wif: FAKE_WIF, waitForIndexer: false }),
            /fee quote unavailable/);

        assert.strictEqual(createTx.callCount, 0);
        assert.strictEqual(broadcast.callCount, 0);
    });
});

describe('LifecycleManager submitAction(): native-coin fee output', function () {
    afterEach(() => sinon.restore());

    it('does not duplicate an output supplied by the documented workaround', async function () {
        let request;
        const sdk = sdkForQuote(GOOD_QUOTE, async (params) => {
            request = params;
            throw new Error('stop after createTx');
        });

        await stoppedSubmit(sdk, { customOutputs: [FEE_OUTPUT] });

        assert.deepStrictEqual(request.customOutputs, [FEE_OUTPUT]);
    });

    it('removes a stale fee output when the fresh exact quote requires zero', async function () {
        let request;
        const quote = { ...GOOD_QUOTE, requiredFeeSats: 0, requiredFeeSatsExact: '0' };
        const sdk = sdkForQuote(quote, async (params) => {
            request = params;
            throw new Error('stop after createTx');
        });
        const other = { address: 'other', value: 7 };

        await stoppedSubmit(sdk, { customOutputs: [FEE_OUTPUT, other] });

        assert.deepStrictEqual(request.customOutputs, [other]);
    });

    it('honours a workflow-level native-fee opt-out', async function () {
        let request;
        const sdk = sdkForQuote(GOOD_QUOTE, async (params) => {
            request = params;
            throw new Error('stop after createTx');
        });

        await stoppedSubmit(sdk, {}, { payFeeInNativeCoin: false });

        assert.strictEqual(request.customOutputs, undefined);
        assert.strictEqual(sdk.quoteNativeFee.callCount, 0);
    });

    it('refuses a hostile fee destination before the encoder or broadcaster runs', async function () {
        const createTx = sinon.spy(async () => { throw new Error('encoder must not run'); });
        const hostile = { ...GOOD_QUOTE, feeDestination: 'LhVQUXo7FkwSxpZdh7mPTtLUBKcQyHM5tk' };
        const sdk = sdkForQuote(hostile, createTx);
        const broadcast = sinon.spy(sdk.requireEncoder(), 'broadcastTx');

        await assert.rejects(
            new LifecycleManager(sdk).submitAction(ACTION,
                { pubkey: 'sender', change: 'source-address' },
                { wif: FAKE_WIF, waitForIndexer: false }),
            error => error && error.code === 'NATIVE_FEE_DESTINATION_MISMATCH');

        assert.strictEqual(createTx.callCount, 0);
        assert.strictEqual(broadcast.callCount, 0);
    });
});
