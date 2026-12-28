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
 * Preserve contract-visible function source across the ToNumber rewrite.
 ********************************************************************/
// @ts-nocheck

const { generate, GENERATOR } = require('astring');
const { astArray, astCall, astLiteral, gasCallStatement, gasOp } = require('./ast_builders.js');
const { assertMeteredSize } = require('./size_limit.js');
const { TEXT_CHARS_PER_GAS, FUNCTION_TEXT_FREE_CHARS, FUNCTION_TEXT_MAX_GAS, ERROR_CHARS_PER_GAS } = require('./allocation_costs.js');

function functionKey(node) {
    const fn = (node.type === 'MethodDefinition' || node.type === 'Property') ? node.value : node;
    if (!fn || !Number.isInteger(fn.start) || !Number.isInteger(fn.end)) return null;
    return fn.type + ':' + fn.start + ':' + fn.end;
}

function spanHandler(type, spans) {
    return function (node, state) {
        const key = functionKey(node);
        const start = state.output.length;
        GENERATOR[type].call(state.generator, node, state);
        if (key !== null) spans.set(key, [start, state.output.length]);
    };
}

// classChars is the summed length of every class and method, each nested one counted again.
function generateWithFunctionSpans(ast) {
    const spans = new Map();
    let classChars = 0;
    const generator = Object.assign({}, GENERATOR);
    for (const type of ['FunctionDeclaration', 'FunctionExpression',
        'ArrowFunctionExpression', 'MethodDefinition']) {
        generator[type] = spanHandler(type, spans);
    }
    for (const type of ['ClassDeclaration', 'MethodDefinition']) {
        const write = generator[type];
        generator[type] = function (node, state) {
            const start = state.output.length;
            write.call(state.generator, node, state);
            classChars += state.output.length - start;
        };
    }
    const source = generate(ast, { generator });
    return { source, spans, classChars };
}

// The longest string the engine can hold.
const ENGINE_STRING_CHARS = 2 ** 29 - 24;

// Refuse a text that is too long before the rest of the metering runs: later steps only add to
// it. The depth step joins class texts onto it and its baseline, and ends with the engine's own
// error where they pass the longest string, so a source that could get there runs to that end.
function refuseOversizeEarly(armed, maxChars) {
    if (2 * (armed.source.length + armed.classChars) < ENGINE_STRING_CHARS)
        assertMeteredSize(armed.source.length, maxChars);
}

function sourcePairs(armed, baseline) {
    const pairs = [];
    for (const [key, armedSpan] of armed.spans) {
        const baselineSpan = baseline.spans.get(key);
        if (!baselineSpan) continue;
        const armedText = armed.source.slice(armedSpan[0], armedSpan[1]);
        const baselineText = baseline.source.slice(baselineSpan[0], baselineSpan[1]);
        if (armedText !== baselineText) pairs.push([armedText, baselineText]);
    }
    return pairs;
}

// The statements that hand the harness its table. Under the allocation meter the text is paid
// for ahead of it, and the call is made with nothing to remember too, for a harness that takes
// only the first. maxChars: stop before the pairs are written out, where they could outgrow the
// host's memory. Text left out for its price is not in the output, so it does not count.
function functionSourceSetup(armed, baseline, meterAllocations, maxChars) {
    let pairs = sourcePairs(armed, baseline);
    if (pairs.length === 0 && !meterAllocations) return [];
    const setup = [];
    const chars = pairs.reduce((sum, pair) => sum + pair[0].length + pair[1].length, 0);
    if (meterAllocations && chars > FUNCTION_TEXT_FREE_CHARS) {
        const gas = Math.ceil((chars - FUNCTION_TEXT_FREE_CHARS) / TEXT_CHARS_PER_GAS);
        if (gas > FUNCTION_TEXT_MAX_GAS) pairs = [];
        setup.push(gasCallStatement(gas));
    }
    if (pairs.length > 0) assertMeteredSize(chars, maxChars);
    const data = astArray(pairs.map((pair) => astArray(pair.map(astLiteral))));
    setup.push({
        type: 'ExpressionStatement',
        expression: astCall('__objspreadmeter', [data, astLiteral(2)]),
    });
    return setup;
}

// Whether code outside every function has a try, which could catch its own errors in a loop.
function triesOutsideFunctions(node) {
    if (!node || typeof node !== 'object' || /Function/.test(node.type || '')) return false;
    return node.type === 'TryStatement' || Object.keys(node).some((key) => key !== 'loc' && triesOutsideFunctions(node[key]));
}

/**
 * The statement that tells the harness what a TypeError the engine words costs: the length
 * of the longest function that could throw one and carry on. None for a short contract.
 */
function engineErrorSetup(ast, armed) {
    const whole = ast.body.some(triesOutsideFunctions) ? armed.source.length : 0;
    const longest = [...armed.spans.values()].reduce((most, [start, end]) => Math.max(most, end - start), whole);
    const gas = Math.floor(longest / ERROR_CHARS_PER_GAS);
    return gas > 0 ? [{ type: 'ExpressionStatement', expression: gasOp('e', [astLiteral(gas)]) }] : [];
}

module.exports = { generateWithFunctionSpans, functionSourceSetup, refuseOversizeEarly, engineErrorSetup };
