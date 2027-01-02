'use strict';
const assert = require('assert');
const { buildSdk, submit, WIRE } = require('./helpers/build_sdk.js');
const { builtFeeOutputs } = require('../../../../src/carrier/fee_preflight.js');
const { preflightBuiltAction } = require('../../../../src/carrier/fee_preflight.js');

describe('caller fee outputs at submission', function () {
    for (const field of ['customOutputs', 'feeQuote']) {
        it('honors ' + field + ' with explicit native opt-out', async function () {
            const { sdk, address } = buildSdk();
            const encoder = field === 'customOutputs' ? { customOutputs: [{ address, value: 50000 }] }
                : { feeQuote: { address, amount: 50000 } };
            await assert.rejects(submit(sdk, WIRE, encoder, { payFeeInNativeCoin: false }), /encoder reached/);
            assert.strictEqual(sdk.seen.opts.feeMode, 'native');
            assert.deepStrictEqual(sdk.seen.opts.feeOutputs, [{ address, value: '0.00050000' }]);
            assert.deepStrictEqual(sdk.request[field], encoder[field]);
        });
    }
    it('keeps the first of more than one hundred fee payments', function () {
        const { sdk, address } = buildSdk();
        const customOutputs = Array.from({ length: 101 }, (_, i) => ({ address, value: i + 1 }));
        assert.deepStrictEqual(builtFeeOutputs(sdk, { customOutputs }), [{ address, value: '0.00000001' }]);
        assert.strictEqual(customOutputs.length, 101);
    });
});

describe('built EXECUTE exact gas check', function () {
    it('keeps an own-output BATCH unjudged when no exact service was configured', async function () {
        const { sdk, address } = buildSdk();
        sdk.preflight = sdk.realPreflight;
        const report = await preflightBuiltAction(sdk, 'BATCH|0|EXECUTE|0|9|call|x', {
            customOutputs: [{ address, value: 50000 }] });
        assert.notStrictEqual(report.verdict, 'fail');
        assert(report.unverified.some(f => f.check === 'EXECUTE_NATIVE_GAS_UNSAFE'));
    });
    it('rejects an output proven too small by the configured exact quote', async function () {
        const { sdk, address } = buildSdk();
        sdk.exactQuoteExplorer = {};
        sdk.preflight = sdk.realPreflight;
        sdk.fetchFeeQuote = async () => ({ supported: false, denied: true, valid: null });
        sdk.quoteNativeFee = async (wire, opts) => {
            assert.strictEqual(opts.feeOutputSats, '100');
            return { supported: true, valid: false, requiredFeeSatsExact: '500', error: 'native fee output too small' };
        };
        await assert.rejects(preflightBuiltAction(sdk, 'EXECUTE|0|9|call|x', {
            customOutputs: [{ address, value: 100 }] }), error => error.code === 'PREFLIGHT_FAIL'
                && error.report.findings.some(f => f.code === 'EXECUTE_NATIVE_GAS_UNSAFE'));
    });
});

describe('free and unknown actions on a closed XCHAIN schedule', function () {
    for (const coin of ['BTC', 'LTC', 'DOGE']) {
        it('allows a free SEND on ' + coin, async function () {
            const { sdk, address } = buildSdk(coin);
            sdk.quoteNativeFee = async () => { throw new Error('free actions need no quote'); };
            await assert.rejects(submit(sdk, 'SEND|0|XCHAIN|1|' + address, {},
                { payFeeInNativeCoin: false }), /encoder reached/);
        });
        it('allows a zero-priced paid-class action on ' + coin, async function () {
            const { sdk } = buildSdk(coin, '0');
            await assert.rejects(submit(sdk, WIRE, {}, { payFeeInNativeCoin: false }), /encoder reached/);
        });
    }
    it('preserves unknown pricing rather than inventing a due fee', async function () {
        const { sdk } = buildSdk();
        sdk.quoteNativeFee = async () => { throw new Error('offline'); };
        await assert.rejects(submit(sdk, WIRE, {}, { payFeeInNativeCoin: false }), /encoder reached/);
    });
    it('refuses a proven positive fee before encoding', async function () {
        const { sdk } = buildSdk();
        await assert.rejects(submit(sdk, WIRE, {}, { payFeeInNativeCoin: false }),
            error => error.code === 'XCHAIN_FEE_NOT_ACCEPTED');
        assert.strictEqual(sdk.request, undefined);
    });
});
