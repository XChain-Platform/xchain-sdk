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
 * XChain VM: ToNumber operand transformation
 ********************************************************************/
// @ts-nocheck

const { astLiteral, astCall, gasOp, cloneNode, memberKeyExpr } = require('./ast_builders.js');

const UNARY = new Set(['+', '-', '~']);
const ARITHMETIC = new Set(['-', '*', '/', '%', '**', '&', '|', '^', '<<', '>>', '>>>']);
const COMPARISON = new Set(['<', '>', '<=', '>=', '==', '!=']);
const ASSIGNMENT = new Set(['-=', '*=', '/=', '%=', '**=', '&=', '|=', '^=', '<<=', '>>=', '>>>=']);

function meterInput(expr) {
    return astCall('__objspreadmeter', [expr, astLiteral(1)]);
}

function arrow(body, params) {
    return { type: 'ArrowFunctionExpression', id: null, params: params || [],
        body, async: false, generator: false, expression: true, meteringSynthetic: true };
}

// Name the setter parameter apart from the target, since only the helper names are
// reserved and a contract may itself declare `__tnv`.
function identifierAccess(left) {
    const value = { type: 'Identifier', name: left.name === '__tnv' ? '__tnw' : '__tnv' };
    return {
        get: arrow(cloneNode(left)),
        set: arrow({ type: 'AssignmentExpression', operator: '=', left: cloneNode(left), right: value }, [value]),
    };
}

// Route `super[k] op= rhs` through key-taking thunks, since `super` cannot leave
// its method. A computed key evaluates `this` first, so a derived constructor
// before super() still throws before the key expression runs.
function superAccess(left) {
    const key = { type: 'Identifier', name: '__tnk' };
    const value = { type: 'Identifier', name: '__tnv' };
    const read = { type: 'MemberExpression', object: { type: 'Super' }, property: key,
        computed: true, optional: false };
    const write = { type: 'AssignmentExpression', operator: '=', left: cloneNode(read), right: value };
    const keyExpr = left.computed
        ? { type: 'SequenceExpression', expressions: [{ type: 'ThisExpression' }, left.property] }
        : memberKeyExpr(left);
    return { get: arrow(read, [cloneNode(key)]), key: keyExpr, set: arrow(write, [cloneNode(key), value]) };
}

function dispatchAssignment(node, operation) {
    const left = node.left || node.argument;
    const rhs = node.type === 'UpdateExpression' ? astLiteral(null) : arrow(node.right);
    if (left.type === 'MemberExpression' && left.object.type === 'Super') {
        const access = superAccess(left);
        return astCall('__setconcatL', [access.get, access.key, rhs,
            astLiteral('s'), astLiteral(operation), access.set]);
    }
    if (left.type === 'MemberExpression') {
        return astCall('__setconcatL', [left.object, memberKeyExpr(left), rhs,
            astLiteral('m'), astLiteral(operation)]);
    }
    if (left.type !== 'Identifier') return null;
    const access = identifierAccess(left);
    return astCall('__setconcatL', [access.get, access.set, rhs,
        astLiteral('i'), astLiteral(operation)]);
}

// The allocation meter's form. A thunk is a function the contract did not write, and a
// function called from one can read it through .caller and keep the scope it holds, so
// here no thunk is made: each operand is an argument, evaluated in the order the
// language gives, and the store to a name is an ordinary assignment around the helper.
// The harness kinds are in armed_harness/allocation_surface/syntax_hooks.js.

// The receiver, key and old value of a member target, each evaluated once.
function memberOperands(left) {
    return [gasOp('m', [left.object, memberKeyExpr(left)]), gasOp('mk'), gasOp('mv')];
}

function assignTo(left, value) {
    return { type: 'AssignmentExpression', operator: '=', left: cloneNode(left), right: value };
}

function helper(kind, args) {
    const operands = [0, 1, 2].map((i) => args[i] || astLiteral(null));
    return astCall('__setconcatL', operands.concat([astLiteral(kind)], args.slice(3)));
}

// x++  ->  __setconcatL(<old, next kept>, x = <next>, null, 'f'), which returns its first argument.
function updateIdentifier(node, dropped) {
    const step = [node.argument, null, null, astLiteral(node.operator)];
    if (node.prefix || dropped) return assignTo(node.argument, helper('u', step));
    return helper('f', [helper('o', step), assignTo(node.argument, helper('n', []))]);
}

function transformByValue(node, droppedUpdates) {
    if (node.type === 'BinaryExpression' && ARITHMETIC.has(node.operator))
        return helper('v', [node.left, node.right, null, astLiteral(node.operator)]);
    if (node.type === 'UpdateExpression' && node.argument.type === 'Identifier')
        return updateIdentifier(node, droppedUpdates.has(node));
    if (node.type !== 'AssignmentExpression' || !ASSIGNMENT.has(node.operator)) return null;
    if (node.left.type === 'Identifier')
        return assignTo(node.left, helper('v', [cloneNode(node.left), node.right, null, astLiteral(node.operator)]));
    return helper('c', memberOperands(node.left).concat([astLiteral(node.operator), node.right]));
}

// Operands that are never a long text made at run time. A literal's length is in the source,
// where the block it runs in pays for it.
const NEVER_LONG_TEXT = new Set(['Literal', 'UnaryExpression', 'UpdateExpression', 'ObjectExpression', 'ArrayExpression',
    'FunctionExpression', 'ArrowFunctionExpression', 'ClassExpression', 'ThisExpression']);
const mayBeLongText = (node) => !NEVER_LONG_TEXT.has(node.type) && !(node.type === 'Identifier' && node.name === 'undefined');

// === between two values read at run time, and a case of a switch, compare texts by length.
function transformStrictEquality(node) {
    if (node.type === 'SwitchCase' && node.test && mayBeLongText(node.test)) node.test = helper('q', [node.test]);
    if (node.type !== 'BinaryExpression' || (node.operator !== '===' && node.operator !== '!==') ||
        !mayBeLongText(node.left) || !mayBeLongText(node.right)) return null;
    return helper('e', [node.left, node.right, null, astLiteral(node.operator)]);
}

function transformToNumber(node, enabled, meterAllocations, droppedUpdates) {
    if (!enabled) return null;
    const equality = meterAllocations ? transformStrictEquality(node) : null;
    if (equality !== null) return equality;
    const byValue = meterAllocations ? transformByValue(node, droppedUpdates) : null;
    if (byValue !== null) return byValue;
    if (node.type === 'UnaryExpression' && UNARY.has(node.operator)) {
        node.argument = meterInput(node.argument);
        return node;
    }
    if (node.type === 'BinaryExpression' && ARITHMETIC.has(node.operator)) {
        return astCall('__setconcatL', [node.left, arrow(node.right), astLiteral(null),
            astLiteral('a'), astLiteral(node.operator)]);
    }
    if (node.type === 'BinaryExpression' && COMPARISON.has(node.operator)) {
        return astCall('__setconcatL', [node.left, node.right, astLiteral(null),
            astLiteral('b'), astLiteral(node.operator)]);
    }
    if (node.type === 'AssignmentExpression' && ASSIGNMENT.has(node.operator)) {
        return dispatchAssignment(node, node.operator);
    }
    if (node.type === 'UpdateExpression') {
        return dispatchAssignment(node, node.operator + (node.prefix ? 'pre' : 'post'));
    }
    return null;
}

module.exports = { transformToNumber, memberOperands };
