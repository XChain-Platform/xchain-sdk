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
 * XChain Platform SDK - Ticker Resolver
 *
 * Transaction-size optimization: a ticker can be referenced on the wire
 * either by its full text name (JDOG) or by its numeric id with a caret
 * prefix (^1234). The id form is almost always smaller. This resolver
 * Substitute the `^<id>` form only when a local tickIds pin and the explorer's
 * name and id all agree. Let the explorer veto compaction without choosing the
 * signed token identity. Avoid retaining resolved ids across actions because a
 * rollback can free a dense id for reuse.
 *
 * Emit names unless the caller supplies a local pin such as
 * `{ tickIds: { JDOG: 1234 } }`. Set compactTickers to false to disable even
 * pinned compaction.
 *
 ********************************************************************/

// Fields across all ACTION formats whose value references an EXISTING token,
// and therefore can be compacted to the `^<id>` wire form where the id belongs
// to the reading chain's ticker table (see getTickerId()). The
// defining TICK of an ISSUE is handled separately at the call site below,
// gated by format rather than excluded outright: the validator now accepts a
// caret-led ISSUE TICK (row 24), but compacting it is only safe on the
// formats that EDIT an existing token.
//
// The set is defined once in tick_ref_fields.js and never restated here, so it
// stays checkable against formats.js. That module also records why
// FILE.GATE_TICKER is held out of this set permanently: the indexer joins
// gated_files.gate_ticker by literal string, so a `^<id>` un-gates the file.
const { TICK_REF_FIELDS } = require('../protocol/tick_ref_fields.js');
const FormatSelector = require('../protocol/format_selector.js');
const { compactListTickItems } = require('./list_tick_compaction.js');
const { parseCoinCode } = require('./endpoints.js');
const { pinnedTickId } = require('./list/tick_pins.js');

// ISSUE formats that reject an unknown TICK outright (xchain-indexer
// src/actions/issue.js: format 6 requires an existing tokenInfo at
// issue.js:780, "Can only bind a controller to an existing token you own";
// format 7 requires it at issue.js:828, "Format 7 edits an existing row and
// carries no creation fields"). Every other format (0-5) is create-or-edit: an
// unknown TICK falls through to createToken with whatever fields that format
// carries, so compacting TICK there is never safe. A new token has no id yet,
// and db.js's createTicker never assigns a caret-prefixed name, so an
// unresolvable `^id` sent on a create format does not refuse - it registers a
// row with a NULL ticker id (documented server-side; no client action). Only
// on these two formats does an unresolvable caret name an EDIT that the
// handler itself refuses ('invalid: TICK (unknown)'), matching every other
// TICK_REF_FIELDS compaction: safe only when the value must already exist.
const ISSUE_TICK_COMPACT_FORMATS = new Set(['6', '7']);

// Hard upper bound on a single compaction lookup. A reachable explorer answers
// in well under this; the cap only matters for a host that accepts a connection
// but never responds, where it bounds the fall-back-to-name latency.
const LOOKUP_CAP_MS = 2500;

function actionParam(sdk, params, wanted) {
    for (const key of Object.keys(params)) {
        if (sdk.util.camelToUpperSnake(key) === wanted) return params[key];
    }
    return undefined;
}

function hasForeignGetTick(sdk, action, params) {
    if (action !== 'ORDER' && action !== 'SWAP') return false;
    const getCoin = actionParam(sdk, params, 'GET_COIN');
    if (getCoin === undefined || getCoin === null || String(getCoin).trim() === '') return false;
    const local = parseCoinCode(sdk.explorer && sdk.explorer.coin);
    return !local || String(getCoin).trim().toUpperCase() !== local.coin;
}

function actionVersion(sdk, action, params) {
    const explicit = actionParam(sdk, params, 'VERSION');
    if (action !== 'XBRIDGE') return explicit === undefined || explicit === null ? null : String(explicit);
    const fields = {};
    for (const key of Object.keys(params)) fields[sdk.util.camelToUpperSnake(key)] = params[key];
    const pinned = explicit !== undefined && explicit !== null && String(explicit) !== '' ? explicit : undefined;
    delete fields.VERSION;
    try { return String(FormatSelector.select(action, fields, pinned).version); } catch (e) { return null; }
}

class TickResolver {

    constructor(sdk) {
        this.sdk = sdk;
        this.lookupCapMs = LOOKUP_CAP_MS;
    }

    // Local pins choose identity; the explorer only confirms them.
    enabled() {
        return this.sdk.options.compactTickers !== false;
    }

    // Resolve `promise`, but reject if it has not settled within `ms`. The
    // underlying promise's eventual rejection is swallowed so a capped-out
    // lookup never surfaces as an unhandled rejection.
    withCap(promise, ms) {
        promise.catch(() => {});
        return new Promise((resolve, reject) => {
            let timer = setTimeout(() => reject(new Error('tick-lookup timeout')), ms);
            if (timer && typeof timer.unref === 'function') timer.unref();
            promise.then(
                (v) => { clearTimeout(timer); resolve(v); },
                (e) => { clearTimeout(timer); reject(e); }
            );
        });
    }

    // Resolve a single ticker value to its `^<id>` form when possible. Returns
    // the input unchanged whenever compaction cannot apply: disabled, empty,
    // already an id reference, no explorer wired, token not yet indexed, or any
    // lookup error. Never throws and never blocks action creation.
    async resolve(tick) {
        if (!this.enabled()) return tick;
        if (tick === undefined || tick === null) return tick;
        let str = String(tick);
        if (str === '') return tick;
        if (str.charAt(0) === '^') return tick;          // already an id reference
        const pin = pinnedTickId(this.sdk.options.tickIds, str);
        if (pin === null) return tick;
        if (!this.sdk.explorer) return tick;             // no explorer: keep the name

        let id = null;
        try {
            // Best-effort lookup: no retry (fail fast and fall back rather than
            // block on backoff) and a hard time cap so a hung host can never
            // stall action generation. Compaction is an optimization, never a
            // dependency.
            let token = await this.withCap(this.sdk.explorer.getToken(str, { noRetry: true }), LOOKUP_CAP_MS);
            let info  = token && (Array.isArray(token) ? (token[0] || {}).info : token.info);
            if (info && typeof info.tick === 'string'
                && info.tick.toUpperCase() === str.toUpperCase()
                && String(info.tick_id) === pin)
                id = String(info.tick_id);
        } catch (e) {
            return tick;                                 // unreachable/offline/404/timeout: keep the name
        }

        if (id === null || !/^[0-9]+$/.test(id)) return tick;   // not indexed yet / unusable id
        return '^' + id;
    }

    // Compact every eligible ticker field of an action's params to its `^<id>`
    // wire form. Returns a SHALLOW COPY with each original key's casing
    // preserved (only the ticker field VALUES are rewritten); the caller's
    // object is never mutated. Normalization of field names stays the inner
    // builder's job, so non-ticker params are byte-for-byte untouched. When
    // compaction is disabled the params pass straight through.
    async resolveActionParams(action, params) {
        if (!this.enabled() || params === undefined || params === null) return params;
        let name = String(action || '').toUpperCase();
        let out  = Object.assign({}, params);
        if (name === 'LIST') out = await compactListTickItems(this, out);
        const foreignGetTick = hasForeignGetTick(this.sdk, name, out);
        // Some TICK rules depend on the wire format. XBRIDGE also supports
        // selector-chosen formats, so infer the same version serialization will use.
        const version = name === 'ISSUE' || name === 'XBRIDGE'
            ? actionVersion(this.sdk, name, out) : null;
        // XBRIDGE v3 rejects a numeric TICK reference, while v4 requires the
        // bridged ORIGIN.NAME form. Both formats must keep the name on the wire.
        if (name === 'XBRIDGE' && (version === '3' || version === '4')) return out;
        for (let key of Object.keys(out)) {
            // Map the (possibly camelCase) key to its canonical UPPER_SNAKE name
            // to test whether it is a ticker-reference field.
            let field = this.sdk.util.camelToUpperSnake(key);
            if (!TICK_REF_FIELDS.includes(field)) continue;
            // Defining ticker: compact only on the formats that edit an existing
            // token. A create format (0-5, including when VERSION is absent/blank,
            // which formats() defaults to 0) never compacts: a brand-new token has
            // no id yet.
            if (name === 'ISSUE' && field === 'TICK' && !ISSUE_TICK_COMPACT_FORMATS.has(version)) continue;
            // A foreign GET_TICK is matched by name on the remote chain. Its
            // numeric id would refer to this chain's unrelated ticker table.
            if (field === 'GET_TICK' && foreignGetTick) continue;
            let val = out[key];
            if (val === undefined || val === null || Array.isArray(val)) continue;
            out[key] = await this.resolve(val);
        }
        return out;
    }
}

module.exports = TickResolver;
