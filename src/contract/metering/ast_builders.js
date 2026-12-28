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
 * XChain VM: metering AST construction helpers
 ********************************************************************/
// @ts-nocheck

// AST node for: __gas(1)
function gasCallStatement(units) {
    return {
        type: 'ExpressionStatement',
        expression: gasCallExpr(units)
    };
}

// AST node for: __gas(1) as an expression (for sequence expressions)
function gasCallExpr(units) {
    return {
        type: 'CallExpression',
        callee: { type: 'Identifier', name: '__gas' },
        arguments: [{ type: 'Literal', value: units == null ? 1 : units }],
        optional: false
    };
}

// Wrap an expression as: (__gas(1), expr)
function wrapWithGas(expr) {
    return {
        type: 'SequenceExpression',
        expressions: [gasCallExpr(), expr]
    };
}

// AST node for a bare call statement:  __name()
function callStatement(name) {
    return {
        type: 'ExpressionStatement',
        expression: { type: 'CallExpression',
            callee: { type: 'Identifier', name: name }, arguments: [], optional: false }
    };
}

// Wrap a function node's (block) body with the deterministic call-depth guard:
//     __depth_enter(); try { <original body> } finally { __depth_exit(); }
// The enter hook throws (and poisons execution) when the fixed depth limit is
// reached; the finally guarantees the counter is decremented on every normal or
// exceptional return so sibling (non-nested) calls do not accumulate depth.
// Any leading directive-prologue statements (e.g. "use strict") are lifted
// before the guard so they keep directive-prologue position in the output,
// matching the same pattern as insertGasAfterDirectives.
// Under the native stack activation `armed` carries the frame's depth units and
// fresh local names: the guard becomes
//     const D = __depth_enter(w);
//     try { <body> } catch (X) { __depth_exit(X); throw X; }
//     finally { __depth_exit(D, 0); }
// so a native stack overflow leaving any contract frame is turned into the
// depth fault at that frame (the throw rethrows anything else unchanged), and
// only the token D, which contract code cannot name, unwinds the frame: the
// armed hooks are reachable through globalThis, so an argument-free exit must
// not be able to lower the depth. Neither call charges gas. Omitted, the
// legacy guard is emitted byte-for-byte.
function wrapDepthGuard(node, armed) {
    if (!node.body || node.body.type !== 'BlockStatement') return;
    const body = node.body.body;
    const offset = directivePrologueLength(body);
    const directives = body.slice(0, offset);
    const rest = body.slice(offset);
    const tryStmt = {
        type: 'TryStatement',
        block: { type: 'BlockStatement', body: rest },
        handler: null,
        finalizer: { type: 'BlockStatement', body: [callStatement('__depth_exit')] }
    };
    let enter = callStatement('__depth_enter');
    if (armed) {
        const pair = armedDepthPair(armed.weight, armed.token);
        enter = pair.enter;
        tryStmt.finalizer.body = [pair.exit];
        const exitCheck = callStatement('__depth_exit');
        exitCheck.expression.arguments.push(astIdent(armed.caught));
        tryStmt.handler = { type: 'CatchClause', param: astIdent(armed.caught), body: { type: 'BlockStatement',
            body: [exitCheck, { type: 'ThrowStatement', argument: astIdent(armed.caught) }] } };
    }
    node.body.body = directives.concat([enter, tryStmt]);
}

// The armed guard's entry and exit:  const D = __depth_enter(w);  /  __depth_exit(D, 0);
function armedDepthPair(weight, token) {
    const call = astCall('__depth_enter', [astLiteral(weight)]);
    const enter = { type: 'VariableDeclaration', kind: 'const',
        declarations: [{ type: 'VariableDeclarator', id: astIdent(token), init: call }] };
    const exit = callStatement('__depth_exit');
    exit.expression.arguments.push(astIdent(token), astLiteral(0));
    return { enter, exit };
}

// Count the number of directive prologue statements at the start of a body
function directivePrologueLength(body) {
    let count = 0;
    for (const stmt of body) {
        if (stmt.type === 'ExpressionStatement' &&
            stmt.expression.type === 'Literal' &&
            typeof stmt.expression.value === 'string') {
            count++;
        } else {
            break;
        }
    }
    return count;
}

// Insert __gas(1) into a function/block body after any directive prologue
function insertGasAfterDirectives(body) {
    const offset = directivePrologueLength(body);
    body.splice(offset, 0, gasCallStatement());
}

// Ensure a node has a block body (wrap single-statement bodies)
function ensureBlock(node, prop) {
    if (node[prop] && node[prop].type !== 'BlockStatement') {
        node[prop] = {
            type: 'BlockStatement',
            body: [node[prop]]
        };
    }
}

// Get the depth of nested BinaryExpression nodes (left-leaning)
function binaryDepth(node) {
    let depth = 0;
    let current = node;
    while (current.type === 'BinaryExpression') {
        depth++;
        current = current.left;
    }
    return depth;
}

// Small AST builders for the allocator rewrite.
function astIdent(name) { return { type: 'Identifier', name: name }; }
function astLiteral(value)  { return { type: 'Literal', value: value }; }
function astArray(elements) { return { type: 'ArrayExpression', elements: elements }; }
function astCall(name, args) {
    return { type: 'CallExpression', callee: astIdent(name), arguments: args, optional: false };
}
// AST node for __gas('op', ...args): a step the armed harness runs under an operation code.
function gasOp(op, args) {
    return astCall('__gas', [astLiteral(op)].concat(args || []));
}
function cloneNode(node) { return JSON.parse(JSON.stringify(node)); }
function astVoid0() { return { type: 'UnaryExpression', operator: 'void', prefix: true, argument: astLiteral(0) }; }
// A zero-arg arrow that returns `expr` unevaluated: () => expr. Used by the
// spec-correct obj[k] += rhs rewrite to DEFER the rhs so the helper can read
// obj[k] first. An arrow (not a function) keeps `this`/`arguments`/`new.target`
// lexical, so deferring never changes what the rhs would compute inline.
function arrowThunk(expr) {
    return { type: 'ArrowFunctionExpression', id: null, params: [],
        body: expr, async: false, generator: false, expression: true };
}
// The property key of a member expression, as an expression evaluated once:
// the raw key for computed `o[k]`, or a string literal for `o.k` / `o['k']`.
function memberKeyExpr(member) {
    return member.computed ? member.property
        : (member.property.type === 'Identifier' ? astLiteral(member.property.name) : astLiteral(member.property.value));
}

module.exports = {
    gasCallStatement, gasCallExpr, wrapWithGas, wrapDepthGuard,
    directivePrologueLength, insertGasAfterDirectives, ensureBlock, binaryDepth, armedDepthPair,
    astIdent, astLiteral, astArray, astCall, gasOp, cloneNode, astVoid0, arrowThunk, memberKeyExpr
};
