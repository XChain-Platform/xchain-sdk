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
 * XChain VM: gas for long straight-line code
 *
 * A block pays one gas on entry however much code it holds, so a loop around ten
 * thousand additions runs for thousands of times longer than its gas. Under the
 * allocation meter the charge at the head of a block also pays for the work of the
 * code that runs under it: a weight for each node, and one gas for each full
 * BLOCK_WORK_PER_GAS. A short block weighs less than that and costs what it did.
 *
 * Runs last, over the metered AST, and only raises __gas(n) literals. A loop test
 * counts in the block around the loop and in its body, since it runs in both. Code
 * that may be skipped inside an expression counts as if it ran. Every catch and finally
 * also pays for the size of its function, which a throw that lands there goes over.
 ********************************************************************/
// @ts-nocheck

const { HELPER_SET } = require('./reserved_identifiers.js');
const { BLOCK_WORK_PER_GAS, HELPER_WORK, CALL_WORK, CHAIN_WALK_WORK, MEMBER_WORK, NODE_WORK, SCAN_CALL_WORK, SCAN_TRY_WORK,
    SCAN_ITERATOR_WORK, EQUAL_CHARS_PER_WORK } = require('./allocation_costs.js');

// The harness step for instanceof (native_depth_syntax.js).
const INSTANCE_OF_MODE = 4;
const SKIPPED = new Set(['type', 'start', 'end', 'loc', 'raw']);

// The literal of a __gas(n) charge, or null.
function chargeOf(expression) {
    if (!expression || expression.type !== 'CallExpression' || expression.callee.type !== 'Identifier' ||
        expression.callee.name !== '__gas') return null;
    const units = expression.arguments[0];
    return units && typeof units.value === 'number' ? units : null;
}

// The charge a statement list opens with. A function's list opens with its depth guard,
// whose try block opens with the charge.
function leadingCharge(statements) {
    for (const s of statements) {
        if (s.type === 'ExpressionStatement') {
            const units = chargeOf(s.expression);
            if (units) return units;
            if (s.expression.type !== 'Literal') return null;
        } else if (s.type === 'TryStatement') return leadingCharge(s.block.body);
        else if (s.type === 'ReturnStatement') return sequenceCharge(s.argument);
        else if (s.type !== 'VariableDeclaration') return null;
    }
    return null;
}

const sequenceCharge = (node) => (node && node.type === 'SequenceExpression' ? chargeOf(node.expressions[0]) : null);

const isFunction = (node) => node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' ||
    node.type === 'ArrowFunctionExpression';

function callWork(node) {
    if (node.callee.type !== 'Identifier') return CALL_WORK;
    if (node.callee.name === '__arrspread' && node.arguments[1] && node.arguments[1].value === INSTANCE_OF_MODE) return CHAIN_WALK_WORK;
    if (HELPER_SET.has(node.callee.name) || (node.callee.name === '__gas' && !chargeOf(node))) return HELPER_WORK;
    return chargeOf(node) ? NODE_WORK : CALL_WORK;
}

const textWork = (node) => (node && node.type === 'Literal' && typeof node.value === 'string'
    ? Math.floor(node.value.length / EQUAL_CHARS_PER_WORK) : 0);

function nodeWork(node) {
    if (node.type === 'CallExpression') return callWork(node);
    if (node.type === 'NewExpression') return CALL_WORK;
    if (node.type === 'MemberExpression' || node.operator === 'typeof') return MEMBER_WORK;
    if (node.type === 'SwitchCase') return NODE_WORK + textWork(node.test);
    if (node.type !== 'BinaryExpression') return NODE_WORK;
    return node.operator === 'in' ? CHAIN_WALK_WORK : NODE_WORK + textWork(node.left) + textWork(node.right);
}

// What a node adds to the work of a throw through its function.
const SCAN_WORK = new Map([['CallExpression', SCAN_CALL_WORK], ['NewExpression', SCAN_CALL_WORK], ['TryStatement', SCAN_TRY_WORK],
    ['ForOfStatement', SCAN_ITERATOR_WORK], ['ArrayPattern', SCAN_ITERATOR_WORK]]);

class BlockWork {
    constructor() { this.points = []; this.landings = []; this.scan = 0; }

    open(units) {
        const point = { units, work: 0 };
        this.points.push(point);
        return point;
    }

    // The point for a list of statements: its own charge, or the one it runs under.
    pointFor(statements, point) {
        const units = leadingCharge(statements);
        return units ? this.open(units) : point;
    }

    // A block a throw lands on. One the rewrite added has no charge and passes the throw on.
    visitLanding(block, point) {
        const units = leadingCharge(block.body);
        const inner = units ? this.open(units) : point;
        if (units) this.landings.push(inner);
        this.each(block, inner);
    }

    visitTry(node, point) {
        this.visit(node.block, point);
        if (node.handler) {
            this.visit(node.handler.param, point);
            this.visitLanding(node.handler.body, point);
        }
        if (node.finalizer) this.visitLanding(node.finalizer, point);
    }

    // One function, or the program: its size weighs on each landing in it.
    visitBody(walk) {
        const { landings, scan } = this;
        this.landings = [];
        this.scan = 0;
        walk();
        for (const p of this.landings) p.work += this.scan;
        this.landings = landings;
        this.scan = scan;
    }

    each(node, point) {
        for (const key of Object.keys(node)) {
            if (SKIPPED.has(key)) continue;
            const child = node[key];
            if (Array.isArray(child)) for (const c of child) this.visit(c, point);
            else if (child && typeof child.type === 'string') this.visit(child, point);
        }
    }

    visit(node, point) {
        if (!node || typeof node.type !== 'string') return;
        point.work += nodeWork(node);
        if (isFunction(node)) {
            const inner = node.body.type === 'BlockStatement' ? this.pointFor(node.body.body, point) : point;
            this.visitBody(() => this.each(node, inner));
            return;
        }
        this.scan += SCAN_WORK.get(node.type) || 0;
        if (node.type === 'TryStatement') this.visitTry(node, point);
        else if (node.type === 'BlockStatement') this.each(node, this.pointFor(node.body, point));
        else if (node.type === 'SwitchCase') this.visitCase(node, point);
        else if (node.type === 'SequenceExpression') this.each(node, this.pointFor([{ type: 'ReturnStatement', argument: node }], point));
        else if (node.type === 'ConditionalExpression') this.visitTernary(node, point);
        else if (/^(For|While|DoWhile)/.test(node.type)) this.visitLoop(node, point);
        else this.each(node, point);
    }

    visitCase(node, point) {
        this.visit(node.test, point);
        const inner = this.pointFor(node.consequent, point);
        for (const s of node.consequent) this.visit(s, inner);
    }

    visitTernary(node, point) {
        const units = sequenceCharge(node.test);
        this.each(node, units ? this.open(units) : point);
    }

    visitLoop(node, point) {
        const body = this.pointFor(node.body.type === 'BlockStatement' ? node.body.body : [], point);
        this.visit(node.init, point);
        this.visit(node.right, point);
        const test = { work: 0 };
        this.visit(node.test, test);
        point.work += test.work;
        body.work += test.work;
        this.visit(node.left, body);
        this.visit(node.update, body);
        for (const s of node.body.type === 'BlockStatement' ? node.body.body : [node.body]) this.visit(s, body);
    }
}

/** Raise the charge of every block whose code weighs a full gas or more. Mutates the AST in place. */
function chargeBlockWork(ast) {
    const work = new BlockWork();
    const top = work.pointFor(ast.body, { work: 0 });
    work.visitBody(() => { for (const s of ast.body) work.visit(s, top); });
    for (const p of work.points) p.units.value += Math.floor(p.work / BLOCK_WORK_PER_GAS);
}

// The charges of each function and class of the source, outside the ones nested in it.
function chargesByFunction(ast) {
    const all = new Map();
    const visit = (node, list) => {
        if (isFunction(node) && Number.isInteger(node.start)) all.set(node.start + ':' + node.end, list = []);
        const units = chargeOf(node);
        if (units) list.push(units);
        for (const key of Object.keys(node)) {
            if (SKIPPED.has(key)) continue;
            for (const child of [].concat(node[key])) if (child && typeof child.type === 'string') visit(child, list);
        }
    };
    visit(ast, []);
    return all;
}

/**
 * Give another metering of the same source the charges of this one, so that a function
 * whose text differs in nothing else needs no second text. Mutates to in place.
 */
function copyCharges(from, to) {
    const raised = chargesByFunction(from);
    for (const [key, list] of chargesByFunction(to)) {
        const charges = raised.get(key);
        if (charges && charges.length === list.length) list.forEach((units, i) => { units.value = charges[i].value; });
    }
    return to;
}

module.exports = { chargeBlockWork, copyCharges };
