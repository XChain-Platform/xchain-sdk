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
 * XChain Platform SDK - pre-flight engine entry point (spec §4)
 *
 * sdk.preflight(actionData, opts): predict whether the indexer would
 * reject an action BEFORE anything is signed. Two tiers run
 * concurrently: Tier 1 (authoritative server dry-run) and Tier 2
 * (certified client matrix). Tier 1's real verdict is authoritative
 * (contradicting Tier-2 errors downgrade to info); Tier-2 errors
 * stand alone only when Tier 1 produced no verdict.
 *
 * Modes: 'enforce' (default; verdict 'fail' throws SDKPreflightError),
 * 'report' (never throws; the wallet's mode), 'local' (Tier-2 local
 * checks only, zero network), false (skip).
 *
 * Unparseable raw input THROWS SDKFormatError - a distinct, documented
 * class from SDKPreflightError, so callers tell "bad input" from
 * "would be rejected".
 *
 ********************************************************************/

'use strict';

const crypto = require('crypto');
const { parse } = require('../decoder/parse.js');
const Utility = require('../utils/utility.js');
const { SDKFormatError, SDKPreflightError } = require('../utils/errors.js');
const { REPORT_SCHEMA_VERSION, DEFAULT_TIMEOUT_MS } = require('./constants.js');
const { CheckContext } = require('./context.js');
const { runUniversal } = require('./universal.js');
const { runActionChecks } = require('./checks/index.js');
const { runTier1 } = require('./tier1.js');
const { Coalescer } = require('./lifecycle.js');
const { applyTier1 } = require('./index/tier1_findings.js');
const { feeModeForOutputs, hasContractAction } = require('./fee_payment.js');
const { pushFeeDisclosure } = require('./fee_disclosure.js');
const { sdkNetworkName } = require('./sdk_network.js');
// Loaded here rather than inside defaultActions(): nothing the Actions class
// loads at require time comes back to this file, so there is no cycle for a
// lazy require to break. The INSTANCE stays lazy below; only the class moved.
const Actions = require('../actions/index.js');

const MAX_TIMER_MS = 2 ** 31 - 1;

// Virtual actions have no user-encodable wire FORMAT (they are settled
// on-chain by other means) but the wallet still needs a pre-flight for
// them. DISPENSE (buying from a dispenser: the user sends native coin,
// there is no DISPENSE action string) is the v3-added row. Params map
// positionally after VERSION for the string form.
const VIRTUAL_ACTION_FIELDS = {
    DISPENSE: ['DISPENSER_ACTION_INDEX', 'UNITS'],
};

function buildVirtual(action, fields) {
    const params = { ...fields };
    const dispenserIndex = params.DISPENSER_ACTION_INDEX;
    if ((dispenserIndex === undefined || dispenserIndex === null || dispenserIndex === '')
        && params.ACTION_INDEX !== undefined)
        params.DISPENSER_ACTION_INDEX = params.ACTION_INDEX;
    return {
        ok: true, action, version: 0, params, rest: null,
        commands: null,
        actionString: action + '|0|' + (params.DISPENSER_ACTION_INDEX ?? ''),
        validation: { ok: true, findings: [] },
    };
}

// The compose core used to turn { action, params } into a wire string. Callers
// inside the SDK hand in `sdk.actions`; the exported form is also called with
// one argument, so fall back to a bare {config, util} shim, which is the shape
// the Actions constructor already documents as supported.
let _fallbackActions = null;
function defaultActions() {
    if (!_fallbackActions) {
        _fallbackActions = new Actions({ config: {}, util: new Utility() });
    }
    return _fallbackActions;
}

// Normalize the accepted input forms into a ParsedAction. A raw string
// that fails to parse throws SDKFormatError (documented distinct class).
function normalizeInput(actionData, actionsCore) {
    const actions = actionsCore || defaultActions();
    if (typeof actionData === 'string' || Buffer.isBuffer(actionData)) {
        const s = String(actionData);
        const head = s.split('|')[0];
        if (VIRTUAL_ACTION_FIELDS[head]) {
            const segs = s.split('|').slice(2); // drop ACTION|VERSION
            const fields = {};
            VIRTUAL_ACTION_FIELDS[head].forEach((name, i) => { if (segs[i] !== undefined) fields[name] = segs[i]; });
            return buildVirtual(head, fields);
        }
        const parsed = parse(actionData);
        if (!parsed.ok)
            throw new SDKFormatError(parsed.code,
                'Pre-flight input could not be parsed: ' + parsed.code,
                { detail: parsed.detail });
        return parsed;
    }
    if (actionData && actionData.ok === true && actionData.action) {
        // A virtual ParsedAction's actionString is a summary of its params, and
        // the coalescer keys on that string while the checks read the params,
        // so the string is rebuilt from the params rather than trusted.
        const virtualAction = String(actionData.action).toUpperCase();
        if (VIRTUAL_ACTION_FIELDS[virtualAction])
            return buildVirtual(virtualAction, actionData.params || {});
        // Already a ParsedAction. Returned as the caller's own object, which
        // runPreflight relies on to key the shared report on its content.
        return actionData;
    }
    if (actionData && actionData.action && VIRTUAL_ACTION_FIELDS[String(actionData.action).toUpperCase()])
        return buildVirtual(String(actionData.action).toUpperCase(), normalizeParamKeys(actionData));
    if (actionData && actionData.action) {
        // { action, params } / createAction result: build the wire string with
        // the SAME core createAction uses, then parse it, so every downstream
        // check reads one shape.
        //
        // This path used to re-implement that core, and forgot a behaviour
        // every time one was added over there: first camelCase -> UPPER_SNAKE
        // normalization, then params-level VERSION lifting (which left a bogus
        // VERSION field and made an owner's ISSUE EDIT un-pre-flightable), with
        // LEGS normalization, LIST rest-fields, DEPLOY base64 and numeric
        // casting all still missing when this was unified. `validate: false`
        // is the one deliberate difference: pre-flight REPORTS bad fields as
        // findings instead of throwing, so a headless caller still gets a
        // verdict (spec §4.2).
        try {
            const composed = actions.composeActionString(actionData, { validate: false });
            const parsed = parse(composed.actionString);
            if (parsed.ok) return parsed;
        } catch (e) { /* fall through to the throw below */ }
        throw new SDKFormatError('UNENCODABLE_INPUT',
            'Pre-flight could not derive an action string from the supplied object', { action: actionData.action });
    }
    throw new SDKFormatError('EMPTY', 'Pre-flight requires an action string or {action, params}');
}

/**
 * Field names, the way createAction takes them.
 *
 * This path re-implements the {action, params} -> action-string mapping
 * without createAction's camelCase -> UPPER_SNAKE normalization, so the
 * SAME object that composes fine ({action:'SEND', params:{tick, amount,
 * destination}}) threw UNENCODABLE_INPUT out of pre-flight. §4.2 documents
 * that exact shape as valid input, and a headless consumer under the
 * default 'enforce' mode got an exception where it expected a verdict.
 * Found the first time the §8.2 harness was actually run against a chain.
 *
 * Delegates to the same Utility.normalizeFields createAction uses rather
 * than mapping keys again: two copies of a naming convention is how they
 * drift apart in the first place. Already-UPPER_SNAKE keys pass through
 * unchanged, so callers using the canonical shape are unaffected.
 */
function normalizeParamKeys(actionData) {
    const raw = actionData.params || actionData.fields || {};
    return new Utility().normalizeFields(raw);
}

function resolveMode(optMode, sdkDefault) {
    if (optMode === 'off') return false;
    if (optMode === 'warn') return 'report';
    if (optMode === 'block') return 'enforce';
    if (optMode === false) return false;
    if (optMode === 'enforce' || optMode === 'report' || optMode === 'local') return optMode;
    if (optMode === true) return 'enforce';
    if (optMode !== undefined) return 'enforce';
    // No per-call override: fall back to the SDK default, preserving a
    // false default (a plain `|| 'enforce'` would resurrect it to enforce).
    if (sdkDefault === undefined) return 'enforce';
    return resolveMode(sdkDefault);
}

// Compute the report verdict from the assembled findings.
function computeVerdict(findings) {
    let hasError = false, hasWarning = false;
    for (const f of findings) {
        if (f.severity === 'error') hasError = true;
        else if (f.severity === 'warning') hasWarning = true;
    }
    return hasError ? 'fail' : hasWarning ? 'warn' : 'pass';
}

// Bound the elapsed clock without a bare Date.now sprinkled everywhere.
function nowMs() { return Date.now(); }

function isPlainObject(value) {
    if (value === null || typeof value !== 'object') return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

function frozenCopy(value) {
    if (Array.isArray(value)) return Object.freeze(value.map(frozenCopy));
    if (!isPlainObject(value)) return value;
    const out = {};
    for (const key of Object.keys(value)) out[key] = frozenCopy(value[key]);
    return Object.freeze(out);
}

// What the shared-report key names for a normalized input. A ParsedAction the caller
// built is passed through untouched, so its actionString alone does not say what Tier 2
// will read from it; a digest of the fields the checks read joins the key, which keeps two
// objects that share a string but differ in params or validation from sharing a report.
// Every other input form is derived from its string, which therefore identifies it. Null
// means the object cannot be serialized, so it is never coalesced.
function coalesceIdentity(parsed, actionData) {
    if (parsed !== actionData) return parsed.actionString;
    let body;
    try {
        body = JSON.stringify([parsed.action, parsed.version, parsed.params, parsed.commands, parsed.validation]);
    } catch (e) { return null; }
    if (typeof body !== 'string') return null;
    return String(parsed.actionString) + '#' + crypto.createHash('sha256').update(body).digest('hex');
}

function normalizeTimeoutMs(value) {
    const timeout = typeof value === 'number' ? value
        : (typeof value === 'string' && value.trim() ? Number(value) : NaN);
    if (!Number.isFinite(timeout) || timeout <= 0) return DEFAULT_TIMEOUT_MS;
    return Math.min(timeout, MAX_TIMER_MS);
}

async function runPreflight(sdk, actionData, opts = {}) {
    const mode = resolveMode(opts.preflight, sdk._preflightMode);
    if (mode === false) return null;

    const started = nowMs();
    const parsed = normalizeInput(actionData, sdk.actions);
    const requestedMode = typeof opts.payFeeInNativeCoin === 'boolean'
        ? (opts.payFeeInNativeCoin ? 'native' : 'xchain') : opts.feeMode;
    opts = { ...opts, feeOutputs: frozenCopy(opts.feeOutputs ?? undefined),
        feeQuote: frozenCopy(opts.feeQuote), feeSchedule: frozenCopy(opts.feeSchedule),
        feeMode: feeModeForOutputs(sdk, opts.feeOutputs, requestedMode, opts.feeDestination) };
    const identity = coalesceIdentity(parsed, actionData);

    const chain = opts.chain || opts.chainId || sdkNetworkName(sdk);
    const timeoutMs = normalizeTimeoutMs(opts.timeoutMs);

    // The producer is shared by every coalesced joiner, so it must not run
    // under the signal of whichever caller happened to create it: that
    // caller's abort would downgrade every other joiner's report. Each caller's
    // own signal is applied by the coalescer to that caller's view only.
    const sharedOpts = Object.assign({}, opts, { signal: undefined });
    const producer = () => produceReport({ sdk, parsed, opts: sharedOpts, mode, timeoutMs, started });

    const report = await sdk._preflightCoalescer.run({
        chainId: chain, actionString: identity, source: opts.source,
        localDeltas: opts.localDeltas,
        mode, feeMode: opts.feeMode, feeOutputs: opts.feeOutputs, feeOutputSats: opts.feeOutputSats,
        encoding: opts.encoding, timeoutMs, feeSchedule: opts.feeSchedule, feeQuote: opts.feeQuote,
        signal: opts.signal, bypass: opts.bypassCache === true || identity === null,
    }, producer);

    if (mode === 'enforce' && report.verdict === 'fail') {
        throw new SDKPreflightError(
            'Pre-flight rejected this action: ' + summarizeErrors(report.findings), report);
    }
    return report;
}

// The Tier-2 context, told the block height Tier 1 evaluated once that answer arrives.
function tier2Context({ sdk, parsed, opts, networkMode, timeoutMs, deadlineAt, tier1Promise }) {
    // A no-verdict response may still identify the block it evaluated. Tier 2 may use that
    // height for gated checks without treating the response as an authoritative verdict.
    const targetHeight = tier1Promise.then((tier1) => {
        if (tier1 && Number.isSafeInteger(tier1.blockIndex)) return tier1.blockIndex;
        const quoted = tier1 && tier1.quote && tier1.quote.blockIndex;
        return Number.isSafeInteger(quoted) ? quoted : null;
    });
    const ctx = new CheckContext({
        sdk, parsed, source: opts.source, mode: networkMode,
        signal: opts.signal, timeoutMs, deadlineAt, localDeltas: opts.localDeltas,
        feeMode: opts.feeMode, feeOutputSats: opts.feeOutputSats,
    });
    ctx.targetHeight = targetHeight;
    ctx.feeOutputs = opts.feeOutputs;
    ctx.feeQuote = opts.feeQuote;
    return ctx;
}

// The shared report the coalescer hands every joiner: both tiers run, Tier-1
// precedence folds into the findings, and the verdict is taken from the result.
async function produceReport({ sdk, parsed, opts, mode, timeoutMs, started }) {
    // Tier 1 (skipped entirely in 'local' mode) and Tier 2 run
    // concurrently against the shared timeout budget. timeoutMs is the budget
    // for the WHOLE run, so both tiers work to one deadline: Tier 2's reads are
    // sequential, and a per-read timer let a stalled explorer hold the run for
    // a multiple of the budget.
    const deadlineAt = started + timeoutMs;
    const networkMode = opts.localOnly ? 'local' : mode;
    const tier1Promise = networkMode === 'local'
        ? Promise.resolve({ kind: 'no-verdict', reason: 'local-only mode' })
        // `feeMode` rides through to the network dry run: the verdict differs
        // between paying the protocol fee from an XCHAIN balance and paying it
        // as a coin output, and a caller that has already chosen must not be
        // judged against the chain default (see runTier1).
        : runTier1({ sdk, parsed, source: opts.source, feeMode: opts.feeMode, feeOutputs: opts.feeOutputs,
            feeDestination: opts.feeDestination, feeQuote: opts.feeQuote,
            signal: opts.signal, timeoutMs: Math.max(1, deadlineAt - nowMs()) })
            .catch(e => ({ kind: 'unavailable', reason: e && e.message ? e.message : String(e) }));

    const ctx = tier2Context({ sdk, parsed, opts, networkMode, timeoutMs, deadlineAt, tier1Promise });

    const tier2Promise = (async () => {
        await runUniversal(ctx, { encoding: opts.encoding });
        await runActionChecks(ctx);
    })();

    const [tier1] = await Promise.all([tier1Promise, tier2Promise]);

    const findings = applyTier1(ctx.findings, tier1, parsed);
    // Keep an unjudged contract from appearing approved, including offline checks.
    if (hasContractAction(parsed) && (!tier1 || tier1.kind !== 'verdict')) {
        const notice = findings.find(f => f.code === 'DRYRUN_UNAVAILABLE');
        if (notice) notice.severity = 'warning';
    }
    pushFeeDisclosure(findings, { ...(opts.feeQuote || {}), ...(tier1 && tier1.quote || {}) }, sdk, opts.feeMode, opts);
    const verdict = computeVerdict(findings);
    const quote = (tier1 && tier1.quote) || null;
    const stateHeight = (tier1 && typeof tier1.blockIndex === 'number') ? tier1.blockIndex : null;

    const report = {
        schemaVersion: REPORT_SCHEMA_VERSION,
        verdict,
        restricted: false,
        checksRun: Array.from(ctx.checksRun),
        findings,
        unverified: ctx.unverified,
        quote,
        stateHeight,
        elapsedMs: nowMs() - started,
        _stampedAt: nowMs(),
    };
    return frozenCopy(report);
}

function summarizeErrors(findings) {
    const errs = findings.filter(f => f.severity === 'error').map(f => f.code);
    return errs.length ? errs.join(', ') : 'unknown';
}

/*
 * Bind pre-flight onto an SDK instance. Called from the XChainSDK
 * constructor. Stores the resolved default mode as `_preflightMode`
 * and exposes the callable `sdk.preflight(actionData, opts)`.
 */
function attach(sdk, option) {
    sdk._preflightMode = resolveMode(option, 'enforce');
    sdk._preflightCoalescer = new Coalescer();
    sdk.preflight = (actionData, opts) => runPreflight(sdk, actionData, opts);
    sdk.preflight.mode = sdk._preflightMode;
}

module.exports = {
    attach, runPreflight, normalizeInput, resolveMode, computeVerdict, applyTier1, normalizeTimeoutMs,
};
