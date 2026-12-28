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
 * The closed syntax table of the allocation meter
 *
 * Under the allocation meter a contract may use only the syntax this table
 * names. Each row is a node type and, for each of its child slots, the
 * position kind the child sits in; each position kind names the node types
 * allowed there. Every scalar field a node carries (operator, kind, flags) is
 * checked against its own closed list too. A node type, a child slot, a
 * scalar field or a scalar value the table does not name is refused, so a
 * form nobody listed, including any a later parser adds, can never reach the
 * meter unpriced. There is no fallthrough: a form is in the table, and the
 * metering transform prices it, or the contract is refused.
 *
 * Refused on purpose: writes through super and super[...] reads, member
 * targets inside destructuring patterns and for-in or for-of heads, delete
 * through super, new.target, BigInt literals, debugger, with, yield, await,
 * import(), async functions and generators.
 ********************************************************************/
// @ts-nocheck
'use strict';

const REFUSAL_MESSAGE = 'unsupported syntax under the allocation meter';

class AllocationSyntaxError extends Error {
    constructor() {
        super(REFUSAL_MESSAGE);
        this.name = 'AllocationSyntaxError';
    }
}

// Position kinds. A position names the node types it accepts.
const EXPR = ['Identifier', 'Literal', 'ThisExpression', 'ArrayExpression', 'ObjectExpression',
    'FunctionExpression', 'ArrowFunctionExpression', 'UnaryExpression', 'UpdateExpression',
    'BinaryExpression', 'AssignmentExpression', 'LogicalExpression', 'MemberExpression',
    'ConditionalExpression', 'CallExpression', 'NewExpression', 'SequenceExpression',
    'TemplateLiteral', 'TaggedTemplateExpression', 'ClassExpression', 'ChainExpression'];
const STMT = ['ExpressionStatement', 'BlockStatement', 'EmptyStatement', 'ReturnStatement',
    'LabeledStatement', 'BreakStatement', 'ContinueStatement', 'IfStatement', 'SwitchStatement',
    'ThrowStatement', 'TryStatement', 'WhileStatement', 'DoWhileStatement', 'ForStatement',
    'ForInStatement', 'ForOfStatement', 'FunctionDeclaration', 'VariableDeclaration', 'ClassDeclaration'];
// A binding or destructuring leaf: never a member expression.
const LEAF = ['Identifier', 'ObjectPattern', 'ArrayPattern', 'AssignmentPattern', 'RestElement'];

const POSITIONS = {
    expr: EXPR,
    stmt: STMT,
    // The callee of a call may be super (a constructor's super(...) call).
    callee: EXPR.concat(['Super']),
    // A member's object may be super only in a read with a plain name (checked below).
    object: EXPR.concat(['Super']),
    arrayElement: EXPR.concat(['SpreadElement']),
    argument: EXPR.concat(['SpreadElement']),
    objectProperty: ['Property', 'SpreadElement'],
    patternProperty: ['Property', 'RestElement'],
    // `x = ...`: a name, a member that is not on super, or a pattern of leaves.
    assignTarget: ['Identifier', 'MemberExpression', 'ObjectPattern', 'ArrayPattern'],
    // Compound and update writes: a name or a member that is not on super.
    simpleTarget: ['Identifier', 'MemberExpression'],
    leaf: LEAF,
    // A destructuring element: a leaf, or a hole in an array pattern.
    patternElement: LEAF,
    binding: ['Identifier', 'ObjectPattern', 'ArrayPattern'],
    param: LEAF,
    bindingId: ['Identifier'],
    label: ['Identifier'],
    name: ['Identifier'],
    key: ['Identifier', 'Literal'],
    forInit: EXPR.concat(['VariableDeclaration']),
    forHead: ['VariableDeclaration', 'Identifier', 'ObjectPattern', 'ArrayPattern'],
    arrowBody: EXPR.concat(['BlockStatement']),
    block: ['BlockStatement'],
    catchClause: ['CatchClause'],
    switchCase: ['SwitchCase'],
    declarator: ['VariableDeclarator'],
    classBody: ['ClassBody'],
    method: ['MethodDefinition'],
    methodValue: ['FunctionExpression'],
    quasi: ['TemplateElement'],
    template: ['TemplateLiteral'],
    chain: ['MemberExpression', 'CallExpression'],
};

const isBool = (v) => v === true || v === false;
const isFalse = (v) => v === false;
const isString = (v) => typeof v === 'string';
const oneOf = (list) => (v) => list.includes(v);

const UNARY = ['-', '+', '!', '~', 'typeof', 'void', 'delete'];
const BINARY = ['==', '!=', '===', '!==', '<', '<=', '>', '>=', '<<', '>>', '>>>', '+', '-', '*', '/',
    '%', '|', '^', '&', 'in', 'instanceof', '**'];
const ASSIGN = ['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '>>>=', '|=', '^=', '&=', '**='];

// One row per node type: child slots ('?' allows null, '[]' a list, '[?]' a list with
// holes) and scalar fields with their closed value checks.
const ROWS = {
    Program: { children: { body: '[]stmt' }, scalars: { sourceType: oneOf(['script']) } },
    ExpressionStatement: { children: { expression: 'expr' }, scalars: { directive: isString } },
    BlockStatement: { children: { body: '[]stmt' } },
    EmptyStatement: {},
    ReturnStatement: { children: { argument: '?expr' } },
    LabeledStatement: { children: { label: 'label', body: 'stmt' } },
    BreakStatement: { children: { label: '?label' } },
    ContinueStatement: { children: { label: '?label' } },
    IfStatement: { children: { test: 'expr', consequent: 'stmt', alternate: '?stmt' } },
    SwitchStatement: { children: { discriminant: 'expr', cases: '[]switchCase' } },
    SwitchCase: { children: { test: '?expr', consequent: '[]stmt' } },
    ThrowStatement: { children: { argument: 'expr' } },
    TryStatement: { children: { block: 'block', handler: '?catchClause', finalizer: '?block' } },
    CatchClause: { children: { param: '?binding', body: 'block' } },
    WhileStatement: { children: { test: 'expr', body: 'stmt' } },
    DoWhileStatement: { children: { body: 'stmt', test: 'expr' } },
    ForStatement: { children: { init: '?forInit', test: '?expr', update: '?expr', body: 'stmt' } },
    ForInStatement: { children: { left: 'forHead', right: 'expr', body: 'stmt' } },
    ForOfStatement: { children: { left: 'forHead', right: 'expr', body: 'stmt' }, scalars: { await: isFalse } },
    FunctionDeclaration: { children: { id: 'bindingId', params: '[]param', body: 'block' },
        scalars: { generator: isFalse, async: isFalse, expression: isFalse } },
    FunctionExpression: { children: { id: '?bindingId', params: '[]param', body: 'block' },
        scalars: { generator: isFalse, async: isFalse, expression: isFalse } },
    ArrowFunctionExpression: { children: { id: '?bindingId', params: '[]param', body: 'arrowBody' },
        scalars: { generator: isFalse, async: isFalse, expression: isBool } },
    VariableDeclaration: { children: { declarations: '[]declarator' }, scalars: { kind: oneOf(['var', 'let', 'const']) } },
    VariableDeclarator: { children: { id: 'binding', init: '?expr' } },
    ClassDeclaration: { children: { id: 'bindingId', superClass: '?expr', body: 'classBody' } },
    ClassExpression: { children: { id: '?bindingId', superClass: '?expr', body: 'classBody' } },
    ClassBody: { children: { body: '[]method' } },
    MethodDefinition: { children: { key: 'key', value: 'methodValue' },
        scalars: { kind: oneOf(['constructor', 'method', 'get', 'set']), static: isBool, computed: isBool } },
    Identifier: { scalars: { name: isString } },
    Literal: { scalars: { value: (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v) ||
        Object.prototype.toString.call(v) === '[object RegExp]', raw: isString,
    regex: (v) => !!v && isString(v.pattern) && isString(v.flags) } },
    ThisExpression: {},
    Super: {},
    ArrayExpression: { children: { elements: '[?]arrayElement' } },
    ObjectExpression: { children: { properties: '[]objectProperty' } },
    Property: { children: { key: 'key', value: 'expr' },
        scalars: { kind: oneOf(['init', 'get', 'set']), method: isBool, shorthand: isBool, computed: isBool } },
    SpreadElement: { children: { argument: 'expr' } },
    UnaryExpression: { children: { argument: 'expr' }, scalars: { operator: oneOf(UNARY), prefix: (v) => v === true } },
    UpdateExpression: { children: { argument: 'simpleTarget' }, scalars: { operator: oneOf(['++', '--']), prefix: isBool } },
    BinaryExpression: { children: { left: 'expr', right: 'expr' }, scalars: { operator: oneOf(BINARY) } },
    LogicalExpression: { children: { left: 'expr', right: 'expr' }, scalars: { operator: oneOf(['||', '&&', '??']) } },
    AssignmentExpression: { children: { left: 'assignTarget', right: 'expr' }, scalars: { operator: oneOf(ASSIGN) } },
    MemberExpression: { children: { object: 'object', property: 'expr' }, scalars: { computed: isBool, optional: isBool } },
    ConditionalExpression: { children: { test: 'expr', consequent: 'expr', alternate: 'expr' } },
    CallExpression: { children: { callee: 'callee', arguments: '[]argument' }, scalars: { optional: isBool } },
    NewExpression: { children: { callee: 'expr', arguments: '[]argument' } },
    SequenceExpression: { children: { expressions: '[]expr' } },
    TemplateLiteral: { children: { quasis: '[]quasi', expressions: '[]expr' } },
    TemplateElement: { scalars: { value: (v) => !!v && isString(v.raw), tail: isBool } },
    TaggedTemplateExpression: { children: { tag: 'expr', quasi: 'template' } },
    ChainExpression: { children: { expression: 'chain' } },
    ObjectPattern: { children: { properties: '[]patternProperty' } },
    ArrayPattern: { children: { elements: '[?]patternElement' } },
    AssignmentPattern: { children: { left: 'leaf', right: 'expr' } },
    RestElement: { children: { argument: 'leaf' } },
};

// Fields every node carries that hold no syntax.
const POSITION_FIELDS = new Set(['type', 'start', 'end', 'loc', 'range']);

function parseSlot(spec) {
    const list = spec.startsWith('[');
    const holes = spec.startsWith('[?]');
    const optional = spec.startsWith('?');
    const position = spec.replace(/^\[\?\]|^\[\]|^\?/, '');
    if (!POSITIONS[position]) throw new Error('allocation syntax table: unknown position ' + position);
    return { list, holes, optional, position };
}

const TABLE = {};
for (const type of Object.keys(ROWS)) {
    const row = ROWS[type];
    const children = {};
    for (const key of Object.keys(row.children || {})) children[key] = parseSlot(row.children[key]);
    TABLE[type] = { children, scalars: row.scalars || {} };
}

// Context-dependent rules a row alone cannot state. Each returns true to refuse.
function refusedInContext(node, position) {
    if (node.type === 'MemberExpression' && node.object.type === 'Super') {
        // super is read only by a plain name, and never written.
        if (node.computed) return true;
        if (position === 'assignTarget' || position === 'simpleTarget') return true;
    }
    if (node.type === 'Property' && position === 'patternProperty' && node.kind !== 'init') return true;
    if (node.type === 'Property' && !node.computed && node.key.type !== 'Identifier' && node.key.type !== 'Literal') return true;
    if (node.type === 'MethodDefinition' && !node.computed && node.key.type !== 'Identifier' && node.key.type !== 'Literal') return true;
    if (node.type === 'UnaryExpression' && node.operator === 'delete' &&
        node.argument.type === 'MemberExpression' && node.argument.object.type === 'Super') return true;
    if (node.type === 'Literal' && (node.bigint !== undefined || typeof node.value === 'bigint')) return true;
    return false;
}

// Some slots change position with the node's own flags: a computed key is an
// expression, a plain member property is a name, a pattern property's value is a leaf,
// an object literal method or accessor holds a function, and only a top-level `=`
// may take a pattern.
function slotPosition(node, key, slot, parentPosition) {
    if ((key === 'key' && (node.type === 'Property' || node.type === 'MethodDefinition')))
        return node.computed ? 'expr' : 'key';
    if (node.type === 'MemberExpression' && key === 'property') return node.computed ? 'expr' : 'name';
    if (node.type === 'Property' && key === 'value') {
        if (parentPosition === 'patternProperty') return 'leaf';
        if (node.method || node.kind !== 'init') return 'methodValue';
    }
    if (node.type === 'AssignmentExpression' && key === 'left' && node.operator !== '=') return 'simpleTarget';
    return slot.position;
}

// The first form outside the table, as { type, key } (key is the slot or field that
// held it), or null when every node is in the table.
function findUnsupported(root) {
    const stack = [[root, 'stmt', 'Program', null]];
    if (!root || root.type !== 'Program') return { type: root && root.type, key: 'root' };
    stack[0][1] = 'program';
    while (stack.length > 0) {
        const [node, position, , slotKey] = stack.pop();
        if (!node || typeof node !== 'object' || typeof node.type !== 'string')
            return { type: typeof node, key: slotKey };
        const row = TABLE[node.type];
        if (!row) return { type: node.type, key: slotKey };
        if (position !== 'program' && !POSITIONS[position].includes(node.type))
            return { type: node.type, key: slotKey };
        if (position === 'program' && node.type !== 'Program') return { type: node.type, key: slotKey };
        if (refusedInContext(node, position)) return { type: node.type, key: slotKey };
        for (const field of Object.keys(node)) {
            if (POSITION_FIELDS.has(field)) continue;
            const slot = row.children[field];
            if (slot) {
                const value = node[field];
                const at = slotPosition(node, field, slot, position);
                if (slot.list) {
                    if (!Array.isArray(value)) return { type: node.type, key: field };
                    for (let i = value.length - 1; i >= 0; i--) {
                        if (value[i] === null && slot.holes) continue;
                        stack.push([value[i], at, node.type, field]);
                    }
                } else if (value === null || value === undefined) {
                    if (!slot.optional) return { type: node.type, key: field };
                } else stack.push([value, at, node.type, field]);
                continue;
            }
            const check = row.scalars[field];
            if (!check || !check(node[field])) return { type: node.type, key: field };
        }
    }
    return null;
}

function assertAllocationSyntax(ast) {
    if (findUnsupported(ast) !== null) throw new AllocationSyntaxError();
}

module.exports = {
    ALLOCATION_SYNTAX_ROWS: ROWS, ALLOCATION_SYNTAX_POSITIONS: POSITIONS, ALLOCATION_SYNTAX_REFUSAL: REFUSAL_MESSAGE,
    AllocationSyntaxError, findUnsupported, assertAllocationSyntax,
};
