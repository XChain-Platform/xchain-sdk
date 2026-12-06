/* Copyright © 2025–2026 Dankest, LLC. SPDX-License-Identifier: AGPL-3.0-or-later.
 * The shipped API and its tests must share these request-guard implementations. */

'use strict';

const crypto = require('crypto');
const Config = require('../config.js');
const { safeTokenEqual } = require('./safe_compare.js');

/* Accept only a positive whole-string batch cap; malformed input, zero, and
 * unsafe integers fall back to 20 so the cap cannot fail open. */
function resolveMaxBatch(env = { SDK_API_MAX_BATCH: Config.env.sdkApiMaxBatch() }) {
    const n = parseWholeNumber(env.SDK_API_MAX_BATCH);
    return (n !== null && n > 0) ? n : 20;
}

/* Parse the entire value as a safe, non-negative base-10 integer; return null
 * for malformed input so callers can distinguish it from the 0 off switch. */
function parseWholeNumber(raw) {
    const s = String(raw ?? '').trim();
    if (!/^\d+$/.test(s)) return null;
    const n = Number(s);
    return Number.isSafeInteger(n) ? n : null;
}

/* Accept only a whole-string request limit; malformed input falls back to 300,
 * and an explicit 0 is the only value that disables rate limiting. */
function resolveRateLimit(env = { SDK_API_RATE_LIMIT: Config.env.sdkApiRateLimit() }) {
    const n = parseWholeNumber(env.SDK_API_RATE_LIMIT);
    return (n === null) ? 300 : n;
}

/* Accept only a positive whole-string rate window; malformed input and zero
 * fall back to 60000ms so truncation cannot create near-empty windows. */
function resolveRateWindowMs(env = { SDK_API_RATE_WINDOW_MS: Config.env.sdkApiRateWindowMs() }) {
    const n = parseWholeNumber(env.SDK_API_RATE_WINDOW_MS);
    return (n === null || n === 0) ? 60000 : n;
}

/* Mount before authentication and routing so the call-count cap bounds
 * unauthenticated batch fan-out before any element is dispatched. */
function batchCapMiddleware(maxBatch) {
    return function batchCap(req, res, next) {
        if (Array.isArray(req.body) && req.body.length > maxBatch)
            return res.status(400).json({
                jsonrpc: '2.0', id: null,
                error: {
                    code: -32600,
                    message: 'Invalid Request: batch of ' + req.body.length +
                             ' calls exceeds the maximum of ' + maxBatch
                }
            });
        next();
    };
}

// Answer a rate-limit refusal: HTTP 429, a Retry-After header, and the -32005 JSON-RPC error.
function refuseTooManyRequests(res, retryAfter, message) {
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({
        jsonrpc: '2.0', id: null,
        error: { code: -32005, message }
    });
}

/* Before authentication, hash accepted credentials into uncapped buckets; bucket
 * others by source, cap anonymous buckets, and prune in expiry order. Both caps apply. */
function rateLimitMiddleware({ limit, windowMs, isCredential, maxAnonBuckets = 10000 }) {
    const buckets = new Map();
    let anonCount = 0;
    const accepts = (typeof isCredential === 'function') ? isCredential : () => false;
    const dropBucket = (k, b) => { buckets.delete(k); if (b.anon) anonCount -= 1; };
    const rateLimit = function rateLimit(req, res, next) {
        if (limit <= 0) return next();                    // 0 disables
        const header = req.headers['authorization'];
        const token  = (typeof header === 'string' && header.startsWith('Bearer ')) ? header.slice(7) : null;
        const anon   = !(token && accepts(token) === true);
        const ident  = anon
            ? ('a:' + (req.ip || (req.socket && req.socket.remoteAddress) || 'unknown'))
            : ('k:' + token);
        const key    = crypto.createHash('sha256').update(ident).digest('hex');

        // Prune expired buckets from the front only (insertion order is expiry order)
        const now = Date.now();
        for (const [k, b] of buckets) {
            if (b.resetAt > now) break;
            dropBucket(k, b);
        }

        let bucket = buckets.get(key);
        if (!bucket || bucket.resetAt <= now) {
            // Re-insert at the end so a backward clock step cannot strand an expired bucket mid-map
            if (bucket) dropBucket(key, bucket);
            // Refuse a NEW anonymous address at the cap; credential buckets are never capped
            if (anon && anonCount >= maxAnonBuckets) {
                const oldest = buckets.values().next().value;
                const retryAfter = Math.max(1, Math.ceil(((oldest ? oldest.resetAt : now + windowMs) - now) / 1000));
                return refuseTooManyRequests(res, retryAfter,
                    'Too many requests: the rate limiter is at capacity for anonymous callers. Retry after ' + retryAfter + 's.');
            }
            bucket = { count: 0, resetAt: now + windowMs, anon };
            buckets.set(key, bucket);
            if (anon) anonCount += 1;
        }
        bucket.count += 1;
        if (bucket.count > limit) {
            const retryAfter = Math.ceil((bucket.resetAt - now) / 1000);
            return refuseTooManyRequests(res, retryAfter,
                'Too many requests: limit is ' + limit +
                ' per ' + windowMs + 'ms. Retry after ' + retryAfter + 's.');
        }
        next();
    };
    rateLimit.buckets = buckets;
    return rateLimit;
}

/* Between guards and routing, inspect every call; only ping and absent methods bypass
 * auth, while non-string methods fail closed without invoking string operations. */
function authGateMiddleware({ apiKey }) {
    return function authGate(req, res, next) {
        const calls = Array.isArray(req.body) ? req.body : [req.body];
        const id = (Array.isArray(req.body) ? null : (req.body && req.body.id)) || null;
        const needsAuth = calls.some(call => {
            const method = call && call.method;
            return (typeof method === 'string')
                ? method.toLowerCase() !== 'ping'
                : (method !== undefined && method !== null);
        });
        if (needsAuth) {
            const header = req.headers['authorization'];
            const got = (typeof header === 'string' && header.startsWith('Bearer ')) ? header.slice(7) : null;
            if (!apiKey || !safeTokenEqual(got, apiKey)) {
                return res.status(401).json({
                    jsonrpc: '2.0', id,
                    error: { code: -32001, message: 'Unauthorized' }
                });
            }
        }
        next();
    };
}

/* Mount after authentication and before routing; reject the entire batch unless
 * every element is a non-null, non-array object, before anything is dispatched. */
function batchShapeMiddleware() {
    return function batchShape(req, res, next) {
        if (Array.isArray(req.body) &&
            !req.body.every(call => call !== null && typeof call === 'object' && !Array.isArray(call)))
            return res.status(400).json({
                jsonrpc: '2.0', id: null,
                error: { code: -32600, message: 'Invalid Request: every batch element must be an object' }
            });
        next();
    };
}

module.exports = {
    batchShapeMiddleware,
    parseWholeNumber,
    resolveMaxBatch,
    resolveRateLimit,
    resolveRateWindowMs,
    batchCapMiddleware,
    rateLimitMiddleware,
    authGateMiddleware
};
