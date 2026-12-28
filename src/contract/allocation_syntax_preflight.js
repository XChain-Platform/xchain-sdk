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
 * The deploy refusal of the VM allocation meter's closed syntax table
 *
 * Where the allocation meter is armed, the VM's validateSyntax refuses any
 * contract that uses a form outside its closed syntax table. This is the same
 * check on the same parse, read from the vendored table, so the pre-flight and
 * the chain cannot disagree on which source is refused or on the refusal text.
 *
 ********************************************************************/

'use strict';

const acorn = require('acorn');
const { findUnsupported, ALLOCATION_SYNTAX_REFUSAL } = require('./metering/allocation_syntax.js');
const { CONTRACT_ECMA_VERSION } = require('./metering/reserved_identifiers.js');

// The lint rule name the finding carries in validateContract() results.
const ALLOCATION_SYNTAX_RULE = 'allocation-syntax';

/**
 * The allocation meter's syntax refusal for a contract source, or null when the
 * source uses only forms the table names. A source acorn cannot parse is left to
 * the lint, as the VM leaves it to its own parse.
 *
 * @param {string} code  raw contract source
 * @returns {null|{rule:string, message:string, line:null, severity:'error', form:string}}
 */
function allocationSyntaxFinding(code) {
    let ast;
    try { ast = acorn.parse(String(code), { ecmaVersion: CONTRACT_ECMA_VERSION, sourceType: 'script' }); }
    catch (e) { return null; }
    const form = findUnsupported(ast);
    if (form === null) return null;
    return {
        rule: ALLOCATION_SYNTAX_RULE,
        message: ALLOCATION_SYNTAX_REFUSAL,
        line: null,
        severity: 'error',
        form: form.key ? form.type + ' in ' + form.key : String(form.type),
    };
}

/**
 * The same refusal as a warning, for a check that names no chain or does not enforce it.
 * @param {string} code
 * @returns {null|{rule:string, message:string, line:null, severity:'warning', form:string}}
 */
function allocationSyntaxWarning(code) {
    const finding = allocationSyntaxFinding(code);
    return finding && { ...finding, severity: 'warning',
        message: finding.message + ' (' + finding.form + '): a chain where the VM_ALLOCATION_METER rule is active refuses this contract' };
}

module.exports = { allocationSyntaxFinding, allocationSyntaxWarning, ALLOCATION_SYNTAX_RULE, ALLOCATION_SYNTAX_REFUSAL };
