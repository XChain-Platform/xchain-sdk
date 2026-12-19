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
 * Pre-flight Tier-2: the historical touched-key cap (mirrors
 * xchain-indexer src/consensus/gates/touched_key_cap.js). Apply it only
 * inside the released testnet activation-to-deactivation intervals.
 *
 ********************************************************************/

'use strict';

const {
    FINDING_CODES, MAX_TOUCHED_KEYS_PER_TX, activeAtHeight, describeActivation,
} = require('../constants.js');
const { formatVersion } = require('../../protocol/batch_limits/command_classification.js');
const { isLegacyActionFormat, expandAlias } = require('../../protocol/batch_limits/limit_tables.js');

// Count legs the indexer's pushSendLegs reads from SEND params led by VERSION.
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

// Count SEND wire legs after applying the indexer's action normalization.
function commandSendLegs(command) {
    const params = String(command).split('|');
    const action = expandAlias(String(params.shift()).toUpperCase());
    if (action !== 'SEND') return 0;
    if (isLegacyActionFormat(params)) params.splice(0, 0, 0);
    return sendWireLegCount(params);
}

// Apply the cap after activation and before deactivation at the target height.
function touchedKeyCapActive(sdk, targetHeight) {
    const activated = activeAtHeight('TOUCHED_KEY_CAP', sdk, targetHeight);
    if (activated !== true) return activated;
    const deactivated = activeAtHeight('TOUCHED_KEY_CAP_DEACTIVATION', sdk, targetHeight);
    return deactivated === undefined ? undefined : !deactivated;
}

function intervalDescription() {
    return describeActivation('TOUCHED_KEY_CAP') + '; deactivation is '
        + describeActivation('TOUCHED_KEY_CAP_DEACTIVATION');
}

// Report an over-cap wire count only while the historical interval is active.
async function reportOverCap(ctx, verb, count) {
    if (count <= MAX_TOUCHED_KEYS_PER_TX) return false;
    const targetHeight = await ctx.targetHeight;
    const capActive = touchedKeyCapActive(ctx.sdk, targetHeight);
    const verdict = `invalid: ${verb} (too many legs)`;
    if (capActive === undefined) {
        ctx.addUnverified('TOUCHED_KEY_CAP',
            `this ${verb} carries ${count} SEND legs, over the ${MAX_TOUCHED_KEYS_PER_TX} cap, but the indexer `
            + 'target height is unavailable; the historical cap activation is ' + intervalDescription());
        return false;
    }
    if (!capActive) return false;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `This ${verb} carries ${count} SEND legs; the active historical limit is `
        + `${MAX_TOUCHED_KEYS_PER_TX} touched keys per transaction, so the indexer rejects it as ${verdict}.`,
        { count, limit: MAX_TOUCHED_KEYS_PER_TX, targetHeight, verdict });
    return true;
}

// Check a top-level SEND from its composed wire string.
function checkSendLegCap(ctx) {
    return reportOverCap(ctx, 'SEND', commandSendLegs((ctx.parsed && ctx.parsed.actionString) || ''));
}

// Check every SEND sub-command in one BATCH together.
function checkBatchSendLegCap(ctx, commands) {
    if (ctx.findings.some((f) => f.code === FINDING_CODES.BATCH_LIMIT_EXCEEDED && f.data && f.data.action === 'COMMAND'))
        return false;
    const raw = ctx.parsed.params && ctx.parsed.params.COMMAND !== undefined
        ? String(ctx.parsed.params.COMMAND).split(';')
        : commands.map((cmd) => (cmd && cmd.actionString) || '');
    return reportOverCap(ctx, 'BATCH', raw.reduce((sum, command) => sum + commandSendLegs(command), 0));
}

// Declare server-resolved recipient counts only while the historical interval may apply.
function recipientCapNote(ctx, verb, targetHeight) {
    const active = touchedKeyCapActive(ctx.sdk, targetHeight);
    if (active === false) return '';
    const timing = active === true ? 'at this target height' : 'if the target height is inside the historical window';
    return `; ${timing}, more than ${MAX_TOUCHED_KEYS_PER_TX} resolved recipients refuse the whole action as `
        + `invalid: ${verb} (too many recipients)`;
}

module.exports = {
    sendWireLegCount, commandSendLegs, touchedKeyCapActive, checkSendLegCap,
    checkBatchSendLegCap, recipientCapNote,
};
