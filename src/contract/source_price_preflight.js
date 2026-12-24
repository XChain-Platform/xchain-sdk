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
 * Author-facing pre-flight for the price of a contract's source.
 ********************************************************************/
'use strict';

const { sourceGas, sourceTokens } = require('./metering/source_price.js');
const { SOURCE_TOKENS_ORDINARY } = require('./metering/allocation_costs.js');

/**
 * A warning for a source with so many tokens that every run of it pays the steep price.
 * @param {string} code
 * @returns {?{rule: string, message: string, line: null, severity: 'warning'}}
 */
function sourcePriceFinding(code) {
    if (typeof code !== 'string') return null;
    const tokens = sourceTokens(code);
    if (tokens <= SOURCE_TOKENS_ORDINARY) return null;
    return {
        rule: 'source-price',
        message: 'every run of this contract pays ' + sourceGas(code) + ' gas for its source: it has ' + tokens +
            ' tokens, and each one past ' + SOURCE_TOKENS_ORDINARY + ' costs far more than those before it',
        line: null,
        severity: 'warning',
    };
}

module.exports = { sourcePriceFinding };
