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
 * Pre-flight Tier-2: required SEND leg fields (mirrors xchain-indexer
 * src/actions/send/settle.js creditsNoHolder and send/validate.js
 * missingFieldError). A wire leg naming an empty DESTINATION with a positive
 * AMOUNT is refused at every height on every network, so it is an error here
 * whatever the target height. Above the required-fields gate a leg whose TICK,
 * AMOUNT or DESTINATION is absent or empty is refused by name; that half is an
 * error where the gate is active and a declaration where the height is unknown.
 * Contract emissions also meet the gate, but this SDK never builds one.
 *
 ********************************************************************/

'use strict';

const { FINDING_CODES, activationThreshold, activeAtHeight, describeActivation } = require('../constants.js');
const numeric = require('../numeric.js');
const { formatVersion } = require('../../protocol/batch_limits/command_classification.js');
const { isLegacyActionFormat, expandAlias } = require('../../protocol/batch_limits/limit_tables.js');

const REQUIRED_FIELDS = ['TICK', 'AMOUNT', 'DESTINATION'];

// The [TICK, AMOUNT, DESTINATION] legs the indexer's pushSendLegs (send/legs.js) reads from
// one raw command: upper-cased, alias-expanded, legacy VERSION 0 injected; none for another action.
function sendWireLegs(command) {
    const params = String(command).split('|');
    const action = expandAlias(String(params.shift()).toUpperCase());
    if (action !== 'SEND') return [];
    if (isLegacyActionFormat(params)) params.splice(0, 0, 0);
    const format = formatVersion(params[0]);
    const last = params.length - 1;
    const legs = [];
    for (let idx = 0; idx < params.length; idx++) {
        if (format === 0 && idx === 0) legs.push([params[1], params[2], params[3]]);
        if (format === 1 && idx > 1 && idx % 2 === 1) legs.push([params[1], params[idx - 1], params[idx]]);
        if (format === 2 && idx > 0 && idx % 3 === 1 && idx < last) legs.push([params[idx], params[idx + 1], params[idx + 2]]);
        if (format === 3 && idx > 0 && idx % 4 === 1 && idx < last) legs.push([params[idx], params[idx + 1], params[idx + 2]]);
    }
    return legs;
}

const missing = (value) => value === undefined || value === null || value === '';

// The ungated half: a positive AMOUNT to an empty DESTINATION.
function emptyDestinationLegs(legs) {
    return legs.map(([tick, amount, destination], leg) => ({ leg, tick, amount, destination }))
        .filter(({ amount, destination }) => destination === ''
            && numeric.bignumberParses(amount) && numeric.isPositive(amount));
}

// The gated half: the first required field each remaining leg leaves absent or empty.
function missingFieldLegs(legs, skip) {
    const out = [];
    legs.forEach((fields, leg) => {
        if (skip.has(leg)) return;
        const at = fields.findIndex(missing);
        if (at !== -1) out.push({ leg, field: REQUIRED_FIELDS[at] });
    });
    return out;
}

async function checkSendRequiredFields(ctx) {
    const legs = sendWireLegs((ctx.parsed && ctx.parsed.actionString) || '');
    const empty = emptyDestinationLegs(legs);
    const alreadyRefused = ctx.findings.some((f) => f.code === FINDING_CODES.DEST_ADDRESS_INVALID
        && f.severity === 'error');
    ctx.markRun(FINDING_CODES.DEST_ADDRESS_INVALID);
    if (!alreadyRefused) {
        for (const { leg, tick, amount } of empty) {
            ctx.addFinding(FINDING_CODES.DEST_ADDRESS_INVALID, 'error',
                `SEND leg ${leg + 1} sends ${amount} ${tick} to an empty DESTINATION; the indexer rejects that `
                + 'leg on every network as invalid: DESTINATION (required).',
                { leg, tick, amount, verdict: 'invalid: DESTINATION (required)' });
        }
    }

    const gated = missingFieldLegs(legs, new Set(empty.map((e) => e.leg)))
        .filter((g) => !(alreadyRefused && g.field === 'DESTINATION'));
    if (gated.length === 0) return;
    const targetHeight = await ctx.targetHeight;
    const active = activationThreshold('SEND_REQUIRED_FIELDS', ctx.sdk) === 0
        || activeAtHeight('SEND_REQUIRED_FIELDS', ctx.sdk, targetHeight);
    if (active === undefined) {
        ctx.addUnverified('SEND_REQUIRED_FIELDS',
            `SEND leg ${gated[0].leg + 1} has no ${gated[0].field}, and the indexer target height is unavailable; `
            + 'above the required-fields gate such a leg is refused by name, and the gate is '
            + describeActivation('SEND_REQUIRED_FIELDS'));
        return;
    }
    if (!active) return;
    for (const { leg, field } of gated) {
        const verdict = `invalid: ${field} (required)`;
        ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
            `SEND leg ${leg + 1} has no ${field}; the required-fields gate is active at the target height, `
            + `so the indexer rejects that leg as ${verdict}.`,
            { leg, field, targetHeight, verdict });
    }
}

module.exports = { sendWireLegs, checkSendRequiredFields };
