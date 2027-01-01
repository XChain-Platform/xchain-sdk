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
 * XChain Platform SDK - Explorer Client
 *
 * HTTP client wrapping the xchain-explorer REST API endpoints
 *
 ********************************************************************/

const { SDKExplorerError } = require('../../utils/errors.js');

// The explorer's batch reads answer 400 above 20 addresses in one body, so the
// client refuses the same ceiling before spending a request (and, on a wallet
// under an edge limiter, before spending a rate-limit token).
const BATCH_ADDRESS_LIMIT = 20;

// Above this many query characters a pre-flight goes as POST to the explorer's same
// /preflight route: a longer GET line is refused by common proxies near 8 KiB and by
// Node at 16 KiB, before the explorer's own size check ever runs.
const PREFLIGHT_GET_MAX_QUERY = 6144;
// Same switch for /feequote: past this many query characters getFeeQuote sends POST.
const FEE_QUOTE_POST_THRESHOLD = PREFLIGHT_GET_MAX_QUERY;

const { seg } = require('./path_segment.js');

module.exports = {
    /*
     *  Balance & Address Methods
     */

    async getBalances(address, opts = {}) {
        return this.get('/balances/' + seg(address), opts);
    },

    // Shared by both batch reads. A caller's own malformed list is refused here
    // rather than at the explorer, so a bug in a polling loop cannot spend a
    // request (or a rate-limit token) to be told what the client already knows.
    assertBatchAddresses(addresses) {
        let ok = Array.isArray(addresses)
            && addresses.length > 0
            && addresses.length <= BATCH_ADDRESS_LIMIT
            && addresses.every(a => typeof a === 'string');
        if (ok) return;
        throw new SDKExplorerError(
            'INVALID_ADDRESSES',
            'addresses must be a non-empty array of at most ' + BATCH_ADDRESS_LIMIT + ' address strings',
            { count: Array.isArray(addresses) ? addresses.length : null }
        );
    },

    // The batch route answers 200 only with one entry per requested address, so
    // a 200 whose body lacks the first address is not the route at all: an
    // explorer that predates it hands every unknown POST to its JSON-RPC router,
    // which answers a -32600 error object at HTTP 200 (measured on a live
    // 0.15.3 explorer), never a 404. That shape becomes the typed
    // EXPLORER_BATCH_UNSUPPORTED so a caller can fall back to the per-address
    // reads instead of parsing an RPC error as balances.
    assertBatchBody(body, addresses, url) {
        if (body && typeof body === 'object' && !Array.isArray(body) && Object.prototype.hasOwnProperty.call(body, addresses[0])) return body;
        throw new SDKExplorerError(
            'EXPLORER_BATCH_UNSUPPORTED',
            'Explorer does not serve ' + url + ': the answer carried no entry for the requested addresses',
            { url, data: body }
        );
    },

    // One request for up to 20 addresses, answered keyed by address with the
    // same bodies as the per-address reads (see the explorer's batch route).
    // An explorer without the route surfaces as EXPLORER_BATCH_UNSUPPORTED (or
    // EXPLORER_HTTP_404 from a deployment that 404s unknown POSTs): either is
    // the wallet's feature-detection signal.
    async getBalancesBatch(addresses, opts = {}) {
        this.assertBatchAddresses(addresses);
        let body = await this.post('/balances', { addresses }, opts);
        return this.assertBatchBody(body, addresses, '/' + this.coin + '/api/balances');
    },

    async getAddress(address, opts = {}) {
        return this.get('/address/' + seg(address), opts);
    },

    async getPublicKey(address) {
        return this.get('/pubkey/' + seg(address));
    },

    async getHolders(tick, opts = {}) {
        return this.get('/holders/' + seg(tick), opts);
    },

    async getCredits(query, type, opts = {}) {
        return this.get('/credits/' + seg(query) + '/' + seg(type, 'type'), opts);
    },

    async getDebits(query, type, opts = {}) {
        return this.get('/debits/' + seg(query) + '/' + seg(type, 'type'), opts);
    },

    async getEscrows(query, type, opts = {}) {
        return this.get('/escrows/' + seg(query) + '/' + seg(type, 'type'), opts);
    },

    /*
     *  Token Methods
     */

    // Raw token read. The row arrives NESTED as { info: { tick, tick_id, ... } }
    // (some deployments answer a one-element array of that envelope), and a tick
    // that does not exist answers HTTP 404, which surfaces here as a thrown
    // SDKExplorerError with code EXPLORER_HTTP_404. Use findToken/tokenExists
    // for an existence check; see those for why the obvious ones are wrong.
    async getToken(tick, opts = {}) {
        return this.get('/token/' + seg(tick), opts);
    },

    // The token's info record, or null when the tick does not exist.
    //
    // getToken()'s two surprises defeat the two checks a caller reaches for
    // first: reading `row.tick` off the top level reports every EXISTING token
    // absent (the fields live under .info), and "call it, treat a throw or an
    // empty body as absent" throws on every MISSING one (404, not an empty
    // 200). findToken unwraps the envelope and answers null for that 404.
    //
    // Only the 404 becomes null. A network failure, timeout, 429 or 5xx still
    // throws, because "the explorer could not answer" is not "the token does
    // not exist" and silently collapsing the two mints tokens over a blip.
    async findToken(tick, opts = {}) {
        let token;
        try {
            token = await this.getToken(tick, opts);
        } catch (err) {
            let status = err && err.details ? err.details.status : undefined;
            if (status === 404 || (err && err.code === 'EXPLORER_HTTP_404')) return null;
            throw err;
        }
        let info = token && (Array.isArray(token) ? (token[0] || {}).info : token.info);
        return (info && typeof info === 'object') ? info : null;
    },

    // Existence check that does not throw on a missing tick. Same error policy
    // as findToken: absent is false, unreachable still throws.
    async tokenExists(tick, opts = {}) {
        return (await this.findToken(tick, opts)) !== null;
    },

    // Current official-token roster of a project tick (protocol/Project_Registry.md).
    // The explorer 400s when the tick has no owner-attested roster.
    async getProject(tick) {
        return this.get('/project/' + seg(tick));
    },

    async getTokens(query, type, opts = {}) {
        return this.get('/tokens/' + seg(query) + '/' + seg(type), opts);
    },

    async getIssues(query, type, opts = {}) {
        return this.get('/issues/' + seg(query) + '/' + seg(type), opts);
    },

    /*
     *  Transaction & History Methods
     */

    async getTransaction(query, type) {
        return this.get('/transaction/' + seg(query) + '/' + seg(type));
    },

    async getAction(actionIndex) {
        return this.get('/action/' + seg(actionIndex));
    },

    async getActions(params = {}) {
        return this.get('/actions', params);
    },

    async getBlock(blockIndex) {
        return this.get('/block/' + seg(blockIndex));
    },

    async getHistory(query, type, opts = {}) {
        return this.get('/history/' + seg(query) + '/' + seg(type), opts);
    },


    /*
     *  ACTION-Specific Query Methods
     */

    async getAddresses(query, type, opts = {}) {
        return this.get('/addresses/' + seg(query) + '/' + seg(type), opts);
    },

    async getAirdrops(query, type, opts = {}) {
        return this.get('/airdrops/' + seg(query) + '/' + seg(type), opts);
    },

    async getBatches(query, type, opts = {}) {
        return this.get('/batches/' + seg(query) + '/' + seg(type), opts);
    },

    async getBroadcasts(query, type, opts = {}) {
        return this.get('/broadcasts/' + seg(query) + '/' + seg(type), opts);
    },

    async getCallbacks(query, type, opts = {}) {
        return this.get('/callbacks/' + seg(query) + '/' + seg(type), opts);
    },

    // Betting markets. type is one of block | address | source | token
    // | status, matching the explorer route map. `source` filters by the market's
    // oracle; `address` matches any participant.
    //
    // The unfiltered branch is REQUIRED, not a convenience: the explorer
    // registers `/bet_feeds` alongside `/bet_feeds/{QUERY}/{TYPE}`, and without
    // this guard a caller asking for every market interpolates the literals and
    // requests `/bet_feeds/null/null`, which 404s. That is what the wallet's "All
    // markets" filter did on every click, and no unit test could see it because
    // the SDK suite mocks this client and its consumers mock the SDK. Same shape
    // as getPrices/getVotes.
    async getBetFeeds(query, type, opts = {}) {
        if (query)
            return this.get('/bet_feeds/' + seg(query) + '/' + seg(type), opts);
        return this.get('/bet_feeds', opts);
    },

    // One market by its FEED_ACTION_INDEX: the feed row, per-outcome pool totals,
    // bet counts, and the status timeline.
    async getBetFeed(index, opts = {}) {
        return this.get('/bet_feed/' + seg(index), opts);
    },

    // Bets, type is one of block | address | feed | token | status.
    // Unfiltered branch for the same reason as getBetFeeds above: the explorer
    // registers a bare `/bets` route, and interpolating a null query 404s. Fixed
    // in the same pass because it is the identical latent defect, not because a
    // caller has hit it yet.
    async getBets(query, type, opts = {}) {
        if (query)
            return this.get('/bets/' + seg(query) + '/' + seg(type), opts);
        return this.get('/bets', opts);
    },

    // An oracle's track record: markets resolved / voided / cancelled / expired,
    // fees earned, active markets. This is the v0 reputation system in full, and
    // it is per-ADDRESS: an oracle can start fresh from a new address at any
    // time, so an empty record means unknown, never safe (BET.md trust model).
    async getOracleStats(address, opts = {}) {
        return this.get('/oracle/' + seg(address), opts);
    },

    async getDestroys(query, type, opts = {}) {
        return this.get('/destroys/' + seg(query) + '/' + seg(type), opts);
    },

    async getCoinpays(query, type, opts = {}) {
        return this.get('/coinpays/' + seg(query) + '/' + seg(type), opts);
    },

    async getCoinpayExpires(query, type, opts = {}) {
        return this.get('/coinpay_expires/' + seg(query) + '/' + seg(type), opts);
    },

    async getCoinpayObligations(query, type, opts = {}) {
        return this.get('/coinpay_obligations/' + seg(query) + '/' + seg(type), opts);
    },

    // The address-typed obligations read for up to 20 addresses in one request,
    // answered keyed by address. Same feature-detection signal as the balances
    // batch on an explorer that predates the route.
    async getCoinpayObligationsBatch(addresses, opts = {}) {
        this.assertBatchAddresses(addresses);
        let body = await this.post('/coinpay_obligations', { addresses }, opts);
        return this.assertBatchBody(body, addresses, '/' + this.coin + '/api/coinpay_obligations');
    },

    async getDispensers(query, type, opts = {}) {
        return this.get('/dispensers/' + seg(query) + '/' + seg(type), opts);
    },

    async getDispenses(query, type, opts = {}) {
        return this.get('/dispenses/' + seg(query) + '/' + seg(type), opts);
    },

    // Dispenser lifecycle events, type ∈ {block, address}.
    async getDispenserCancels(query, type, opts = {}) {
        return this.get('/dispenser_cancels/' + seg(query) + '/' + seg(type), opts);
    },

    async getDispenserCloses(query, type, opts = {}) {
        return this.get('/dispenser_closes/' + seg(query) + '/' + seg(type), opts);
    },

    async getDispenserExpires(query, type, opts = {}) {
        return this.get('/dispenser_expires/' + seg(query) + '/' + seg(type), opts);
    },

    async getDispenserEdits(query, type, opts = {}) {
        return this.get('/dispenser_edits/' + seg(query) + '/' + seg(type), opts);
    },

    async getDividends(query, type, opts = {}) {
        return this.get('/dividends/' + seg(query) + '/' + seg(type), opts);
    },

    async getFees(query, type, opts = {}) {
        return this.get('/fees/' + seg(query) + '/' + seg(type), opts);
    },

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
};
