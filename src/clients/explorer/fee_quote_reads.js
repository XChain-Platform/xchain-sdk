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
 * XChain Platform SDK - Explorer fee quote reads
 *
 ********************************************************************/

'use strict';

// Above this many query characters a pre-flight goes as POST to the explorer's same
// /preflight route: a longer GET line is refused by common proxies near 8 KiB and by
// Node at 16 KiB, before the explorer's own size check ever runs.
const PREFLIGHT_GET_MAX_QUERY = 6144;
// Same switch for /feequote: past this many query characters getFeeQuote sends POST.
const FEE_QUOTE_POST_THRESHOLD = PREFLIGHT_GET_MAX_QUERY;

function feeQuoteQuery({ action, params, source, feeOutputSats } = {}) {
    const query = new URLSearchParams();
    if (action !== undefined && action !== null) query.set('action', String(action));
    if (params !== undefined && params !== null)
        query.set('params', Array.isArray(params) ? params.join('|') : String(params));
    if (source !== undefined && source !== null) query.set('source', String(source));
    if (feeOutputSats !== undefined && feeOutputSats !== null)
        query.set('feeOutputSats', String(feeOutputSats));
    return query.toString();
}

module.exports = {
    // Native-coin fee pre-flight for one action. Proxies to the indexer's read-only `feequote`.
    // `params` is the wire param array (without the ACTION name) or a pre-joined pipe string.
    // Returns { supported, valid, error, requiredFeeNative, requiredFeeSats, requiredFeeSatsExact, feeDestination,
    //           expectedNative, minAcceptable, maxAcceptable, oracleRound, ... }.
    async getFeeQuote({ action, params, source, feeOutputSats } = {}, opts = {}) {
        let q = new URLSearchParams();
        if (action !== undefined && action !== null)        q.set('action', String(action));
        if (params !== undefined && params !== null)        q.set('params', Array.isArray(params) ? params.join('|') : String(params));
        if (source !== undefined && source !== null)        q.set('source', String(source));
        if (feeOutputSats !== undefined && feeOutputSats !== null) q.set('feeOutputSats', String(feeOutputSats));
        let query = q.toString();
        // A long query (a big BATCH) goes as a JSON body; small ones keep the cacheable GET.
        if (query.length > FEE_QUOTE_POST_THRESHOLD) {
            try {
                return await this.post('/feequote', Object.fromEntries(q), opts);
            } catch (err) {
                // An explorer that predates POST /feequote answers 404 or 405; retry GET once.
                let status = err && err.details && err.details.status;
                if (opts.noRetry || (status !== 404 && status !== 405)) throw err;
            }
        }
        return this.get('/feequote?' + query, opts);
    },

    // Oracle usage fee quote for a Mode B dispenser. Proxies to the indexer's
    // read-only `oraclefeequote`.
    //
    // A dispenser that names an ORACLE_ADDRESS pays the oracle operator up front, as a
    // native-coin output, sized from the escrow the action adds (Counterparty parity).
    // Call this before composing a DISPENSER v0 create or a v2 refill, then pass the
    // amount as a customOutput to the oracle address:
    //
    //     const q = await explorer.getOracleFeeQuote({ oracleAddress, giveTick,
    //                                                  fiatCode, giveEscrow });
    //     if (q.valid && !q.belowDust)
    //         customOutputs.push({ address: q.oracleAddress, value: q.requiredFeeSats });
    //
    // The indexer computes this from the same code path it validates with, so an output
    // sized from the quote is accepted. Returns { valid, error, oracleAddress, blockTime,
    // requiredFeeNative, requiredFeeSats, belowDust, note }. A dispenser whose oracle has
    // published no effective price yet is rejected here and on chain: the oracle must have
    // prices set, and PRICE v1 quotes only become effective 24h after publication.
    async getOracleFeeQuote({ oracleAddress, giveCoin, giveTick, fiatCode, getCoin, giveEscrow, blockTime } = {}) {
        let q = new URLSearchParams();
        if (oracleAddress !== undefined && oracleAddress !== null) q.set('oracleAddress', String(oracleAddress));
        if (giveCoin      !== undefined && giveCoin      !== null) q.set('giveCoin',      String(giveCoin));
        if (giveTick      !== undefined && giveTick      !== null) q.set('giveTick',      String(giveTick));
        if (fiatCode      !== undefined && fiatCode      !== null) q.set('fiatCode',      String(fiatCode));
        if (getCoin       !== undefined && getCoin       !== null) q.set('getCoin',       String(getCoin));
        if (giveEscrow    !== undefined && giveEscrow    !== null) q.set('giveEscrow',    String(giveEscrow));
        if (blockTime     !== undefined && blockTime     !== null) q.set('blockTime',     String(blockTime));
        return this.get('/oraclefeequote?' + q.toString());
    },

    // Validity-first pre-flight for one action. Proxies to the indexer's read-only
    // `preflight`: "would the indexer accept this action?", decoupled from native-fee support.
    // Returns { supported, valid, status, error, guardInert, feeExempt, denied, blockIndex,
    //           blockTime, xchainFee, feeMode, feeTick, feeTokenBalance, feeAffordable }.
    //           `params` is the wire param array (without the ACTION name) or a pre-joined
    //           pipe string. noRetry is honored (best-effort pre-flight callers).
    // `feeMode` ('xchain' | 'native', optional) states how the transaction being composed will
    // settle the protocol fee; the verdict differs, because the XCHAIN mode debits the payer's
    // balance and the native mode pays a coin output. Omit it to get the chain's own
    // default mode (native on LTC/DOGE, the XCHAIN debit on BTC).
    async getPreflight({ action, params, source, feeMode, feeOutputs } = {}, opts = {}) {
        let q = new URLSearchParams();
        if (action !== undefined && action !== null) q.set('action', String(action));
        if (params !== undefined && params !== null) q.set('params', Array.isArray(params) ? params.join('|') : String(params));
        if (source !== undefined && source !== null) q.set('source', String(source));
        if (feeMode !== undefined && feeMode !== null) q.set('feeMode', String(feeMode));
        if (feeOutputs != null) q.set('feeOutputs', JSON.stringify(feeOutputs));
        let query = q.toString();
        // Send a large action (a long BATCH) as a JSON body; small ones keep the cacheable GET.
        if (query.length > PREFLIGHT_GET_MAX_QUERY) {
            const body = Object.fromEntries(q);
            if (feeOutputs != null) body.feeOutputs = feeOutputs;
            return this.post('/preflight', body, opts);
        }
        return this.get('/preflight?' + query, opts);
    },

    // Native-coin fee schedule + current oracle prices. Proxies to the indexer's `feeschedule`.
    async getFeeSchedule(opts = {}) {
        return this.get('/feeschedule', opts);
    },

    async getFeeQuoteExact(request = {}, opts = {}) {
        return this.get('/feequoteexact?' + feeQuoteQuery(request), opts);
    },
};
