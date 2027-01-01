'use strict';

const { parse } = require('../decoder/parse.js');
const { FEE_SCHEDULE, firstFeeOutput, feeModeForOutputs, readFeeSchedule, assertXchainFeeAccepted, hasContractAction, hasFeeAction } = require('../preflight/fee_payment.js');
const { nativeFeeQuoteSource } = require('./native_fee_source.js');
const { exactU64 } = require('./reconcile_encoded/script_matching.js');
const { FEE_BUILD, createFeeBuild, remainingMs, readWithinBudget } = require('../preflight/fee_build.js');

// Convert encoder satoshis to the server's exact decimal coin amounts.
function decimalCoins(value) {
    const sats = exactU64(value);
    if (sats === null) return null;
    return (sats / 100000000n).toString() + '.' + (sats % 100000000n).toString().padStart(8, '0');
}

function builtFeeOutputs(sdk, encoderOpts, feeDestination) {
    if (encoderOpts.customOutputs !== undefined &&
        (!Array.isArray(encoderOpts.customOutputs) || encoderOpts.customOutputs.some(output =>
            !output || exactU64(output.value) === null))) return null;
    if (encoderOpts.feeQuote && exactU64(encoderOpts.feeQuote.amount) === null) return null;
    const outputs = (Array.isArray(encoderOpts.customOutputs) ? encoderOpts.customOutputs : [])
        .filter(output => output && typeof output === 'object')
        .map(output => ({ address: output.address || null, value: decimalCoins(output.value) }));
    if (encoderOpts.feeQuote && encoderOpts.feeQuote.address)
        outputs.push({ address: encoderOpts.feeQuote.address, value: decimalCoins(encoderOpts.feeQuote.amount) });
    if (outputs.length <= 100) return outputs;
    // Preserve only the first payment when trimming to the API limit.
    const payment = firstFeeOutput(sdk, outputs, feeDestination);
    return payment ? [payment] : [];
}

// Ask about the exact action and payment the encoder will build.
async function preflightBuiltAction(sdk, actionString, encoderOpts, opts = {}) {
    const parsed = parse(actionString);
    const contract = hasContractAction(parsed);
    if (!hasFeeAction(parsed)) return null;
    if (builtFeeOutputs(sdk, encoderOpts) === null) return null;
    const build = encoderOpts[FEE_BUILD] || createFeeBuild(opts.signal || encoderOpts.signal);
    const schedule = encoderOpts[FEE_SCHEDULE] !== undefined
        ? encoderOpts[FEE_SCHEDULE] : await readFeeSchedule(sdk, build);
    const feeDestination = schedule && schedule.feeDestination;
    const feeOutputs = builtFeeOutputs(sdk, encoderOpts, feeDestination);
    const feeMode = feeModeForOutputs(sdk, feeOutputs, undefined, feeDestination);
    const source = nativeFeeQuoteSource(encoderOpts);
    await assertXchainFeeAccepted(sdk, feeMode, schedule, actionString, source, build);
    if (typeof sdk.preflight !== 'function') return null;
    const payment = firstFeeOutput(sdk, feeOutputs, feeDestination);
    const feeOutputSats = payment && sdk.exactQuoteExplorer
        ? BigInt(payment.value.replace('.', '')).toString() : undefined;
    const hasExecute = parsed.action === 'EXECUTE' ||
        (parsed.commands || []).some(command => command.action === 'EXECUTE');
    if (hasExecute && feeMode === 'native' && sdk.exactQuoteExplorer && build.quote === undefined)
        build.quote = readWithinBudget(build, request => sdk.quoteNativeFee(actionString, {
            ...request, source, feeMode, feeOutputSats, exact: true, inspectBatchGas: true,
        })).catch(error => {
            if (error.name === 'AbortError') throw error;
            return null;
        });
    const mode = opts.preflight === undefined && sdk.options ? sdk.options.preflight : opts.preflight;
    const noticeMode = sdk.explorer && typeof sdk.explorer.getPreflight === 'function' ? 'report' : 'local';
    const selectedMode = mode === undefined && !contract ? noticeMode : mode;
    const feeQuote = build.quote === undefined ? undefined : await Promise.resolve(build.quote).catch(error => {
        if (error.name === 'AbortError') throw error;
        return null;
    });
    const timeoutMs = remainingMs(build);
    return sdk.preflight(actionString, { source, signal: build.signal, timeoutMs: timeoutMs || 1,
        feeMode, feeOutputs, feeOutputSats, feeDestination, feeSchedule: schedule,
        feeQuote,
        localOnly: !timeoutMs, preflight: selectedMode });
}

module.exports = { builtFeeOutputs, preflightBuiltAction };
