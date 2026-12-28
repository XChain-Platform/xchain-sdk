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
 * Which of the VM's contract size and memory rules a deploy meets
 *
 * Each rule starts at a block height, so what the chain refuses depends on the block the
 * deploy is included in. The text size rule may start before the allocation meter on
 * purpose, so the two are read apart and never one from the other.
 ********************************************************************/
'use strict';

const { activationPlane, activationThreshold, activeAtHeight } = require('../preflight/activation.js');
const { nextBlockHeight, safeHeight } = require('../preflight/next_block.js');

const SYNTAX_RULE = 'VM_ALLOCATION_METER';
const SIZE_RULE = 'VM_METERED_SIZE_LIMIT';

// The height a rule starts at when that is later than genesis, or null.
function startsAt(name, sdk) {
    const at = activationThreshold(name, sdk);
    return Number.isSafeInteger(at) && at > 0 ? at : null;
}

// Whether a rule is on at a height: true, false, or undefined when that cannot be told. A
// rule on from genesis is on at every height, an unknown one included.
function ruleAt(name, sdk, height) {
    return activationThreshold(name, sdk) === 0 ? true : activeAtHeight(name, sdk, height);
}

/**
 * The height a deploy made now is meant for: the caller's, or the next block's. The explorer
 * is asked only when a rule starts at a height the answer depends on.
 *
 * @returns {Promise<number|undefined>} undefined when it is not known
 */
async function deployHeight(sdk, targetHeight) {
    const given = safeHeight(targetHeight);
    if (given !== null) return given;
    if (startsAt(SYNTAX_RULE, sdk) === null && startsAt(SIZE_RULE, sdk) === null) return undefined;
    const plane = activationPlane(sdk);
    const next = await nextBlockHeight(sdk, plane && plane.coin);
    return next === null ? undefined : next;
}

/**
 * What the pre-flight enforces at a height, with a plain warning for each rule that starts
 * later or whose state cannot be told.
 *
 * @returns {{ allocationMeter: boolean, meteredSize: boolean, notes: string[] }}
 */
function deployRules(sdk, height) {
    const notes = [];
    const read = (name, label) => {
        const on = ruleAt(name, sdk, height);
        const start = startsAt(name, sdk);
        if (on === undefined && start !== null)
            notes.push('the block height of this deploy is unknown, so ' + label + ' was not enforced; the chain enforces it from block ' +
                start + '. Pass { targetHeight } to check against it');
        return on === true;
    };
    return {
        allocationMeter: read(SYNTAX_RULE, 'the memory rule'),
        meteredSize: read(SIZE_RULE, 'the metered size limit'),
        notes,
    };
}

module.exports = { deployHeight, deployRules, ruleAt, SYNTAX_RULE, SIZE_RULE };
