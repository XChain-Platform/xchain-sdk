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
 ********************************************************************/

'use strict';

const { FINDING_CODES, activeAtHeight, describeActivationHere } = require('../constants.js');

async function checkXbridge(ctx) {
    const version = String(ctx.parsed.version);
    if (version !== '0' && version !== '3') return;

    const targetHeight = await ctx.targetHeight;
    const active = activeAtHeight('CROSS_CHAIN_TRANSFERS_CLOSED', ctx.sdk, targetHeight);
    if (active === undefined) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'new cross-chain transfer closure needs the indexer target height; '
            + describeActivationHere('CROSS_CHAIN_TRANSFERS_CLOSED', ctx.sdk));
        return;
    }
    if (!active) return;

    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `XBRIDGE v${version} starts a new cross-chain transfer after this chain closed new cross-chain transfers; `
        + 'the indexer rejects this action as invalid: XBRIDGE (new cross-chain transfers closed).',
        { version, targetHeight });
}

module.exports = { checkXbridge };
