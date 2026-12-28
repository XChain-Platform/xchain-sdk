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
 * Pre-flight Tier-2: DISPENSER (open/edit/close) + DISPENSE (buy).
 * Spec §4.4 rows; mirrors xchain-indexer src/actions/dispenser/.
 *
 * DISPENSE is the row Tier 1 CANNOT validate (feeExempt: the handler
 * never runs on the quote path, and the synthetic tx cannot carry the
 * settlement outputs), and it MOVES NATIVE COIN - so the client tier
 * is the only pre-sign protection: dispenser exists, resolved state
 * is open (client lifecycle resolver, §7), and give-remaining covers
 * the request.
 *
 ********************************************************************/

'use strict';

const {
    FINDING_CODES, MAX_REFILLS, EXPIRATION_MAX, describeActivation, activeAtHeight, activeByWallClock,
} = require('../constants.js');
const numeric = require('../numeric.js');
const { resolveDispenserState, resolveGiveRemaining } = require('../resolvers.js');
const { checkGiveAmount, checkSelfPrice, declareAmountRepresentability, checkDispensePrice, checkCreateAmountFormats,
    checkRefillEscrowFormat } = require('./dispenser/amount_rules.js');
const { checkDurationFee } = require('./duration_fee.js');

/*
 * PRICE v1 oracle usage fee. A Mode B dispenser - one naming an
 * ORACLE_ADDRESS - pays the oracle operator up front, as a real native-coin
 * OUTPUT inside the DISPENSER transaction, and the indexer rejects the open or
 * refill when that output is missing or short of the tolerance band.
 *
 * Pre-flight cannot check it and never will: it is handed an action STRING,
 * and the rule is about outputs that only exist once the encoder has built the
 * transaction. The wallet enforces it at compose instead, hard-refusing an
 * unquotable Mode B dispenser (core/src/sdk/oracleFeePreflight.js), which is
 * the correct layer - it is also the layer that can size the output. Declaring
 * it unverified here keeps a whole rejection class from reading as a clean
 * pass on any surface that pre-flights without composing.
 *
 * A later change altered what TIER 1 does with the same rule, not what Tier 2
 * can see: a read-only dry run has no transaction and therefore no outputs, so the
 * output half could only ever fail there, and it demanded the very amount the
 * refused quote existed to compute. The quote path now checks the knowable half
 * (the oracle has an effective price, valued against a validator price) and
 * skips the impossible one, so a Mode B dispenser gets a real verdict instead
 * of a structural refusal. This declaration is what remains the gap.
 *
 * A batch narrows the gap without closing it, and the difference matters. When
 * Mode B DISPENSERs ride inside a BATCH, /preflight now returns `oracleFeesOwed`:
 * the TOTAL owed per oracle address, summed across the batch's sub-commands
 * (indexer src/actions/dispenser/). Tier 1 surfaces it as DRYRUN_ORACLE_FEES_OWED
 * info. That is a DISCLOSURE, deliberately not a verdict and deliberately not an
 * error - it is the number a composer needs to SIZE the outputs, computed by the
 * arbiter, and it says nothing about whether any output exists. Nothing about
 * Tier 2 changed: this check still sees an action string and no outputs, so the
 * declaration below stands exactly as written, and the sum arrives only for a
 * batch. A lone DISPENSER gets no such disclosure.
 */
function noteOracleFee(ctx, oracleAddress) {
    if (!oracleAddress) return;
    ctx.addUnverified(FINDING_CODES.DISPENSER_ORACLE_FEE,
        'the oracle usage fee is an output-level rule; the wallet checks it at compose time');
}

// A FIAT open or refill must be priceable at the including block once the
// settlement-price gate is active. Oracle history and the protocol-change state
// are server-side inputs, so Tier 2 declares the rule instead of predicting it.
function noteSettlementPrice(ctx, fiatCode) {
    if (!fiatCode) return;
    ctx.addUnverified('DISPENSER_SETTLEMENT_PRICE',
        'at or above the settlement-price activation a FIAT open or refill needs an effective price at '
        + 'the including block; oracle history is server-side only, and the pinned activation is '
        + describeActivation('DISPENSER_SETTLEMENT_PRICE'));
}

// The EXPIRATION representability bound, mirrored from the create and edit paths
// of xchain-indexer src/actions/dispenser/: a value outside [0, EXPIRATION_MAX]
// is `invalid: EXPIRATION (format)` rather than an expiration normalized to NULL,
// which would be a dispenser that never closes. Same rule, same error severity
// and the same reasoning as the ORDER/SWAP copy in checks/trading.js, including
// why it runs on every format that carries the field rather than on the create
// alone.
function checkExpirationRange(ctx) {
    const expiration = ctx.field('EXPIRATION');
    if (expiration === '') return;
    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    if (!numeric.exceedsUnsignedColumn(expiration, EXPIRATION_MAX)) return;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `EXPIRATION (${expiration}) is outside the range the chain can store (0 to ${EXPIRATION_MAX}); `
        + 'the indexer rejects this dispenser as invalid: EXPIRATION (format).',
        { field: 'EXPIRATION', value: expiration, constraint: { min: '0', max: EXPIRATION_MAX } });
}

// The balance half of the escrow check on a create, given the balance the
// caller looked up (null when that lookup was unavailable).
function reportEscrowBalance(ctx, giveTick, escrow, balance) {
    if (balance === null) {
        ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'balance lookup unavailable for ' + giveTick);
    } else {
        ctx.markRun(FINDING_CODES.BALANCE_INSUFFICIENT);
        if (!numeric.gte(balance, escrow)) {
            // §4.7 netting, same treatment as the SEND check.
            const inFlight = ctx.deltaApplied(giveTick);
            const netted = numeric.isPositive(inFlight);
            ctx.addFinding(FINDING_CODES.BALANCE_INSUFFICIENT, 'error',
                netted
                    ? `Balance of ${giveTick} (${balance} after ${inFlight} already committed from this wallet) `
                        + `does not cover the escrow (${escrow}).`
                    : `Balance of ${giveTick} (${balance}) does not cover the escrow (${escrow}).`,
                { tick: giveTick, balance, escrow, ...(netted ? { localDeltaApplied: inFlight } : {}) });
        }
    }
}

// A cancel or edit against a dispenser the lookup found: warn when its
// resolved state is not open, and when SOURCE is neither its owner nor its
// GET_ADDRESS.
function reportEditStanding(ctx, idx, state, dispenser) {
    if (state === null) {
        ctx.addUnverified(FINDING_CODES.DISPENSER_LIFECYCLE, 'the lookup carried no dispenser status');
    } else if (state !== 'open') {
        ctx.addFinding(FINDING_CODES.DISPENSER_LIFECYCLE, 'warning',
            `Dispenser #${idx} is ${state}; this ${ctx.parsed.version === 1 ? 'cancel' : 'edit'} will likely be rejected.`,
            { dispenserActionIndex: idx, state });
    }
    if (ctx.source && dispenser) {
        const owner = String(dispenser.source ?? dispenser.owner ?? '');
        const getAddress = String(dispenser.get_address ?? dispenser.GET_ADDRESS ?? '');
        if (owner && ctx.source !== owner && (!getAddress || ctx.source !== getAddress)) {
            ctx.addFinding(FINDING_CODES.DISPENSER_NOT_OWNER_W, 'warning',
                `Source is neither the dispenser owner (${owner}) nor its GET_ADDRESS; the chain will reject this.`,
                { dispenserActionIndex: idx, owner, getAddress });
        }
    }
}

// A refill debits GIVE_ESCROW from SOURCE exactly as a create does: the indexer runs the
// same hasBalance(GIVE_ESCROW) on format 2 against the dispenser's own give tick
// (xchain-indexer src/actions/dispenser/validate.js:213-215, isOwnershipGive is false off
// format 0 per dispenser/context.js:76). The give tick comes from the dispenser record.
async function checkRefillBalance(ctx, dispenser, topUp) {
    const giveTick = String(dispenser?.give_tick ?? dispenser?.GIVE_TICK ?? '');
    if (!giveTick) {
        ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'the dispenser record names no give tick');
        return;
    }
    if (!ctx.source) {
        ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'no source address supplied');
        return;
    }
    const balance = await ctx.balance(ctx.source, giveTick);
    reportEscrowBalance(ctx, giveTick, topUp, balance);
}

// The GIVE_ESCROW half of a v2 edit: the ownership-escrow rule first, then
// the refill rules when the edit actually tops the escrow up.
async function checkEditEscrow(ctx, idx, dispenser) {
    const topUp = ctx.field('GIVE_ESCROW');

    // An ownership dispenser never holds balance escrow, on edit as on create.
    // The create-time half is authoring-only (validator.js, GIVE_OWNERSHIP is on
    // the wire there); an EDIT targets the dispenser by action index and never
    // restates the flag, so only this state lookup can see it. Without the rule
    // the edit debited GIVE_ESCROW while both terminal paths credit nothing back,
    // stranding the balance (xchain-indexer src/actions/dispenser/).
    //
    // Ahead of the refill early-return below on purpose: the handler guards with
    // isNull, not isPositive, so a supplied GIVE_ESCROW of 0 is still supplied and
    // still rejected, while the refill path ignores it as a non-top-up.
    //
    // Warning, never an error. The chain gates this on the dispenser-family
    // cohort, and pre-flight has no chain height, so a hard block would false-block
    // a legal pre-activation edit (spec §4.2), the same reasoning as the `^id`
    // rule in universal.js.
    const ownershipDispenser = String(dispenser?.give_ownership ?? dispenser?.GIVE_OWNERSHIP ?? '0') === '1';
    ctx.markRun(FINDING_CODES.DISPENSER_OWNERSHIP_ESCROW);
    if (ownershipDispenser && topUp !== null && topUp !== undefined && topUp !== '') {
        ctx.addFinding(FINDING_CODES.DISPENSER_OWNERSHIP_ESCROW, 'warning',
            `Dispenser #${idx} is an ownership dispenser (GIVE_OWNERSHIP=1), which cannot hold escrow; `
            + 'the chain rejects an edit that supplies GIVE_ESCROW.',
            { dispenserActionIndex: idx, giveEscrow: topUp });
    }

    if (!topUp || !numeric.isPositive(topUp)) return;

    await checkRefillBalance(ctx, dispenser, topUp);

    noteSettlementPrice(ctx, String(dispenser?.fiat_code ?? dispenser?.FIAT_CODE ?? ''));

    // The refill's oracle address is the DISPENSER's, not the edit's: a
    // format-2 payload targets the dispenser by action index and never
    // restates the oracle.
    noteOracleFee(ctx, String(dispenser?.oracle_address ?? dispenser?.ORACLE_ADDRESS ?? ''));

    // MAX_REFILLS is an §7 ENDPOINT GAP, not a check. Counting refills needs
    // valid DISPENSER_EDIT rows carrying give_escrow > 0 (the indexer's own
    // predicate, db.getDispenserRefillCount), and /dispenser_edits/ serves
    // neither: it omits the give_escrow column and accepts only block/address,
    // not a dispenser reference. Declared rather than approximated - a refill
    // count that silently reads 0 would be a check that can never fire, which
    // is indistinguishable from a passing one.
    ctx.addUnverified(FINDING_CODES.DISPENSER_MAX_REFILLS,
        `the ${MAX_REFILLS}-refill cap is not derivable client-side: /dispenser_edits/ exposes no give_escrow`);
}

// Declare the sleep and allow/block-list refusals of xchain-indexer src/actions/dispenser/ (chain
// state at the including block, so declared like SEND and ORDER, never predicted).
function declareRestrictions(ctx, version) {
    const topUp = ctx.field('GIVE_ESCROW');
    let reason = 'SOURCE sleep state is server-side only';
    if (version === '0') {
        reason = 'sleep state of SOURCE and GIVE_TICK, and the GIVE_TICK allow/block lists for SOURCE and '
            + 'GET_ADDRESS, are server-side only';
    } else if (version === '2' && topUp && numeric.isPositive(topUp)) {
        reason += '; at or above the refill-policy activation, so are the dispenser give token\'s sleep state '
            + 'and its allow/block lists for SOURCE';
    }
    ctx.addUnverified('DISPENSER_RESTRICTIONS', reason);
}

async function checkCanonicalVersion(ctx) {
    const parsed = ctx.parsed || {};
    const raw = Object.prototype.hasOwnProperty.call(parsed, 'wireVersion')
        ? parsed.wireVersion
        : String(parsed.actionString || '').split('|')[1];
    if (raw === String(parsed.version)) return;

    const targetHeight = await ctx.targetHeight;
    const active = activeAtHeight('DISPENSER_CANONICAL_WIRE', ctx.sdk, targetHeight);
    if (active === undefined) {
        ctx.addUnverified('DISPENSER_CANONICAL_WIRE',
            'the VERSION spelling is non-canonical, but the indexer target height is unavailable');
        return;
    }
    if (!active) return;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        'The DISPENSER VERSION spelling is non-canonical; the indexer rejects it as invalid: VERSION (non-canonical).',
        { field: 'VERSION', value: raw, canonical: String(parsed.version),
            targetHeight, verdict: 'invalid: VERSION (non-canonical)' });
}

async function checkDispenser(ctx) {
    await checkCanonicalVersion(ctx);
    checkExpirationRange(ctx);
    await checkDurationFee(ctx);
    const version = String(ctx.parsed.version);
    declareRestrictions(ctx, version);
    if (version === '0') {
        // Open: flat hasBalance(GIVE_ESCROW), skipped when
        // GIVE_OWNERSHIP=1 (dispenser.js). EXPIRATION is block TIME,
        // not height - local warning only.
        const giveTick = ctx.field('GIVE_TICK');
        const escrow = ctx.field('GIVE_ESCROW');
        const giveOwnership = ctx.field('GIVE_OWNERSHIP') === '1';
        if (!giveOwnership && giveTick && escrow && ctx.source) {
            const balance = await ctx.balance(ctx.source, giveTick);
            reportEscrowBalance(ctx, giveTick, escrow, balance);
        }
        if (!giveOwnership) checkGiveAmount(ctx);
        checkSelfPrice(ctx);
        await checkCreateAmountFormats(ctx);
        declareAmountRepresentability(ctx);
        ctx.addUnverified('DISPENSER_ORIGIN_STANDING',
            'origin-standing / UTXO-freshness gate is server-side (and unreliable even on the quote path)');
        noteSettlementPrice(ctx, ctx.field('FIAT_CODE'));
        noteOracleFee(ctx, ctx.field('ORACLE_ADDRESS'));
        return;
    }

    // v1 cancel / v2 edit: dispenser exists; owner is SOURCE or
    // GET_ADDRESS (dispenser.js:298-302); live lifecycle read from the
    // action route's state block (warning-max).
    const idx = ctx.field('DISPENSER_ACTION_INDEX');
    if (!idx) return;
    const { found, state, dispenser } = await resolveDispenserState(ctx, idx);
    ctx.markRun(FINDING_CODES.DISPENSER_NOT_FOUND);
    if (found === undefined) {
        ctx.addUnverified(FINDING_CODES.DISPENSER_NOT_FOUND, 'dispenser lookup unavailable');
        return;
    }
    if (found === false) {
        ctx.addFinding(FINDING_CODES.DISPENSER_NOT_FOUND, 'error',
            `Dispenser #${idx} does not exist.`, { dispenserActionIndex: idx });
        return;
    }
    reportEditStanding(ctx, idx, state, dispenser);

    // A v2 edit that tops up GIVE_ESCROW is a REFILL, and refills carry two
    // rules a plain edit does not: the MAX_REFILLS cap and, on a Mode
    // B dispenser, the oracle usage fee on the amount being added.
    if (version !== '2') return;
    await checkRefillEscrowFormat(ctx, dispenser);
    await checkEditEscrow(ctx, idx, dispenser);
}

// Settlement PRICING sits underneath this declaration without changing what
// Tier 2 can see. A gated change (BATCH_ISSUANCE_LIMITS, xchain-indexer
// src/actions/dispense.js) makes one payment settle a bounded number of fills
// rather than buying a full multiplier against every dispenser it reaches: the
// handler keeps a running consumed-value tally and prices each dispenser
// against what is LEFT, so where the flag day is armed a later dispenser behind
// the same paid address can fail on a payment that settles it below the
// threshold. It also records the attributed cost as the dispense row's
// GET_AMOUNT rather than the whole payment.
//
// Neither is checkable here, and not merely inconvenient to check: the tally is
// keyed on COIN_AMOUNT and on the SET of open dispensers behind the paid
// address, and pre-flight is handed an action string naming one dispenser,
// before any transaction (and therefore any payment value) exists. Nothing this
// check reads changes either - give-remaining is the GIVE-token side and the
// record correction has no client consumer here.
// The tally's SCALE is exact for a token-denominated payment (no flag day any more): it
// nets at the paying tick's decimals rather than at 8, which moves the fill count only
// where a sub-satoshi price rounds. Same unreadable inputs.
function declareSettlementMatch(ctx) {
    ctx.addUnverified('DISPENSE_SETTLEMENT_MATCH',
        'one payment can serve every matching dispenser at the paid address in stored order; '
        + 'details are loaded in batches without changing that order, user payments are not candidate-limited, '
        + 'and contract payments are charged for every candidate before pricing; exact settlement-output matching '
        + 'is structural and unknowable before the transaction exists');
}

async function checkDispense(ctx) {
    // DISPENSE row (v3 addition): un-dry-runnable, moves native coin.
    const idx = ctx.field('DISPENSER_ACTION_INDEX') || ctx.field('ACTION_INDEX');
    if (!idx) {
        ctx.addUnverified(FINDING_CODES.DISPENSER_NOT_FOUND, 'no dispenser reference in params');
        return;
    }
    const { found, state, dispenser } = await resolveDispenserState(ctx, idx);
    ctx.markRun(FINDING_CODES.DISPENSER_NOT_FOUND);
    ctx.markRun(FINDING_CODES.DISPENSER_NOT_OPEN);
    if (found === undefined) {
        ctx.addUnverified(FINDING_CODES.DISPENSER_NOT_FOUND, 'dispenser lookup unavailable');
        return;
    }
    if (found === false) {
        ctx.addFinding(FINDING_CODES.DISPENSER_NOT_FOUND, 'error',
            `Dispenser #${idx} does not exist.`, { dispenserActionIndex: idx });
        return;
    }
    // An unknown status is NOT an open one, but it is not grounds for an error
    // either: this finding is the hard "your coin moves and then it fails"
    // block, so it fires only on a status the route actually stated.
    //
    // A 'cancelling' dispenser still settles: the indexer matches a payment to every
    // dispenser whose latest status is IN ('open', 'cancelling')
    // (xchain-indexer src/db/dispensers/dispense_matching.js:51), and that latest-status
    // read is correct only at/after dispense_cancelling_match_activation
    // (dispense_matching.js:160-161, src/protocol_changes/gates_1.js:263). Below it a
    // dispenser with a second status row matches nothing, so 'cancelling' is refused there.
    const cancellingSettles = state === 'cancelling'
        && activeByWallClock('DISPENSE_CANCELLING_MATCH', ctx.sdk) === true;
    if (state === null) {
        ctx.addUnverified(FINDING_CODES.DISPENSER_NOT_OPEN, 'the lookup carried no dispenser status');
    } else if (state !== 'open' && !cancellingSettles) {
        ctx.addFinding(FINDING_CODES.DISPENSER_NOT_OPEN, 'error',
            `Dispenser #${idx} is ${state}, not open. A dispense against it will fail AFTER your native coin moves.`,
            { dispenserActionIndex: idx, state });
    }

    const remaining = await resolveGiveRemaining(ctx, dispenser, idx);
    ctx.markRun(FINDING_CODES.DISPENSER_EMPTY);
    const giveAmount = String(dispenser.give_amount ?? dispenser.GIVE_AMOUNT ?? '0');
    // Say so rather than let an unresolvable give-remaining read as headroom:
    // markRun above has already claimed this check ran.
    if (remaining === null)
        ctx.addUnverified(FINDING_CODES.DISPENSER_EMPTY, 'give-remaining could not be resolved');
    if (remaining !== null && numeric.isPositive(giveAmount) && !numeric.gte(remaining, giveAmount)) {
        ctx.addFinding(FINDING_CODES.DISPENSER_EMPTY, 'error',
            `Dispenser #${idx} has ${remaining} remaining, less than one fill (${giveAmount}).`,
            { dispenserActionIndex: idx, remaining, giveAmount });
    }

    checkDispensePrice(ctx, idx, dispenser);

    declareSettlementMatch(ctx);
}

module.exports = { checkDispenser, checkDispense };
