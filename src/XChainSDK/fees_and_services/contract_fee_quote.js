/*********************************************************************
 *
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC – https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of XChain Platform. Licensed under the GNU Affero
 * General Public License v3.0 or later; see LICENSE.md. A commercial
 * license (without AGPL source-disclosure terms) is available -
 * contact legal@dankest.llc.
 *
 **********************************************************************
 *
 * XChain Platform SDK - Contract call fee quotes
 *
 * A native-paid contract call buys its gas with the fee output, so near and
 * after metering activation it may only be sized from feequoteexact.
 *
 ********************************************************************/

'use strict';

const { exactU64 } = require('../../carrier/reconcile_encoded/script_matching.js');
const { SDKConfigError } = require('../../utils/errors.js');
const coins = require('../../coins');
const { activationThreshold } = require('../../preflight/activation.js');
const { nextBlockHeight } = require('../../preflight/next_block.js');
const { resolveSdkNetwork } = require('../../preflight/sdk_network.js');
const {
    EXECUTE_EXACT_QUOTE_WINDOW_BLOCKS, batchGasBudget, decimalRatio,
} = require('../../preflight/checks/execute_native_gas.js');

const EXECUTE_QUOTE_GAS_SAFETY_MARGIN_PERCENT = 20;

const BOUNDARY_UNSIMULATED = 'The EXECUTE may be mined on either side of native gas metering activation, ' +
    'but its gas need could not be simulated; refusing to reuse the legacy fee output';

function actionExecutePositions(actionString) {
    const text = String(actionString || '');
    const parts = text.split('|');
    const action = String(parts[0] || '').toUpperCase();
    if (action === 'EXECUTE') return [0];
    if (action !== 'BATCH') return [];
    const commandText = parts.slice(2).join('|');
    return commandText.split(';').map((command, position) => ({
        position,
        action: String(command).split('|')[0].trim().toUpperCase(),
    })).filter(command => command.action === 'EXECUTE').map(command => command.position);
}

function nativePaymentSelected(sdk, opts) {
    if (opts && opts.feeMode === 'native') return true;
    if (opts && opts.feeMode === 'xchain') return false;
    if (opts && typeof opts.payFeeInNativeCoin === 'boolean') return opts.payFeeInNativeCoin;
    return sdk.nativeFeeRequired({});
}

// What this action needs from a quote. Anything without a native-paid contract call
// leaves with `exact: false` before the network or the coin registry is read.
async function contractQuoteState(sdk, actionString, opts) {
    const positions = actionExecutePositions(actionString);
    const state = { positions, exact: false, straddles: false, height: null, activation: null, chain: null };
    if (!positions.length || !nativePaymentSelected(sdk, opts)) return state;
    const plane = resolveSdkNetwork(sdk);
    state.activation = activationThreshold('EXECUTE_NATIVE_METERED_GAS', sdk);
    if (!plane || !Number.isSafeInteger(state.activation)) return state;
    state.chain = coins.getCoinConfig(plane.coin, plane.network);
    if (state.activation === 0) return Object.assign(state, { exact: true });
    const height = await nextBlockHeight(sdk, plane.coin, opts);
    if (!Number.isSafeInteger(height)) return Object.assign(state, { exact: opts.exact === true });
    const straddles = height < state.activation &&
        height >= state.activation - EXECUTE_EXACT_QUOTE_WINDOW_BLOCKS;
    return Object.assign(state, { exact: opts.exact === true || height >= state.activation || straddles,
        straddles, height });
}

function refreshStateFromQuote(state, quote) {
    if (state.exact || !state.positions.length || !Number.isSafeInteger(state.activation)) return state;
    const quotedHeight = Number(quote && quote.blockIndex);
    if (!Number.isSafeInteger(quotedHeight) || quotedHeight < 0) return state;
    const height = quotedHeight + 1;
    const straddles = height < state.activation &&
        height >= state.activation - EXECUTE_EXACT_QUOTE_WINDOW_BLOCKS;
    if (height >= state.activation || straddles)
        Object.assign(state, { exact: true, straddles, height });
    return state;
}

function exactQuoteRequiredError(action, state) {
    const advice = action === 'BATCH'
        ? 'Send the contract call on its own, with the SDK option exactQuoteUrl set to an explorer base URL that serves feequoteexact'
        : 'Set the SDK option exactQuoteUrl to an explorer base URL that serves feequoteexact';
    return new SDKConfigError('NATIVE_FEE_EXACT_REQUIRED',
        'A fresh feequoteexact response is required before composing this ' + action +
        ' contract call near or after native gas metering activation; the old fee output will not be reused. ' + advice,
        { action, height: state.height, activation: state.activation });
}

// Explorers answer 400 for a BATCH on the exact route, which leaves its contract call
// with no gas answer at all.
async function fetchContractQuote(sdk, action, request, state, opts = {}) {
    try {
        return await sdk.fetchFeeQuote(request, { ...opts, exact: state.exact });
    } catch (error) {
        if (action !== 'BATCH' || !state.exact || !error || error.code !== 'EXPLORER_HTTP_400') throw error;
        const commandIndex = state.positions[0];
        throw new SDKConfigError('BATCH_EXECUTE_GAS_UNKNOWN',
            `BATCH command index ${commandIndex} gas need could not be determined; send this call on its own`,
            { commandIndex, gasBudget: batchGasBudget(state.chain), cause: error.message });
    }
}

function ceilDiv(numerator, denominator) {
    return (numerator + denominator - 1n) / denominator;
}

// The indexer prices from its tip, so a quote priced below the activation height
// can still be mined at or above it, including from the very last block before it.
function needsBoundaryGas(state, quote) {
    if (state.straddles) return true;
    if (!state.exact || !state.activation || !quote || quote.blockIndex === null) return false;
    const quoted = Number(quote.blockIndex);
    return Number.isSafeInteger(quoted) && quoted < state.activation &&
        state.height >= state.activation - EXECUTE_EXACT_QUOTE_WINDOW_BLOCKS;
}

function unavailable(message, state, extra) {
    return new SDKConfigError('NATIVE_FEE_EXACT_UNAVAILABLE', message,
        Object.assign({ height: state.height, activation: state.activation }, extra));
}

function executeParams(actionString) {
    const parts = String(actionString).split('|');
    if (parts[0] !== 'EXECUTE' || parts.length < 4) return null;
    return { contractActionIndex: parts[2], method: parts[3], params: parts.slice(4) };
}

async function simulateExecute(sdk, actionString, source, state, opts) {
    const call = executeParams(actionString);
    if (!call || !sdk.explorer || typeof sdk.explorer.simulateContractCall !== 'function')
        throw unavailable(BOUNDARY_UNSIMULATED, state);
    try {
        return await sdk.explorer.simulateContractCall(call.contractActionIndex, {
            method: call.method, params: call.params, caller: source || null,
        }, { ...opts, noRetry: true });
    } catch (error) {
        throw unavailable(BOUNDARY_UNSIMULATED, state,
            { cause: error && error.message ? error.message : String(error) });
    }
}

// Raise the legacy-priced fee to the gas the simulated call would need once metered.
function raiseQuote(quote, preview, state) {
    const gasUsed = Number(preview && preview.gasUsed);
    const baseGas = Number(quote.gasCost);
    const oldSats = exactU64(quote.requiredFeeSatsExact);
    if (!Number.isSafeInteger(gasUsed) || gasUsed < 0 || !Number.isSafeInteger(baseGas) || baseGas <= 0 || oldSats === null)
        throw unavailable('The EXECUTE may be mined on either side of native gas metering activation, but feequoteexact did not provide enough data to price its simulated gas need',
            state, { quote, gasUsed: preview && preview.gasUsed });
    const targetGas = Math.max(baseGas,
        Math.ceil(gasUsed * (100 + EXECUTE_QUOTE_GAS_SAFETY_MARGIN_PERCENT) / 100));
    const raised = ceilDiv(oldSats * BigInt(targetGas), BigInt(baseGas));
    quote.requiredFeeSatsExact = String(raised);
    quote.requiredFeeSats = raised <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(raised) : String(raised);
    quote.estimatedGasCost = gasUsed;
    quote.gasCost = targetGas;
    quote.boundarySafe = true;
    quote.note = (quote.note ? quote.note + ' ' : '') +
        'Fee output was raised to cover the larger of the legacy and native-metered outcomes across the activation boundary.';
    return raised;
}

function judgeSuppliedOutput(quote, feeOutputSats, requiredSats) {
    if (feeOutputSats === undefined || feeOutputSats === null) return;
    const paid = exactU64(feeOutputSats);
    const tolerance = decimalRatio(quote.toleranceMin || '0.95');
    if (paid === null || !tolerance)
        throw new SDKConfigError('NATIVE_FEE_INVALID', 'Cannot compare the existing fee output with the boundary-safe exact quote', { quote });
    const minimum = ceilDiv(requiredSats * tolerance.numerator, tolerance.denominator);
    if (paid >= minimum) return;
    quote.valid = false;
    quote.error = 'native fee output buys less gas than the simulated EXECUTE needs across the activation boundary';
    quote.minimumBoundaryFeeSatsExact = String(minimum);
}

async function strengthenBoundaryExecuteQuote(sdk, actionString, request, quote, state, opts) {
    if (String(request.action).toUpperCase() !== 'EXECUTE' || !needsBoundaryGas(state, quote)) return quote;
    // A refusal with no amount (busy, stale oracle) keeps its own reason for the caller.
    if (quote.valid === false && (quote.requiredFeeSatsExact === undefined || quote.requiredFeeSatsExact === null))
        return quote;
    const preview = await simulateExecute(sdk, actionString, request.source, state, opts);
    judgeSuppliedOutput(quote, request.feeOutputSats, raiseQuote(quote, preview, state));
    return quote;
}

function assertBatchExecuteQuote(quote, state) {
    if (!state.positions.length) return;
    const subCommands = Array.isArray(quote && quote.subCommands) ? quote.subCommands : [];
    const budget = batchGasBudget(state.chain);
    for (const position of state.positions) {
        const result = subCommands.find((entry, i) => Number(entry && entry.position) === position ||
            (entry && entry.position == null && i === position));
        const status = result && typeof result.status === 'string' ? result.status : null;
        if (status && /out_of_(?:resource|gas)/i.test(status))
            throw new SDKConfigError('BATCH_EXECUTE_GAS_UNSAFE',
                `BATCH command index ${position} needs more than ${budget} gas; send this call on its own`,
                { commandIndex: position, gasBudget: budget, quote });
        if (!result || result.refused || !status)
            throw new SDKConfigError('BATCH_EXECUTE_GAS_UNKNOWN',
                `BATCH command index ${position} gas need could not be determined; send this call on its own`,
                { commandIndex: position, gasBudget: budget, quote });
    }
}

module.exports = {
    actionExecutePositions,
    contractQuoteState,
    refreshStateFromQuote,
    exactQuoteRequiredError,
    fetchContractQuote,
    strengthenBoundaryExecuteQuote,
    assertBatchExecuteQuote,
};
