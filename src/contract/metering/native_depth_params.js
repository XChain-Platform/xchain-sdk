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
 * XChain VM: parameter lists that run code, under the native depth rule
 *
 * A default value or a pattern in a parameter list runs before the body, so
 * outside the depth guard the body carries: function f(n, a = f(n - 1)) {}
 * recursed uncounted. Under the rule such a function keeps its own frame,
 * and its parameters and body move together into an arrow it calls at once:
 *
 *   function f(a, b = g()) { B }
 *     ->  function f(P0, P1 = void 0) {
 *             const D = __depth_enter(w);
 *             try { return ((a, b = g()) => { B })(P0, P1); } catch ... finally ...
 *         }
 *
 * An arrow has the this, arguments, super and new.target of the function around
 * it, and its own parameter scope, so the moved code reads what it read before.
 * The placeholder default keeps f.length, and one more placeholder with a default
 * after a list that has none keeps the arguments object unlinked from it (a setter
 * takes exactly one parameter, so its one placeholder stands alone). The arrow is
 * paid as a closure and the weight covers both frames, the temporaries of the list
 * among them (frame_weight.js). A list of plain names, or of names with literal
 * defaults, runs nothing and stays as it is.
 *
 * Contract code called from the list or the body can read the arrow through .caller.
 * The guard counts one run of it, so the arrow runs once: ahead of the moved list it
 * takes one parameter more, ({[(O ? O = 0 : __depth_enter(TOO_DEEP), 'length')]: Q}, ...),
 * whose key is worked out before any contract code runs. O is a flag the guarded block
 * sets for each call, and a second run ends in the depth fault.
 ********************************************************************/
// @ts-nocheck

const walk = require('acorn-walk');
const { astCall, astIdent, astLiteral, astVoid0, gasCallStatement } = require('./ast_builders.js');
const { CLOSURE_GAS } = require('./allocation_costs.js');
const { frameWeight } = require('./frame_weight.js');

// More levels than any budget holds.
const TOO_DEEP = 1000000000;

const runsNothing = (param) => param.type === 'Identifier' ||
    (param.type === 'AssignmentPattern' && param.left.type === 'Identifier' && param.right.type === 'Literal');

// A name no identifier of the contract starts with.
function placeholderBase(ast) {
    const used = [];
    walk.full(ast, function (node) { if (node.type === 'Identifier') used.push(node.name); });
    let base = '__gasp';
    while (used.some((name) => name.startsWith(base))) base += '_';
    return base;
}

const isFunction = (node) => node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression';

/** The functions whose parameter lists run code, read from the contract's own AST. */
function findCodeParams(ast) {
    const found = [], setters = new Set();
    walk.full(ast, function (node) {
        if (node.kind === 'set') setters.add(node.value);
        if (isFunction(node) && !node.params.every(runsNothing)) found.push(node);
    });
    return { functions: found, setters, base: found.length > 0 ? placeholderBase(ast) : '' };
}

function placeholders(params, base, setter) {
    const withDefault = (name) => ({ type: 'AssignmentPattern', left: astIdent(name), right: astVoid0() });
    if (setter) return { names: [base], list: [params[0].type === 'AssignmentPattern' ? withDefault(base) : astIdent(base)] };
    const first = params.findIndex((param) => param.type === 'AssignmentPattern');
    const names = params.map((param, i) => base + i);
    const list = names.map((name, i) => (i === first ? withDefault(name) : astIdent(name)));
    return { names, list: first < 0 ? list.concat([withDefault(base + names.length)]) : list };
}

// The flag's declaration, and the parameter that clears it or faults. The key read is an
// own property of the empty string passed for it, so no contract getter sees the read.
function runOnce(base) {
    const flag = base + 'o';
    const key = { type: 'SequenceExpression', expressions: [{ type: 'ConditionalExpression', test: astIdent(flag),
        consequent: { type: 'AssignmentExpression', operator: '=', left: astIdent(flag), right: astLiteral(0) },
        alternate: astCall('__depth_enter', [astLiteral(TOO_DEEP)]) }, astLiteral('length')] };
    return {
        declare: { type: 'VariableDeclaration', kind: 'let', declarations: [{ type: 'VariableDeclarator', id: astIdent(flag), init: astLiteral(1) }] },
        param: { type: 'ObjectPattern', properties: [{ type: 'Property', kind: 'init', method: false, shorthand: false, computed: true,
            key, value: astIdent(base + 'q') }] },
    };
}

// The guard is [directives, const D = __depth_enter(w), try]. The directives stay in front:
// beside such parameters none of them can be the strict one, the only one with an effect.
function moveParams(fn, base, setter) {
    const [enter, guarded] = fn.body.body.slice(-2), once = runOnce(base);
    const inner = { type: 'ArrowFunctionExpression', id: null, params: [once.param].concat(fn.params), async: false, generator: false, expression: false,
        meteringSynthetic: true, body: { type: 'BlockStatement', body: guarded.block.body } };
    const { names, list } = placeholders(fn.params, base, setter);
    fn.params = list;
    guarded.block.body = [gasCallStatement(CLOSURE_GAS), once.declare, { type: 'ReturnStatement', argument: { type: 'CallExpression', callee: inner,
        arguments: [astLiteral('')].concat(names.map(astIdent)), optional: false } }];
    const weight = enter.declarations[0].init.arguments[0];
    weight.value += frameWeight({ type: 'FunctionExpression', params: list, body: guarded.block });
}

/** Move each found parameter list inside its function's guard. Runs after the guards. */
function guardCodeParams(found) {
    for (const fn of found.functions) moveParams(fn, found.base, found.setters.has(fn));
}

module.exports = { findCodeParams, guardCodeParams };
