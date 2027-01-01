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

const axios = require('axios');
const { SDKExplorerError, SDKRateLimitedError } = require('../../utils/errors.js');
const { withRetry, isRetryable, getRetryAfterSeconds } = require('../../utils/retry.js');
const { coinPrefix, hasHttpScheme, isHttpsUrl } = require('../../utils/endpoints.js');
const { getSupportedNetworks } = require('../../protocol/networks.js');
const { HTTP_MAX_CONTENT_BYTES, isResponseTooLarge } = require('../http_limits.js');

// (Coin prefix mapping lives in endpoints.coinPrefix, single source of truth,
//  shared with the public-default resolution.)

// Marker each response body arrived with, keyed by the body object itself, so a
// reader that holds a body can learn how fresh THAT response was even after a
// later response has replaced the client-wide record.
const bodyFreshness = new WeakMap();

const HEADER_GROUPS = new Set(['common', 'delete', 'get', 'head', 'post', 'put', 'patch', 'options']);

function cloneParsedBody(value, seen = new Map()) {
    if (value === null || typeof value !== 'object') return value;
    if (seen.has(value)) return seen.get(value);
    if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) return Buffer.from(value);
    if (value instanceof Date) return new Date(value.getTime());
    if (value instanceof ArrayBuffer) return value.slice(0);
    if (ArrayBuffer.isView(value)) return new value.constructor(value);

    const copy = Array.isArray(value) ? [] : {};
    seen.set(value, copy);
    for (const key of Object.keys(value)) copy[key] = cloneParsedBody(value[key], seen);
    return copy;
}

function cloneBodyWithFreshness(body) {
    const copy = cloneParsedBody(body);
    const freshness = body && typeof body === 'object' ? bodyFreshness.get(body) : null;
    if (freshness && copy && typeof copy === 'object') bodyFreshness.set(copy, freshness);
    return copy;
}

function applyHeaders(target, headers) {
    if (!headers || typeof headers !== 'object') return;
    const values = typeof headers.toJSON === 'function' ? headers.toJSON() : headers;
    for (const [name, value] of Object.entries(values)) {
        if (value === undefined || value === null) continue;
        target[String(name).toLowerCase()] = Array.isArray(value) ? value.map(String).join(', ') : String(value);
    }
}

function getHeaderKey(client) {
    const defaults = client.defaults && client.defaults.headers || {};
    const headers = {};
    applyHeaders(headers, defaults.common);
    applyHeaders(headers, defaults.get);
    for (const [name, value] of Object.entries(defaults)) {
        if (!HEADER_GROUPS.has(String(name).toLowerCase())) applyHeaders(headers, { [name]: value });
    }
    return Object.keys(headers).sort().map(name => [name, headers[name]]);
}

async function performGet(self, url, opts, params) {
    let onRetry = self.hooks.onRetry ? (attempt, delay, err) => {
        self.hooks.onRetry({ service: 'explorer', method: 'GET', url, attempt, delay, error: err.message, status: err.response ? err.response.status : null });
    } : null;

    const retryConfig = (self.retry === false || (opts && opts.noRetry)) ? { maxRetries: 0 } : self.retry;

    try {
        return await withRetry(async () => {
            if (self.hooks.onRequest)
                self.hooks.onRequest({ service: 'explorer', method: 'GET', url });
            try {
                const response = await self.client.get(url, { params,
                    timeout: opts.timeoutMs ?? self.timeout, signal: opts.signal });
                if (self.hooks.onResponse)
                    self.hooks.onResponse({ service: 'explorer', method: 'GET', url, status: response.status });
                self.recordFreshness(response);
                return response.data;
            } catch (err) {
                if (self.hooks.onError)
                    self.hooks.onError({ service: 'explorer', method: 'GET', url, error: err.message });
                if (isRetryable(err)) throw err;
                self.handleError(err, url);
            }
        }, retryConfig, onRetry);
    } catch (err) {
        if (err instanceof SDKExplorerError) throw err;
        self.handleError(err, url);
    }
}

module.exports = {
    // (Re)build the axios client + keep-alive agent for the current target.
    // Picks an https agent for https bases (axios ignores httpAgent on https),
    // so connection pooling applies to public hosts too.
    buildClient() {
        let pool   = this._pool;
        let baseURL = hasHttpScheme(this.baseUrl) ? this.baseUrl : 'http://' + this.baseUrl + ':' + this.port;
        let isHttps = isHttpsUrl(baseURL);
        // An injected agent wins. The desktop wallet routes its traffic
        // through a SOCKS5 proxy when the user turns on Tor routing, and
        // that is expressed as pre-built agents because a SOCKS tunnel is a
        // different way of opening the socket, not a pool tuning knob.
        // http and https are separate because axios needs the matching one.
        // Everything else keeps the pooled default, unchanged.
        let Agent  = isHttps ? require('https').Agent : require('http').Agent;
        this._agent = (isHttps ? pool.httpsAgent : pool.httpAgent) || new Agent({
            keepAlive:      pool.keepAlive !== undefined ? pool.keepAlive : true,
            keepAliveMsecs: pool.keepAliveMsecs || 1000,
            maxSockets:     pool.maxSockets || 10,
            maxFreeSockets: pool.maxFreeSockets || 5
        });
        this.client = axios.create({
            baseURL: baseURL,
            proxy: false,
            maxRedirects: 0,
            maxContentLength: HTTP_MAX_CONTENT_BYTES,
            timeout: this.timeout,
            headers: { 'Content-Type': 'application/json' },
            httpAgent:  isHttps ? undefined : this._agent,
            httpsAgent: isHttps ? this._agent : undefined
        });
    },

    // Repoint this client at a new host/port (used by hub-discovery overlay).
    // No-ops if nothing changed so in-flight callers keep a stable client.
    setBase(url, port) {
        if (!url && !port) return;
        let newUrl  = url  || this.baseUrl;
        let newPort = port || this.port;
        if (newUrl === this.baseUrl && newPort === this.port) return;
        this.baseUrl = newUrl;
        this.port    = newPort;
        this.buildClient();
    },

    deriveCoinPrefix(network) {
        if (!network) return 'BTC';
        let prefix = coinPrefix(network);
        if (!prefix)
            throw new SDKExplorerError('INVALID_NETWORK', 'Unknown network: ' + network + '. Valid: ' + getSupportedNetworks().join(', '), { network });
        return prefix;
    },

    buildParams(opts = {}) {
        let params = {};
        if (opts.page !== undefined)        params.page = opts.page;
        if (opts.limit !== undefined)       params.limit = opts.limit;
        if (opts.legs !== undefined)        params.legs = opts.legs;
        if (opts.sortorder !== undefined)   params.sortorder = opts.sortorder;
        if (opts.start !== undefined)       params.start = opts.start;
        if (opts.length !== undefined)      params.length = opts.length;
        if (opts.tick !== undefined)        params.tick = opts.tick;
        if (opts.txid !== undefined)        params.txid = opts.txid;
        if (opts.blockIndex !== undefined)  params.blockIndex = opts.blockIndex;
        // SPV proof / checkpoint-range selectors (proof/balance + proof/validator-set
        // take ?height=, checkpoints/range takes ?from=&to=).
        if (opts.from !== undefined)        params.from = opts.from;
        if (opts.to !== undefined)          params.to = opts.to;
        if (opts.height !== undefined)      params.height = opts.height;
        // Keyset cursors from a prior page's next_before/next_after. Pass one, not both:
        // the explorer refuses both (or a cursor on a list without keyset paging) with a 400.
        if (opts.before !== undefined)      params.before = opts.before;
        if (opts.after !== undefined)       params.after = opts.after;
        return params;
    },

    async get(path, opts = {}) {
        if (this._readyHook) await this._readyHook();
        const url = '/' + this.coin + '/api' + path;
        const params = this.buildParams(opts);
        if (!this.dedupeInFlight || opts.signal) return performGet(this, url, opts, params);

        const fullUrl = this.client.getUri({ method: 'get', url, params });
        const key = JSON.stringify(['GET', fullUrl, getHeaderKey(this.client),
            opts.timeoutMs, opts.noRetry]);
        let entry = this._inFlightGets.get(key);
        if (!entry) {
            entry = { callers: 0, promise: performGet(this, url, opts, params) };
            this._inFlightGets.set(key, entry);
            const clear = () => {
                if (this._inFlightGets.get(key) === entry) this._inFlightGets.delete(key);
            };
            entry.promise.then(clear, clear);
        }
        entry.callers += 1;
        const body = await entry.promise;
        return entry.callers > 1 ? cloneBodyWithFreshness(body) : body;
    },

    // POST twin of get, for the batch reads: the same ready hook, retry
    // policy, hooks, freshness record and error typing, so a caller cannot tell
    // the two transports apart by how a failure arrives. Retrying is safe here
    // because the only bodies the SDK posts to the explorer are reads.
    async post(path, body, opts = {}) {
        if (this._readyHook) await this._readyHook();
        let url = '/' + this.coin + '/api' + path;
        let self = this;

        let onRetry = this.hooks.onRetry ? (attempt, delay, err) => {
            // `status` lets a hook tell a rate limit from a 5xx without parsing
            // the message; null for a transport error that never got a response.
            this.hooks.onRetry({ service: 'explorer', method: 'POST', url, attempt, delay, error: err.message, status: err.response ? err.response.status : null });
        } : null;

        // Same escape hatches as get: retry === false on the client, or
        // opts.noRetry per call. noRetry is not a query param, so buildParams
        // (whitelist) ignores it.
        let retryConfig = (this.retry === false || (opts && opts.noRetry)) ? { maxRetries: 0 } : this.retry;

        try {
            return await withRetry(async () => {
                if (self.hooks.onRequest)
                    self.hooks.onRequest({ service: 'explorer', method: 'POST', url });
                try {
                    let response = await self.client.post(url, body, { params: self.buildParams(opts),
                        timeout: opts.timeoutMs ?? self.timeout, signal: opts.signal });
                    if (self.hooks.onResponse)
                        self.hooks.onResponse({ service: 'explorer', method: 'POST', url, status: response.status });
                    self.recordFreshness(response);
                    return response.data;
                } catch (err) {
                    if (self.hooks.onError)
                        self.hooks.onError({ service: 'explorer', method: 'POST', url, error: err.message });
                    // Re-throw raw error so withRetry can inspect retryability; wrap only when not retryable
                    if (isRetryable(err)) throw err;
                    self.handleError(err, url);
                }
            }, retryConfig, onRetry);
        } catch (err) {
            // After all retries, wrap any raw (non-SDK) error into a typed SDKExplorerError
            if (err instanceof SDKExplorerError) throw err;
            self.handleError(err, url);
        }
    },

    // Freshness of the explorer's indexed tip, as the explorer stamps it on
    // every data response: the XChain-Freshness / XChain-Tip-Block /
    // XChain-Tip-Age-S headers on all of them, plus a `freshness` body object
    // while the tip is stale. The explorer serves a stale coin rather than
    // refusing it, so this is how a consumer learns that what it just read is a
    // true record up to a tip that is behind. A response with no marker (an
    // older explorer) leaves the record untouched.
    recordFreshness(response) {
        let headers = (response && response.headers) || {};
        let marker  = headers['xchain-freshness'];
        let body    = response && response.data;
        let inBody  = (body && typeof body === 'object' && !Array.isArray(body) && body.freshness && typeof body.freshness === 'object') ? body.freshness : null;
        if (marker === undefined && !inBody) return null;
        let stale = inBody ? inBody.stale === true : String(marker).toLowerCase() === 'stale';
        let num   = (v) => (v === undefined || v === null || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
        const record = {
            stale,
            tipBlock:      inBody && inBody.tip_block !== undefined ? num(inBody.tip_block) : num(headers['xchain-tip-block']),
            tipAgeSeconds: inBody && inBody.tip_age_seconds !== undefined ? num(inBody.tip_age_seconds) : num(headers['xchain-tip-age-s']),
            replicaHalted: inBody && typeof inBody.replica_halted === 'boolean' ? inBody.replica_halted : null,
            observedAt:    Date.now()
        };
        this._freshness = record;
        if (body && typeof body === 'object') bodyFreshness.set(body, record);
        return record;
    },

    // The last freshness marker this client saw, or null before any marked
    // response has arrived. { stale, tipBlock, tipAgeSeconds, replicaHalted,
    // observedAt }. Read this after a balance or history call to tell
    // served-and-current from served-and-behind; sdk.freshness() is the same
    // record, and sdk.assertFresh() turns a stale one into a typed error for
    // the paths that must not build on it. Given a body this client returned,
    // it answers with the marker of the response that carried that body, which
    // a later response cannot replace; any other argument reads the last marker.
    freshness(body = null) {
        const own = body && typeof body === 'object' ? bodyFreshness.get(body) : null;
        const record = own || this._freshness;
        return record ? Object.assign({}, record) : null;
    },

    handleError(err, url) {
        // A timeout can fire after the headers arrived (a stalled body): axios then rejects
        // with the 2xx response still attached, as ECONNABORTED or as ERR_BAD_RESPONSE
        // "stream has been aborted". A success status is never the failure, so it is a
        // timeout when the stream was aborted and a network failure otherwise.
        if (isResponseTooLarge(err)) {
            throw new SDKExplorerError('EXPLORER_RESPONSE_TOO_LARGE', 'Explorer response exceeded the size limit: ' + err.message, { url, error: err.message });
        }
        const status = err.response ? err.response.status : 0;
        const stalledBody = status > 199 && status < 300;
        if (stalledBody && !/abort|timeout/i.test(String(err.message))) {
            throw new SDKExplorerError('EXPLORER_NETWORK', 'Explorer response failed after HTTP ' + status + ': ' + err.message, { url, error: err.message });
        }
        if (err.code === 'ECONNABORTED' || stalledBody) {
            throw new SDKExplorerError('EXPLORER_TIMEOUT', 'Explorer request timed out: ' + url, { url, timeout: this.timeout });
        }
        if (err.response) {
            const freshness = this.recordFreshness(err.response);
            // A 429 reaching here already survived retry.js's honoured wait, so
            // it is the caller's to handle. Keep the "Explorer returned HTTP
            // 429 for <url>" prefix byte-exact: integrators (and the wallet's
            // message-regex fallback) match on it.
            if (err.response.status === 429) {
                let seconds = getRetryAfterSeconds(err);
                throw new SDKRateLimitedError(
                    'Explorer returned HTTP 429 for ' + url + (seconds === null ? '' : '; retry after ' + seconds + ' seconds'),
                    { service: 'explorer', status: 429, retryAfterSeconds: seconds, url, data: err.response.data }
                );
            }
            throw new SDKExplorerError(
                'EXPLORER_HTTP_' + err.response.status,
                'Explorer returned HTTP ' + err.response.status + ' for ' + url,
                { url, status: err.response.status, data: err.response.data, freshness }
            );
        }
        throw new SDKExplorerError('EXPLORER_NETWORK', 'Explorer request failed: ' + err.message, { url, error: err.message });
    },
};
