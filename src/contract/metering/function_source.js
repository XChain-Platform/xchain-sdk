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
const { astArray, astCall, astLiteral } = require('./ast_builders.js');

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

function generateWithFunctionSpans(ast) {
    const spans = new Map();
    const generator = Object.assign({}, GENERATOR);
    for (const type of ['FunctionDeclaration', 'FunctionExpression',
        'ArrowFunctionExpression', 'MethodDefinition']) {
        generator[type] = spanHandler(type, spans);
    }
    return { source: generate(ast, { generator }), spans };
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

// always: make the call with nothing to remember too, for a harness that takes only the first.
function functionSourceSetup(armed, baseline, always) {
    const pairs = sourcePairs(armed, baseline);
    if (pairs.length === 0 && !always) return null;
    const data = astArray(pairs.map((pair) => astArray(pair.map(astLiteral))));
    return {
        type: 'ExpressionStatement',
        expression: astCall('__objspreadmeter', [data, astLiteral(2)]),
    };
}

module.exports = { generateWithFunctionSpans, functionSourceSetup };
