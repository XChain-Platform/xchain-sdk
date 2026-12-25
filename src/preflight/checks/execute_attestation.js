'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const acorn = require('acorn');
const walk = require('acorn-walk');
const { FINDING_CODES } = require('../constants.js');
const { resolveSdkNetwork } = require('../sdk_network.js');
const { CONTRACT_ECMA_VERSION, findModuleExports } = require('../../contract/abi-core.js');
const { checkMisc } = require('./misc.js');
const { checkExecuteNativeGas } = require('./execute_native_gas.js');

const REFUSAL = 'Attestation requests are answered only for contracts on Bitcoin. '
    + 'This call would use gas and get no answer.';

// Providers the mainnet validators do not answer yet. Remove this list, warnUnanswered
// and ATTESTATION_UNANSWERED once they do.
const UNANSWERED_ON_BITCOIN_MAINNET = Object.freeze(['llm']);

function emittedAttestations(preview) {
    const emissions = preview && preview.simulation && preview.simulation.emittedActions;
    if (!Array.isArray(emissions)) return null;
    return emissions.filter((entry) => entry && String(entry.action || '').toUpperCase() === 'ATTEST');
}

function functionBindings(ast) {
    const bindings = new Map();
    for (const node of ast.body || []) {
        if (node.type === 'FunctionDeclaration' && node.id && node.id.name) {
            bindings.set(node.id.name, node);
            continue;
        }
        if (node.type !== 'VariableDeclaration') continue;
        for (const declaration of node.declarations || []) {
            const init = declaration.init;
            if (declaration.id && declaration.id.type === 'Identifier' && init
                && (init.type === 'FunctionExpression' || init.type === 'ArrowFunctionExpression'))
                bindings.set(declaration.id.name, init);
        }
    }
    return bindings;
}

function propertyName(member) {
    if (!member || member.type !== 'MemberExpression') return null;
    if (!member.computed && member.property && member.property.type === 'Identifier')
        return member.property.name;
    if (member.computed && member.property && member.property.type === 'Literal'
        && typeof member.property.value === 'string') return member.property.value;
    return null;
}

function isAttestationRequest(call) {
    const request = call && call.type === 'CallExpression' ? call.callee : null;
    if (propertyName(request) !== 'request') return false;
    const namespace = request.object;
    if (propertyName(namespace) !== 'attestation') return false;
    const root = namespace.object;
    return root && root.type === 'Identifier' && root.name === 'xchain';
}

function exportedMethod(ast, method, bindings) {
    const exported = findModuleExports(ast);
    if (!exported) return null;
    if (exported.type === 'FunctionExpression' || exported.type === 'ArrowFunctionExpression')
        return method === 'default' ? exported : null;
    if (exported.type !== 'ObjectExpression') return null;
    for (const property of exported.properties || []) {
        if (!property || property.type !== 'Property' || property.computed) continue;
        const key = property.key && (property.key.name || property.key.value);
        if (String(key) !== method) continue;
        const value = property.value;
        if (value && (value.type === 'FunctionExpression' || value.type === 'ArrowFunctionExpression')) return value;
        if (value && value.type === 'Identifier') return bindings.get(value.name) || null;
    }
    return null;
}

function methodMayRequestAttestation(source, method) {
    let ast;
    try {
        ast = acorn.parse(String(source), {
            ecmaVersion: CONTRACT_ECMA_VERSION,
            sourceType: 'script',
        });
    } catch (error) {
        return null;
    }
    const bindings = functionBindings(ast);
    const entry = exportedMethod(ast, method, bindings);
    if (!entry) return null;
    const seen = new Set();
    function scans(node) {
        if (!node || seen.has(node)) return false;
        seen.add(node);
        let found = false;
        const helpers = new Set();
        walk.simple(node, {
            CallExpression(call) {
                if (isAttestationRequest(call)) found = true;
                else if (call.callee && call.callee.type === 'Identifier') helpers.add(call.callee.name);
            },
        });
        if (found) return true;
        for (const name of helpers) {
            if (scans(bindings.get(name))) return true;
        }
        return false;
    }
    return scans(entry);
}

function callParams(ctx) {
    const raw = ctx.params.PARAMS;
    if (raw === undefined || raw === null || raw === '') return [];
    return Array.isArray(raw) ? raw.map(String) : [String(raw)];
}

function unsupportedPlane(ctx) {
    const plane = resolveSdkNetwork(ctx.sdk);
    if (!plane || (plane.coin !== 'DOGE' && plane.coin !== 'LTC')) return null;
    // Keep regtest available for deterministic VM fixtures.
    if (plane.network !== 'mainnet' && plane.network !== 'testnet') return null;
    return plane;
}

async function sourceFallback(ctx, contractIndex, method, why) {
    const source = await ctx.fetch(FINDING_CODES.ATTESTATION_BITCOIN_ONLY,
        ['source', contractIndex], () => ctx.sdk.explorer.getContract(contractIndex));
    if (!source.ok) {
        ctx.addUnverified(FINDING_CODES.ATTESTATION_BITCOIN_ONLY,
            why + '; the contract source lookup also failed, so pre-flight cannot tell whether this call asks for an attestation');
        return;
    }
    const code = source.value && source.value.code;
    if (typeof code !== 'string') {
        ctx.addUnverified(FINDING_CODES.ATTESTATION_BITCOIN_ONLY,
            why + '; the contract response did not include source code, so pre-flight cannot tell whether this call asks for an attestation');
        return;
    }
    const possible = methodMayRequestAttestation(code, method);
    if (possible === null) {
        ctx.addUnverified(FINDING_CODES.ATTESTATION_BITCOIN_ONLY,
            why + '; the selected method could not be identified in the contract source, so pre-flight cannot tell whether this call asks for an attestation');
        return;
    }
    if (possible) {
        ctx.addFinding(FINDING_CODES.ATTESTATION_BITCOIN_ONLY, 'warning',
            why + '; the selected method can call xchain.attestation.request(). '
            + 'Attestation requests are answered only for contracts on Bitcoin. This call may use gas and get no answer.',
            { contractIndex, method, evidence: 'contract-source' });
    }
}

function simulateCall(ctx, check, contractIndex, method) {
    return ctx.fetch(check, ['simulation', contractIndex, method, ...callParams(ctx)], () => {
        if (typeof ctx.sdk.explorer.simulateContractCall !== 'function')
            throw new Error('the explorer client does not support read-only contract simulation');
        return ctx.sdk.explorer.simulateContractCall(contractIndex, {
            method,
            params: callParams(ctx),
            caller: ctx.source || null,
        }, { noRetry: true });
    });
}

// Advisory only: the chain accepts the request, it just expires with no answer.
async function warnUnanswered(ctx) {
    const plane = resolveSdkNetwork(ctx.sdk);
    if (!UNANSWERED_ON_BITCOIN_MAINNET.length || !plane
        || plane.coin !== 'BTC' || plane.network !== 'mainnet') return;
    const contractIndex = ctx.field('CONTRACT_ACTION_INDEX');
    const method = ctx.field('METHOD');
    const simulation = await simulateCall(ctx, FINDING_CODES.ATTESTATION_UNANSWERED, contractIndex, method);
    if (!simulation.ok) return;
    const unanswered = (emittedAttestations(simulation.value) || []).filter((entry) =>
        entry.params && UNANSWERED_ON_BITCOIN_MAINNET.includes(entry.params.providerId));
    if (!unanswered.length) return;
    ctx.addFinding(FINDING_CODES.ATTESTATION_UNANSWERED, 'warning',
        'This call asks for an llm attestation, and the validators do not answer llm requests on mainnet yet. '
        + 'The request will be accepted and then expire: its request fee is returned, the gas is not.',
        { contractIndex, method, attestationRequests: unanswered.length, evidence: 'contract-simulation' },
        'dryrun');
}

async function checkExecuteAttestation(ctx) {
    await checkExecuteNativeGas(ctx);
    await warnUnanswered(ctx);
    const plane = unsupportedPlane(ctx);
    if (!plane) return checkMisc(ctx);

    const contractIndex = ctx.field('CONTRACT_ACTION_INDEX');
    const method = ctx.field('METHOD');
    const simulation = await simulateCall(ctx, FINDING_CODES.ATTESTATION_BITCOIN_ONLY, contractIndex, method);

    if (simulation.ok) {
        const attestations = emittedAttestations(simulation.value);
        if (attestations && attestations.length > 0) {
            ctx.addFinding(FINDING_CODES.ATTESTATION_BITCOIN_ONLY, 'error', REFUSAL, {
                coin: plane.coin,
                network: plane.network,
                contractIndex,
                method,
                attestationRequests: attestations.length,
                evidence: 'contract-simulation',
            }, 'dryrun');
        } else if (attestations === null) {
            await sourceFallback(ctx, contractIndex, method,
                'the read-only contract simulation returned no emitted-action list');
        } else if (ctx.commandIndex !== null && ctx.commandIndex !== undefined) {
            await sourceFallback(ctx, contractIndex, method,
                'the standalone contract simulation cannot apply earlier commands in this batch');
        }
    } else {
        await sourceFallback(ctx, contractIndex, method,
            'the public EXECUTE dry run declines VM actions and read-only contract simulation was unavailable');
    }

    return checkMisc(ctx);
}

module.exports = {
    REFUSAL,
    emittedAttestations,
    methodMayRequestAttestation,
    checkExecuteAttestation,
};
