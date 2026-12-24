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
 * XChain VM: metering syntax the native depth rule rewrites
 *
 * Three forms recurse in the engine with no function body the depth guard can
 * wrap, so under that rule each is handed to a harness step that counts it
 * (__arrspread modes 3 to 7, native_depth/syntax_steps.js in the harness):
 *   - x instanceof C walks C's chain of bound functions;
 *   - o[k](...) can name the engine's own hasInstance, which starts that walk and
 *     cannot be wrapped where it lives;
 *   - a derived class with no constructor gets the engine's, which calls the next
 *     one and pushes every argument again.
 * A derived class without a constructor is given
 *     constructor() { __gas(1); super(...__arrspread(arguments, 3)); }
 * after every other pass, so only its frame, its gas and its argument list are
 * new. The list steps through no iterator a contract can replace, as the engine's
 * constructor does not either.
 *
 * Functions and classes these rewrites change keep the text a contract reads from
 * them (withDepthText, function_source.js).
 ********************************************************************/
// @ts-nocheck

const walk = require('acorn-walk');
const { generate, GENERATOR } = require('astring');
const { gasCallStatement, wrapDepthGuard, astIdent, astLiteral, astCall } = require('./ast_builders.js');
const { frameWeight } = require('./frame_weight.js');

// Modes of the harness step.
const FORWARD_ARGUMENTS = 3, INSTANCE_OF = 4, HOLDER = 5, HELD_KEY = 6, KEY = 7;

const step = (value, mode, rest) => astCall('__arrspread', [value, astLiteral(mode)].concat(rest === undefined ? [] : [rest]));

// A key only known at run time: a literal, or text the source builds, is never a symbol.
const TEXT_KEYS = new Set(['Literal', 'TemplateLiteral', 'BinaryExpression', 'UpdateExpression', 'UnaryExpression']);
const readsUnknownKey = (node) => node.type === 'MemberExpression' && node.computed && !TEXT_KEYS.has(node.property.type);

function chainLinks(ast) {
    const links = new WeakSet();
    walk.simple(ast, { ChainExpression(chain) {
        for (let node = chain.expression; node; node = node.type === 'CallExpression' ? node.callee : node.object) links.add(node);
    } });
    return links;
}

// The harness hands back the holder and then the key. Inside an optional chain, or for a
// template tag, the holder has to stay where it is, so only the key goes.
function countCallee(member, keyOnly) {
    if (!readsUnknownKey(member)) return;
    if (keyOnly) { member.property = step(member.property, KEY); return; }
    member.object = step(member.object, HOLDER, member.property);
    member.property = step(astLiteral(0), HELD_KEY);
}

/**
 * Route instanceof and calls through a run-time key to the harness. Runs on the
 * contract AST before any other rewrite. Mutates the AST in place.
 */
function countNativeWalks(ast) {
    const links = chainLinks(ast);
    walk.simple(ast, {
        CallExpression(node) { countCallee(node.callee, links.has(node.callee)); },
        TaggedTemplateExpression(node) { countCallee(node.tag, true); },
        BinaryExpression(node) {
            if (node.operator !== 'instanceof') return;
            const call = step(node.left, INSTANCE_OF, node.right);
            delete node.left; delete node.right; delete node.operator;
            Object.assign(node, call);
        },
    });
}

function forwardingConstructor(names) {
    const forward = { type: 'ExpressionStatement', expression: { type: 'CallExpression', callee: { type: 'Super' }, optional: false,
        arguments: [{ type: 'SpreadElement', argument: step(astIdent('arguments'), FORWARD_ARGUMENTS) }] } };
    const value = { type: 'FunctionExpression', id: null, params: [], generator: false, async: false, expression: false,
        body: { type: 'BlockStatement', body: [gasCallStatement(), forward] } };
    wrapDepthGuard(value, { weight: frameWeight(value), caught: names.caught, token: names.token });
    return { type: 'MethodDefinition', kind: 'constructor', static: false, computed: false, key: astIdent('constructor'), value };
}

/** Give every derived class without a constructor one that is charged and counted. */
function addDefaultConstructors(ast, names) {
    const add = function (node) {
        if (!node.superClass || node.body.body.some((member) => member.kind === 'constructor')) return;
        node.body.body.unshift(forwardingConstructor(names));
    };
    walk.simple(ast, { ClassDeclaration: add, ClassExpression: add });
}

// Where the text a contract reads starts: a static method's leaves out the keyword.
function textStart(node, state) { return state.output.length + (node.type === 'MethodDefinition' && node.static ? 'static '.length : 0); }

const isMethod = (node) => node.type !== 'Property' || node.method || node.kind !== 'init';

// Source of the AST with the span of every function and class a contract can read as text.
function spansOf(ast) {
    const spans = new Map();
    const generator = Object.assign({}, GENERATOR);
    for (const type of ['ClassDeclaration', 'ClassExpression', 'FunctionDeclaration', 'FunctionExpression',
        'ArrowFunctionExpression', 'MethodDefinition', 'Property'])
        generator[type] = function (node, state) {
            const start = textStart(node, state);
            GENERATOR[type].call(state.generator, node, state);
            if (Number.isInteger(node.start) && isMethod(node)) spans.set(node.type + ':' + node.start + ':' + node.end, [start, state.output.length]);
        };
    return { source: generate(ast, { generator }), spans };
}

/**
 * Add to the function texts function_source.js pairs up the ones only the native
 * depth rewrites changed. counted and plain are the AST with and without them.
 */
function withDepthText(armed, baseline, counted, plain) {
    const from = spansOf(counted), to = spansOf(plain);
    const known = new Set([...armed.spans.keys()].filter((key) => baseline.spans.has(key))
        .map((key) => armed.source.slice(...armed.spans.get(key))));
    const add = function (side, text, key) {
        side.spans.set('depth:' + key, [side.source.length, side.source.length + text.length]);
        side.source += text;
    };
    for (const [key, span] of from.spans) {
        const text = from.source.slice(...span), before = to.source.slice(...to.spans.get(key));
        if (text === before || known.has(text)) continue;
        add(armed, text, key);
        add(baseline, before, key);
    }
}

module.exports = { countNativeWalks, addDefaultConstructors, withDepthText };
