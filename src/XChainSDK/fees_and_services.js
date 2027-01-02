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
 * XChain Platform SDK - XChainSDK (Software Development Kit)
 *
 * This file handles parsing XChain Platform SDK requests
 *
 ********************************************************************/

const { exactU64 } = require('../carrier/reconcile_encoded/script_matching.js');
const { reconcileSignableResult } = require('../carrier/reconcile_signable_result.js');
const { nativeFeeQuoteSource, mergeNativeFeeOutputs } = require('../carrier/native_fee_source.js');
const EncoderClient = require('../clients/encoder.js');
const { SDKConfigError, SDKExplorerError } = require('../utils/errors.js');
const coins = require('../coins');
const { parseCoinCode } = require('../utils/endpoints.js');
const { FEE_SCHEDULE, feeModeForOutputs, readFeeSchedule, assertXchainFeeAccepted, hasFeeAction } = require('../preflight/fee_payment.js');
const { builtFeeOutputs, preflightBuiltAction } = require('../carrier/fee_preflight.js');
const { FEE_BUILD, createFeeBuild } = require('../preflight/fee_build.js');
const { parse } = require('../decoder/parse.js');
const {
    actionExecutePositions, contractQuoteState, refreshStateFromQuote, exactQuoteRequiredError,
    fetchContractQuote, strengthenBoundaryExecuteQuote, assertBatchExecuteQuote,
} = require('./fees_and_services/contract_fee_quote.js');

const DEFAULT_MAX_NATIVE_FEE_SATS = Object.freeze({
    BTC: 1000000n,
    LTC: 100000000n,
    DOGE: 100000000000n,
});

function validateFeeQuote(quote) {
    if (quote && typeof quote === 'object' && !Array.isArray(quote) &&
        typeof quote.supported === 'boolean') return quote;
    const detail = quote && typeof quote === 'object' && quote.error
        ? String(quote.error) : 'not a quote object';
    throw new SDKExplorerError('EXPLORER_BAD_FEEQUOTE',
        'Explorer returned a malformed native-fee quote (' + detail +
        '): refusing to size the fee output', {
            quote: typeof quote === 'string' ? quote.slice(0, 200) : quote,
        });
}

function isExactRouteRefusal(request, quote) {
    return String(request.action || '').trim().toUpperCase() === 'EXECUTE' &&
        quote.supported === false && quote.denied === true &&
        /\bfeequoteexact\b/i.test(String(quote.error || ''));
}

// Validate and append a quoted native fee so refused quotes cannot reach the encoder.
// `chain` is the connected chain's coin config (null when unknown): the output it adds is
// later authorized as caller intent, so its address comes from the pinned bundle, never the quote.
function appendNativeFeeOutput(nativeFeeQuote, customOutputs, hint = '', chain = null, callerCap) {
    // Paying the fee in the native coin only works where the network offers it for this action.
    if (!nativeFeeQuote || nativeFeeQuote.supported === false)
        throw new SDKConfigError('NATIVE_FEE_UNSUPPORTED', 'Native-coin fee not available for this action: ' + ((nativeFeeQuote && nativeFeeQuote.error) || 'unsupported') + hint, { quote: nativeFeeQuote });
    // Offered is not enough: the quote also has to come back with a price we can actually pay.
    if (nativeFeeQuote.valid === false)
        throw new SDKConfigError('NATIVE_FEE_INVALID', 'Native-coin fee cannot be priced: ' + (nativeFeeQuote.error || 'invalid') + hint, { quote: nativeFeeQuote });
    // Size from the exact amount only: a priced quote that omits it is an error, never a free action.
    const exact = nativeFeeQuote.requiredFeeSatsExact;
    if (exact == null)
        throw new SDKConfigError('NATIVE_FEE_INVALID', 'Native-coin fee quote is missing requiredFeeSatsExact: refusing to size the fee output' + hint, { quote: nativeFeeQuote });
    const sats = exactU64(exact);
    if (sats === null || sats > BigInt(Number.MAX_SAFE_INTEGER))
        throw new SDKConfigError('NATIVE_FEE_INVALID', 'Native-coin fee quote carries a malformed amount: ' + String(exact) + hint, { quote: nativeFeeQuote });
    if (sats === 0n) return;
    const destination = pinnedFeeDestination(nativeFeeQuote, chain);
    const capValue = callerCap === undefined
        ? chain && DEFAULT_MAX_NATIVE_FEE_SATS[chain.tick]
        : callerCap;
    if (capValue === undefined || capValue === null)
        throw new SDKConfigError('NATIVE_FEE_CAP_UNSET',
            'Native-coin fee output has no client-side spend ceiling' + hint, { quote: nativeFeeQuote });
    const cap = exactU64(capValue);
    if (cap === null)
        throw new SDKConfigError('NATIVE_FEE_CAP_INVALID',
            'maxNativeFeeSats must be a non-negative integer', { maxNativeFeeSats: capValue });
    if (sats > cap)
        throw new SDKConfigError('NATIVE_FEE_OVER_CAP',
            `Native-coin fee quote ${sats} exceeds maxNativeFeeSats ${cap}`, {
                quote: nativeFeeQuote, maxNativeFeeSats: String(cap),
            });
    customOutputs.push({ address: destination, value: Number(sats) });
}

// Pick the fee output's address: the consensus-pinned FEE_DESTINATION, which the quote must name too.
// Regtest takes the quote's address, since its FEE_DESTINATION env override lives in the node's process, not this one.
function pinnedFeeDestination(quote, chain) {
    if (!chain)
        throw new SDKConfigError('NATIVE_FEE_DESTINATION_UNPINNED', 'Cannot check the native-fee destination: the connected chain is unknown, so its pinned FEE_DESTINATION cannot be read', { quote });
    if (chain.network === 'regtest') return quote.feeDestination;
    const pinned = chain.addresses && chain.addresses.FEE_DESTINATION;
    // Refuse a missing pin rather than fall back to an address a remote service named.
    if (!pinned)
        throw new SDKConfigError('NATIVE_FEE_DESTINATION_UNPINNED', 'No pinned FEE_DESTINATION for ' + chain.tick + ' ' + chain.network, { quote });
    // Refuse a quote that would send the fee anywhere but the pinned address.
    if (quote.feeDestination !== pinned)
        throw new SDKConfigError('NATIVE_FEE_DESTINATION_MISMATCH', 'Native-fee quote names ' + String(quote.feeDestination) + ' but the pinned FEE_DESTINATION for ' + chain.tick + ' ' + chain.network + ' is ' + pinned, { quote, pinned });
    return pinned;
}

// Detect a node with native fees switched off (no real FEE_DESTINATION), where the indexer takes the fee from the XCHAIN balance instead
function nativeFeeDisabled(quote) {
    if (!quote || quote.supported !== false || quote.denied === true) return false;
    // Require the field itself: the indexer always sends it (null when unset), so a quote without it proves nothing
    if (!Object.prototype.hasOwnProperty.call(quote, 'feeDestination')) return false;
    const dest = quote.feeDestination;
    return dest == null || dest === '' || /^X{34}$/.test(String(dest));
}

// A missing/stale oracle price prevents native conversion, but not XCHAIN balance payment.
function nativeFeeOracleUnavailable(quote) {
    if (!quote || quote.supported !== true || quote.valid !== false) return false;
    return /^no current oracle price for [A-Z0-9._-]+\/USD \(missing or stale beyond \d+s\)$/.test(String(quote.error || ''));
}

// A free contract call must still drop an older fee output to the fee address. Only the
// pinned bundle names that address, so a quote can never choose which caller output goes.
function rememberFeeDestination(outputs, quote, actionString, chain) {
    if (outputs.length || !chain || !actionExecutePositions(actionString).length) return outputs;
    const destination = chain.network === 'regtest'
        ? quote.feeDestination : chain.addresses && chain.addresses.FEE_DESTINATION;
    if (destination) Object.defineProperty(outputs, 'nativeFeeDestination', { value: destination });
    return outputs;
}

// Decide one action's native fee outputs for every signing path, so estimateFees and submitAction cannot drift apart again.
// An explicit payFeeInNativeCoin is strict; a chain default can fall back to XCHAIN balance payment.
async function resolveNativeFeeOutputs(sdk, actionData, opts, source) {
    if (opts.payFeeInNativeCoin === false) {
        const build = createFeeBuild(opts.signal);
        const wire = typeof actionData === 'string' ? actionData : sdk.actions.createAction(actionData).actionString;
        if (!hasFeeAction(parse(wire))) return { quote: null, outputs: [], build };
        if (builtFeeOutputs(sdk, opts) === null) return { quote: null, outputs: [], build };
        const schedule = await readFeeSchedule(sdk, build);
        const destination = schedule && schedule.feeDestination;
        await assertXchainFeeAccepted(sdk,
            feeModeForOutputs(sdk, builtFeeOutputs(sdk, opts, destination), 'xchain', destination),
            schedule, actionData, source, build);
        return { quote: null, outputs: [], schedule, build };
    }
    if (!sdk.nativeFeeRequired(opts)) return { quote: null, outputs: [] };
    const quote = await sdk.quoteNativeFee(actionData, {
        source,
        feeMode: 'native',
        feeOutputSats: opts.feeOutputSats,
        busyRetryDelayMs: opts.busyRetryDelayMs,
    });
    const outputs = [];
    const chainDefault = typeof opts.payFeeInNativeCoin !== 'boolean';
    const route = parseCoinCode(sdk.explorer && sdk.explorer.coin);
    const btcOracleFallback = route && route.coin === 'BTC' && nativeFeeOracleUnavailable(quote);
    if (chainDefault && (nativeFeeDisabled(quote) || btcOracleFallback))
        return { quote, outputs };
    const chain = feePaymentConfig(sdk.explorer && sdk.explorer.coin);
    appendNativeFeeOutput(quote, outputs,
        chainDefault ? ' (this chain requires a native-coin fee output by default; pass payFeeInNativeCoin:false to build without one)' : '',
        chain, opts.maxNativeFeeSats);
    const actionString = quote.actionString || (typeof actionData === 'string' ? actionData : '');
    return { quote, outputs: rememberFeeDestination(outputs, quote, actionString, chain) };
}

// Build the encoder request from the shared createTx option list, so the PSBT this
// returns describes the transaction submitAction would build for the same options.
function buildFeeEstimateRequest(result, encoderOpts, customOutputs) {
    const req = EncoderClient.pickCreateTxOptions(encoderOpts, {});
    if (req.attachPrevTx === undefined) req.attachPrevTx = true;
    // Excluded on purpose: the AUTO capability hint lets the encoder answer with an
    // envelope pair, which this method can price but never return signable.
    delete req.options;
    // Set after the pick, which would otherwise overwrite the merged list with the
    // caller's own and drop the native-fee output.
    req.data          = result.actionString;
    req.pubkey        = encoderOpts.pubkey;
    req.customOutputs = customOutputs;
    return req;
}

// Reconcile and annotate the fee result synchronously before it becomes signable.
function reconcileFeeEstimate(sdk, feeResult, result, encoderOpts, customOutputs, nativeFeeQuote) {
    // Keep an envelope reveal local after using it to pin and reconcile both legs.
    // Envelope signing and recovery remain the responsibility of submitAction.
    const revealPsbt = feeResult.revealPsbt;
    delete feeResult.revealPsbt;

    reconcileSignableResult(sdk, feeResult, result.actionString, encoderOpts, {
        customOutputs,
        label: 'fee estimate',
        revealPsbt,
        // Estimates bind any carrier present but do not yet require one.
        requireCarrier: false,
    });

    feeResult.actionString = result.actionString;
    feeResult.action       = result.action;
    feeResult.version      = result.version;
    if (nativeFeeQuote) feeResult.nativeFeeQuote = nativeFeeQuote;
    markSignable(feeResult, revealPsbt);
}

// Withhold an envelope commit once its numbers are checked: signed without the
// reveal and the recovery record (neither returned here) it strands its funds.
function markSignable(feeResult, revealPsbt) {
    if (!revealPsbt) {
        feeResult.signable = true;
        return;
    }
    feeResult.psbt = null;
    feeResult.signable = false;
    feeResult.unsignableReason = 'ENVELOPE_PAIR_SIGN_VIA_SUBMIT_ACTION';
    delete feeResult.envelope;
}

// Resolve the explorer route coin (BTC/TBTC/RBTC, and their registry peers) without
// maintaining a second coin list or tier letters beside the registry. Exact case only.
function feePaymentConfig(routeCoin) {
    if (typeof routeCoin !== 'string' || routeCoin !== routeCoin.toUpperCase()) return null;
    const plane = parseCoinCode(routeCoin);
    return plane ? coins.getCoinConfig(plane.coin, plane.network) : null;
}

// Keep fee and service reads together because they share remote-client validation.
module.exports = {

    // Whether an action submitted through this SDK must carry the native-coin fee output.
    // An explicit opts.payFeeInNativeCoin wins either way; otherwise the connected chain decides.
    nativeFeeRequired(opts = {}) {
        if (typeof opts.payFeeInNativeCoin === 'boolean') return opts.payFeeInNativeCoin;
        const config = feePaymentConfig(this.explorer && this.explorer.coin);
        return !!config && config.FEE_PAYMENT_MODE === 'native';
    },

    // Quote the native fee for an action and return the encoder customOutputs that pay it,
    // or [] when this chain takes the fee from XCHAIN balance. A refused quote throws unless
    // a BTC chain-default native quote lacks a current oracle price and can use that fallback.
    async nativeFeeOutputs(actionData, opts = {}) {
        const native = await resolveNativeFeeOutputs(this, actionData, opts, opts.source);
        // Reuse this build's schedule, including an unknown answer, at pre-flight.
        if (native.schedule !== undefined)
            Object.defineProperty(native.outputs, FEE_SCHEDULE, { value: native.schedule });
        const build = native.build || createFeeBuild(opts.signal);
        if (native.quote) build.quote = Promise.resolve(native.quote);
        Object.defineProperty(native.outputs, FEE_BUILD, { value: build });
        return native.outputs;
    },

    // Estimate fees for an action without signing or broadcasting.
    // Returns { fee, inputTotal, outputTotal, feeSats, inputTotalSats, outputTotalSats, feeError?,
    //   encoding, psbt, signable, unsignableReason?, actionString }
    // When `signable` is true, the ONE PSBT this returns can be signed directly to skip a
    // second encode call: it has already cleared the same fail-closed reconcileEncoded
    // intent gate submitAction applies before IT signs. Chunk funding legs are also bound
    // one-to-one to verified caller-gated carrier scripts. Throws SDKActionError rather than
    // returning a PSBT it cannot account for. A TAPROOT envelope reveal clears the
    // same intent and fee-cap gate as submitAction, then stays local. The answer is
    // priced but has `psbt: null` and `signable: false`, because its commit is only
    // safe to sign together with the reveal and recovery record through submitAction.
    //
    // Native-coin protocol fee (added by default on registry-native chains, opt-in on others via
    // encoderOpts.payFeeInNativeCoin, and payFeeInNativeCoin:false opts out): pay the XCHAIN
    // protocol fee in BTC/LTC/DOGE at the USD-equivalent by adding a FEE_DESTINATION output.
    // This runs the indexer pre-flight (quoteNativeFee) to size that output exactly. Under the
    // BTC chain default, a missing/stale oracle price omits the output so the fee comes from
    // XCHAIN balance; an explicit native opt-in and every other refusal still fail closed. The
    // quote is attached as feeResult.nativeFeeQuote.
    async estimateFees(actionData, encoderOpts = {}) {
        let result = this.actions.createAction(actionData);
        let encoder = this.requireEncoder();

        let native = await resolveNativeFeeOutputs(this, actionData, encoderOpts, nativeFeeQuoteSource(encoderOpts));
        let nativeFeeQuote = native.quote;
        let customOutputs  = mergeNativeFeeOutputs(encoderOpts.customOutputs, native.outputs);
        const build = native.build || createFeeBuild(encoderOpts.signal);
        if (native.quote) build.quote = Promise.resolve(native.quote);
        const preflightReport = await preflightBuiltAction(this, result.actionString,
            { ...encoderOpts, customOutputs, [FEE_SCHEDULE]: native.schedule, [FEE_BUILD]: build }, encoderOpts);

        let feeResult = await encoder.estimateFee(buildFeeEstimateRequest(result, encoderOpts, customOutputs));
        reconcileFeeEstimate(this, feeResult, result, encoderOpts, customOutputs, nativeFeeQuote);
        if (preflightReport) feeResult.preflight = preflightReport;
        return feeResult;
    },

    // Native-coin fee pre-flight for an action (without signing/broadcasting). Builds the action
    // string, splits off the ACTION + wire params, and asks the indexer (via the explorer proxy)
    // for the authoritative native fee + accept/reject verdict. A client should size the
    // FEE_DESTINATION output to `requiredFeeSatsExact` and refuse to broadcast when
    // `supported === false` or `valid === false`.
    //
    // `valid === null` is a third answer, not a failure: DEPLOY is priced from the indexer's
    // gas schedule without a dry-run (`staticQuote:true`, `validated:false`). A metered EXECUTE
    // refusal is retried through feequoteexact only when exactQuoteUrl is configured.
    // Size a static output and broadcast, but surface that the action itself is unverified.
    // A `busy:true, retryable:true` quote (indexer
    // admission cap) is retried once after a short delay (opts.busyRetryDelayMs, default 1s)
    // before being returned. See xchain-documentation/concepts/GAS.md.
    //
    // `actionData` may also be an ALREADY-FORMATTED action string. A caller re-quoting a
    // fee it composed earlier (the wallet's Approve-time re-check) holds the exact bytes it is
    // about to broadcast, and re-deriving them from the form params it started with would price a
    // second, independently built action: the same mirror-drift class as the VOTE params mirror.
    // Same request either way, since the only thing this method ever wanted from `actionData` was
    // the action string.
    async quoteNativeFee(actionData, opts = {}) {
        let actionString = (typeof actionData === 'string')
                         ? actionData
                         : this.actions.createAction(actionData).actionString;
        let parts   = String(actionString).split('|');
        let action  = parts.shift();
        let request = {
            action:        action,
            params:        parts,
            source:        opts.source,
            feeOutputSats: opts.feeOutputSats
        };
        if (opts.feeCheckOnly === true)
            return this.fetchFeeQuote(request, { ...opts,
                exact: actionExecutePositions(actionString).length > 0 && !!this.exactQuoteExplorer });
        const state = await contractQuoteState(this, actionString, opts);
        if (state.exact && !this.exactQuoteExplorer)
            throw exactQuoteRequiredError(action, state);
        let quote = await fetchContractQuote(this, action, request, state, opts);
        const initiallyExact = state.exact;
        refreshStateFromQuote(state, quote);
        if (!initiallyExact && state.exact) {
            if (!this.exactQuoteExplorer) throw exactQuoteRequiredError(action, state);
            quote = await fetchContractQuote(this, action, request, state, opts);
        }
        // The indexer's admission cap answers `busy:true, retryable:true` under transient
        // load; one short-delay retry rides that out before callers turn the (valid:false)
        // busy quote into a hard NATIVE_FEE_INVALID refusal.
        if (!opts.noRetry && quote.busy === true && quote.retryable === true) {
            let delayMs = opts.busyRetryDelayMs != null ? Number(opts.busyRetryDelayMs) : 1000;
            await new Promise(resolve => setTimeout(resolve, delayMs));
            quote = await fetchContractQuote(this, action, request, state, opts);
        }
        quote = await strengthenBoundaryExecuteQuote(this, actionString, request, quote, state, opts);
        if (action === 'BATCH' && state.exact && opts.inspectBatchGas !== true)
            assertBatchExecuteQuote(quote, state);
        quote.actionString = actionString;
        return quote;
    },

    async fetchFeeQuote(request, opts = {}) {
        if (opts.exact === true) {
            if (!this.exactQuoteExplorer)
                throw new SDKConfigError('NATIVE_FEE_EXACT_REQUIRED',
                    'A fresh feequoteexact response is required before composing this contract call; set the SDK option exactQuoteUrl');
            return validateFeeQuote(await this.exactQuoteExplorer.getFeeQuoteExact(request, opts));
        }
        const quote = validateFeeQuote(await this.requireExplorer().getFeeQuote(request, opts));
        if (opts.noRetry || !this.exactQuoteExplorer || !isExactRouteRefusal(request, quote)) return quote;
        return validateFeeQuote(await this.exactQuoteExplorer.getFeeQuoteExact(request));
    },

    // The indexer's native-fee quote for one already-split request ({ action, params, source,
    // feeOutputSats }), refused like quoteNativeFee's when it is not a quote; no busy retry.
    async getFeeQuote(request) {
        return this.fetchFeeQuote(request);
    },

    async getFeeSchedule(opts = {}) {
        return this.requireExplorer().getFeeSchedule(opts);
    },

    async pingEncoder() {
        return this.requireEncoder().ping();
    },

    // Check encoder hard-dependency health (UTXO tracker reachability + sync state).
    // Returns { tracker_reachable, tracker_synced, tracker_lag }. A passing pingEncoder
    // does not guarantee create_tx will succeed; this call does.
    async healthEncoder() {
        return this.requireEncoder().health();
    },

    // Suggested network fee tiers (base-unit/vByte) at low/medium/high confirmation
    // targets from the coin node's estimatesmartfee. Multiply a tier value by 1000 to
    // pass as feePerKb to submitAction or encodeTx.
    async getFeeTiers() {
        return this.requireEncoder().getFeeTiers();
    },


    /*
     *  Hub Methods
     */

    async pingHub() {
        // No hub address was given, so there is nothing to ping.
        if (!this.hub) throw new SDKConfigError('HUB_NOT_CONFIGURED', 'Hub not configured. Provide hubUrl in SDK options.');
        return this.hub.ping();
    },

    getHubConfig() {
        if (!this.hub) return null;
        return this.hub.configs;
    },

    // Per-capability MIN_STAKE thresholds for capability staking, read live
    // from the hub. Returns an array of { capability, min_stake, disabled }
    // rows, or null when no hub is configured (e.g. regtest) or unreachable.
    // Capabilities are global governance config, so this is not chain-scoped.
    async getCapabilityThresholds() {
        if (!this.hub) return null;
        return this.hub.getCapabilityThresholds();
    },
};
