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
 * Pre-flight Tier-2: actions without a dedicated check module yet
 * (STAKE/UNSTAKE/DELEGATE/VOTE/COLLECT, DEPLOY/EXECUTE/DEPOSIT/
 * WITHDRAW, COINPAY, BROADCAST/MESSAGE/FILE/LINK/LIST/ADDRESS/PRICE/
 * SLEEP/CALLBACK/SWEEP). The universal checks (parse/validator,
 * token existence, encoding, fee notices) already ran; the per-action
 * state aspects surface as `unverified` - degraded but honest, and
 * incapable of a false hard-block by construction. Tier 1 covers the
 * quotable subset authoritatively. Dedicated modules land as their
 * matrix rows harden (§4.4 remains the roadmap). Two STAKE rules are judged
 * here rather than declared: the AMOUNT width every format's row column holds,
 * and a capability STAKE's gas-token balance, which the explorer serves; the
 * handler refuses on each without any activation. One VOTE rule is judged here too,
 * where its activation is active: how far ahead a poll that can close early may end.
 *
 ********************************************************************/

'use strict';

const { recipientCapNote } = require('./touched_key_cap.js');

const {
    FINDING_CODES, MAX_DECIDE_POLL_BLOCKS, activationPlane, activeAtHeight, describeActivationHere,
} = require('../constants.js');
const numeric = require('../numeric.js');
const { GAS_TICK } = require('../../protocol/constants.js');

// Amount columns reached through storesAsNull are VARCHAR(250). STAKE uses AMOUNT on the
// wire; DEPOSIT and WITHDRAW use QUANTITY and store it as AMOUNT. Each action refuses a
// wider value as invalid: AMOUNT (format). Count characters exactly as the indexer does,
// so a leading-zero padded amount is refused even though its value is small.
const STAKE_AMOUNT_MAX_CHARS = 250;

// Returns true when it raised, so the balance check does not judge an amount already refused.
function checkAmountWidth(ctx, field, action) {
    ctx.markRun(FINDING_CODES.AMOUNT_FORMAT_INVALID);
    const amount = ctx.field(field);
    if (amount === '' || Array.isArray(amount)) return false;
    const width = Array.from(amount).length;
    if (width <= STAKE_AMOUNT_MAX_CHARS) return false;
    ctx.addFinding(FINDING_CODES.AMOUNT_FORMAT_INVALID, 'error',
        `${field} is ${width} characters, wider than the ${STAKE_AMOUNT_MAX_CHARS}-character amount `
        + `column; the indexer rejects this ${action} as invalid: AMOUNT (format).`,
        { field, width, limit: STAKE_AMOUNT_MAX_CHARS });
    return true;
}

// A capability STAKE (formats 1 and 2) escrows AMOUNT of the gas token, and the indexer
// refuses one the source's balance does not cover, once the gas token exists
// (xchain-indexer src/actions/stake/capability_stake.js:69-75, 'insufficient funds (STAKE)').
// Format 3 stakes another token through contract_stake.js and is not judged here.
async function checkCapabilityStakeBalance(ctx) {
    const version = String(ctx.parsed.version);
    if (version !== '1' && version !== '2') return;
    const amount = ctx.field('AMOUNT');
    if (amount === '' || Array.isArray(amount)) return;
    let positive;
    try { positive = numeric.isPositive(amount); } catch (e) { return; }
    if (!positive) return;
    if (!ctx.source) {
        ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'no source address supplied');
        return;
    }
    const token = await ctx.token(GAS_TICK);
    if (token === undefined) {
        ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'token lookup unavailable for ' + GAS_TICK);
        return;
    }
    if (token === null) return;
    const balance = await ctx.balance(ctx.source, GAS_TICK);
    if (balance === null) {
        ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'balance lookup unavailable for ' + GAS_TICK);
        return;
    }
    ctx.markRun(FINDING_CODES.BALANCE_INSUFFICIENT);
    if (numeric.gte(balance, amount)) return;
    const inFlight = ctx.deltaApplied(GAS_TICK);
    const netted = numeric.isPositive(inFlight);
    ctx.addFinding(FINDING_CODES.BALANCE_INSUFFICIENT, 'error',
        `Balance of ${GAS_TICK} (${balance}${netted ? ` after ${inFlight} already committed from this wallet` : ''}) `
        + `does not cover the stake (${amount}); the indexer rejects it as insufficient funds (STAKE).`,
        { tick: GAS_TICK, balance, amount, ...(netted ? { localDeltaApplied: inFlight } : {}) });
}

// Per-action note: which aspect the server alone can judge (keeps the
// unverified entries specific rather than a generic shrug).
const ASPECT_NOTES = {
    SWEEP:    'fee affordability resolves via the server dry-run only; an empty sweep is a valid no-op',
    STAKE:    'stakeable-target and guard outcomes resolve server-side',
    UNSTAKE:  'active-stake ownership and cooldown state resolve server-side',
    DELEGATE: 'active-stake presence and key-collision scoping resolve server-side',
    VOTE:     'poll state, ballot validity, and vote weight resolve server-side; re-voting is legal (overwrite)',
    COLLECT:  'unclaimed reward balance and pool solvency resolve server-side',
    DEPLOY:   'chunk-set completeness, VM syntax, and constructor gas resolve server-side (Tier-1 denylisted)',
    EXECUTE:  'contract state and gas resolve server-side; a bad METHOD reverts at runtime WITH the fee charged',
    DEPOSIT:  'contract active-state resolves server-side; from the CONTROLLER_CUSTODY_GUARD flag day, the token\'s transfer or all controller and SOURCE\'s own address controller (the depositor) gate the move; both guards and their gas resolve server-side',
    WITHDRAW: 'deployer-only gate and contract credit resolve server-side; from the CONTROLLER_CUSTODY_GUARD flag day, the token\'s transfer or all controller and SOURCE\'s own address controller (the withdrawer) gate the move; both guards and their gas resolve server-side',
    COINPAY:  'obligation existence/match/expiry resolve server-side; Tier 1 gives NO verdict (feeExempt)',
    // null: the action has no chain-state precondition at all, so there is
    // nothing the client failed to check and nothing belongs under the
    // wallet's "Could not verify" heading. Emitting "no chain-state
    // preconditions beyond format" there read as a failure to the first
    // testnet user who met it, and a positive statement filed under a
    // negative heading is worse than no entry.
    BROADCAST: null,
    MESSAGE:   null,
    FILE:     'gated-transfer ownership/escrow state resolves server-side',
    LINK:     'target-action ownership resolves server-side',
    LIST:     'per-item validity is recorded per-item on-chain; server-side refuses a whole SHARE or TRANSFER from anyone but the list\'s current owner, a SHARE of a union or already-shared list, a SHARE of a list over 10,000 members, and a shared-list edit past 10,000 members',
    ADDRESS:  'contract bindability and live-bind state resolve server-side',
    PRICE:    'oracle authority (capability stake) resolves server-side',
    SLEEP:    'ownership, lock, and escrow state resolve server-side',
};

const GENERIC_STATE_NOTE = 'no client-side state checks are certified for this action';
const VOTE_ASPECT_NOTES = {
    0: {
        code: 'VOTE_CREATE_STATE',
        note: 'governance-token existence, creator token balance, end-block timing, escrow funding, and binding callback contract state resolve server-side',
    },
    1: { code: 'VOTE_STATE', note: ASPECT_NOTES.VOTE },
    2: {
        code: 'VOTE_FINALIZE_STATE',
        note: 'poll open state, close eligibility, tally and participation gates, escrow settlement, and binding callback execution resolve server-side',
    },
    3: {
        code: 'VOTE_DELEGATION_STATE',
        note: 'governance-token existence and the no-self-delegation rule resolve server-side; a valid set or clear replaces the prior standing delegation',
    },
};

const LIST_SET_META_NOTE = 'A LIST SET META (format 5) on a shared list is charged the shared-list edit fee (LIST_SHARED_EDIT_BASE); whether the list is shared resolves server-side.';

function addVoteStateNote(ctx) {
    const entry = VOTE_ASPECT_NOTES[String(ctx.parsed.version)];
    if (entry) ctx.addUnverified(entry.code, entry.note);
    else ctx.addUnverified('VOTE_UNKNOWN_STATE', GENERIC_STATE_NOTE);
}

// A VOTE v0 poll that sets DECIDE_THRESHOLD ends at most MAX_DECIDE_POLL_BLOCKS after its
// creation block (xchain-indexer src/actions/vote/validate.js validateCreateDecideHorizon).
// Judged at the height the indexer evaluated, on the integer its end_block column stores.
// A value its future-block rule or column refuses first is left to that rule.
async function checkVoteDecideHorizon(ctx) {
    if (String(ctx.parsed.version) !== '0' || ctx.field('DECIDE_THRESHOLD') === '') return;
    const endBlock = ctx.field('END_BLOCK');
    const stored = numeric.storedIntegerOf(endBlock);
    if (stored === null) return;
    const targetHeight = await ctx.targetHeight;
    const active = activeAtHeight('VOTE_DECIDE_HORIZON', ctx.sdk, targetHeight);
    const plane = activationPlane(ctx.sdk);
    const limit = plane ? MAX_DECIDE_POLL_BLOCKS[plane.coin] : undefined;
    if (active === undefined || (active && limit === undefined)) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'VOTE early-close length check needs the chain and the indexer target height; '
            + describeActivationHere('VOTE_DECIDE_HORIZON', ctx.sdk));
        return;
    }
    if (!active) return;
    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    // validateCreatePollRules runs first: a finite number whose parseInt is past the block.
    if (!Number.isFinite(Number(endBlock)) || parseInt(endBlock, 10) <= targetHeight) return;
    if (!stored.gt(targetHeight + limit)) return;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `VOTE sets DECIDE_THRESHOLD and ends more than ${limit} blocks after block ${targetHeight}; `
        + `the indexer rejects this action as invalid: END_BLOCK (more than ${limit} blocks ahead with DECIDE_THRESHOLD).`,
        { field: 'END_BLOCK', endBlock, limit, targetHeight });
}

async function checkMisc(ctx) {
    const action = ctx.parsed.action;
    if (action === 'STAKE' && !checkAmountWidth(ctx, 'AMOUNT', action)) await checkCapabilityStakeBalance(ctx);
    if (action === 'DEPOSIT' || action === 'WITHDRAW') checkAmountWidth(ctx, 'QUANTITY', action);
    if (Object.prototype.hasOwnProperty.call(ASPECT_NOTES, action) && ASPECT_NOTES[action] === null) return;
    if (action === 'VOTE') {
        addVoteStateNote(ctx);
        await checkVoteDecideHorizon(ctx);
        return;
    }
    let note = ASPECT_NOTES[action];
    if (action === 'SWEEP') note += recipientCapNote(ctx, 'SWEEP', await ctx.targetHeight);
    if (note) ctx.addUnverified(action + '_STATE', note);
    else ctx.addUnverified(action + '_STATE', GENERIC_STATE_NOTE);
    if (action === 'LIST' && String(ctx.parsed.version) === '5') {
        ctx.addUnverified('LIST_SET_META_FEE', LIST_SET_META_NOTE);
    }
}

module.exports = { checkMisc, ASPECT_NOTES, VOTE_ASPECT_NOTES, LIST_SET_META_NOTE, STAKE_AMOUNT_MAX_CHARS };
