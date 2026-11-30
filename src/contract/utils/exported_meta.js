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
 *
 * XChain Platform SDK - Contract Utilities
 *
 * Authoring helpers for VM smart contracts: base64 encoding, syntax
 * validation, float detection, code size checks, gas estimation.
 *
 * These are pure functions with no dependency on isolated-vm.
 *
 * validate() / checkFloatUsage() delegate to src/contract/lint-core.js, a
 * BYTE-IDENTICAL vendored copy of xchain-vm/src/lint-core.js, so the SDK's
 * pre-flight verdict matches the indexer's deploy-time validation exactly
 * (no false greens). lint-core.js is one file of a larger vendored set; the
 * authoritative list is VENDORED_FILES / VENDORED_DIRS in
 * test/unit/contract/contract_parity.test.js, whose sha256 guard fails the
 * build on drift. Re-sync by copying from xchain-vm/src/, never by editing
 * the vendored copies here.
 * lint-core pulls acorn/acorn-walk/astring (pure JS, browser-safe hard deps),
 * never isolated-vm.
 *
 ********************************************************************/

const {
    loadAcorn,
    loadAcornWalk,
    META_VERDICTS,
    META_NAME_MAX_BYTES,
    META_DESCRIPTION_MAX_BYTES,
    META_VERSION_MAX_BYTES,
    isValidMetaText,
    readMetaLiterals,
} = require('./meta_literals.js');

const UNKNOWN_VALUE = Object.freeze({});

function makeValue(node) {
    return { node, properties: new Map(), invalid: false, metaWrites: 0 };
}

function staticPropertyName(node) {
    if (!node || node.type !== 'MemberExpression') return null;
    let property = node.property;
    if (!node.computed && property && property.type === 'Identifier') return property.name;
    return node.computed && property && property.type === 'Literal' ? String(property.value) : null;
}

function assignValue(left, right, state) {
    if (left.type === 'Identifier') return state.bindings.set(left.name, right);
    let base = left.type === 'MemberExpression' ? evaluateValue(left.object, state) : UNKNOWN_VALUE;
    let name = staticPropertyName(left);
    if (base === UNKNOWN_VALUE || name === null || !base.properties) {
        state.uncertain = true;
        return;
    }
    if (base === state.moduleValue && name === 'exports') {
        state.exportObserved = true;
        state.exportWrites += 1;
    } else if (base === state.initialExports && name === 'meta') {
        state.exportObserved = true;
    }
    if (name === 'meta' && ++base.metaWrites > 1) base.invalid = true;
    if (name === 'name' || name === 'description' || name === 'version') base.invalid = true;
    base.properties.set(name, right);
}

function evaluateValue(node, state) {
    if (!node) return UNKNOWN_VALUE;
    if (node.type === 'Identifier') return state.bindings.get(node.name) || UNKNOWN_VALUE;
    if (node.type === 'ObjectExpression') {
        let value = makeValue(node);
        for (let property of node.properties) {
            if (property.type !== 'Property' || property.computed) {
                value.invalid = true;
                continue;
            }
            let name = property.key.type === 'Identifier' ? property.key.name : String(property.key.value);
            let child = property.kind === 'init' && !property.method
                && !(name === 'meta' && property.value.type === 'Identifier' && !property.shorthand)
                ? evaluateValue(property.value, state) : UNKNOWN_VALUE;
            value.properties.set(name, child);
        }
        return value;
    }
    if (node.type === 'MemberExpression') {
        let base = evaluateValue(node.object, state);
        let name = staticPropertyName(node);
        return base !== UNKNOWN_VALUE && name !== null && base.properties.has(name)
            ? base.properties.get(name) : UNKNOWN_VALUE;
    }
    if (node.type === 'AssignmentExpression' && node.operator === '=') {
        let right = evaluateValue(node.right, state);
        assignValue(node.left, right, state);
        return right;
    }
    if (node.type === 'SequenceExpression') {
        let value = UNKNOWN_VALUE;
        for (let expression of node.expressions) value = evaluateValue(expression, state);
        return value;
    }
    return UNKNOWN_VALUE;
}

function resolveExportedMeta(ast) {
    let initialExports = makeValue(null);
    let moduleValue = makeValue(null);
    moduleValue.properties.set('exports', initialExports);
    let state = {
        bindings: new Map([['module', moduleValue], ['exports', initialExports]]),
        uncertain: false,
        moduleValue,
        initialExports,
        exportObserved: false,
        exportWrites: 0
    };
    for (let statement of ast.body) {
        if (statement.type === 'FunctionDeclaration' && statement.id)
            state.bindings.set(statement.id.name, makeValue(statement));
    }
    for (let statement of ast.body) {
        if (statement.type === 'FunctionDeclaration' || statement.type === 'EmptyStatement') continue;
        if (statement.type === 'ExpressionStatement') {
            if (evaluateValue(statement.expression, state) === UNKNOWN_VALUE
                && /^(Call|New)Expression$/.test(statement.expression.type)) state.uncertain = true;
        } else if (statement.type === 'VariableDeclaration') {
            for (let declaration of statement.declarations) {
                if (declaration.id.type !== 'Identifier') {
                    state.uncertain = true;
                } else {
                    if (declaration.init && /^(Call|New)Expression$/.test(declaration.init.type))
                        state.uncertain = true;
                    state.bindings.set(declaration.id.name, evaluateValue(declaration.init, state));
                }
            }
        } else {
            state.uncertain = true;
        }
    }
    let exported = moduleValue.properties.get('exports');
    if (!state.exportObserved || state.exportWrites > 1 || state.uncertain || exported === UNKNOWN_VALUE
        || !exported || !exported.properties || exported.invalid) return { status: 'undecidable' };
    if (!exported.properties.has('meta')) return { status: 'absent' };
    let meta = exported.properties.get('meta');
    if (meta === UNKNOWN_VALUE || !meta || !meta.node || meta.node.type !== 'ObjectExpression' || meta.invalid)
        return { status: 'undecidable' };
    return readMetaLiterals(meta.node);
}

module.exports = {
    // The contract's exported callable method names (the `module.exports = { fn... }`
    // surface). Acorn-only (no V8 / isolate); returns [] on unparseable source or
    // when acorn is unavailable. SDK-local on purpose: this powers a client-side
    // deploy nudge (a contract exporting `initialize` with no CONSTRUCTOR_PARAMS),
    // so it must NOT edit the byte-identity-locked consensus lint_core. Mirrors that
    // primitive's findExportsObject logic (same ES2020 pin) so the view matches.
    getExportedMethodNames(sourceCode) {
        let parser = loadAcorn();
        let walker = loadAcornWalk();
        if (!parser || !walker) return [];
        let ast;
        try {
            ast = parser.parse(String(sourceCode), { ecmaVersion: 2020, sourceType: 'script', locations: false });
        } catch (e) {
            return [];
        }
        let obj = null;
        walker.simple(ast, {
            AssignmentExpression(node) {
                if (obj) return;
                let l = node.left;
                if (l && l.type === 'MemberExpression' && !l.computed
                    && l.object && l.object.type === 'Identifier' && l.object.name === 'module'
                    && l.property && l.property.name === 'exports'
                    && node.right && node.right.type === 'ObjectExpression')
                    obj = node.right;
            }
        });
        let names = [];
        if (obj) {
            for (let p of obj.properties) {
                if (p.type !== 'Property' || p.computed) continue;
                let key = p.key && (p.key.name || p.key.value);
                let v = p.value;
                if (key && v && (v.type === 'FunctionExpression' || v.type === 'ArrowFunctionExpression'))
                    names.push(String(key));
            }
        }
        return names;
    },

    // Static read of a contract's exported `meta` (contract identity: name,
    // description, version). Same acorn walk shape as getExportedMethodNames
    // (ES2020, script), and the same SDK-local rule: never lint_core.
    //
    // Returns exactly one of:
    //   { status: 'present', name, description, version, computed[], nonStringLiteral[], line }
    //        a `meta` object literal was found; each field is its string literal, or
    //        null when the key is absent or its value is not a string literal.
    //        `computed` names the keys whose value is a non-literal expression (the
    //        chain evaluates those, so they advise rather than refuse);
    //        `nonStringLiteral` names keys whose literal value is not a string.
    //   { status: 'absent' }
    //        a literal export shape was found and it carries no `meta`: this is the
    //        one outcome that proves the chain will answer "meta required".
    //   { status: 'undecidable' }
    //        acorn is unavailable, the source does not parse, no literal export shape
    //        was found (module.exports = function(){}, an exports.foo surface, a
    //        factory), `meta` is not an object literal, or the object uses a spread
    //        or a computed key. The chain evaluates it at deploy; the SDK does not guess.
    // Never throws.
    getExportedMeta(sourceCode) {
        let parser = loadAcorn();
        let walker = loadAcornWalk();
        if (!parser || !walker) return { status: 'undecidable' };
        let ast;
        try {
            ast = parser.parse(String(sourceCode), { ecmaVersion: 2020, sourceType: 'script', locations: true });
        } catch (e) {
            return { status: 'undecidable' };
        }

        return resolveExportedMeta(ast);
    },

    // Pre-flight verdict for contract identity, shared by every SDK deploy seam
    // (sdk.deploy's lint, walletSession.deploy/deployChunk's preflight).
    // Returns { error: string|null, advisories: string[] }: `error` is the exact
    // consensus string the chain would write, and is non-null ONLY for a shape the
    // static read PROVES wrong (no meta at all, or a failing string literal).
    // Everything the walk cannot see becomes an advisory, so the SDK never refuses a
    // deploy the chain would accept. Never throws.
    checkExportedMeta(sourceCode) {
        let read = this.getExportedMeta(sourceCode);
        let advisories = [];

        if (read.status === 'undecidable') {
            return {
                error: null,
                advisories: ['contract identity (meta) could not be read statically; the chain evaluates ' +
                    'meta at deploy, and CONTRACT_META_REQUIRED rejects a contract whose evaluated meta ' +
                    'has no valid name and description']
            };
        }

        if (read.status === 'absent') {
            return {
                error: META_VERDICTS.REQUIRED,
                advisories: []
            };
        }

        let computed = read.computed || [];
        if (computed.length) {
            advisories.push('contract identity: meta.' + computed.join(', meta.') +
                (computed.length > 1 ? ' are ' : ' is ') +
                'a computed expression, so the SDK cannot check it here; the chain evaluates meta at ' +
                'deploy and CONTRACT_META_REQUIRED judges the evaluated value (string literals are ' +
                'recommended, so what you read is what the chain records)');
        }

        // Rows 5-7 of spec 2.3, in order: first failure wins, so the caller sees the
        // same string the chain would write.
        if (!computed.includes('name') && !isValidMetaText(read.name, META_NAME_MAX_BYTES, false))
            return { error: META_VERDICTS.NAME, advisories };
        if (!computed.includes('description') && !isValidMetaText(read.description, META_DESCRIPTION_MAX_BYTES, true))
            return { error: META_VERDICTS.DESCRIPTION, advisories };
        // `version` is optional: judged only when the key is present with a literal
        // value (a string that fails the grammar, or a literal that is not a string).
        let versionLiteralPresent = read.version !== null || (read.nonStringLiteral || []).includes('version');
        if (!computed.includes('version') && versionLiteralPresent
            && !isValidMetaText(read.version, META_VERSION_MAX_BYTES, false))
            return { error: META_VERDICTS.VERSION, advisories };

        return { error: null, advisories };
    },
};
