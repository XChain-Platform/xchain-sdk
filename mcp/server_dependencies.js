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
 ********************************************************************/

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

// SDK pieces the MCP server needs, resolved for both lives the server leads:
// installed from npm (xchain-mcp depends on @dankest-llc/xchain-sdk, so the named
// deep require wins) and in-repo under xchain-sdk/mcp/ (no installed copy of the
// package exists, so fall back to the sibling source tree). This file ships in the
// package allowlist beside server.js, which requires it at load.

function resolveFirst(ids) {
    for (const id of ids) {
        try { return require.resolve(id); } catch (err) {
            if (!err || !['MODULE_NOT_FOUND', 'ERR_PACKAGE_PATH_NOT_EXPORTED'].includes(err.code)) throw err;
        }
    }
    return null;
}

function requireFirst(ids) {
    const resolved = resolveFirst(ids);
    if (!resolved) throw new Error(`Cannot resolve any dependency candidate: ${ids.join(', ')}`);
    return require(resolved);
}

// Deep require on purpose: the server needs only the class, not index.js and its
// REPL/ws baggage.
const XChainSDKClass = requireFirst([
    '@dankest-llc/xchain-sdk/src/XChainSDK/index.js',
    '../src/XChainSDK/index.js',
]);

// The ceiling gate must apply the evaluator's own notion of an enforceable cap,
// not a second one. Older SDK packages still load for read-only MCP use, while
// buildCapValidator below refuses wallet writes when strict validation is absent.
const { hasEnforceableCap } = requireFirst([
    '@dankest-llc/xchain-sdk/src/cosigner/policyEvaluator.js',
    '../src/cosigner/policy_evaluator.js',
]);
const invalidCapEntries = optional([
    '@dankest-llc/xchain-sdk/src/cosigner/policyEvaluator.js',
    '../src/cosigner/policy_evaluator.js',
], 'invalidCapEntries');
const describeInvalidCapEntries = optional([
    '@dankest-llc/xchain-sdk/src/cosigner/policyEvaluator.js',
    '../src/cosigner/policy_evaluator.js',
], 'describeInvalidCapEntries');

// Optional dependencies can be absent from older SDK packages. Propagate load
// errors from a resolved module.
function optional(ids, member) {
    const resolved = resolveFirst(ids);
    if (!resolved) return null;
    const loaded = require(resolved);
    return member ? loaded[member] : loaded;
}

function buildCapValidator(findInvalid, describeInvalid) {
    return (policy) => {
        if (typeof findInvalid !== 'function' || typeof describeInvalid !== 'function')
            throw new Error('mcp wallet requires SDK cap-value validation support before wallet writes are enabled (fail-closed)');
        const badCaps = findInvalid(policy);
        if (badCaps.length)
            throw new Error('mcp wallet policy cap values must be canonical non-negative decimals: '
                + describeInvalid(badCaps));
    };
}

const validatePolicyCaps = buildCapValidator(invalidCapEntries, describeInvalidCapEntries);

function usageStateFiles(policy, coin, address) {
    const legacy = policy.stateFile
        || path.join(os.homedir(), '.xchain', `agent-usage-${address}.json`);
    if (!policy.stateFile) {
        return {
            legacy,
            perCoin: path.join(os.homedir(), '.xchain', `agent-usage-${coin}-${address}.json`),
        };
    }
    const parsed = path.parse(legacy);
    return {
        legacy,
        perCoin: path.join(parsed.dir, `${parsed.name}.${coin}${parsed.ext}`),
    };
}

function seedUsageState(legacy, perCoin) {
    if (fs.existsSync(perCoin) || !fs.existsSync(legacy)) return;
    fs.mkdirSync(path.dirname(perCoin), { recursive: true });
    try {
        fs.copyFileSync(legacy, perCoin, fs.constants.COPYFILE_EXCL);
    } catch (error) {
        if (!error || error.code !== 'EEXIST') throw error;
    }
}

function agentSessionForCoin(sdk, wallet, coin) {
    const probe = sdk.agentSession(wallet.wif, wallet.policy);
    const state = usageStateFiles(wallet.policy, coin, probe.address);
    seedUsageState(state.legacy, state.perCoin);
    const policy = Object.assign({}, wallet.policy, { stateFile: state.perCoin });
    return sdk.agentSession(wallet.wif, policy);
}

function submissionErrorExtra(err) {
    const details = err && err.details;
    const txid = err && ((details && details.txid) || err.txid);
    if (!txid) return null;
    const rawBroadcast = details && details.broadcast !== undefined ? details.broadcast : err.broadcast;
    const broadcast = rawBroadcast === true || rawBroadcast === 'unknown' ? rawBroadcast : undefined;
    return Object.assign({ txid }, broadcast === undefined ? {} : { broadcast });
}

// The serialized-boundary halt gate submitAction crosses before the encoder is
// contacted; compose_action crosses it too.
const LifecycleManagerClass = optional([
    '@dankest-llc/xchain-sdk/src/carrier/lifecycle_manager.js',
    '../src/carrier/lifecycle_manager.js',
]);
// The mainnet launch gate submitAction runs first. An installed SDK old enough to
// lack this module has no launch gate in its own submitAction either, so compose
// and submit still refuse alike.
const assertMainnetLaunched = optional([
    '@dankest-llc/xchain-sdk/src/protocol/mainnet_launch.js',
    '../src/protocol/mainnet_launch.js',
], 'assertMainnetLaunched');
// AgentSession.validatePolicy: an installed SDK that predates the export still
// validates per call.
const AgentSessionClass = optional([
    '@dankest-llc/xchain-sdk/src/cosigner/agent_session.js',
    '../src/cosigner/agent_session.js',
]);

const valueDerivability = optional([
    '@dankest-llc/xchain-sdk/src/cosigner/policy/value_derivability.js',
    '../src/cosigner/policy/value_derivability.js',
]);
const LEGACY_UNBOUNDABLE = new Set([
    'SWEEP', 'AIRDROP', 'DIVIDEND', 'BATCH', 'CALLBACK', 'EXECUTE',
    'ORDER', 'SWAP', 'DISPENSER', 'ISSUE', 'BET', 'COINPAY',
]);

// Explorer-style coin prefixes to SDK network strings. Mainnet/testnet default
// to the public hosts (SDK zero-config); R* regtest prefixes get only a localhost
// explorer, so writes need ENCODER_URL (usual SDK env vars).
const COIN_NETWORKS = {
    BTC: 'bitcoin-mainnet', TBTC: 'bitcoin-testnet', RBTC: 'bitcoin-regtest',
    LTC: 'litecoin-mainnet', TLTC: 'litecoin-testnet', RLTC: 'litecoin-regtest',
    DOGE: 'dogecoin-mainnet', TDOGE: 'dogecoin-testnet', RDOGE: 'dogecoin-regtest',
};

// A tick-to-cap table bounds every tick only through its own '*' entry: the evaluator
// resolves a cap per tick and a tick with no entry and no '*' is uncapped, so a table
// naming only some ticks leaves every other token the wallet holds unbounded.
function hasWildcardCap(table) {
    return !!table && typeof table === 'object' && Object.prototype.hasOwnProperty.call(table, '*')
        && hasEnforceableCap({ '*': table['*'] });
}

// Allowed actions that no amount cap reaches for every tick. The evaluator reads
// maxPerAction[ACTION] by exact own key, with the allowlist upper-cased, and
// applies maxPerWindow.perTick to every amount-bearing action, so a perTick '*' entry
// covers all of them and otherwise each action needs its own '*' entry.
function uncappedActions(policy) {
    if (!Array.isArray(policy.allowedActions)) return [];
    const unboundable = unboundableActions(policy);
    if (unboundable.length)
        throw new Error('mcp wallet policy allows ' + unboundable.join(', ')
            + ', whose spend no amount cap can bind on this rail: remove them from allowedActions (fail-closed)');
    if (hasWildcardCap(policy.maxPerWindow && policy.maxPerWindow.perTick)) return [];
    const table = policy.maxPerAction;
    const own = (key) => (table && typeof table === 'object'
        && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined);
    return [...new Set(policy.allowedActions.map((action) => String(action).toUpperCase()))]
        .filter((action) => !hasWildcardCap(own(action)));
}

function hasUnboundableVersion(table, action) {
    if (!Object.prototype.hasOwnProperty.call(table, action)) return true;
    const versions = table[action];
    return Object.keys(versions).some((version) => {
        const entry = versions[version];
        // Treat NATIVE as unboundable because this rail applies no output or fee gate.
        return entry.class === 'UNBOUNDED' || entry.class === 'NATIVE'
            || (Array.isArray(entry.unless) && entry.unless.length > 0);
    });
}

// Refuse actions when any request shape cannot be bounded on this rail.
function unboundableActions(policy) {
    if (!Array.isArray(policy.allowedActions)) return [];
    const actions = [...new Set(policy.allowedActions.map((action) => String(action).toUpperCase()))];
    if (!valueDerivability || !valueDerivability.TABLE)
        return actions.filter((action) => LEGACY_UNBOUNDABLE.has(action));
    return actions.filter((action) => hasUnboundableVersion(valueDerivability.TABLE, action));
}

async function assertSinglePhaseCompose(sdk, tx, actionString) {
    const encoding = String(tx && tx.encoding || '');
    let carrier = null;
    if (encoding === 'P2SH' || encoding === 'P2WSH') carrier = encoding;
    else if (tx && tx.revealPsbt) carrier = 'TAPROOT envelope';
    else if (tx && tx.compression && tx.compression.compressed) carrier = 'compressed payload';
    if (!carrier) return;

    const reservationId = tx && tx.reservation && tx.reservation.id;
    let releaseFailed = false;
    if (reservationId) {
        try {
            const encoder = typeof sdk.requireEncoder === 'function' ? sdk.requireEncoder() : null;
            if (!encoder || typeof encoder.releaseInputs !== 'function') releaseFailed = true;
            else await encoder.releaseInputs(reservationId);
        } catch (err) { releaseFailed = true; }
    }

    let message = `compose_action returns only single-transaction OP_RETURN results; the encoder selected ${carrier} `
        + `for ${Buffer.byteLength(String(actionString))} bytes. Use submit_action or shorten the action.`;
    if (releaseFailed)
        message += ` Reservation ${reservationId} could not be released; pass it to release_reservation.`;
    throw Object.assign(new Error(message), { code: 'ENCODING_TWO_PHASE_UNSUPPORTED' });
}

module.exports = {
    AgentSessionClass,
    COIN_NETWORKS,
    LifecycleManagerClass,
    XChainSDKClass,
    agentSessionForCoin,
    assertSinglePhaseCompose,
    assertMainnetLaunched,
    hasEnforceableCap,
    buildCapValidator,
    validatePolicyCaps,
    optional,
    submissionErrorExtra,
    unboundableActions,
    uncappedActions,
};
