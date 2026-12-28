/*********************************************************************
 *
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC – https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of XChain Platform. Licensed under the GNU Affero
 * General Public License v3.0 or later; see LICENSE.md.
 *
 **********************************************************************
 * Run-time allocation charges for writes, spreads and fn.arguments
 *
 * Some allocations are sized only by values known at run time: a write whose
 * key is an index past an array's length grows its element store by the gap, a
 * length store grows it to the new length, a spread or array rest copies its
 * whole source, a computed literal key can open an element gap, and a read of
 * fn.arguments materializes a fresh arguments object, whatever expression names
 * the key. Under the allocation
 * meter these sites hand the values to __gas with a string operation code
 * first (the armed harness dispatches it), so the charge lands before the
 * allocation. __gas is the one helper a contract can never shadow, which is
 * why the codes ride on it.
 *
 * Every member write whose key is not statically a plain name, in any
 * operator and any target position (assignment, update, destructuring leaf,
 * for-in and for-of head), becomes __gas('t'|'T', receiver, key)[__gas('tk')].
 * The receiver and key are each evaluated once, in their own order; the harness
 * returns the receiver itself, or a sink whose accessor performs the read and
 * the store for an array length or an object key, so the final key and value
 * are known when the charge is taken. 'T' marks strict code, whose failed
 * stores throw.
 ********************************************************************/
// @ts-nocheck

const walk = require('acorn-walk');
const { astIdent, astLiteral, gasOp } = require('./ast_builders.js');

// Text a number prints as. A store under it in a typed array converts its value, in range
// or not.
const isNumberText = (key) => key === '-0' || String(Number(key)) === key;

// A computed key that can name an array index or length: anything except a string
// literal that is neither.
function mayGrow(member) {
    if (!member.computed) return false;
    const p = member.property;
    if (p.type !== 'Literal') return true;
    if (typeof p.value !== 'string') return true;
    return p.value === 'length' || p.value === 'prototype' || isNumberText(p.value);
}

function isPlainMember(node) {
    return node && node.type === 'MemberExpression' && !node.optional && node.object.type !== 'Super';
}

// A named key whose value the harness has to see: a length, the prototype new objects take,
// or a name that is a number's text.
function isSizedName(member) {
    return !member.computed && member.property.type === 'Identifier' &&
        (member.property.name === 'length' || member.property.name === 'prototype' || isNumberText(member.property.name));
}

function isArgumentsKey(member) {
    return (member.computed
        ? member.property.type === 'Literal' && member.property.value === 'arguments'
        : member.property.type === 'Identifier' && member.property.name === 'arguments');
}

function addTarget(node, out) {
    if (!node || typeof node !== 'object') return;
    out.add(node);
    if (node.type === 'ArrayPattern') node.elements.forEach(function(e) { addTarget(e, out); });
    else if (node.type === 'ObjectPattern') node.properties.forEach(function(p) { addTarget(p.type === 'RestElement' ? p : p.value, out); });
    else if (node.type === 'AssignmentPattern') addTarget(node.left, out);
    else if (node.type === 'RestElement') addTarget(node.argument, out);
}

// A key read whose holder the harness cannot be handed: the key itself is, and it
// pays if it is 'arguments'.
function readKey(node) {
    const key = node.type === 'Property' ? 'key' : 'property';
    if (node.computed ? node[key].type === 'Literal' && node[key].value !== 'arguments'
        : (node[key].name || node[key].value) !== 'arguments') return;
    node[key] = gasOp('k', [node.computed ? node[key] : { type: 'Literal', value: 'arguments' }]);
    node.computed = true;
    node.shorthand = false;
}

// The harness spread helper builds an object literal of plain properties and
// spreads; with a method or accessor beside the spread the engine builds it.
function builtByHelper(object) {
    return object.properties.every(function(p) {
        return p.type === 'SpreadElement' || (p.type === 'Property' && p.kind === 'init' && !p.method);
    });
}

// Members that are written, deleted, called or tagged keep their own form; the links
// of an optional chain are held apart, in out.chained.
function collectTargets(node, out) {
    if (!node || typeof node !== 'object') return out;
    if (node.type === 'AssignmentExpression' || node.type === 'ForInStatement' || node.type === 'ForOfStatement')
        addTarget(node.left, out);
    if (node.type === 'UpdateExpression' || (node.type === 'UnaryExpression' && node.operator === 'delete'))
        out.add(node.argument);
    if (node.type === 'CallExpression' || node.type === 'NewExpression') out.add(node.callee);
    if (node.type === 'TaggedTemplateExpression') out.add(node.tag);
    if (node.type === 'ChainExpression') markChain(node.expression, out.chained);
    for (const key of Object.keys(node)) {
        const child = node[key];
        if (Array.isArray(child)) child.forEach(function(c) { collectTargets(c, out); });
        else if (child && typeof child === 'object' && key !== 'loc') collectTargets(child, out);
    }
    return out;
}

function markChain(node, out) {
    if (!node || typeof node !== 'object') return;
    out.add(node);
    if (node.type === 'MemberExpression') markChain(node.object, out);
    else if (node.type === 'CallExpression') markChain(node.callee, out);
}

// A write target whose growth depends on its key or on the value written: the
// receiver and key go to the harness ('t' sloppy, 'T' strict), which hands back
// either the receiver itself or a sink whose setter charges for the final key and
// value before it stores them. 'tk' then names the property to use.
function sinkTarget(member, strict) {
    const key = member.computed ? member.property : astLiteral(member.property.name);
    member.object = gasOp(strict ? 'T' : 't', [member.object, key]);
    member.property = gasOp('tk', []);
    member.computed = true;
}

function needsSink(member) {
    if (!isPlainMember(member)) return false;
    return member.computed ? mayGrow(member) : isSizedName(member);
}

function rewriteLeaf(node, strict) {
    if (!node) return;
    if (node.type === 'MemberExpression') { if (needsSink(node)) sinkTarget(node, strict); }
    else if (node.type === 'ArrayPattern') node.elements.forEach(function(e) { rewriteLeaf(e, strict); });
    else if (node.type === 'ObjectPattern')
        node.properties.forEach(function(p) { rewriteLeaf(p.type === 'RestElement' ? p.argument : p.value, strict); });
    else if (node.type === 'AssignmentPattern') rewriteLeaf(node.left, strict);
    else if (node.type === 'RestElement') rewriteLeaf(node.argument, strict);
}

function hasTopRest(pattern) {
    return pattern && pattern.type === 'ArrayPattern' &&
        pattern.elements.some(function(e) { return e && e.type === 'RestElement'; });
}

// An object rest copies its source's remaining keys, element gaps included.
function hasObjectRest(pattern) {
    return pattern && pattern.type === 'ObjectPattern' &&
        pattern.properties.some(function(p) { return p.type === 'RestElement'; });
}

// With another property beside the rest, a getter, a computed key or a default runs
// between the source and the copy, and can fill the source.
function hasLateRest(pattern) { return hasObjectRest(pattern) && pattern.properties.length > 1; }

// Prices the source, given or kept by the harness, immediately before the rest copies it: a
// computed key of the pattern, evaluated after every other property. The harness returns a
// fresh symbol, so reading it finds nothing and the empty pattern takes its default.
function priceBeforeRest(pattern, op, source) {
    pattern.properties.splice(pattern.properties.length - 1, 0, {
        type: 'Property', kind: 'init', method: false, shorthand: false, computed: true,
        key: gasOp(op, source),
        value: { type: 'AssignmentPattern', left: { type: 'ObjectPattern', properties: [] }, right: astLiteral(0) },
    });
}

// var {a = D, ...r} = x   ->   var S = x, {a = D, [__gas('z', S)]: {} = 0, ...r} = S
function splitLateRests(declaration, names) {
    declaration.declarations = declaration.declarations.reduce(function(out, d) {
        if (d.init && hasLateRest(d.id)) {
            const name = names.next();
            out.push({ type: 'VariableDeclarator', id: astIdent(name), init: d.init });
            priceBeforeRest(d.id, 'z', [astIdent(name)]);
            d.init = astIdent(name);
        }
        out.push(d);
        return out;
    }, []);
}

// ({a = D, ...r} = x)   ->   {a = D, [__gas('Z')]: {} = 0, ...r} = __gas('w', x)
// An expression has no scope of its own to name the source in, so the harness keeps it. A
// function around the pattern would be one the contract did not write, and D could read it
// through .caller.
function keepLateRest(node) {
    priceBeforeRest(node.left, 'Z', []);
    node.right = gasOp('w', [node.right]);
}

// Names no identifier of the contract starts with, one for each rewritten rest.
function sourceNames(ast) {
    const used = [];
    walk.full(ast, function(node) { if (node.type === 'Identifier') used.push(node.name); });
    let base = '__gasr', count = 0;
    while (used.some(function(name) { return name.startsWith(base); })) base += '_';
    return { next: function() { return base + count++; } };
}

function rewriteAssignment(node, strict, parent, opts) {
    const left = node.left;
    if (left.type === 'ObjectPattern' || left.type === 'ArrayPattern') {
        rewriteLeaf(left, strict);
        // The assignment value is the source itself unless the statement drops it.
        if (hasTopRest(left)) node.right = gasOp(parent && parent.type === 'ExpressionStatement' ? 's' : 'r', [node.right]);
        else if (hasLateRest(left)) keepLateRest(node);
        else if (hasObjectRest(left)) node.right = gasOp('o', [node.right]);
        return null;
    }
    if (!isPlainMember(left)) return null;
    // A += store runs inside the harness string-concat helper, and under the ToNumber
    // meter every compound store does; those helpers store loosely whatever the code
    // around them, so their sinks do too.
    const loose = node.operator !== '=' && (node.operator === '+=' || opts.looseCompound);
    if (needsSink(left)) sinkTarget(left, strict && !loose);
    return null;
}

// A link of a prototype chain written in the source: the class a class extends, and the
// __proto__ of an object literal.
function chargeLink(node, parent) {
    if (node.superClass) node.superClass = gasOp('x', [node.superClass]);
    if (node.type === 'Property' && parent && parent.type === 'ObjectExpression' && !node.computed && !node.shorthand &&
        !node.method && node.kind === 'init' && node.value.type !== 'Literal' && (node.key.name || node.key.value) === '__proto__')
        node.value = gasOp('l', [node.value]);
}

function rewriteNode(node, parent, targets, strict, opts) {
    chargeLink(node, parent);
    if (node.type === 'SpreadElement')
        node.argument = gasOp(!parent || parent.type !== 'ObjectExpression' ? 's' : (builtByHelper(parent) ? 'O' : 'o'), [node.argument]);
    else if (node.type === 'AssignmentExpression') return rewriteAssignment(node, strict, parent, opts);
    else if (node.type === 'VariableDeclaration') splitLateRests(node, opts.names);
    else if (node.type === 'UpdateExpression') {
        if (needsSink(node.argument)) sinkTarget(node.argument, strict && !opts.looseCompound);
    }
    else if (node.type === 'ForInStatement' || node.type === 'ForOfStatement') {
        if (node.left.type !== 'VariableDeclaration') rewriteLeaf(node.left, strict);
        // The engine lists every key before the first pass of a for-in.
        if (node.type === 'ForInStatement') node.right = gasOp('f', [node.right]);
    }
    else if (node.type === 'VariableDeclarator' && node.init && (hasTopRest(node.id) || (hasObjectRest(node.id) && !hasLateRest(node.id))))
        node.init = gasOp(hasTopRest(node.id) ? 's' : 'o', [node.init]);
    else if ((node.type === 'Property' || node.type === 'MethodDefinition') && node.computed &&
        parent && (parent.type === 'ObjectExpression' || parent.type === 'ClassBody'))
        node.key = gasOp('c', [node.key]);
    else if (node.type === 'Property' && parent && parent.type === 'ObjectPattern') readKey(node);
    else if (node.type === 'MemberExpression' && !targets.has(node)) return rewriteRead(node, targets);
    return null;
}

// A member read: the key 'arguments', or one only known at run time, goes to the
// harness with its holder, or alone inside an optional chain or on super.
function rewriteRead(node, targets) {
    if (!isPlainMember(node) || targets.chained.has(node)) { readKey(node); return null; }
    if (isArgumentsKey(node)) return gasOp('a', [node.object]);
    return node.computed && node.property.type !== 'Literal' ? gasOp('q', [node.object, node.property]) : null;
}

function hasUseStrict(statements) {
    for (const s of statements) {
        if (s.type !== 'ExpressionStatement' || typeof s.directive !== 'string') return false;
        if (s.directive === 'use strict') return true;
    }
    return false;
}

// Strict mode of the code inside a node: a class body or a function or program
// whose directive prologue says so, or anything nested in strict code.
function strictWithin(node, strict) {
    if (strict) return true;
    if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') return true;
    if (node.type === 'Program') return hasUseStrict(node.body);
    if ((node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression') && node.body.type === 'BlockStatement')
        return hasUseStrict(node.body.body);
    return false;
}

/**
 * Route run-time sized allocations through __gas operation codes. Runs on the
 * contract AST before the allocator conversions, so every node it sees is the
 * contract's own. opts.looseCompound says the ToNumber meter stores compound and
 * update writes through its harness helper. Mutates the AST in place.
 */
function meterAllocationWrites(ast, opts) {
    const o = Object.assign({ names: sourceNames(ast) }, opts);
    const targets = collectTargets(ast, Object.assign(new WeakSet(), { chained: new WeakSet() }));
    (function visit(node, parent, outer) {
        const strict = strictWithin(node, outer);
        for (const key of Object.keys(node)) {
            if (key === 'loc') continue;
            const child = node[key];
            if (Array.isArray(child)) {
                for (let i = 0; i < child.length; i++) {
                    if (!child[i] || typeof child[i].type !== 'string') continue;
                    visit(child[i], node, strict);
                    child[i] = rewriteNode(child[i], node, targets, strict, o) || child[i];
                }
            } else if (child && typeof child.type === 'string') {
                visit(child, node, strict);
                node[key] = rewriteNode(child, node, targets, strict, o) || child;
            }
        }
    })(ast, null, false);
}

module.exports = { meterAllocationWrites };
