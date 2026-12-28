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

const ContractClient = require('../../contract/client.js');

const { seg } = require('./path_segment.js');
const { readKeyedRow } = require('./keyed_contract_read.js');
const { coinTier, hasHttpScheme } = require('../../utils/endpoints.js');
const { SDKExplorerError } = require('../../utils/errors.js');
const { resolveRawFileMaxBytes } = require('../http_limits.js');
const coins = require('../../coins');

function actionIndexSegment(actionIndex) {
    const validNumber = Number.isSafeInteger(actionIndex) && actionIndex >= 0;
    const validString = typeof actionIndex === 'string' && /^[0-9]+$/.test(actionIndex);
    if (!validNumber && !validString)
        throw new SDKExplorerError('INVALID_ACTION_INDEX',
            'actionIndex must be a non-negative integer', { actionIndex });
    return seg(actionIndex);
}

function unwrapActionDetail(body) {
    if (!body) return null;
    let detail = body.data !== undefined && body.data !== null ? body.data : body;
    if (Array.isArray(detail)) detail = detail.length ? detail[0] : null;
    if (!detail || typeof detail !== 'object') return null;
    if (detail.action && typeof detail.action === 'object' && !Array.isArray(detail.action)
        && detail.action.action_index !== undefined) return detail.action;
    return detail;
}

module.exports = {
    async getFiles(query, type, opts = {}) {
        return this.get('/files/' + seg(query) + '/' + seg(type), opts);
    },

    /**
     * Get every FILE gated on a token ticker using the standard paging options.
     * Returns the explorer's `{ data, total, runtime }` envelope.
     */
    async getGatedFiles(tick, opts = {}) {
        return this.get('/files/' + seg(tick) + '/gate', opts);
    },

    // Coin-prefix for a sibling chain at THIS client's network tier:
    // RBTC client + 'DOGE' → 'RDOGE' (token-information-standard.md:
    // cross-chain action refs carry the base ticker; the tier is implied).
    siblingCoin(baseCoin) {
        if (!baseCoin) return this.coin;
        const upper = String(baseCoin).toUpperCase();
        if (!coins.ALLOWED_COINS.includes(upper))
            throw new SDKExplorerError('UNKNOWN_COIN',
                'coin must be one of ' + coins.ALLOWED_COINS.join(', '), { coin: baseCoin });
        return coinTier(this.coin) + upper;
    },

    // Absolute URL of a FILE action's raw bytes on this explorer: the
    // resolution target for TIS `data_ref` entries and on-chain TIS
    // documents (DESCRIPTION = action:<index> / action:<COIN>:<index>).
    // Pass `coin` (base ticker) for a sibling-chain reference. Pure string
    // builder, no request.
    fileRawUrl(actionIndex, coin = null) {
        let base = hasHttpScheme(this.baseUrl)
            ? this.baseUrl
            : 'http://' + this.baseUrl + ':' + this.port;
        return base.replace(/\/+$/, '') + '/' + seg(this.siblingCoin(coin)) +
            '/api/file/' + actionIndexSegment(actionIndex) + '/raw';
    },

    // Fetch the raw ciphertext bytes for a token-gated FILE action by
    // ACTION_INDEX. Returns a Buffer of the encrypted file bytes
    // ([12-byte nonce][ct][16-byte GCM tag]) ready for decryption with
    // the symmetric key from the corresponding MESSAGE handoff.
    // See xchain-documentation/protocol/token-gated-content.md.
    // options.maxBytes bounds the body; it defaults to the largest stored
    // file the protocol accepts rather than the JSON response cap.
    async getGatedFileRaw(actionIndex, coin = null, options = {}) {
        let url = '/' + seg(this.siblingCoin(coin)) + '/api/file/' + actionIndexSegment(actionIndex) + '/raw';
        if (this._readyHook) await this._readyHook();
        let self = this;
        let maxContentLength = resolveRawFileMaxBytes(options && options.maxBytes);
        try {
            if (self.hooks.onRequest)
                self.hooks.onRequest({ service: 'explorer', method: 'GET', url });
            let response = await self.client.get(url, { responseType: 'arraybuffer', maxContentLength });
            if (self.hooks.onResponse)
                self.hooks.onResponse({ service: 'explorer', method: 'GET', url, status: response.status });
            return Buffer.from(response.data);
        } catch (err) {
            if (self.hooks.onError)
                self.hooks.onError({ service: 'explorer', method: 'GET', url, error: err.message });
            self.handleError(err, url);
        }
    },

    async getFileAssembly(actionIndex, coin = null) {
        let url = '/' + seg(this.siblingCoin(coin)) + '/api/action/' + actionIndexSegment(actionIndex);
        if (this._readyHook) await this._readyHook();
        let self = this;
        try {
            if (self.hooks.onRequest)
                self.hooks.onRequest({ service: 'explorer', method: 'GET', url });
            let response = await self.client.get(url);
            if (self.hooks.onResponse)
                self.hooks.onResponse({ service: 'explorer', method: 'GET', url, status: response.status });
            self.recordFreshness(response);
            let detail = unwrapActionDetail(response.data);
            return detail && detail.multipart ? detail.multipart : null;
        } catch (err) {
            if (self.hooks.onError)
                self.hooks.onError({ service: 'explorer', method: 'GET', url, error: err.message });
            self.handleError(err, url);
        }
    },

    async getLinks(query, type, opts = {}) {
        return this.get('/links/' + seg(query) + '/' + seg(type), opts);
    },

    async getLists(query, type, opts = {}) {
        return this.get('/lists/' + seg(query) + '/' + seg(type), opts);
    },

    async getMessages(query, type, opts = {}) {
        return this.get('/messages/' + seg(query) + '/' + seg(type), opts);
    },

    async getMints(query, type, opts = {}) {
        return this.get('/mints/' + seg(query) + '/' + seg(type), opts);
    },

    async getOrders(query, type, opts = {}) {
        return this.get('/orders/' + seg(query) + '/' + seg(type), opts);
    },

    // Order lifecycle events, type ∈ {block, address}.
    async getOrderCancels(query, type, opts = {}) {
        return this.get('/order_cancels/' + seg(query) + '/' + seg(type), opts);
    },

    async getOrderEdits(query, type, opts = {}) {
        return this.get('/order_edits/' + seg(query) + '/' + seg(type), opts);
    },

    async getOrderExpires(query, type, opts = {}) {
        return this.get('/order_expires/' + seg(query) + '/' + seg(type), opts);
    },

    // Completed order matches (auto-matched counter-orders). The explorer
    // route keys matches by block, so type is 'block'.
    async getOrderMatches(query, type = 'block', opts = {}) {
        if (query)
            return this.get('/order_matches/' + seg(query) + '/' + seg(type), opts);
        return this.get('/order_matches', opts);
    },

    async getSends(query, type, opts = {}) {
        return this.get('/sends/' + seg(query) + '/' + seg(type), opts);
    },

    async getSleeps(query, type, opts = {}) {
        return this.get('/sleeps/' + seg(query) + '/' + seg(type), opts);
    },

    async getSwaps(query, type, opts = {}) {
        return this.get('/swaps/' + seg(query) + '/' + seg(type), opts);
    },

    // Swap lifecycle events, type ∈ {block, address}.
    async getSwapCancels(query, type, opts = {}) {
        return this.get('/swap_cancels/' + seg(query) + '/' + seg(type), opts);
    },

    async getSwapEdits(query, type, opts = {}) {
        return this.get('/swap_edits/' + seg(query) + '/' + seg(type), opts);
    },

    async getSwapExpires(query, type, opts = {}) {
        return this.get('/swap_expires/' + seg(query) + '/' + seg(type), opts);
    },

    // Completed swap matches (two auto-matched counter-swaps). The explorer
    // route keys matches by block, so type is 'block'.
    async getSwapMatches(query, type = 'block', opts = {}) {
        if (query)
            return this.get('/swap_matches/' + seg(query) + '/' + seg(type), opts);
        return this.get('/swap_matches', opts);
    },

    async getSweeps(query, type, opts = {}) {
        return this.get('/sweeps/' + seg(query) + '/' + seg(type), opts);
    },


    /*
     *  Price Methods
     */

    // PRICE v0 validator COIN/FIAT snapshots + v1 user TOKEN/FIAT oracle,
    // type ∈ {block, address, source, token}.
    async getPrices(query, type, opts = {}) {
        if (query)
            return this.get('/prices/' + seg(query) + '/' + seg(type), opts);
        return this.get('/prices', opts);
    },

    // Oracle price-snapshot rounds, type ∈ {pair, round, status}.
    async getPriceSnapshots(query, type, opts = {}) {
        if (query)
            return this.get('/price_snapshots/' + seg(query) + '/' + seg(type), opts);
        return this.get('/price_snapshots', opts);
    },


    /*
     *  Contract / VM Methods
     */

    async getContract(contractActionIndex) {
        return this.get('/contract/' + seg(contractActionIndex));
    },

    // Read-only contract execution preview with would-be effects.
    async simulateContractCall(contractActionIndex, { method, params, caller } = {}, opts = {}) {
        return this.post('/contract/' + seg(contractActionIndex) + '/call', {
            method,
            params: Array.isArray(params) ? params : [],
            caller: caller || null,
        }, opts);
    },

    // Read a contract's declared permissions manifest (programmable policy layer),
    // normalized to camelCase for JS/wallet consumers. The explorer serves the
    // manifest as snake_case fields on the /contract/{idx} response
    // (`permissions`: string[]|null, `max_take_bps`: number|null). Returns
    //   { permissions: string[]|null, maxTakeBps: number|null }
    // permissions=null → no declared allowlist (unrestricted); maxTakeBps=null →
    // the global cap applies. `permissionsError: true` is added when the explorer
    // reports permissions_error or the permissions value is unreadable.
    async getContractManifest(contractActionIndex) {
        let info = await this.getContract(contractActionIndex);
        let manifest = ContractClient.parseManifest(info);
        if (manifest.permissionsError)
            return { ...manifest, permissionsError: true };
        return manifest;
    },

    async getContracts(query, type, opts = {}) {
        if (query)
            return this.get('/contracts/' + seg(query) + '/' + seg(type), opts);
        return this.get('/contracts', opts);
    },

    async getContractState(contractActionIndex, key) {
        if (key)
            return readKeyedRow(this, '/contract/' + seg(contractActionIndex) + '/state/' + seg(key), 'state_key', key);
        return this.get('/contract/' + seg(contractActionIndex) + '/state');
    },

    async getContractBalance(contractActionIndex, tick) {
        if (tick)
            return readKeyedRow(this, '/contract/' + seg(contractActionIndex) + '/balance/' + seg(tick), 'tick', tick);
        return this.get('/contract/' + seg(contractActionIndex) + '/balance');
    },

    async getExecution(executionActionIndex) {
        return this.get('/execution/' + seg(executionActionIndex));
    },

    // The explorer's filtered executions route is /executions/{QUERY}/{TYPE}
    // (type in block|address|contract); the type segment is required, so a
    // query-only path 404s. Thread type like the sibling helpers (getContracts,
    // getContractStakes), defaulting to 'contract' (the common: list a contract's
    // executions by its action index).
    // Action index 0 is a real index, so only an absent query (undefined, null or
    // an empty string) takes the unfiltered route.
    async getExecutions(query, type = 'contract', opts = {}) {
        if (query !== undefined && query !== null && query !== '')
            return this.get('/executions/' + seg(query) + '/' + seg(type), opts);
        return this.get('/executions', opts);
    },

    async getDeposits(query, type, opts = {}) {
        return this.get('/deposits/' + seg(query) + '/' + seg(type), opts);
    },

    async getWithdrawals(query, type, opts = {}) {
        return this.get('/withdrawals/' + seg(query) + '/' + seg(type), opts);
    },
};
