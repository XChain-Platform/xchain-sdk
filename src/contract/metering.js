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
 * XChain VM: AST-Based Gas Metering
 *
 * Transforms contract source code by injecting __gas(1) calls at
 * control flow points. This enables deterministic gas metering
 * without modifying V8 internals.
 *
 * Uses acorn to parse, modifies the AST in place, then regenerates
 * source via astring. This avoids fragile string offset splicing.
 ********************************************************************/
// @ts-nocheck

const acorn = require('acorn');
const { generate } = require('astring');
const { CONTRACT_ECMA_VERSION, RESERVED_IDENTIFIERS, findReservedIdentifier, hasGasIdentifier } = require('./metering/reserved_identifiers.js');
const { insertGasAfterDirectives, directivePrologueLength, armedDepthPair } = require('./metering/ast_builders.js');
const { transformAllocators } = require('./metering/allocator_transform.js');
const { assertAllocationSyntax } = require('./metering/allocation_syntax.js');
const {
    injectBlockGas, injectBinaryDepthGas, injectCallGas, injectDepthGuards
} = require('./metering/visitor_instrumentation.js');
const { chooseNames } = require('./metering/native_stack_catch.js');
const { frameWeight } = require('./metering/frame_weight.js');
const { generateWithFunctionSpans, functionSourceSetup, refuseOversizeEarly, engineErrorSetup } = require('./metering/function_source.js');
const { countNativeWalks, addDefaultConstructors, withDepthText } = require('./metering/native_depth_syntax.js');
const { chargeBlockWork, copyCharges } = require('./metering/block_work.js');
const { findCodeParams, guardCodeParams } = require('./metering/native_depth_params.js');

/**
 * Transform contract source code by injecting gas metering calls.
 * @param {string} source - Original contract source code
 * @param {object} [opts]
 * @param {boolean} [opts.specEvalOrder] - L-3 consensus gate. When true, obj[k] += rhs
 *   is rewritten to the spec-correct order (read obj[k] before evaluating rhs) via
 *   __setconcatL; when false/omitted the historical __setconcat form is preserved
 *   byte-for-byte. index.js resolves this from the block time so pre-gate blocks
 *   replay identically. Consensus-visible: a divergent value forks the fleet.
 * @param {boolean} [opts.meterCallSpread] - consensus gate. When true, call/new/method
 *   argument spread (f(...x), new C(...x), arr.push(...x)) is rebuilt through the
 *   size-charged __arrspread helper so the O(n) element copy is metered; when
 *   false/omitted the call is emitted verbatim (legacy flat __gas(1)). index.js
 *   resolves this from the block time so pre-gate blocks replay identically.
 * @param {boolean} [opts.meterRestPattern] - consensus gate. When true, the SOURCE of a
 *   destructuring rest with an addressable source (`var [x, ...c] = a`,
 *   `var {k, ...c} = o`, and the assignment-expression forms) is wrapped in
 *   __arrspread / __objspreadmeter so the O(n) copy is metered; when false/omitted the
 *   destructure is emitted verbatim (legacy flat __gas(1)). index.js resolves this from
 *   the block time so pre-gate blocks replay identically.
 * @param {boolean} [opts.meterToNumber] - consensus gate. When true, native
 *   string-to-number scans are routed through the size-charged operand helper;
 *   when false/omitted the transformed source is byte-identical to the legacy form.
 * @param {boolean} [opts.nativeStackTerminal] - native stack activation. When true,
 *   every catch and finally hands its in-flight value to the meter (a native stack
 *   overflow becomes the un-swallowable depth fault), every function guard charges
 *   its frame weight, the top-level script charges its own, and call/new argument
 *   spread holds its pushed count for the call; when false/omitted the output is
 *   byte-identical to the legacy transform. index.js resolves this from the block
 *   height so pre-activation blocks replay identically.
 * @param {boolean} [opts.meterAllocations] - consensus gate. When true, static
 *   charges cover literal, instance, regexp and closure allocation sites, and the
 *   charge of a block covers the work of the code under it.
 * @param {boolean} [opts.nativeDepth] - native depth activation. When true, instanceof,
 *   calls through a run-time key and default derived constructors, which recurse in the
 *   engine with no function body to guard, are counted by the harness. A parameter list
 *   that runs code runs inside its function's guard, once a call, and the function's
 *   weight counts it in. It builds on nativeStackTerminal and starts at the
 *   height of meterAllocations; when false/omitted the output is unchanged.
 * @param {number} [opts.maxChars] - consensus gate. When set, throw MeteredSizeError as soon
 *   as the output is known to be longer than this.
 * @returns {string} Transformed source with __gas(1) calls injected
 */
function meterCode(source, opts) {
    const specEvalOrder = !!(opts && opts.specEvalOrder);
    const meterCallSpread = !!(opts && opts.meterCallSpread);
    const meterRestPattern = !!(opts && opts.meterRestPattern);
    const meterToNumber = !!(opts && opts.meterToNumber);
    const nativeStackTerminal = !!(opts && opts.nativeStackTerminal);
    const meterAllocations = !!(opts && opts.meterAllocations);
    const flags = { specEvalOrder, meterCallSpread, meterRestPattern,
        meterToNumber, nativeStackTerminal, meterAllocations, nativeDepth: !!(opts && opts.nativeDepth) };
    const ast = buildMeteredAst(source, flags);
    if (meterAllocations) chargeBlockWork(ast);
    if (!meterToNumber) return generate(ast);

    const armed = generateWithFunctionSpans(ast);
    refuseOversizeEarly(armed, opts.maxChars);
    const without = (off) => {
        const plain = buildMeteredAst(source, Object.assign({}, flags, off));
        return meterAllocations ? copyCharges(ast, plain) : plain;
    };
    const baseline = generateWithFunctionSpans(without({ meterToNumber: false, nativeDepth: false }));
    if (flags.nativeDepth) withDepthText(armed, baseline, ast, without({ nativeDepth: false }));
    const setup = functionSourceSetup(armed, baseline, meterAllocations, opts.maxChars);
    if (meterAllocations) setup.push(...engineErrorSetup(ast, armed));
    ast.body.splice(directivePrologueLength(ast.body), 0, ...setup);
    return generate(ast);
}

function buildMeteredAst(source, opts) {
    const ast = acorn.parse(source, {
        ecmaVersion: CONTRACT_ECMA_VERSION,
        sourceType: 'script',
        locations: true
    });
    // Under the allocation meter only the forms its closed table names are metered;
    // anything else is refused here, before any rewrite sees it.
    if (opts.meterAllocations) assertAllocationSyntax(ast);
    const codeParams = opts.nativeDepth ? findCodeParams(ast) : null;
    if (opts.nativeDepth) countNativeWalks(ast);

    // Phase 0: rewrite syntax-level allocators (string +/+=, template literals,
    // array/object spread, and gated call/new argument spread) into metered helper
    // calls, on the pristine AST before any __gas() insertion. The helper calls are
    // exempted from Phase 3 below.
    // Fresh local names for the armed try rewrite, chosen before any helper is
    // injected so they are tested against the contract's own identifiers only.
    // The allocation meter prices a caught error through the same rewrite.
    const names = opts.nativeStackTerminal || opts.meterAllocations ? chooseNames(ast) : null;
    const armedNames = opts.nativeStackTerminal ? names : null;
    transformAllocators(ast, opts.specEvalOrder, opts.meterCallSpread, opts.meterRestPattern,
        opts.meterToNumber, opts.nativeStackTerminal, opts.meterAllocations);

    // Track nodes we've already processed to avoid double-injection
    const processed = new WeakSet();

    // Charge gas at the top-level script entry point. The metered source runs
    // as a function body (new __Fn(..., meteredCode)), so top-level statements
    // (variable declarations, object-literal initializers, plain assignments)
    // would otherwise execute uncharged unless they happen to contain a call.
    // Inject after any directive prologue, exactly as function bodies are handled.
    insertGasAfterDirectives(ast.body);

    injectBlockGas(ast, processed, names);
    injectBinaryDepthGas(ast, processed);
    injectCallGas(ast, processed);
    injectDepthGuards(ast, armedNames, opts.nativeDepth);
    if (opts.nativeDepth) {
        guardCodeParams(codeParams);
        addDefaultConstructors(ast, names);
    }
    if (opts.nativeStackTerminal) chargeTopLevelFrame(ast, armedNames.token, opts.nativeDepth);
    return ast;
}

// The top-level script runs as one function frame that is live while it calls
// into contract functions, so under the native stack activation it charges its
// own weight like any guarded function. A throw ends the execution and a
// top-level return leaves the units held, both of which are deterministic.
function chargeTopLevelFrame(ast, token, whole) {
    const pair = armedDepthPair(frameWeight(ast, whole), token);
    ast.body.splice(1 + directivePrologueLength(ast.body), 0, pair.enter);
    ast.body.push(pair.exit);
}

module.exports = { meterCode, hasGasIdentifier, findReservedIdentifier, RESERVED_IDENTIFIERS, CONTRACT_ECMA_VERSION };
