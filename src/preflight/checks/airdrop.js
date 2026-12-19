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
 * Pre-flight Tier-2: AIRDROP (spec §4.4; mirrors xchain-indexer
 * src/actions/airdrop/index.js). LIST existence is checkable; a null AMOUNT
 * is a WARNING, never an error - airdrop.js:176 accepts it as a
 * zero airdrop with the fee still charged (false-block invariant).
 * The full total<=balance check needs the resolved recipient count,
 * which is server-side; the per-recipient balance sanity check runs
 * when the list size is reconstructable.
 *
 ********************************************************************/

'use strict';

const { FINDING_CODES, AIRDROP_MAX_LEGS, activationThreshold, activeAtHeight, describeActivation } = require('../constants.js');
const numeric = require('../numeric.js');
const { actionRecord } = require('../resolvers.js');
const { declareRepresentability, tokenDecimals, checkAmountField, checkAmountParses } = require('./amount_format.js');
const { recipientCapNote } = require('./touched_key_cap.js');

function airdropLegCount(ctx) {
    return Array.isArray(ctx.parsed && ctx.parsed.legs) ? ctx.parsed.legs.length : 1;
}

function currentList(record) {
    if (record && record.state && Array.isArray(record.state.current_list)) return record.state.current_list;
    return record && Array.isArray(record.list) ? record.list : null;
}

// Each leg's AMOUNT against its TICK's decimals, skipped when AMOUNT is empty
// (xchain-indexer src/actions/airdrop/validate.js:41-43). A leg whose tick does not
// exist is left to TOKEN_NOT_FOUND, which the handler refuses first. A leg that passes
// the format rule must also parse as a bignumber, or processAirdropLeg
// (airdrop/index.js) refuses it as invalid: AMOUNT (format) before the DEBIT math.
async function checkAirdropAmountFormat(ctx) {
    const ticks = [].concat(ctx.params.TICK || []);
    const amounts = [].concat(ctx.params.AMOUNT || []);
    for (let i = 0; i < Math.max(ticks.length, amounts.length); i++) {
        const tick = String(ticks[Math.min(i, ticks.length - 1)] || '');
        const amount = amounts[i] !== undefined ? String(amounts[i]) : '';
        if (!tick || amount === '') continue;
        const token = await ctx.token(tick);
        if (token === undefined) { ctx.addUnverified(FINDING_CODES.AMOUNT_FORMAT_INVALID, 'token lookup unavailable for ' + tick); continue; }
        if (checkAmountField(ctx, 'AMOUNT', amount, tokenDecimals(token), { tick })) return;
        if (token && checkAmountParses(ctx, 'AMOUNT', amount, { tick })) return;
    }
}

// Judge an invalid LIST reference from the pinned activation table: an error only where it is active from genesis.
function noteInvalidListReference(ctx, idx, status) {
    const at = activationThreshold('LIST_REFERENCE_VALIDITY', ctx.sdk);
    if (at === 0) {
        ctx.addFinding(FINDING_CODES.LIST_NOT_FOUND, 'error',
            `List #${idx} exists but is not valid, so it cannot be referenced on this network.`,
            { listActionIndex: String(idx), status });
        return;
    }
    const here = typeof at === 'number' ? `this network arms the validity gate at height ${at}` : 'the gate is unarmed on this network';
    ctx.addUnverified('LIST_REFERENCE_VALIDITY',
        `list #${idx} is not valid; invalid LIST references are rejected where the validity gate is active (`
        + describeActivation('LIST_REFERENCE_VALIDITY') + '), and ' + here);
}

function checkAirdropLegCap(ctx, targetHeight, capActive) {
    const legCount = airdropLegCount(ctx);
    if (legCount <= AIRDROP_MAX_LEGS) return false;
    if (capActive === undefined) {
        ctx.addUnverified('AIRDROP_LEG_CAP',
            `this AIRDROP carries ${legCount} legs, but the indexer target height is unavailable`);
    } else if (capActive) {
        ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
            `This AIRDROP carries ${legCount} legs; the armed limit is ${AIRDROP_MAX_LEGS}, so the indexer `
            + 'rejects it as invalid: AIRDROP (too many legs).',
            { count: legCount, limit: AIRDROP_MAX_LEGS, targetHeight,
                verdict: 'invalid: AIRDROP (too many legs)' });
        return true;
    }
    return false;
}

function noteAirdropAmount(ctx) {
    const amount = ctx.field('AMOUNT');
    if (amount === '' || (typeof amount === 'string' && !numeric.isPositive(amount))) {
        ctx.addFinding(FINDING_CODES.AMOUNT_NOT_POSITIVE, 'warning',
            'The chain accepts a null/zero airdrop amount as a zero airdrop; the protocol fee is still charged.',
            { amount });
    }
}

async function checkAirdropLists(ctx, listIdxs, capActive, targetHeight) {
    let tickListBudget = AIRDROP_MAX_LEGS;
    for (const idx of listIdxs) {
        // By ACTION INDEX, which means the action-detail route: /lists/ is keyed
        // by block or address only, so `getLists(idx, 'action_index')` 404'd and
        // every AIRDROP naming a perfectly good list was told it did not exist.
        // Same defect, same shape, as the dispenser resolvers (see resolvers.js).
        const res = await ctx.fetch('LIST_LOOKUP', [String(idx)], () =>
            ctx.sdk.explorer.getAction(String(idx)));
        ctx.markRun(FINDING_CODES.LIST_NOT_FOUND);
        if (!res.ok) {
            ctx.addUnverified(FINDING_CODES.LIST_NOT_FOUND, 'list lookup unavailable for #' + idx);
            continue;
        }
        const record = actionRecord(res.value);
        if (res.notFound || !record || String(record.action || '').toUpperCase() !== 'LIST') {
            ctx.addFinding(FINDING_CODES.LIST_NOT_FOUND, 'error',
                `List #${idx} does not exist.`, { listActionIndex: String(idx) });
            continue;
        }
        const status = String(record.status ?? record.STATUS ?? '').toLowerCase();
        if (status && status !== 'valid') noteInvalidListReference(ctx, idx, status);
        if (capActive && Number(record.type ?? record.TYPE) === 1) {
            const members = currentList(record);
            if (!members) {
                ctx.addUnverified('AIRDROP_LEG_CAP',
                    `tick LIST #${idx} carries no readable current membership`);
            } else if (members.length > tickListBudget) {
                ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
                    `Tick LIST #${idx} has ${members.length} members with ${tickListBudget} lookups left; the indexer `
                    + 'rejects this leg as invalid: LIST (too many ticks).',
                    { listActionIndex: String(idx), count: members.length, limit: tickListBudget,
                        targetHeight, verdict: 'invalid: LIST (too many ticks)' });
            } else {
                tickListBudget -= members.length;
            }
        }
    }
}

async function checkAirdrop(ctx) {
    const targetHeight = await ctx.targetHeight;
    const capActive = activeAtHeight('AIRDROP_LEG_CAP', ctx.sdk, targetHeight);
    if (checkAirdropLegCap(ctx, targetHeight, capActive)) return;

    noteAirdropAmount(ctx);
    await checkAirdropAmountFormat(ctx);
    declareRepresentability(ctx);
    const listIdxs = [].concat(ctx.params.LIST_ACTION_INDEX || []).filter(Boolean);
    await checkAirdropLists(ctx, listIdxs, capActive, targetHeight);

    ctx.addUnverified('AIRDROP_TOTAL_VS_BALANCE',
        'effective recipient set (and thus the debit total) resolves server-side'
        + recipientCapNote(ctx, 'AIRDROP', targetHeight));
}

module.exports = { checkAirdrop };
