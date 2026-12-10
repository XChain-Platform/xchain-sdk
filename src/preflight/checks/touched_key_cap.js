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
 * Pre-flight Tier-2: the touched-key cap (mirrors xchain-indexer
 * src/consensus/gates/touched_key_cap.js). Above the gate a SEND with more
 * wire legs than the cap, or a BATCH whose SEND sub-commands carry more
 * wire legs together, is refused whole. Both counts read only the wire, so
 * they are mirrored as errors. AIRDROP and DIVIDEND count resolved
 * recipients, which are server-side, so their checks declare the cap.
 *
 ********************************************************************/

'use strict';

const {
    FINDING_CODES, MAX_TOUCHED_KEYS_PER_TX, activationThreshold, activeAtHeight, describeActivation,
} = require('../constants.js');
const { formatVersion } = require('../../protocol/batch_limits/command_classification.js');
const { isLegacyActionFormat, expandAlias } = require('../../protocol/batch_limits/limit_tables.js');

// Legs the indexer's pushSendLegs (send/legs.js) reads from SEND params led by VERSION.
function sendWireLegCount(params) {
    const format = formatVersion(params[0]);
    const last = params.length - 1;
    let legs = 0;
    for (let idx = 0; idx < params.length; idx++) {
        if (format === 0 && idx === 0) legs++;
        if (format === 1 && idx > 1 && idx % 2 === 1) legs++;
        if (format === 2 && idx > 0 && idx % 3 === 1 && idx < last) legs++;
        if (format === 3 && idx > 0 && idx % 4 === 1 && idx < last) legs++;
    }
    return legs;
}

// SEND wire legs in one raw command, read as batch/validate.js sendLegCapError reads it:
// upper-cased, alias-expanded, with the legacy VERSION 0 injected; any other action counts 0.
function commandSendLegs(command) {
    const params = String(command).split('|');
    const action = expandAlias(String(params.shift()).toUpperCase());
    if (action !== 'SEND') return 0;
    if (isLegacyActionFormat(params)) params.splice(0, 0, 0);
    return sendWireLegCount(params);
}

// Report a count over the cap: an error where the gate is active at the target height or
// from genesis, a declaration where that height or plane is unknown. A denylisted BATCH
// gets no Tier-1 quote, so it has no target height. True when the action is refused.
async function reportOverCap(ctx, verb, count) {
    if (count <= MAX_TOUCHED_KEYS_PER_TX) return false;
    const targetHeight = await ctx.targetHeight;
    const capActive = activationThreshold('TOUCHED_KEY_CAP', ctx.sdk) === 0
        || activeAtHeight('TOUCHED_KEY_CAP', ctx.sdk, targetHeight);
    const verdict = `invalid: ${verb} (too many legs)`;
    if (capActive === undefined) {
        ctx.addUnverified('TOUCHED_KEY_CAP',
            `this ${verb} carries ${count} SEND legs, over the ${MAX_TOUCHED_KEYS_PER_TX} cap, but the indexer `
            + 'target height is unavailable; the cap is ' + describeActivation('TOUCHED_KEY_CAP'));
        return false;
    }
    if (!capActive) return false;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `This ${verb} carries ${count} SEND legs; the armed limit is ${MAX_TOUCHED_KEYS_PER_TX} touched keys `
        + `per transaction, so the indexer rejects it as ${verdict}.`,
        { count, limit: MAX_TOUCHED_KEYS_PER_TX, targetHeight, verdict });
    return true;
}

// A top-level SEND, counted from its composed wire string.
function checkSendLegCap(ctx) {
    return reportOverCap(ctx, 'SEND', commandSendLegs((ctx.parsed && ctx.parsed.actionString) || ''));
}

// Every SEND sub-command of a BATCH together, from the raw ';'-split COMMAND list when present.
// The indexer runs the command cap first, so a BATCH it refuses never reaches this count.
function checkBatchSendLegCap(ctx, commands) {
    if (ctx.findings.some((f) => f.code === FINDING_CODES.BATCH_LIMIT_EXCEEDED && f.data && f.data.action === 'COMMAND'))
        return false;
    const raw = ctx.parsed.params && ctx.parsed.params.COMMAND !== undefined
        ? String(ctx.parsed.params.COMMAND).split(';')
        : commands.map((cmd) => (cmd && cmd.actionString) || '');
    return reportOverCap(ctx, 'BATCH', raw.reduce((sum, command) => sum + commandSendLegs(command), 0));
}

// The declaration AIRDROP and DIVIDEND append: their count is of resolved recipients.
function recipientCapNote(verb) {
    return `; above the touched-key gate (${describeActivation('TOUCHED_KEY_CAP')}) more than `
        + `${MAX_TOUCHED_KEYS_PER_TX} resolved recipients refuse the whole action as invalid: ${verb} (too many recipients)`;
}

module.exports = { sendWireLegCount, commandSendLegs, checkSendLegCap, checkBatchSendLegCap, recipientCapNote };
