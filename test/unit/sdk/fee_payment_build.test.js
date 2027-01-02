'use strict';

const assert = require('assert');
const sinon = require('sinon');
const XChainSDK = require('../../../src/XChainSDK/index.js');
const LifecycleManager = require('../../../src/carrier/lifecycle_manager.js');
const fees = require('../../../src/XChainSDK/fees_and_services.js');
const coins = require('../../../src/coins');
const { builtFeeOutputs } = require('../../../src/carrier/fee_preflight.js');
const { makeSdk, FAKE_WIF } = require('../carrier/lifecycle_manager.test/helpers/lifecycle_manager.js');

const WIRE = 'DEPLOY|0|Zm9v|100000';
const ACTION = { action: 'DEPLOY', params: {} };
const ENCODER = { pubkey: 'sender', change: 'payer' };
const STOP = new Error('stop before signing');

function sdkForBuild() {
    const sdk = new XChainSDK({ network: 'litecoin-regtest', retry: false, compactTickers: false,
        encoderUrl: 'http://localhost:3000' });
    sinon.stub(sdk.actions, 'createAction').returns({ action: 'DEPLOY', version: 0, actionString: WIRE });
    sinon.stub(sdk.tickResolver, 'resolveActionParams').callsFake(async (action, params) => params);
    sinon.stub(sdk.addressResolver, 'resolveActionParams').callsFake(async (action, params) => params);
    sinon.stub(sdk, 'getFeeSchedule').resolves({ xchainFeeAccepted: true });
    sinon.stub(sdk, 'quoteNativeFee').resolves({ supported: true, valid: null, requiredFeeSatsExact: '1000' });
    sinon.stub(sdk, 'preflight').resolves({ verdict: 'warn' });
    sinon.stub(sdk.encoder, 'createTx').rejects(STOP);
    sinon.stub(sdk.encoder, 'estimateFee').rejects(STOP);
    return sdk;
}

describe('built protocol fee payment', function () {
    afterEach(() => sinon.restore());

    for (const path of ['createAction', 'encodeTx', 'estimateFees']) {
        it(path + ' derives XCHAIN from its absent fee output before encoding', async function () {
            const sdk = sdkForBuild();
            const enc = { ...ENCODER, payFeeInNativeCoin: false };
            const promise = path === 'createAction' ? sdk.createAction({ ...ACTION, encoder: enc })
                : path === 'encodeTx' ? sdk.encodeTx({ ...enc, data: WIRE }) : sdk.estimateFees(ACTION, enc);
            await assert.rejects(promise, /stop before signing/);
            assert.strictEqual(sdk.preflight.callCount, 1);
            assert.strictEqual(sdk.preflight.firstCall.args[0], WIRE);
            assert.strictEqual(sdk.preflight.firstCall.args[1].feeMode, 'xchain');
            assert.deepStrictEqual(sdk.preflight.firstCall.args[1].feeOutputs, []);
        });

        it(path + ' refuses a closed schedule before encoding', async function () {
            const sdk = sdkForBuild();
            sdk.getFeeSchedule.resolves({ xchainFeeAccepted: false });
            const enc = { ...ENCODER, payFeeInNativeCoin: false };
            const promise = path === 'createAction' ? sdk.createAction({ ...ACTION, encoder: enc })
                : path === 'encodeTx' ? sdk.encodeTx({ ...enc, data: WIRE }) : sdk.estimateFees(ACTION, enc);
            await assert.rejects(promise, error => error.code === 'XCHAIN_FEE_NOT_ACCEPTED');
            assert.strictEqual(sdk.encoder.createTx.callCount, 0);
            assert.strictEqual(sdk.encoder.estimateFee.callCount, 0);
        });
    }
});

describe('built protocol fee payment: submitAction and batch', function () {
    afterEach(() => sinon.restore());

    it('submitAction checks the merged native output before a signer or encoder runs', async function () {
        const destination = coins.getCoinConfig('LTC', 'mainnet').addresses.FEE_DESTINATION;
        const seen = [];
        const sdk = makeSdk({ explorer: { coin: 'LTC' },
            actions: { createAction: () => ({ action: 'DEPLOY', version: 0, actionString: WIRE }) },
            nativeFeeOutputs: async () => [{ address: destination, value: 123456 }],
            preflight: async (wire, opts) => { seen.push({ wire, opts }); return { verdict: 'warn' }; },
        }, { createTx: async () => { throw STOP; } });
        const signer = sinon.spy();
        await assert.rejects(new LifecycleManager(sdk).submitAction(ACTION, ENCODER,
            { wif: FAKE_WIF, signer, waitForIndexer: false }), /stop before signing/);
        assert.strictEqual(signer.callCount, 0);
        assert.strictEqual(seen.length, 1);
        assert.strictEqual(seen[0].opts.feeMode, 'native');
        assert.deepStrictEqual(seen[0].opts.feeOutputs, [{ address: destination, value: '0.00123456' }]);
    });

    it('submitAction refuses closed XCHAIN payment before encoding or signing', async function () {
        const encoder = sinon.spy(async () => { throw STOP; });
        const signer = sinon.spy();
        const sdk = makeSdk({ explorer: { coin: 'LTC' },
            actions: { createAction: () => ({ action: 'DEPLOY', version: 0, actionString: WIRE }) },
            nativeFeeRequired: fees.nativeFeeRequired, nativeFeeOutputs: fees.nativeFeeOutputs,
            getFeeSchedule: async () => ({ xchainFeeAccepted: false }),
            quoteNativeFee: async () => ({ supported: true, valid: null, requiredFeeSatsExact: '1000' }),
        }, { createTx: encoder });
        await assert.rejects(new LifecycleManager(sdk).submitAction(ACTION, ENCODER,
            { wif: FAKE_WIF, signer, waitForIndexer: false, payFeeInNativeCoin: false }),
        error => error.code === 'XCHAIN_FEE_NOT_ACCEPTED');
        assert.strictEqual(encoder.callCount, 0);
        assert.strictEqual(signer.callCount, 0);
    });

    it('batch build asks about its contract command and actual payment', async function () {
        const sdk = sdkForBuild();
        sdk.actions.createAction.callsFake(data => ({ action: data.action, version: 0,
            actionString: data.action === 'BATCH' ? 'BATCH|0|' + WIRE : WIRE }));
        await assert.rejects(sdk.batch().add('DEPLOY', {}).build({ ...ENCODER,
            targetHeight: 0, payFeeInNativeCoin: false }), /stop before signing/);
        assert.strictEqual(sdk.preflight.callCount, 1);
        assert.strictEqual(sdk.preflight.firstCall.args[0], 'BATCH|0|' + WIRE);
        assert.strictEqual(sdk.preflight.firstCall.args[1].feeMode, 'xchain');
        assert.deepStrictEqual(sdk.preflight.firstCall.args[1].feeOutputs, []);
    });
});

describe('built protocol fee payment: outputs and chain defaults', function () {
    afterEach(() => sinon.restore());

    it('limits output disclosure without losing a fee output past the first hundred', function () {
        const destination = coins.getCoinConfig('DOGE', 'mainnet').addresses.FEE_DESTINATION;
        const sdk = { explorer: { coin: 'DOGE' } };
        const customOutputs = Array.from({ length: 101 }, () => ({ address: 'other', value: 1 }));
        customOutputs.push({ address: destination, value: '9007199254740993' });
        assert.deepStrictEqual(builtFeeOutputs(sdk, { customOutputs }),
            [{ address: destination, value: '90071992.54740993' }]);
    });

    it('uses the schedule destination for regtest overrides, including an old explorer', async function () {
        const sdk = sdkForBuild();
        sdk.getFeeSchedule.resolves({ xchainFeeAccepted: false, feeDestination: 'regtest-fee' });
        const customOutputs = [{ address: 'regtest-fee', value: 1000 }];
        await assert.rejects(sdk.createAction({ ...ACTION, encoder: { ...ENCODER, customOutputs } }),
            /stop before signing/);
        assert.strictEqual(sdk.preflight.firstCall.args[1].feeMode, 'native');
        assert.strictEqual(sdk.preflight.firstCall.args[1].feeDestination, 'regtest-fee');
    });

    for (const coin of ['BTC', 'LTC', 'DOGE']) {
        it(coin + ' retains its default and explicit choices on an old server', async function () {
            const destination = coins.getCoinConfig(coin, 'mainnet').addresses.FEE_DESTINATION;
            let quoted = 0;
            const sdk = { explorer: { coin }, nativeFeeRequired: fees.nativeFeeRequired,
                getFeeSchedule: async () => ({}),
                quoteNativeFee: async () => { quoted++; return { supported: true, valid: null,
                    requiredFeeSatsExact: '1000', feeDestination: destination }; } };
            const outputs = await fees.nativeFeeOutputs.call(sdk, WIRE);
            assert.deepStrictEqual(outputs, coin === 'BTC' ? [] : [{ address: destination, value: 1000 }]);
            assert.deepStrictEqual(await fees.nativeFeeOutputs.call(sdk, WIRE, { payFeeInNativeCoin: false }), []);
            assert.strictEqual(quoted, coin === 'BTC' ? 0 : 1);
            assert.deepStrictEqual(await fees.nativeFeeOutputs.call(sdk, WIRE, { payFeeInNativeCoin: true }),
                [{ address: destination, value: 1000 }]);
        });
    }
});
