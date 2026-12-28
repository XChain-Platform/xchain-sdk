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
 * XChain Platform SDK - Native Fee Quote Source
 *
 * Which address the indexer dry-runs an action as when it sizes the native-coin
 * fee. estimateFees and submitAction both resolve it here, so the output an
 * estimate quotes is the output a submit would build for the same options: the
 * funding address wins, then the change address, then the signing pubkey.
 * Both paths also merge the quoted fee output into the caller's customOutputs
 * here, so a caller who already supplied that exact output gets one fee output
 * from each path, never two.
 *
 ********************************************************************/

'use strict';

function nativeFeeQuoteSource(encoderOpts){
    const o = encoderOpts || {};
    return o.sourceAddress || o.change || o.pubkey;
}

function sameCustomOutput(a, b) {
    return Boolean(a && b && a.address === b.address && String(a.value) === String(b.value));
}

// A new list: caller outputs in order, except an old output to a freshly quoted fee
// destination, then the fresh native-fee output. Replacing rather than retaining a
// differently-sized predecessor is load-bearing for EXECUTE: the mined block decides
// how much gas the payment buys, so a cached pre-activation output must not survive a
// re-quote. Neither input is mutated.
function mergeNativeFeeOutputs(callerOutputs, nativeOutputs) {
    const fresh = Array.isArray(nativeOutputs) ? nativeOutputs : [];
    const destinations = new Set(fresh.map(output => output && output.address).filter(Boolean));
    if (fresh.nativeFeeDestination) destinations.add(fresh.nativeFeeDestination);
    const merged = Array.isArray(callerOutputs)
        ? callerOutputs.filter(output => !destinations.has(output && output.address)) : [];
    for (const output of fresh) merged.push(output);
    return merged;
}

module.exports = { nativeFeeQuoteSource, sameCustomOutput, mergeNativeFeeOutputs };
