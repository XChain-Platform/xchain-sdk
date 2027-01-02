'use strict';
const assert = require('assert');
const sinon = require('sinon');
const { buildSdk, submit, WIRE } = require('./helpers/build_sdk.js');
const { readFeeSchedule } = require('../../../../src/preflight/fee_payment.js');
const { pushFeeDisclosure } = require('../../../../src/preflight/fee_disclosure.js');
const LifecycleManager = require('../../../../src/carrier/lifecycle_manager.js');
const { SDKEncoderError } = require('../../../../src/utils/errors.js');
const { preflightBuiltAction } = require('../../../../src/carrier/fee_preflight.js');
const { activationThreshold } = require('../../../../src/preflight/activation.js');
const XChainSDK = require('../../../../src/XChainSDK/index.js');
const coins = require('../../../../src/coins');

function notice(report) {
    return report.findings.find(finding => finding.code === 'PROTOCOL_FEE_DISCLOSURE').message;
}

describe('one build fee budget', function () {
    it('quotes once when both fee selection and preflight see unknown pricing', async function () {
        const { sdk } = buildSdk();
        let calls = 0;
        sdk.quoteNativeFee = async () => { calls++; throw new Error('unavailable'); };
        await assert.rejects(submit(sdk, WIRE, {}, { payFeeInNativeCoin: false }), /encoder reached/);
        assert.strictEqual(calls, 1);
    });
    it('shares one deadline across a slow schedule, quote and preflight', async function () {
        const clock = sinon.useFakeTimers({ now: Date.now() });
        try {
            const { sdk, address } = buildSdk();
            sdk.preflight = sdk.realPreflight;
            sdk.explorer.getFeeSchedule = () => new Promise(resolve => setTimeout(() =>
                resolve({ xchainFeeAccepted: false, feeDestination: address }), 1000));
            let calls = 0, request, report;
            sdk.quoteNativeFee = (wire, opts) => { calls++; request = opts; return new Promise(() => {}); };
            const preflight = sdk.preflight;
            sdk.preflight = async (...args) => report = await preflight(...args);
            let settled = false;
            const result = submit(sdk, WIRE, {}, { payFeeInNativeCoin: false })
                .catch(error => error).then(answer => { settled = true; return answer; });
            await clock.tickAsync(2900);
            assert.strictEqual(settled, true);
            assert.match((await result).message, /encoder reached/);
            assert.strictEqual(calls, 1);
            assert.strictEqual(request.noRetry, true);
            assert.strictEqual(request.timeoutMs, 1900);
            assert.strictEqual(request.signal.aborted, true);
            assert.match(notice(report), /closed/);
            assert(!notice(report).includes('paid'));
        } finally { clock.restore(); }
    });
    it('aborts a pending quote when its caller cancels', async function () {
        const { sdk } = buildSdk();
        const controller = new AbortController();
        let request;
        sdk.quoteNativeFee = (wire, opts) => { request = opts; controller.abort(); return new Promise(() => {}); };
        await assert.rejects(submit(sdk, WIRE, {}, { payFeeInNativeCoin: false, signal: controller.signal }),
            error => error.name === 'AbortError');
        assert.strictEqual(request.signal.aborted, true);
        assert.strictEqual(sdk.request, undefined);
    });
    it('sends no schedule or quote for an explicitly free SEND', async function () {
        const { sdk, address } = buildSdk();
        let requests = 0;
        sdk.explorer.getFeeSchedule = async () => { requests++; return {}; };
        sdk.quoteNativeFee = async () => { requests++; return {}; };
        await assert.rejects(submit(sdk, 'SEND|0|XCHAIN|1|' + address, {},
            { payFeeInNativeCoin: false }), /encoder reached/);
        assert.strictEqual(requests, 0);
    });
});

describe('one build fee budget: quote handling', function () {
    it('keeps boundary gas protection while sharing the exact quote', async function () {
        const sdk = new XChainSDK({ network: 'litecoin-testnet', compactTickers: false, retry: false,
            encoderUrl: 'http://localhost:9', explorerUrl: 'http://localhost:9' });
        const address = coins.getCoinConfig('LTC', 'testnet').addresses.FEE_DESTINATION;
        sdk.ensureReady = async () => {};
        sdk.explorer.getFeeSchedule = async () => ({});
        const activation = activationThreshold('EXECUTE_NATIVE_METERED_GAS', sdk);
        sdk.explorer.getStatus = async () => ({ chain_tip: { LTC: activation - 1 } });
        let quotes = 0;
        sdk.exactQuoteExplorer = { getFeeQuoteExact: async () => {
            quotes++;
            return { supported: true, valid: true, requiredFeeSatsExact: '500',
                blockIndex: activation - 1, gasCost: 100, toleranceMin: '0.95' };
        } };
        sdk.explorer.simulateContractCall = async () => ({ gasUsed: 1000 });
        await assert.rejects(preflightBuiltAction(sdk, 'EXECUTE|0|9|call|x', {
            customOutputs: [{ address, value: 600 }],
        }), error => error.code === 'PREFLIGHT_FAIL' && error.report.quote.boundarySafe === true &&
            error.report.findings.some(finding => finding.code === 'EXECUTE_NATIVE_GAS_UNSAFE'));
        assert.strictEqual(quotes, 1);
    });
    it('does not retry a busy fee-due quote in the HTTP client', async function () {
        const { sdk, address } = buildSdk();
        delete sdk.quoteNativeFee;
        sdk.explorer.retry = { maxRetries: 5, baseDelay: 1 };
        let calls = 0, request;
        sdk.explorer.client.get = async (url, opts) => {
            calls++; request = opts;
            return { data: { supported: true, valid: false, busy: true, retryable: true }, headers: {} };
        };
        const quote = await sdk.quoteNativeFee(WIRE, { source: address, feeCheckOnly: true,
            noRetry: true, timeoutMs: 100, signal: new AbortController().signal });
        assert.strictEqual(quote.busy, true);
        assert.strictEqual(calls, 1);
        assert.strictEqual(request.timeout, 100);
        assert(request.signal instanceof AbortSignal);
    });
});

describe('short schedule cache', function () {
    it('coalesces ten parallel builds and expires after five seconds', async function () {
        const clock = sinon.useFakeTimers({ now: Date.now() });
        try {
            const { sdk } = buildSdk('BTC');
            let calls = 0;
            sdk.explorer.getFeeSchedule = async () => { calls++; return {}; };
            await Promise.all(Array.from({ length: 10 }, () => sdk.createAction({ action: 'ISSUE',
                params: { TICK: 'FRESH' }, encoder: { pubkey: 'sender', preflight: false } }).catch(error => {
                assert.match(error.message, /encoder reached/);
            })));
            assert.strictEqual(calls, 1);
            await readFeeSchedule(sdk);
            assert.strictEqual(calls, 1);
            await clock.tickAsync(5001);
            await readFeeSchedule(sdk);
            assert.strictEqual(calls, 2);
        } finally { clock.restore(); }
    });
    it('keeps another chain or explorer route out of the previous answer', async function () {
        const { sdk } = buildSdk();
        let calls = 0;
        sdk.explorer.getFeeSchedule = async () => ({ xchainFeeAccepted: ++calls === 1 });
        assert.strictEqual((await readFeeSchedule(sdk)).xchainFeeAccepted, true);
        sdk.explorer.coin = 'DOGE';
        assert.strictEqual((await readFeeSchedule(sdk)).xchainFeeAccepted, false);
        sdk.explorer.baseUrl = 'http://localhost:8';
        await readFeeSchedule(sdk);
        assert.strictEqual(calls, 3);
    });
});

describe('closed and mismatched fee disclosures', function () {
    it('uses the closed schedule for every unavailable quote shape', async function () {
        for (const quote of [null, {}, { supported: false }, { supported: true, valid: false }]) {
            const { sdk } = buildSdk();
            sdk.preflight = sdk.realPreflight;
            sdk.quoteNativeFee = async () => quote;
            let report;
            const preflight = sdk.preflight;
            sdk.preflight = async (...args) => report = await preflight(...args);
            await assert.rejects(submit(sdk, WIRE, {}, { payFeeInNativeCoin: false }), /encoder reached/);
            assert.match(notice(report), /closed/);
            assert(!notice(report).includes('paid'));
        }
    });
    it('names the built and required amounts and their mismatch', function () {
        const { sdk, address } = buildSdk();
        const findings = [];
        pushFeeDisclosure(findings, { requiredFeeNative: '0.00050000' }, sdk, 'native', {
            feeOutputs: [{ address, value: '0.00000600' }],
        });
        assert.match(findings[0].message, /built fee output is 0\.00000600 LTC/);
        assert.match(findings[0].message, /server requires 0\.00050000 LTC/);
        assert.match(findings[0].message, /amounts differ/);
    });
    it('names a zero fee instead of closed payment when the quote proves it free', function () {
        const { sdk } = buildSdk();
        const findings = [];
        pushFeeDisclosure(findings, { requiredFeeSatsExact: '0' }, sdk, 'xchain', {
            feeOutputs: [], feeSchedule: { xchainFeeAccepted: false },
        });
        assert.match(findings[0].message, /no fee/);
        assert(!findings[0].message.includes('paid'));
    });
    it('does not describe an unknown amount without an output as paid', function () {
        const { sdk } = buildSdk('BTC');
        const findings = [];
        pushFeeDisclosure(findings, {}, sdk, 'xchain', { feeOutputs: [] });
        assert(!findings[0].message.includes('paid'));
        assert.match(findings[0].message, /not known/);
    });
});

describe('compatibility at local boundaries', function () {
    for (const mode of ['off', 'warn']) {
        it('keeps the local halt gate with SDK-wide ' + mode, function () {
            const { sdk } = buildSdk('BTC');
            sdk.options.preflight = mode;
            sdk._preflightMode = mode === 'off' ? false : 'report';
            assert.throws(() => LifecycleManager.assertNoHaltClassFields(sdk, 'STAKE|1|100|'),
                error => error.code === 'PREFLIGHT_FAIL');
        });
    }
    for (const wire of [WIRE, 'SEND|0|XCHAIN|1|destination']) {
        it('preserves the encoder error for malformed outputs on ' + wire.split('|')[0], async function () {
            const { sdk, address } = buildSdk();
            const action = wire.replace('destination', address);
            const boundaryError = new SDKEncoderError('ENCODER_INVALID_OUTPUT', 'Invalid custom output');
            sdk.encoder.createTx = async () => { throw boundaryError; };
            await assert.rejects(submit(sdk, action, { customOutputs: [{ value: 1.5 }] },
                { payFeeInNativeCoin: false }), error => error === boundaryError);
        });
    }
    it('keeps null for a direct skipped preflight call', async function () {
        const { sdk } = buildSdk('BTC');
        assert.strictEqual(await sdk.realPreflight('ISSUE|0|FRESH', { preflight: false }), null);
        assert.strictEqual(await sdk.realPreflight('ISSUE|0|FRESH', { preflight: 'off' }), null);
    });
});
