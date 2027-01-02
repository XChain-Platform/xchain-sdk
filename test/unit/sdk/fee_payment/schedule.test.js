'use strict';
const assert = require('assert');
const sinon = require('sinon');
const { readFeeSchedule } = require('../../../../src/preflight/fee_payment.js');
const { buildSdk, submit, WIRE } = require('./helpers/build_sdk.js');
const ExplorerClient = require('../../../../src/clients/explorer.js');

describe('bounded fee schedule read', function () {
    it('returns unknown after three seconds and makes one attempt', async function () {
        const clock = sinon.useFakeTimers({ now: Date.now() });
        try {
            let calls = 0, request;
            const sdk = { getFeeSchedule: opts => { calls++; request = opts; return new Promise(() => {}); } };
            let settled = false, answer;
            const result = readFeeSchedule(sdk).then(value => { settled = true; answer = value; });
            await clock.tickAsync(3000);
            assert.strictEqual(settled, true);
            await result;
            assert.strictEqual(answer, null);
            assert.strictEqual(calls, 1);
            assert.strictEqual(request.noRetry, true);
            assert.strictEqual(request.signal.aborted, true);
        } finally { clock.restore(); }
    });
    it('passes the timeout and no-retry choice to the actual HTTP transport', async function () {
        const { sdk } = buildSdk();
        sdk.explorer.getFeeSchedule = opts => ExplorerClient.prototype.getFeeSchedule.call(sdk.explorer, opts);
        sdk.explorer.retry = { maxRetries: 1, baseDelay: 1 };
        let calls = 0, request;
        sdk.explorer.client.get = async (url, opts) => {
            calls++;
            request = opts;
            throw Object.assign(new Error('timeout'), { code: 'ECONNABORTED' });
        };
        assert.strictEqual(await readFeeSchedule(sdk), null);
        assert.strictEqual(calls, 1);
        assert.strictEqual(request.timeout, 3000);
        assert(request.signal instanceof AbortSignal);
    });
    it('does not repeat a timed-out schedule between submission stages', async function () {
        const clock = sinon.useFakeTimers({ now: Date.now() });
        try {
            const { sdk } = buildSdk();
            let calls = 0;
            sdk.explorer.getFeeSchedule = () => { calls++; return new Promise(() => {}); };
            let settled = false;
            const result = submit(sdk, WIRE, {}, { payFeeInNativeCoin: false })
                .catch(error => error).then(value => { settled = true; return value; });
            await clock.tickAsync(3000);
            assert.strictEqual(settled, true);
            assert.match((await result).message, /encoder reached/);
            assert.strictEqual(calls, 1);
        } finally { clock.restore(); }
    });
});
