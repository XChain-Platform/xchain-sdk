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
 * Static allocation-site AST charges
 ********************************************************************/
// @ts-nocheck

const walk = require('acorn-walk');
const { gasCallExpr, gasCallStatement } = require('./ast_builders.js');
const costs = require('./allocation_costs.js');

const { ALLOCATION_BASE_GAS, ALLOCATION_SLOT_GAS, CLOSURE_GAS, FUNCTION_GAS, REGEXP_CHAR_GAS, CLASS_GAS, PROPERTY_GAS,
    CONSTRUCT_GAS, DELETE_GAS, REWRITE_HELPER_GAS, REWRITE_HELPERS_FREE } = costs;
const { HELPER_SET } = require('./reserved_identifiers.js');

function propertyClosureCount(node) {
    if (!node) return 0;
    if (node.type === 'ObjectExpression') return node.properties.filter(function(p) {
        return p && p.type === 'Property' && p.value &&
            (p.value.type === 'FunctionExpression' || p.value.type === 'ArrowFunctionExpression');
    }).length;
    if (node.type === 'ClassExpression' || node.type === 'ClassDeclaration')
        return node.body && Array.isArray(node.body.body) ? node.body.body.length : 0;
    return 0;
}

// An index key in a literal sizes the elements store up to the largest index, while a
// gap the engine would not fill turns the store into a dictionary of the keys.
function literalIndexSlots(node) {
    let max = -1, count = 0;
    for (const p of node.properties) {
        if (!p || p.type !== 'Property' || p.computed) continue;
        const key = p.key.type === 'Literal' ? String(p.key.value) : p.key.name;
        if (String(Number(key) >>> 0) !== key || Number(key) >= 4294967295) continue;
        count++;
        if (Number(key) > max) max = Number(key);
    }
    return count === 0 ? 0 : Math.min(max + 1, 1025 * count);
}

function memberName(node) {
    if (!node || node.type !== 'MemberExpression') return null;
    if (!node.computed && node.property.type === 'Identifier') return node.property.name;
    if (node.computed && node.property.type === 'Literal' && typeof node.property.value === 'string')
        return node.property.value;
    return null;
}

function allocatingCallUnits(node) {
    if (!node || node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return 0;
    const name = memberName(node.callee);
    if (name === 'bind') return ALLOCATION_BASE_GAS + CLOSURE_GAS;
    if (name === 'values' || name === 'keys' || name === 'entries') return ALLOCATION_BASE_GAS;
    if (name === 'push' || name === 'unshift' || name === 'splice')
        return ALLOCATION_BASE_GAS + ALLOCATION_SLOT_GAS * node.arguments.length;
    if (!node.callee.computed && node.callee.object.type === 'Identifier' &&
        node.callee.object.name === 'Object' && node.callee.property.name === 'create')
        return ALLOCATION_BASE_GAS;
    return 0;
}

function allocationUnits(node) {
    if (!node) return 0;
    if (node.type === 'ArrayExpression') return ALLOCATION_BASE_GAS + ALLOCATION_SLOT_GAS * node.elements.length;
    if (node.type === 'ObjectExpression') return ALLOCATION_BASE_GAS +
        PROPERTY_GAS * node.properties.length + CLOSURE_GAS * propertyClosureCount(node) +
        ALLOCATION_SLOT_GAS * literalIndexSlots(node);
    if (node.type === 'FunctionExpression') return FUNCTION_GAS;
    if (node.type === 'ArrowFunctionExpression') return CLOSURE_GAS;
    if (node.type === 'UnaryExpression' && node.operator === 'delete') return DELETE_GAS;
    if (node.type === 'NewExpression') return CONSTRUCT_GAS + ALLOCATION_SLOT_GAS * node.arguments.length;
    if (node.type === 'ClassExpression') return ALLOCATION_BASE_GAS + CLASS_GAS + CLOSURE_GAS * propertyClosureCount(node);
    if (node.type === 'Literal' && node.regex)
        return ALLOCATION_BASE_GAS + REGEXP_CHAR_GAS * node.regex.pattern.length;
    if (node.type === 'TemplateLiteral') return ALLOCATION_BASE_GAS +
        ALLOCATION_SLOT_GAS * (node.quasis.length + node.expressions.length);
    if (node.type === 'TaggedTemplateExpression') return ALLOCATION_BASE_GAS +
        ALLOCATION_SLOT_GAS * (2 * node.quasi.quasis.length + node.quasi.expressions.length);
    // A + or += pays for its text by length in the harness, and a number costs nothing.
    if (node.type === 'AssignmentExpression') {
        let units = node.left.type === 'MemberExpression' ? ALLOCATION_BASE_GAS + ALLOCATION_SLOT_GAS : 0;
        if (node.right && (node.right.type === 'FunctionExpression' ||
            node.right.type === 'ArrowFunctionExpression')) units += CLOSURE_GAS;
        return units;
    }
    // o.x++ adds o.x when it is missing, like a store.
    if (node.type === 'UpdateExpression' && node.argument.type === 'MemberExpression')
        return ALLOCATION_BASE_GAS + ALLOCATION_SLOT_GAS;
    if (node.type === 'CallExpression') {
        const spread = node.arguments.some(function(a) { return a && a.type === 'SpreadElement'; });
        return allocatingCallUnits(node) +
            (spread ? ALLOCATION_BASE_GAS + ALLOCATION_SLOT_GAS * node.arguments.length : 0);
    }
    return 0;
}

function markPreservedClosures(ast) {
    const preserved = new WeakSet();
    walk.simple(ast, {
        Property(node) {
            if (node.value && (node.value.type === 'FunctionExpression' ||
                node.value.type === 'ArrowFunctionExpression')) preserved.add(node.value);
        },
        MethodDefinition(node) { if (node.value) preserved.add(node.value); },
        VariableDeclarator(node) {
            if (node.init && (node.init.type === 'FunctionExpression' ||
                node.init.type === 'ArrowFunctionExpression')) preserved.add(node.init);
        },
        AssignmentPattern(node) {
            if (node.right && (node.right.type === 'FunctionExpression' ||
                node.right.type === 'ArrowFunctionExpression')) preserved.add(node.right);
        },
        AssignmentExpression(node) {
            if (node.right && (node.right.type === 'FunctionExpression' ||
                node.right.type === 'ArrowFunctionExpression')) preserved.add(node.right);
        },
    });
    return preserved;
}

function directivePrologueLength(items) {
    let length = 0;
    while (length < items.length && items[length] && items[length].type === 'ExpressionStatement' &&
        items[length].expression && items[length].expression.type === 'Literal' &&
        typeof items[length].expression.value === 'string') length++;
    return length;
}

function hiddenDeclarationCount(node) {
    if (!node || typeof node !== 'object') return 0;
    if (node.type === 'FunctionDeclaration') return 1;
    if (node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression' ||
        node.type === 'BlockStatement') return 0;
    let count = 0;
    for (const key of Object.keys(node)) {
        const child = node[key];
        if (Array.isArray(child)) continue;
        if (child && typeof child === 'object') count += hiddenDeclarationCount(child);
    }
    return count;
}

function meterStatementList(owner, key) {
    const items = owner[key];
    for (const item of items) meterDeclarations(item);
    const declarationClosures = items.reduce(function(total, item) {
        return total + hiddenDeclarationCount(item);
    }, 0);
    const expanded = [];
    for (const item of items) {
        if (item && item.type === 'ClassDeclaration') expanded.push(gasCallStatement(
            ALLOCATION_BASE_GAS + CLASS_GAS + CLOSURE_GAS * propertyClosureCount(item)));
        expanded.push(item);
    }
    if (declarationClosures > 0)
        expanded.splice(directivePrologueLength(expanded), 0,
            gasCallStatement(CLOSURE_GAS * declarationClosures));
    owner[key] = expanded;
}

function meterDeclarations(node) {
    if (!node || typeof node !== 'object') return;
    if ((node.type === 'Program' || node.type === 'BlockStatement') && Array.isArray(node.body))
        return meterStatementList(node, 'body');
    if (node.type === 'SwitchCase' && Array.isArray(node.consequent))
        return meterStatementList(node, 'consequent');
    for (const key of Object.keys(node)) {
        const child = node[key];
        if (Array.isArray(child)) {
            for (const item of child) meterDeclarations(item);
        } else if (child && typeof child === 'object') meterDeclarations(child);
    }
}

function chargeExpression(node, units) {
    return { type: 'SequenceExpression', expressions: [gasCallExpr(units), node] };
}

function chargeInferredClosure(node, name) {
    const key = { type: 'Identifier', name };
    const object = { type: 'ObjectExpression', properties: [{
        type: 'Property', key, value: node, kind: 'init', method: false,
        shorthand: false, computed: false,
    }] };
    const value = { type: 'MemberExpression', object, property: { ...key },
        computed: false, optional: false };
    return chargeExpression(value, ALLOCATION_BASE_GAS + ALLOCATION_SLOT_GAS + CLOSURE_GAS);
}

// Context slots. A scope whose bindings an inner function can capture gets a heap
// context of one slot per binding, allocated on every entry and kept alive by any
// closure made inside it, so the slots are charged at entry. Counting every binding
// of any scope with a function beneath it over-approximates what V8 allocates. Every
// function in the metered source is one the contract wrote or pays for as its own: a
// function called from a hidden one could read it through .caller and keep the context.
function isFunctionNode(node) {
    return !!node && (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
        node.type === 'ArrowFunctionExpression');
}

function patternNames(node, out) {
    if (!node) return out;
    if (node.type === 'Identifier') out.push(node.name);
    else if (node.type === 'AssignmentPattern') patternNames(node.left, out);
    else if (node.type === 'RestElement') patternNames(node.argument, out);
    else if (node.type === 'ArrayPattern') node.elements.forEach(function(e) { patternNames(e, out); });
    else if (node.type === 'ObjectPattern') node.properties.forEach(function(p) {
        patternNames(p.type === 'RestElement' ? p.argument : p.value, out);
    });
    return out;
}

function lexicalNames(items, out) {
    for (const item of items) {
        if (item && item.type === 'VariableDeclaration' && item.kind !== 'var')
            item.declarations.forEach(function(d) { patternNames(d.id, out); });
        else if (item && (item.type === 'FunctionDeclaration' || item.type === 'ClassDeclaration') && item.id)
            out.push(item.id.name);
    }
    return out;
}

function varNames(node, out) {
    if (!node || typeof node !== 'object') return out;
    if (node.type === 'FunctionDeclaration' && node.id) out.push(node.id.name);
    if (isFunctionNode(node)) return out;
    if (node.type === 'VariableDeclaration' && node.kind === 'var')
        node.declarations.forEach(function(d) { patternNames(d.id, out); });
    for (const key of Object.keys(node)) {
        const child = node[key];
        if (Array.isArray(child)) child.forEach(function(c) { varNames(c, out); });
        else if (child && typeof child === 'object' && key !== 'loc') varNames(child, out);
    }
    return out;
}

function makeFunctionProbe() {
    const cache = new WeakMap();
    return function hasFunctionBelow(node) {
        if (!node || typeof node !== 'object') return false;
        if (cache.has(node)) return cache.get(node);
        let found = false;
        for (const key of Object.keys(node)) {
            const child = node[key];
            const list = Array.isArray(child) ? child : [child];
            for (const c of list) {
                if (c && typeof c === 'object' && (isFunctionNode(c) || hasFunctionBelow(c))) { found = true; break; }
            }
            if (found) break;
        }
        cache.set(node, found);
        return found;
    };
}

function slotUnits(count) {
    return count > 0 ? ALLOCATION_BASE_GAS + ALLOCATION_SLOT_GAS * count : 0;
}

function argumentsUse(node, top) {
    if (!node || typeof node !== 'object') return false;
    if (!top && isFunctionNode(node) && node.type !== 'ArrowFunctionExpression') return false;
    if (node.type === 'Identifier' && node.name === 'arguments') return true;
    for (const key of Object.keys(node)) {
        if (node.type === 'MemberExpression' && key === 'property' && !node.computed) continue;
        if ((node.type === 'Property' || node.type === 'MethodDefinition') && key === 'key' && !node.computed)
            continue;
        const child = node[key];
        const list = Array.isArray(child) ? child : [child];
        if (list.some(function(c) { return argumentsUse(c, false); })) return true;
    }
    return false;
}

function gasOnArguments() {
    const call = gasCallExpr(0);
    call.arguments = [{ type: 'Literal', value: 'g' }, { type: 'Identifier', name: 'arguments' }];
    return call;
}

// The arguments object holds one slot per actual argument, so a function that uses
// it hands it to the harness before any of its code runs, which charges the count it
// was called with and prices the iterator method the object carries.
function argumentsCharge(fn) {
    if (fn.type === 'ArrowFunctionExpression' || !argumentsUse(fn.body, true) &&
        !fn.params.some(function(p) { return argumentsUse(p, true); })) return null;
    const own = fn.params.reduce(function(out, p) { return patternNames(p, out); }, []);
    if (fn.body.type === 'BlockStatement') lexicalNames(fn.body.body, own);
    if (own.includes('arguments')) return null;
    fn.params.forEach(chargeParameterArguments);
    return { type: 'ExpressionStatement', expression: gasOnArguments() };
}

// A default value or a computed key in the parameter list runs before the body, so
// one that reads arguments hands it over itself.
function chargeParameterArguments(node) {
    if (!node || typeof node !== 'object' || isFunctionNode(node)) return;
    const wrap = function(owner, key) {
        if (argumentsUse(owner[key], false))
            owner[key] = { type: 'SequenceExpression', expressions: [gasOnArguments(), owner[key]] };
    };
    if (node.type === 'AssignmentPattern') { chargeParameterArguments(node.left); wrap(node, 'right'); }
    else if (node.type === 'RestElement') chargeParameterArguments(node.argument);
    else if (node.type === 'ArrayPattern') node.elements.forEach(chargeParameterArguments);
    else if (node.type === 'ObjectPattern') node.properties.forEach(function(p) {
        if (p.type === 'Property' && p.computed) wrap(p, 'key');
        chargeParameterArguments(p.type === 'RestElement' ? p : p.value);
    });
}

function prependCharges(block, statements) {
    const live = statements.filter(Boolean);
    if (live.length > 0) block.body.splice(directivePrologueLength(block.body), 0, ...live);
}

function chargeLoopBody(loop, names) {
    const units = slotUnits(names.length);
    if (units === 0) return;
    if (loop.body.type === 'BlockStatement') loop.body.body.unshift(gasCallStatement(units));
    else loop.body = { type: 'BlockStatement', body: [gasCallStatement(units), loop.body] };
}

function meterFunctionScope(fn, probe) {
    const names = fn.params.reduce(function(out, p) { return patternNames(p, out); }, []);
    varNames(fn.body, names);
    if (fn.body.type === 'BlockStatement') lexicalNames(fn.body.body, names);
    if (fn.id) names.push(fn.id.name);
    const args = argumentsCharge(fn);
    // The arguments object of a sloppy function keeps the scope its parameters live in.
    const units = probe(fn) || args ? slotUnits(names.length + 1) : 0;
    if (fn.body.type === 'BlockStatement')
        prependCharges(fn.body, [units > 0 && gasCallStatement(units), args]);
    else if (units > 0) fn.body = chargeExpression(fn.body, units);
}

function meterScopeNode(node, parent, probe, functionBodies) {
    if (isFunctionNode(node)) {
        if (node.body.type === 'BlockStatement') functionBodies.add(node.body);
        return meterFunctionScope(node, probe);
    }
    if (node.type === 'BlockStatement' && !functionBodies.has(node) && probe(node)) {
        const names = lexicalNames(node.body, []);
        if (parent && parent.type === 'CatchClause') patternNames(parent.param, names);
        const units = slotUnits(names.length);
        if (units > 0) node.body.unshift(gasCallStatement(units));
    } else if (node.type === 'SwitchStatement' && probe(node)) {
        const names = node.cases.reduce(function(out, c) { return lexicalNames(c.consequent, out); }, []);
        const units = slotUnits(names.length);
        if (units > 0) node.discriminant = chargeExpression(node.discriminant, units);
    } else if ((node.type === 'ForStatement' || node.type === 'ForInStatement' ||
        node.type === 'ForOfStatement') && probe(node)) {
        const head = node.type === 'ForStatement' ? node.init : node.left;
        if (head && head.type === 'VariableDeclaration' && head.kind !== 'var')
            chargeLoopBody(node, lexicalNames([head], []));
    }
}

function meterScopes(ast) {
    // The contract source is itself a function body, with its own arguments object.
    const top = { type: 'FunctionExpression', params: [], body: { type: 'BlockStatement', body: ast.body } };
    const args = argumentsCharge(top);
    if (args) ast.body.splice(directivePrologueLength(ast.body), 0, args);
    const probe = makeFunctionProbe();
    const functionBodies = new WeakSet();
    (function visit(node, parent) {
        if (!node || typeof node !== 'object') return;
        const children = Object.keys(node).map(function(key) { return node[key]; });
        meterScopeNode(node, parent, probe, functionBodies);
        for (const child of children) {
            if (Array.isArray(child)) child.forEach(function(c) { visit(c, node); });
            else if (child && typeof child === 'object') visit(child, node);
        }
    })(ast, null);
}

// Charges for the helper calls the rewrite put in the source, ahead of all of it.
function meterRewriteHelpers(ast) {
    let count = 0;
    walk.full(ast, function(node) {
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && HELPER_SET.has(node.callee.name)) count++;
    });
    if (count > REWRITE_HELPERS_FREE) ast.body.splice(directivePrologueLength(ast.body), 0,
        gasCallStatement(REWRITE_HELPER_GAS * (count - REWRITE_HELPERS_FREE)));
}

module.exports = {
    allocationUnits, markPreservedClosures, meterDeclarations, chargeExpression,
    chargeInferredClosure, meterScopes, meterRewriteHelpers,
};
