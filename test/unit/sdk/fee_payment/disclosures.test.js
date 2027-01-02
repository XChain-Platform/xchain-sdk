'use strict';
const assert = require('assert');
const { mockSdk } = require('../../preflight/helpers/mock.js');
const { buildSdk, WIRE } = require('./helpers/build_sdk.js');
const { preflightBuiltAction } = require('../../../../src/carrier/fee_preflight.js');
const { pushFeeDisclosure } = require('../../../../src/preflight/fee_disclosure.js');
const ExplorerClient = require('../../../../src/clients/explorer.js');

function disclosure(sdk, quote, mode, opts) {
    const findings = [];
    pushFeeDisclosure(findings, quote, sdk, mode, opts);
    return findings[0].message;
}

describe('built protocol fee disclosures', function () {
    for (const coin of ['BTC', 'LTC', 'DOGE']) {
        it('names the first built amount on ' + coin + ' with a new or old server', function () {
            const { sdk, address } = buildSdk(coin);
            for (const quote of [{ xchainFee: '2', feeMode: 'native' }, {}]) {
                const message = disclosure(sdk, quote, 'native', { feeOutputs: [
                    { address, value: '0.00123456' }, { address, value: '1.00000000' }] });
                assert(message.includes('0.00123456 ' + coin));
                assert(message.includes('The built fee output is 0.00123456 ' + coin));
                assert(message.includes('the required protocol fee amount is not known'));
                assert(!message.includes('quoted'));
                assert(message.includes('does not add later outputs'));
            }
        });
        it('does not claim old-server XCHAIN acceptance on ' + coin, function () {
            const { sdk } = buildSdk(coin);
            const message = disclosure(sdk, {}, 'xchain', { feeOutputs: [] });
            assert(!message.includes('paid in XCHAIN'));
            assert(message.includes('not known'));
        });
    }
    it('names a zero protocol fee and a zero built output as no fee', function () {
        const { sdk, address } = buildSdk();
        assert(disclosure(sdk, { feeMode: 'native', xchainFee: '0.00000000' }).includes('no fee'));
        assert(disclosure(sdk, {}, 'native', { feeOutputs: [{ address, value: '0.00000000' }] }).includes('no fee'));
    });
    it('gives a raw paid ISSUE build a payment notice', async function () {
        const { sdk, address } = buildSdk();
        sdk.explorer.getFeeSchedule = async () => ({});
        const { preflight } = mockSdk({ network: 'litecoin-mainnet', explorerSpec: {
            getPreflight: { denied: true, valid: null } } });
        sdk.preflight = preflight;
        let report;
        const run = sdk.preflight;
        sdk.preflight = async (...args) => { report = await run(...args); return report; };
        await assert.rejects(sdk.createAction({ action: 'ISSUE', params: { TICK: 'NEWTICK' },
            encoder: { pubkey: address } }), /encoder reached/);
        assert(report.findings.some(f => f.code === 'PROTOCOL_FEE_DISCLOSURE'));
    });
    it('omits null outputs on GET and POST', async function () {
        const client = Object.create(ExplorerClient.prototype);
        client.get = async path => { assert(!path.includes('feeOutputs')); };
        client.post = async (path, body) => { assert(!Object.hasOwn(body, 'feeOutputs')); };
        await client.getPreflight({ action: 'SEND', feeOutputs: null });
        await client.getPreflight({ action: 'BATCH', params: 'x'.repeat(18000), feeOutputs: null });
    });
});

describe('unpriced zero fee outputs', function () {
    it('distinguishes a built zero from a known required fee', function () {
        const { sdk, address } = buildSdk();
        const message = disclosure(sdk, {}, 'native', {
            feeOutputs: [{ address, value: '0.00000000' }],
        });
        assert(message.includes('The built fee output is 0.00000000 LTC'));
        assert(message.includes('the required protocol fee amount is not known'));
        assert(message.includes('pays no fee'));
        assert(!message.includes('quoted'));
    });
});

describe('documented build preflight modes', function () {
    for (const mode of ['off', 'warn', 'block']) {
        it('honors ' + mode + ' on a network refusal', async function () {
            const { sdk, address } = buildSdk();
            const engine = mockSdk({ network: 'litecoin-mainnet', explorerSpec: {
                getPreflight: { supported: true, valid: false, status: 'invalid: TICK (unknown)' } } });
            sdk.preflight = engine.preflight;
            const result = preflightBuiltAction(sdk, WIRE, { customOutputs: [{ address, value: 50000 }] },
                { preflight: mode });
            if (mode === 'block') await assert.rejects(result, error => error.code === 'PREFLIGHT_FAIL');
            else {
                const report = await result;
                assert.strictEqual(report && report.verdict, mode === 'off' ? null : 'fail');
            }
        });
    }
});
