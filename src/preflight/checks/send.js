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
 * Pre-flight Tier-2: SEND + DESTROY (spec §4.4 rows; mirrors
 * xchain-indexer src/actions/send.js:205-389 + destroy.js:164-227).
 *
 * Certified error-capable here: balance >= amount (per tick, legs
 * summed), token exists (universal covers it), amount format.
 * Warning-only: sleeping token, allow/block lists, controller-guard
 * outcome, gated-key handoff - all internal or Tier-1-only, so they
 * surface as unverified aspects. No fee on either action; no
 * self-send restriction and no amount floor exist in the handlers -
 * do not invent them (false-block invariant).
 *
 * The gated-key handoff became CONDITIONAL at the PC-29 flag-day:
 * a gated pack compels a MESSAGE only when the recipient's
 * POST-SEND balance reaches the pack's threshold (or the pack has no
 * threshold at all). That strictly narrows an existing rejection, and
 * deciding it needs the destination's pre-send balance snapshotted at
 * (BLOCK_INDEX, ACTION_INDEX) plus the tick's pack thresholds, neither
 * of which pre-flight can read - so it stays a declared-unverified
 * aspect, now named as conditional rather than blanket.
 *
 * How that handoff is MATCHED is itself conditional, on a second
 * flag-day. Above it the indexer resolves a caret-spelled sibling
 * MESSAGE DESTINATION and compares canonical addresses; below it the
 * comparison is a raw wire compare, and a `^id` spelling matches no
 * SEND DESTINATION, which is multi-valued and never compacted. This
 * SDK compacts a single-valued MESSAGE.DESTINATION by default
 * (addressRefFields.js), so a wallet-composed BATCH(SEND, MESSAGE) to
 * an indexed recipient carries exactly the spelling that pairs only
 * above the flag-day. The rule NARROWS rejection, so mirroring the
 * wire compare as an error would false-block wherever it is armed,
 * and it is declared rather than predicted.
 *
 * LEG-AMOUNT CONSOLIDATION WIDENS rejection rather than narrowing it.
 * At every height on every network both handlers
 * hold a leg whose RAW amount fails its tick's format out of the merge,
 * so it lands on the handler's per-leg check instead of being summed
 * into a total that passes: two 0.5 legs of a 0-decimals token used to
 * merge to '1' and settle.
 *
 * It is MIRRORED, not merely declared. The indexer applies the per-leg
 * format rule unconditionally, mainnet included, with no activation
 * lookup (xchain-indexer src/actions/send/legs.js and
 * src/actions/destroy/legs.js key a badly formatted leg apart from the
 * merge), so predicting it needs only the tick's DECIMALS, which
 * pre-flight reads from the token row. checkLegAmountFormat below
 * raises AMOUNT_FORMAT_INVALID per leg once those decimals are known,
 * and the declaration that follows narrows to the residual case: a leg
 * whose tick lookup fails.
 *
 * DESTROY has two BRIDGE supply-path refusals (the base bridge spec),
 * both UNCONDITIONAL on every plane and every height: the gas tick
 * off BTC ('use XBRIDGE v1') and a bridged copy `<ORIGIN>.<NAME>`
 * whose origin is another chain coin ('use XBRIDGE v4'). A burn here
 * would strand the escrow the supply shadows on the origin chain.
 * Both are mirrored as TICK_FORMAT warnings (the code is not
 * error-certified), keyed on the explorer's chain coin, and declared
 * instead when no chain coin is configured.
 *
 ********************************************************************/

'use strict';

const { FINDING_CODES } = require('../constants.js');
const numeric = require('../numeric.js');
const { ALLOWED_COINS } = require('../../coins/index.js');
const { GAS_TICK } = require('../../protocol/constants.js');
const { planeFromCoin } = require('./issue.js');
const { tokenField } = require('./mint.js');
const { amountMergeFormatOk, declareRepresentability } = require('./amount_format.js');
const { checkSendLegCap } = require('./touched_key_cap.js');
const { checkSendRequiredFields } = require('./send_required_fields.js');

// Amount columns are VARCHAR(250), counted in code points as the indexer counts them.
const AMOUNT_MAX_CHARS = 250;

// Net multi-leg TICK/AMOUNT pairs into per-tick totals. SEND v1
// repeats AMOUNT under one TICK; v2/v3 repeat TICK too.
function perTickTotals(ctx) {
    const ticks = [].concat(ctx.params.TICK || []);
    const amounts = [].concat(ctx.params.AMOUNT || []);
    const totals = new Map();
    const n = Math.max(ticks.length, amounts.length);
    for (let i = 0; i < n; i++) {
        const tick = String(ticks[Math.min(i, ticks.length - 1)] || '');
        const amount = String(amounts[i] !== undefined ? amounts[i] : '');
        if (!tick || amount === '') continue;
        totals.set(tick, numeric.add(totals.get(tick) || '0', amount));
    }
    return totals;
}

async function checkBalanceCovers(ctx, verb) {
    if (!ctx.source) {
        ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'no source address supplied');
        return;
    }
    for (const [tick, total] of perTickTotals(ctx)) {
        if (!numeric.isPositive(total)) {
            ctx.addFinding(FINDING_CODES.AMOUNT_NOT_POSITIVE, 'warning',
                `${verb} amount for ${tick} is not positive.`, { tick, total });
            continue;
        }
        const balance = await ctx.balance(ctx.source, tick);
        if (balance === null) {
            ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'balance lookup unavailable for ' + tick);
            continue;
        }
        ctx.markRun(FINDING_CODES.BALANCE_INSUFFICIENT);
        if (!numeric.gte(balance, total)) {
            // §4.7: say so when the shortfall comes from this wallet's own
            // in-flight spends - "you have 400" reads as a stale balance when
            // the chain still shows 1000, and the flag keeps the finding alive
            // through the dryrun-valid downgrade.
            const inFlight = ctx.deltaApplied(tick);
            const netted = numeric.isPositive(inFlight);
            ctx.addFinding(FINDING_CODES.BALANCE_INSUFFICIENT, 'error',
                netted
                    ? `Balance of ${tick} (${balance} after ${inFlight} already committed from this wallet) `
                        + `does not cover the ${verb.toLowerCase()} total (${total}).`
                    : `Balance of ${tick} (${balance}) does not cover the ${verb.toLowerCase()} total (${total}).`,
                { tick, balance, total, ...(netted ? { localDeltaApplied: inFlight } : {}) });
        }
    }
}

// LEG_AMOUNT_CONSOLIDATION mirror (see the header): the indexer applies the per-leg
// format rule unconditionally (send/legs.js, destroy/legs.js), so a leg whose RAW amount
// does not fit its tick's DECIMALS is judged here per LEG, not on the perTickTotals()
// merge above, which is exactly the grouping the indexer takes out of play for a
// badly-formatted leg. AMOUNT_FORMAT_INVALID is 'local' in TIER2_ERROR_CAPABLE
// (mint.js and issue.js already certify the same vendored rule the same way), so a
// resolvable decimals mismatch is a non-overridable error, never a warning.
async function checkLegAmountFormat(ctx, verb) {
    const ticks = [].concat(ctx.params.TICK || []);
    const amounts = [].concat(ctx.params.AMOUNT || []);
    const n = Math.max(ticks.length, amounts.length);
    const merging = [];
    ctx.markRun(FINDING_CODES.AMOUNT_FORMAT_INVALID);
    for (let i = 0; i < n; i++) {
        const tick = String(ticks[Math.min(i, ticks.length - 1)] || '');
        const amount = amounts[i] !== undefined ? String(amounts[i]) : '';
        if (!tick || amount === '') continue;
        const token = await ctx.token(tick);
        if (token === undefined) {
            ctx.addUnverified(FINDING_CODES.AMOUNT_FORMAT_INVALID, `token lookup unavailable for ${tick}`);
            continue;
        }
        if (token === null) continue; // nonexistent tick: TOKEN_NOT_FOUND owns this leg
        const decimals = tokenField(token, ['supply.decimals', 'info.decimals', 'decimals', 'DECIMALS']);
        if (decimals === null || decimals === undefined || decimals === '') continue;
        if (!amountMergeFormatOk(ctx, decimals, amount)) {
            ctx.addFinding(FINDING_CODES.AMOUNT_FORMAT_INVALID, 'error',
                `${verb} leg amount ${amount} for ${tick} is not a valid amount at ${decimals} decimals; `
                + 'above the leg-amount-consolidation activation (armed on every network since genesis) '
                + 'the indexer holds this leg out of the merge and rejects it on its own.',
                { tick, amount, decimals });
            continue;
        }
        merging.push({ tick, amount, key: legMergeKey(ctx, verb, i, tick) });
    }
    checkLoneLegWidth(ctx, verb, merging);
}

// The indexer's merge key for leg i: DESTINATION|TICK for SEND (send/legs.js) and
// TICK|MEMO for DESTROY (destroy/legs.js), on the raw wire spellings. MEMO is one
// value for the whole action unless the format repeats it per leg.
function legMergeKey(ctx, verb, i, tick) {
    const at = (value) => (Array.isArray(value) ? value[i] : value);
    if (verb === 'Destroy') return tick + '|' + String(at(ctx.params.MEMO));
    return String(at(ctx.params.DESTINATION)) + '|' + tick;
}

// Width after consolidation: legs sharing a merge key are summed by bcadd into a
// number object, which the indexer's width refusal does not read, while a leg alone
// on its key reaches send/validate.js or destroy/validate.js as its raw text and is
// refused there when wider than the 250-character amount column. Every leg of one
// key names the same tick, so each sibling here was judged with the same decimals.
function checkLoneLegWidth(ctx, verb, merging) {
    const perKey = new Map();
    for (const leg of merging) perKey.set(leg.key, (perKey.get(leg.key) || 0) + 1);
    for (const { tick, amount, key } of merging) {
        const width = Array.from(amount).length;
        if (perKey.get(key) !== 1 || width <= AMOUNT_MAX_CHARS) continue;
        ctx.addFinding(FINDING_CODES.AMOUNT_FORMAT_INVALID, 'error',
            `${verb} leg amount for ${tick} is ${width} characters, wider than the ${AMOUNT_MAX_CHARS}-character `
            + 'amount column; no other leg shares its merge key, so the indexer judges its raw text and '
            + 'rejects this leg as invalid: AMOUNT (format).',
            { tick, width, limit: AMOUNT_MAX_CHARS });
    }
}

// The residual, still-declared half of the rule: whether a leg's amount fits its
// tick's decimals when the tick's row cannot be read at all. checkLegAmountFormat
// above decides every leg whose token lookup succeeds.
function declareLegAmountRule(ctx, verb) {
    ctx.addUnverified('LEG_AMOUNT_CONSOLIDATION',
        `above its flag-day, a ${verb.toLowerCase()} leg whose amount does not fit its tick's decimals is `
        + 'rejected on its own instead of merging into a sibling leg; the rule is armed on every network, '
        + 'mainnet included, so this SDK raises AMOUNT_FORMAT_INVALID for it directly once the tick\'s '
        + 'decimals are known, and can only decide this when a tick\'s row is unreadable');
}

async function checkSend(ctx) {
    // Stop after a historical cap refusal because the indexer refuses the whole SEND first.
    if (await checkSendLegCap(ctx)) return;
    await checkSendRequiredFields(ctx);
    await checkBalanceCovers(ctx, 'Send');
    await checkLegAmountFormat(ctx, 'Send');
    declareRepresentability(ctx);
    declareLegAmountRule(ctx, 'Send');
    ctx.addUnverified('SEND_RESTRICTIONS',
        'sleep state, allow/block lists, controller-guard outcome, and the conditional gated-key handoff '
        + '(required only when the recipient\'s post-send balance reaches a pack threshold) are server-side only');
    // Which SPELLING of a handoff MESSAGE pairs with this send is decided by the
    // including block's activation state, so it is named rather than predicted
    // (see the header: mirroring the wire compare would false-block).
    ctx.addUnverified('GATED_HANDOFF_REF',
        'above its flag-day a gated-transfer key-handoff MESSAGE is paired with this send by RESOLVED address, '
        + 'and below it by raw wire spelling, so a ^id-compacted MESSAGE destination pairs only where the '
        + 'flag-day is armed; the flag-day is armed on every network, mainnet included, and the activation '
        + 'state of the including block is server-side only');
}

// A bridged copy is `<ORIGIN>.<NAME>` with ORIGIN another chain coin (the indexer's
// parseBridgedTick): exactly two dot-separated parts, a non-empty name, and a
// prefix that is a chain coin other than this one. Same-chain `BTC.X` on BTC is a
// native subasset of the root, not a copy.
function bridgedOrigin(tick, localCoin) {
    const parts = String(tick).split('.');
    if (parts.length !== 2 || parts[1] === '') return null;
    const prefix = parts[0].toUpperCase();
    if (!ALLOWED_COINS.includes(prefix) || prefix === localCoin) return null;
    return prefix;
}

// The bridge supply-path refusals: a burn of supply that shadows an escrow held on
// another chain. Unconditional in the handler, so the only thing that can stop the
// mirror deciding is not knowing which chain this is.
function checkBridgeSupplyPath(ctx) {
    const plane = planeFromCoin(ctx.sdk && ctx.sdk.explorer && ctx.sdk.explorer.coin);
    const ticks = [].concat(ctx.params.TICK || []).map(t => String(t || '')).filter(Boolean);
    if (ticks.length === 0) return;
    if (!plane) {
        ctx.addUnverified('DESTROY_BRIDGE_SUPPLY',
            'the gas tick off BTC and a bridged copy (<ORIGIN>.<NAME> from another chain) cannot be '
            + 'destroyed, only unlocked through XBRIDGE; no chain coin is configured, so neither can be decided');
        return;
    }
    ctx.markRun(FINDING_CODES.TICK_FORMAT);
    for (const tick of ticks) {
        if (tick.toUpperCase() === GAS_TICK && plane.coin !== 'BTC') {
            ctx.addFinding(FINDING_CODES.TICK_FORMAT, 'warning',
                `${tick} cannot be destroyed off BTC; its supply here shadows an escrow on BTC, so the indexer `
                + 'refuses this DESTROY (burn it through XBRIDGE v1 instead).',
                { tick, rule: 'use-xbridge-v1', coin: plane.coin });
            continue;
        }
        const origin = bridgedOrigin(tick, plane.coin);
        if (origin) {
            ctx.addFinding(FINDING_CODES.TICK_FORMAT, 'warning',
                `${tick} is a bridged copy of a ${origin} token; its supply here shadows an escrow on ${origin}, `
                + 'so the indexer refuses this DESTROY (unlock it through XBRIDGE v4 instead).',
                { tick, rule: 'use-xbridge-v4', origin, coin: plane.coin });
        }
    }
}

async function checkDestroy(ctx) {
    await checkBalanceCovers(ctx, 'Destroy');
    await checkLegAmountFormat(ctx, 'Destroy');
    declareRepresentability(ctx);
    declareLegAmountRule(ctx, 'Destroy');
    checkBridgeSupplyPath(ctx);
    ctx.addUnverified('DESTROY_RESTRICTIONS',
        'sleep state, allow/block lists, and burn-guard outcome are server-side only');
}

module.exports = { checkSend, checkDestroy, perTickTotals };
