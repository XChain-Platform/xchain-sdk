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

const { SDKContractError } = require('../utils/errors.js');
const { lintSource, findFloatWarnings } = require('./lint-core.js');
const abiCore = require('./abi-core.js');
const {
    loadAcorn,
    loadAcornWalk,
    META_VERDICTS,
    META_NAME_MAX_BYTES,
    META_DESCRIPTION_MAX_BYTES,
    META_VERSION_MAX_BYTES,
    isValidMetaText,
} = require('./utils/meta_literals.js');

// 64KB contract source code limit. Canonical value in
// xchain-documentation/protocol/constants.js (MAX_CODE_SIZE), also enforced by
// the indexer (DEPLOY) and the VM isolate limit. Imported from validator.js
// (the parity-guarded SDK copy) so the two SDK entry points cannot diverge.
const { MAX_CODE_SIZE } = require('../protocol/validator.js');
const { meteredSizeFinding } = require('./metered_size_preflight.js');
const { allocationSyntaxWarning } = require('./allocation_syntax_preflight.js');
const { sourceGas } = require('./metering/source_price.js');
const { installMethods } = require('../utils/install_methods.js');

class ContractUtils {

    // base64-encode UTF-8 contract source code for DEPLOY payloads (1.33x vs hex's 2x;
    // base64's alphabet has no '|' so it is safe in the pipe-delimited action string).
    encode(sourceCode) {
        if (typeof sourceCode !== 'string')
            throw new SDKContractError('CODE_ENCODING_FAILED', 'Contract source must be a string');
        return Buffer.from(sourceCode, 'utf8').toString('base64');
    }

    // base64-decode back to UTF-8 source for inspection
    decode(b64String) {
        if (typeof b64String !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64String))
            throw new SDKContractError('CODE_ENCODING_FAILED', 'Invalid base64 string');
        return Buffer.from(b64String, 'base64').toString('utf8');
    }

    // Pre-flight syntax/rule validation (no V8 / isolated-vm required). Runs every
    // acorn-coverable deploy check via the vendored lint_core, so a valid result here
    // means the contract clears the lint rules of the indexer's syntax gate. The V8-only
    // step-1 compile can only run at deploy/CLI. This check names no chain, so what only
    // some chains refuse (the meter's syntax table, the metered size) is a warning.
    // Returns { valid, error?, warnings? } (back-compat shape; error = first error).
    validate(sourceCode) {
        if (typeof sourceCode !== 'string')
            return { valid: false, error: 'Contract source must be a string' };

        // Check code size first (SDK-side guard; mirrors MAX_CODE_SIZE)
        let sizeCheck = this.checkCodeSize(sourceCode);
        if (!sizeCheck.withinLimit)
            return { valid: false, error: 'Contract code exceeds ' + MAX_CODE_SIZE + ' byte limit (' + sizeCheck.bytes + ' bytes)' };

        let { errors, warnings } = lintSource(sourceCode);
        const size = meteredSizeFinding(sourceCode);
        if (size) warnings.push(size);
        const syntax = errors.length === 0 ? allocationSyntaxWarning(sourceCode) : null;
        if (syntax) warnings.push(syntax);
        let warns = warnings.map((w) => w.message);
        if (errors.length > 0)
            return { valid: false, error: errors[0].message, warnings: warns.length > 0 ? warns : undefined };

        return { valid: true, warnings: warns.length > 0 ? warns : undefined };
    }

    // Detect float literal usage in contract source. Delegates to the vendored
    // lint_core so the warning text matches the VM / deploy path exactly.
    // Returns array of warning strings.
    checkFloatUsage(sourceCode) {
        if (typeof sourceCode !== 'string') return [];
        return findFloatWarnings(sourceCode).map((w) => w.message);
    }

    // Check if contract source is within the 64KB byte limit
    checkCodeSize(sourceCode) {
        let bytes = Buffer.byteLength(String(sourceCode), 'utf8');
        return {
            bytes: bytes,
            withinLimit: bytes <= MAX_CODE_SIZE,
            limit: MAX_CODE_SIZE
        };
    }

    // Count C-style `for (init; test; update)` statements: the loops the VM
    // double-charges per iteration (body + update expression). for-in / for-of /
    // while / do-while have no update slot and are excluded. Prefers an AST walk;
    // degrades to a header-shape regex when acorn is unavailable.
    countForStatements(sourceCode) {
        let code = String(sourceCode);
        let parser = loadAcorn();
        let walker = loadAcornWalk();
        if (parser && walker) {
            try {
                let ast = parser.parse(code, { ecmaVersion: 2020, sourceType: 'script', locations: false });
                let count = 0;
                walker.simple(ast, { ForStatement() { count++; } });
                return count;
            } catch (e) {
                // Unparseable source; fall through to the regex approximation.
            }
        }
        // Fallback: a C-style `for` header contains semicolons; for-in / for-of
        // headers do not. Match `for (` up to the first `;` in the header.
        return (code.match(/\bfor\s*\([^;{)]*;/g) || []).length;
    }

    // Heuristic gas limit suggestion based on code size and complexity. With
    // opts.allocationMeter it includes what every run pays for its source under that meter.
    suggestGasLimit(sourceCode, opts = {}) {
        let code = String(sourceCode);
        let bytes = Buffer.byteLength(code, 'utf8');

        // Base cost: deployment overhead
        let base = 50000;

        // Per-byte cost for code storage
        let perByte = bytes * 10;

        // Complexity heuristics
        let loops = (code.match(/\b(for|while|do)\b/g) || []).length;
        let functions = (code.match(/\bfunction\b/g) || []).length;
        let emits = (code.match(/xchain\.emit\./g) || []).length;
        let stateOps = (code.match(/xchain\.state\./g) || []).length;

        // Indexed `for` loops cost ~2x per iteration vs while / do-while / for-in /
        // for-of. The VM's gas-metering transform injects a charge for BOTH the loop
        // body AND the update expression. `for (...; i++)` is metered as
        // `for (...; (__gas(1), i++))`, so each iteration is charged twice. Loops
        // without an update slot are charged once. Count each C-style `for` an extra
        // time so its estimated budget reflects the doubled charge.
        let forLoops = this.countForStatements(code);

        let complexity = ((loops + forLoops) * 20000) + (functions * 5000) + (emits * 5000) + (stateOps * 2000);

        const sourcePriceKnown = opts && typeof opts.allocationMeter === 'boolean';
        let source = opts && opts.allocationMeter ? sourceGas(code) : 0;
        let suggested = base + perByte + complexity + source;

        // Round up to nearest 10000
        suggested = Math.ceil(suggested / 10000) * 10000;

        // Cap at reasonable ceiling
        if (suggested > 1000000) suggested = 1000000;

        let rationale = bytes + ' bytes, ' + functions + ' functions, ' + loops + ' loops (' +
            forLoops + ' indexed for, charged 2x/iteration), ' +
            emits + ' emit calls, ' + stateOps + ' state ops' + (source ? ', ' + source + ' gas for the source' : '');

        return Object.assign({ suggested, rationale }, sourcePriceKnown ? { sourceGas: source } : {});
    }

    // Extract the optional self-declared `abi` metadata block from contract
    // source (spec: xchain-documentation/protocol/contract-abi.md). Fail-closed:
    // a dynamic or structurally wrong abi/version/methods returns null, while a
    // malformed SINGLE method entry drops only that method. The abi is display
    // metadata only, never validated against the code and never consensus.
    //
    // Delegates to the vendored ./abi-core.js (canonical copy:
    // xchain-explorer/src/contract/abi_core.js; byte-identity enforced by the
    // abi-core-drift unit test and the root bin/ci-all.sh guard).
    // Returns { version, methods } | null. Never throws.
    parseAbi(sourceCode) {
        return abiCore.parseAbi(sourceCode);
    }

}

installMethods(ContractUtils.prototype, require('./utils/exported_meta.js'));

module.exports = Object.assign(ContractUtils, {
    // Re-export so parity/drift guards can assert this entry point rides the same
    // (validator-sourced) cap; see test/unit/contract/protocol_size_caps.test.js.
    MAX_CODE_SIZE,

    // The frozen CONTRACT_MANIFEST meta strings and the client-side grammar, exported
    // so a caller (and the deploy seams in XChainSDK / walletSession) can compare
    // against the exact consensus token instead of re-typing it.
    META_VERDICTS,
    META_NAME_MAX_BYTES,
    META_DESCRIPTION_MAX_BYTES,
    META_VERSION_MAX_BYTES,
    isValidMetaText,
});
