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
 * XChain VM: the price of a contract source
 *
 * What a run pays for its source to be linted and metered. The count comes from the text
 * alone, so it is the same on every host, and it is quick to make: under half a millisecond
 * for a contract in use, where the work it prices takes 20 to 90.
 ********************************************************************/
// @ts-nocheck

const acorn = require('acorn');
const { CONTRACT_ECMA_VERSION } = require('./reserved_identifiers.js');
const { SOURCE_TOKENS_PER_GAS, SOURCE_TOKENS_ORDINARY, SOURCE_TOKEN_GAS } = require('./allocation_costs.js');

// Reads tokens without recursion, so no source can overflow a host's stack here: the check of
// a regular expression's pattern is the one step that recurses, and a count does not need it.
const TokenReader = acorn.Parser.extend((Parser) => class extends Parser {
    validateRegExpFlags() {}
    validateRegExpPattern() {}
});

/**
 * The tokens of a source that hold text: between the marks of an empty template the reader
 * reports one that holds none. Text the reader cannot read counts a token for each character left,
 * the most it could hold.
 * @param {string} source
 * @returns {number}
 */
function sourceTokens(source) {
    const reader = TokenReader.tokenizer(source, { ecmaVersion: CONTRACT_ECMA_VERSION, sourceType: 'script' });
    let count = 0, end = 0;
    try {
        for (let token = reader.getToken(); token.type !== acorn.tokTypes.eof; token = reader.getToken()) {
            if (token.end > token.start) count++;
            end = token.end;
        }
    } catch (e) { return count + source.length - end; }
    return count;
}

/**
 * Computation steps a run pays for its source.
 * @param {string} source
 * @returns {number} a positive integer
 */
function sourceGas(source) {
    const tokens = sourceTokens(source);
    return Math.max(1, Math.ceil(tokens / SOURCE_TOKENS_PER_GAS)) + SOURCE_TOKEN_GAS * Math.max(0, tokens - SOURCE_TOKENS_ORDINARY);
}

module.exports = { sourceTokens, sourceGas };
