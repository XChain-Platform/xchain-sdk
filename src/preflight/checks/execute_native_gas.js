'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const coins = require('../../coins');
const { FINDING_CODES } = require('../constants.js');
const { activationThreshold } = require('../activation.js');
const { resolveSdkNetwork } = require('../sdk_network.js');

const EXECUTE_EXACT_QUOTE_WINDOW_BLOCKS = 6;

function decimalRatio(value) {
    const match = /^(\d+)(?:\.(\d+))?$/.exec(String(value));
    if (!match) return null;
    const decimals = match[2] || '';
    return { numerator: BigInt(match[1] + decimals), denominator: 10n ** BigInt(decimals.length) };
}

function paymentIsNative(ctx, chain) {
    if (ctx.feeMode === 'native') return true;
    if (ctx.feeMode === 'xchain') return false;
    return chain.FEE_PAYMENT_MODE === 'native';
}

function batchGasBudget(chain) {
    const base = Number(chain && chain.GAS_SCHEDULE && chain.GAS_SCHEDULE.VM_EXECUTE_BASE);
    const tolerance = decimalRatio(chain && chain.FEE_TOLERANCE_MIN);
    if (!Number.isSafeInteger(base) || base <= 0 || !tolerance || tolerance.numerator <= 0n) return null;
    return Number((BigInt(base) * tolerance.denominator) / tolerance.numerator);
}

function safetyPlane(ctx, targetHeight) {
    const plane = resolveSdkNetwork(ctx.sdk);
    if (!plane) return null;
    const chain = coins.getCoinConfig(plane.coin, plane.network);
    if (!paymentIsNative(ctx, chain)) return null;
    const activation = activationThreshold('EXECUTE_NATIVE_METERED_GAS', ctx.sdk);
    if (!Number.isSafeInteger(activation)) return null;
    if (activation !== 0 && !Number.isSafeInteger(targetHeight)) return null;
    const near = activation === 0 || targetHeight >= activation - EXECUTE_EXACT_QUOTE_WINDOW_BLOCKS;
    return near ? { plane, chain, activation, targetHeight } : null;
}

function failure(ctx, message, data) {
    ctx.addFinding(FINDING_CODES.EXECUTE_NATIVE_GAS_UNSAFE, 'error', message, data, 'dryrun');
}

async function exactQuote(ctx, actionString) {
    if (ctx.feeQuote !== undefined)
        return ctx.feeQuote ? { ok: true, value: ctx.feeQuote } : { ok: false };
    return ctx.fetch(FINDING_CODES.EXECUTE_NATIVE_GAS_UNSAFE,
        ['exact-contract-gas', actionString, ctx.feeOutputSats == null ? '' : String(ctx.feeOutputSats)],
        () => ctx.sdk.quoteNativeFee(actionString, {
            source: ctx.source,
            feeMode: 'native',
            exact: true,
            inspectBatchGas: true,
            feeOutputSats: ctx.feeOutputSats,
        }));
}

async function checkBatchLeg(ctx, safety) {
    // Preserve a composed payment when no exact service can judge its gas.
    if (Array.isArray(ctx.feeOutputs) && !ctx.sdk.exactQuoteExplorer) {
        ctx.addUnverified(FINDING_CODES.EXECUTE_NATIVE_GAS_UNSAFE,
            'the native fee output is known, but BATCH gas needs an exact quote service');
        return;
    }
    const commandIndex = ctx.commandIndex;
    const budget = batchGasBudget(safety.chain);
    const answer = await exactQuote(ctx, ctx.batchActionString);
    if (!answer.ok) {
        failure(ctx, `BATCH command index ${commandIndex} gas need could not be determined; send this call on its own.`,
            { commandIndex, gasBudget: budget, activation: safety.activation });
        return;
    }
    const quote = answer.value;
    const rows = Array.isArray(quote && quote.subCommands) ? quote.subCommands : [];
    const row = rows.find((entry, i) => Number(entry && entry.position) === commandIndex ||
        (entry && entry.position == null && i === commandIndex));
    const status = row && typeof row.status === 'string' ? row.status : null;
    if (status && /out_of_(?:resource|gas)/i.test(status)) {
        failure(ctx, `BATCH command index ${commandIndex} needs more than ${budget} gas; send this call on its own.`,
            { commandIndex, gasBudget: budget, status, activation: safety.activation });
        return;
    }
    if (!row || row.refused || !status)
        failure(ctx, `BATCH command index ${commandIndex} gas need could not be determined; send this call on its own.`,
            { commandIndex, gasBudget: budget, status, activation: safety.activation });
}

async function checkStandalone(ctx, safety) {
    if (ctx.feeOutputSats === undefined || ctx.feeOutputSats === null) return;
    const answer = await exactQuote(ctx, ctx.parsed.actionString);
    if (!answer.ok) {
        failure(ctx, 'A fresh exact EXECUTE fee quote could not be obtained; refusing to risk losing an underfunded native fee. '
            + 'Check that the SDK option exactQuoteUrl points at an explorer that serves feequoteexact, then try again.',
            { feeOutputSats: String(ctx.feeOutputSats), activation: safety.activation });
        return;
    }
    const quote = answer.value;
    const error = String(quote && quote.error || '');
    if (quote && quote.valid === false && /fee output too small|buys less gas/i.test(error)) {
        failure(ctx, 'The native fee output buys less gas than this EXECUTE is simulated to need; rebuild the fee output from feequoteexact.', {
            feeOutputSats: String(ctx.feeOutputSats),
            requiredFeeSatsExact: quote.requiredFeeSatsExact,
            error: quote.error,
            activation: safety.activation,
        });
        return;
    }
    if (!quote || quote.supported === false || quote.noVerdict === true ||
        quote.requiredFeeSatsExact === undefined || quote.requiredFeeSatsExact === null)
        failure(ctx, 'A fresh exact EXECUTE fee quote did not disclose the simulated gas need; refusing to risk losing an underfunded native fee.',
            { feeOutputSats: String(ctx.feeOutputSats), error, activation: safety.activation });
}

async function checkExecuteNativeGas(ctx) {
    const safety = safetyPlane(ctx, await ctx.targetHeight);
    if (!safety) return;
    ctx.markRun(FINDING_CODES.EXECUTE_NATIVE_GAS_UNSAFE);
    if (ctx.commandIndex !== null && ctx.commandIndex !== undefined && ctx.batchActionString)
        return checkBatchLeg(ctx, safety);
    return checkStandalone(ctx, safety);
}

module.exports = {
    EXECUTE_EXACT_QUOTE_WINDOW_BLOCKS,
    decimalRatio,
    batchGasBudget,
    safetyPlane,
    checkExecuteNativeGas,
};
