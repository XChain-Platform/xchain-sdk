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
 * The height the next block of the SDK's chain will have
 ********************************************************************/
'use strict';

const TIP_MAPS = ['chain_tip', 'decoder_tip', 'last_block'];

function safeHeight(value) {
    if (value === undefined || value === null || value === '') return null;
    const height = Number(value);
    return Number.isSafeInteger(height) && height >= 0 ? height : null;
}

// The highest tip the explorer reports for the coin, plus one, or null when it reports none.
async function nextBlockHeight(sdk, coin, opts) {
    const explorer = sdk && sdk.explorer;
    if (!explorer || typeof explorer.getStatus !== 'function' || !coin) return null;
    try {
        const status = await explorer.getStatus(opts);
        const tips = TIP_MAPS.map((key) => safeHeight(status && status[key] && status[key][coin])).filter((h) => h !== null);
        return tips.length ? Math.max(...tips) + 1 : null;
    } catch (e) {
        return null;
    }
}

module.exports = { nextBlockHeight, safeHeight };
