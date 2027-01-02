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
 * XChain Platform SDK - Native fee output
 *
 * Turns an accepted native-fee quote into the one output that pays it, within
 * the spend ceiling and only to the pinned fee address.
 *
 ********************************************************************/

'use strict';

const { exactU64 } = require('../../carrier/reconcile_encoded/script_matching.js');
const { SDKConfigError } = require('../../utils/errors.js');

const DEFAULT_MAX_NATIVE_FEE_SATS = Object.freeze({
    BTC: 1000000n,
    LTC: 100000000n,
    DOGE: 100000000000n,
});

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

module.exports = { appendNativeFeeOutput };
