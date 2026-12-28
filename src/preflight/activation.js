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
 * XChain Platform SDK - pre-flight mirrors of the indexer activation gates
 *
 * Holds the pinned activation tables and their readers; constants.js
 * re-exports every name so the registry keeps one import surface.
 *
 ********************************************************************/

'use strict';

const { ALLOWED_COINS } = require('../coins/index.js');
const { resolveSdkNetwork } = require('./sdk_network.js');
const { REGTEST_ARMING } = require('../consensus/gate_registry/shared_rows.js');
const { regtestHeight } = require('../consensus/gate_registry/regtest_env.js');
const { armingEnv } = require('../consensus/gate_registry.js');

// Pin the indexer addGate tables pre-flight decides from; the drift gate compares each by value.
// 'UNARMED' stands for the indexer's UNARMED sentinel, any number is the activation threshold.
const ACTIVATION_MIRRORS = Object.freeze({
    LIST_ADDRESS_REF: Object.freeze({
        key: 'list_address_ref_activation.LIST_ADDRESS_REF_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 154777, 'LTC:testnet': 4905004,
            'DOGE:testnet': 67956922, testnet: 'UNARMED', regtest: 0 }),
    }),
    LIST_TICK_COIN: Object.freeze({
        key: 'list_tick_coin_activation.LIST_TICK_COIN_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 154777, 'LTC:testnet': 4905004,
            'DOGE:testnet': 67956922, testnet: 'UNARMED', regtest: 0 }),
    }),
    LIST_REFERENCE_VALIDITY: Object.freeze({
        key: 'list_reference_validity_activation.LIST_REFERENCE_REQUIRES_VALID_LIST',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 155001, 'LTC:testnet': 4906040,
            'DOGE:testnet': 67962387, testnet: 'UNARMED', regtest: 0 }),
    }),
    LIST_META: Object.freeze({
        key: 'list_meta_activation.LIST_META_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 155001, 'LTC:testnet': 4906040,
            'DOGE:testnet': 67962387, testnet: 'UNARMED', regtest: 0 }),
    }),
    DISPENSER_SETTLEMENT_PRICE: Object.freeze({
        key: 'dispenser_settlement_price_activation.DISPENSER_SETTLEMENT_PRICE_ACTIVATION',
        unit: 'time',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 1791061097, 'LTC:testnet': 1791061097,
            'DOGE:testnet': 1791061097, testnet: 'UNARMED', regtest: 0 }),
    }),
    TICK_NAMESPACE: Object.freeze({
        key: 'tick_namespace_activation.TICK_NAMESPACE_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:mainnet': 980201, 'LTC:mainnet': 3120001, 'DOGE:mainnet': 6498501,
            'BTC:testnet': 154567, 'LTC:testnet': 4903068,
            'DOGE:testnet': 67951140, testnet: 'UNARMED', regtest: 0 }),
    }),
    TOKEN_BRIDGE: Object.freeze({
        key: 'token_bridge_activation.TOKEN_BRIDGE_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:mainnet': 980201, 'LTC:mainnet': 3120001, 'DOGE:mainnet': 6498501,
            'BTC:testnet': 154567, 'LTC:testnet': 4903068,
            'DOGE:testnet': 67951140, testnet: 'UNARMED', regtest: 0 }),
    }),
    // Pre-flight refuses a non-numeral amount where this is armed (numeric.js), so the
    // table decides error versus unverified and the drift gate binds it by value.
    AMOUNT_REPRESENTABILITY: Object.freeze({
        key: 'amount_representability_activation.AMOUNT_REPRESENTABILITY_ACTIVATION',
        unit: 'time',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 1791061097, 'LTC:testnet': 1791061097,
            'DOGE:testnet': 1791061097, testnet: 'UNARMED', regtest: 0 }),
    }),
    // batch_limits/airdrop_legs.js reads this row when weighing AIRDROP sub-commands.
    BATCH_AIRDROP_LEG_WEIGHT: Object.freeze({
        key: 'batch_airdrop_leg_weight_activation.BATCH_AIRDROP_LEG_WEIGHT_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 157295, 'LTC:testnet': 4930117,
            'DOGE:testnet': 68015000, testnet: 'UNARMED', regtest: 0 }),
    }),
    AIRDROP_LEG_CAP: Object.freeze({
        key: 'airdrop_leg_cap_activation.AIRDROP_LEG_CAP_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 165450, 'LTC:testnet': 5155700,
            'DOGE:testnet': 68153400, testnet: 'UNARMED', regtest: 0 }),
    }),
    DISPENSER_CANONICAL_WIRE: Object.freeze({
        key: 'dispenser_canonical_wire_activation.DISPENSER_CANONICAL_WIRE_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 165450, 'LTC:testnet': 5155700,
            'DOGE:testnet': 68153400, testnet: 'UNARMED', regtest: 0 }),
    }),
    BRIDGE_TICK_HARDENING: Object.freeze({
        key: 'bridge_tick_hardening_activation.BRIDGE_TICK_HARDENING_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 165450, 'LTC:testnet': 5155700,
            'DOGE:testnet': 68153400, testnet: 'UNARMED', regtest: 0 }),
    }),
    SAME_TOKEN_OFFER_REFUSAL: Object.freeze({
        key: 'same_token_offer_refusal_activation.SAME_TOKEN_OFFER_REFUSAL_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 0, 'BTC:testnet': 158557, 'LTC:testnet': 4949697,
            'DOGE:testnet': 68035864, testnet: 'UNARMED', regtest: 0 }),
    }),
    // Apply the historical touched-key cap only until its paired deactivation row arms.
    TOUCHED_KEY_CAP: Object.freeze({
        key: 'touched_key_cap_activation.TOUCHED_KEY_CAP_ACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 'UNPINNED', 'BTC:mainnet': 'UNPINNED',
            'LTC:mainnet': 'UNPINNED', 'DOGE:mainnet': 'UNPINNED', 'BTC:testnet': 166300,
            'LTC:testnet': 'UNPINNED', 'DOGE:testnet': 68166900, testnet: 'UNARMED', regtest: 0 }),
    }),
    TOUCHED_KEY_CAP_DEACTIVATION: Object.freeze({
        key: 'touched_key_cap_deactivation.TOUCHED_KEY_CAP_DEACTIVATION',
        unit: 'height',
        table: Object.freeze({ mainnet: 'UNPINNED', 'BTC:mainnet': 'UNPINNED',
            'LTC:mainnet': 'UNPINNED', 'DOGE:mainnet': 'UNPINNED', 'BTC:testnet': 167500,
            'LTC:testnet': 'UNPINNED', 'DOGE:testnet': 68199700, testnet: 'UNARMED', regtest: 1 }),
    }),
    // checks/send_required_fields.js reads this row for SEND legs with an absent or empty field.
    SEND_REQUIRED_FIELDS: Object.freeze({
        key: 'send_required_fields_activation.SEND_REQUIRED_FIELDS_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988, 'DOGE:mainnet': 6520420,
            testnet: 'UNARMED', 'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 0,
        }),
    }),
    // checks/trading.js reads this row for a same-chain SWAP create with an empty or zero ask.
    SWAP_POSITIVE_BALANCE_AMOUNTS: Object.freeze({
        key: 'swap_positive_balance_amounts_activation.SWAP_POSITIVE_BALANCE_AMOUNTS_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988, 'DOGE:mainnet': 6520420,
            testnet: 'UNARMED', 'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 0,
        }),
    }),
    // Refuse new cross-chain ORDER and SWAP creates after each public book closes.
    CROSS_CHAIN_OFFERS_CLOSED: Object.freeze({
        key: 'cross_chain_offers_closed_activation.CROSS_CHAIN_OFFERS_CLOSED_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988,
            'DOGE:mainnet': 6520420, testnet: 'UNARMED',
            'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 'UNARMED',
        }),
    }),
    // Refuse new XBRIDGE locks after each public chain closes new cross-chain transfers.
    CROSS_CHAIN_TRANSFERS_CLOSED: Object.freeze({
        key: 'cross_chain_transfers_closed_activation.CROSS_CHAIN_TRANSFERS_CLOSED_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988,
            'DOGE:mainnet': 6520420, testnet: 'UNARMED',
            'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 'UNARMED',
        }),
    }),
    // checks/misc.js reads this row for a VOTE v0 poll that sets DECIDE_THRESHOLD.
    VOTE_DECIDE_HORIZON: Object.freeze({
        key: 'vote_decide_horizon_activation.VOTE_DECIDE_HORIZON_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988, 'DOGE:mainnet': 6520420,
            testnet: 'UNARMED', 'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 0,
        }),
    }),
    // The deploy lint refuses syntax outside the VM allocation meter's closed table where this
    // is armed (XChainSDK/contracts_and_sessions.js preflightContractLint).
    VM_ALLOCATION_METER: Object.freeze({
        key: 'vm_allocation_meter_activation.VM_ALLOCATION_METER_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988, 'DOGE:mainnet': 6520420,
            testnet: 'UNARMED', 'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 0,
        }),
    }),
    // Refuse metered text the VM cannot compile where its fixed size gate is armed.
    // Unarmed chains still receive an SDK warning because the same source fails there.
    VM_METERED_SIZE_LIMIT: Object.freeze({
        key: 'metered_size_limit_heights.METERED_SIZE_LIMIT_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988, 'DOGE:mainnet': 6520420,
            testnet: 'UNARMED', 'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 0,
        }),
    }),
    // Native-paid EXECUTE starts buying a bounded gas budget from its fee output here.
    // The quote/compose path and the BATCH contract-gas pre-flight both read this row.
    EXECUTE_NATIVE_METERED_GAS: Object.freeze({
        key: 'execute_native_metered_gas_activation.EXECUTE_NATIVE_METERED_GAS_ACTIVATION',
        unit: 'height',
        table: Object.freeze({
            mainnet: 0, 'BTC:testnet': 169381, 'LTC:testnet': 5206635,
            'DOGE:testnet': 68222171, testnet: 'UNARMED', regtest: 'UNPINNED',
        }),
    }),
    // A DISPENSE matches a 'cancelling' dispenser where this is armed
    // (xchain-indexer src/db/dispensers/dispense_matching.js findMatchingDispensers).
    DISPENSE_CANCELLING_MATCH: Object.freeze({
        key: 'dispense_cancelling_match_activation.DISPENSE_CANCELLING_MATCH_ACTIVATION',
        unit: 'time',
        table: Object.freeze({ mainnet: 1786060800, testnet: 0, regtest: 0 }),
    }),
});

// The integer-digit cap the representability rule applies (xchain-indexer
// src/protocol_changes/gates_1.js addGate('...AMOUNT_MAX_INTEGER_DIGITS', 'constant', 42)).
const AMOUNT_MAX_INTEGER_DIGITS = 42;

// Mirror the AIRDROP leg and tick-list lookup cap (xchain-indexer
// src/protocol_changes/gates_6.js addGate('...AIRDROP_MAX_LEGS', 'constant', 10)).
const AIRDROP_MAX_LEGS = 10;

// Mirror the most blocks a VOTE v0 poll with DECIDE_THRESHOLD may run (xchain-indexer
// src/config/message_limits.js MAX_DECIDE_POLL_BLOCKS): 90 days at each chain's target block time.
const MAX_DECIDE_POLL_BLOCKS = Object.freeze({ BTC: 12960, LTC: 51840, DOGE: 129600 });

// Mirror the historical touched-key cap constant retained by the indexer.
const MAX_TOUCHED_KEYS_PER_TX = 1000;

// Pin the activations pre-flight reads that no drift-gated row covers: protocol_changes time
// rows, each bound by value in test/unit/preflight/checks/activation_splits_mirrored.test.js.
const DISCLOSURE_MIRRORS = Object.freeze({
    // A protocol_changes time row (xchain-indexer src/protocol_changes/changes_3.js:94), not an
    // addGate row, so a unit test binds it by value. checks/issue.js reads it.
    ISSUE_MINT_SUPPLY_CUMULATIVE_CAP: Object.freeze({
        key: 'ISSUE_MINT_SUPPLY_CUMULATIVE_CAP',
        unit: 'time',
        table: Object.freeze({ mainnet: 1786060800, testnet: 0, regtest: 0 }),
    }),
    BATCH_ISSUANCE_LIMITS: Object.freeze({
        key: 'BATCH_ISSUANCE_LIMITS',
        unit: 'time',
        table: Object.freeze({ mainnet: 1786838400, testnet: 0, regtest: 0 }),
    }),
    BATCH_COST_WEIGHTING: Object.freeze({
        key: 'BATCH_COST_WEIGHTING',
        unit: 'time',
        table: Object.freeze({ mainnet: 0, testnet: 0, regtest: 0 }),
    }),
    // A protocol_changes time row (xchain-indexer src/protocol_changes/changes_5.js) whose mainnet
    // and testnet columns resolve through flag_times.js. checks/trading.js reads it for ORDER.
    ORDER_GET_ADDRESS_COIN: Object.freeze({
        key: 'ORDER_GET_ADDRESS_COIN',
        unit: 'time',
        table: Object.freeze({ mainnet: 0, testnet: 1794873600, regtest: 0 }),
    }),
});

function mirrorFor(name) {
    return ACTIVATION_MIRRORS[name] || DISCLOSURE_MIRRORS[name];
}

// Arm a mirror's regtest entries from this process's env at read time, as the indexer's registry overlay does.
// The pinned table stays the committed row the drift gate compares; only the read sees the venue's arming.
function tableFor(name) {
    const { key, table } = mirrorFor(name);
    const rule = REGTEST_ARMING[key];
    if (!rule) return table;
    const height = regtestHeight(armingEnv[rule.env], rule.armedHeight, rule.label, rule.env);
    if (height === null) return table;
    const out = Object.assign({}, table);
    for (const k of rule.keys) out[k] = height;
    return Object.freeze(out);
}

// Resolve the SDK's network to the registry's (network, coin) pair from config or explorer prefix.
function activationPlane(sdk) {
    return resolveSdkNetwork(sdk);
}

// Read a mirrored threshold with the registry's precedence: '<COIN>:<network>' first, then the network.
function activationThreshold(name, sdk) {
    const table = tableFor(name);
    const at = activationPlane(sdk);
    if (!at) return undefined;
    const own = (k) => Object.prototype.hasOwnProperty.call(table, k);
    if (at.coin && own(at.coin + ':' + at.network)) return table[at.coin + ':' + at.network];
    return own(at.network) ? table[at.network] : undefined;
}

// Whether a HEIGHT-unit mirror is active at the height the indexer evaluated:
// true or false, or undefined when either the SDK plane or target height is unknown.
function activeAtHeight(name, sdk, targetHeight) {
    if (mirrorFor(name).unit !== 'height') throw new Error(name + ' is not a height-unit activation');
    const at = activationThreshold(name, sdk);
    if (at === undefined) return undefined;
    if (at === 'UNARMED' || at === 'UNPINNED') return false;
    if (!Number.isSafeInteger(targetHeight) || targetHeight < 0) return undefined;
    return targetHeight >= at;
}

// Whether a TIME-unit mirror is active for a block confirmed now: true or false, or undefined
// when this SDK's plane is unknown. The wall clock stands in for the including block's
// timestamp, which tracks it to within hours; every armed threshold this is asked about is
// already past by far more than that, so the two readings agree.
function activeByWallClock(name, sdk, nowMs = Date.now()) {
    if (mirrorFor(name).unit !== 'time') throw new Error(name + ' is not a time-unit activation');
    const at = activationThreshold(name, sdk);
    if (at === undefined) return undefined;
    if (at === 'UNARMED' || at === 'UNPINNED') return false;
    return Math.floor(nowMs / 1000) >= at;
}

// A generic network entry is only a fallback. Do not disclose it as another activation plane
// when every supported coin has a more specific entry that wins registry precedence.
function shadowedFallback(table, key) {
    if (!['mainnet', 'testnet', 'regtest'].includes(key)) return false;
    return ALLOWED_COINS.every((coin) => Object.prototype.hasOwnProperty.call(table, coin + ':' + key));
}

// Describe a mirrored table for disclosure text, so the wording moves with the pinned values.
function describeActivation(name) {
    const { unit } = mirrorFor(name);
    const table = tableFor(name);
    const groups = {};
    for (const k of Object.keys(table)) {
        if (shadowedFallback(table, k)) continue;
        const state = table[k] === 'UNARMED' ? 'unarmed'
            : table[k] === 'UNPINNED' ? 'not pinned'
                : table[k] === 0 ? 'active from genesis' : 'armed at ' + unit + ' ' + table[k];
        (groups[state] = groups[state] || []).push(k);
    }
    return Object.keys(groups).map((state) => state + ' on ' + groups[state].join(', ')).join('; ');
}

function currentTip(sdk) {
    const explorer = sdk && sdk.explorer;
    if (!explorer || typeof explorer.freshness !== 'function') return null;
    try {
        const tip = explorer.freshness();
        return tip && Number.isSafeInteger(tip.tipBlock) && tip.tipBlock >= 0 ? tip.tipBlock : null;
    } catch (e) {
        return null;
    }
}

// State only the activation resolved through registry precedence for this SDK's plane. A known
// indexed tip makes a height flag-day immediately actionable without listing unrelated planes.
function describeActivationHere(name, sdk) {
    const { unit } = mirrorFor(name);
    const at = activationThreshold(name, sdk);
    if (at === undefined) return 'the activation for this chain is unknown';
    if (at === 'UNARMED' || at === 'UNPINNED') return 'it does not apply on this chain';
    let here = at === 0 ? 'it applies on this chain from genesis'
        : 'it applies on this chain from ' + (unit === 'height' ? 'block ' : 'time ') + at;
    const tip = unit === 'height' ? currentTip(sdk) : null;
    if (tip !== null) here += '; the current tip at block ' + tip + ' is ' + (tip >= at ? 'at or above' : 'below') + ' it';
    return here;
}

module.exports = {
    ACTIVATION_MIRRORS, DISCLOSURE_MIRRORS, AMOUNT_MAX_INTEGER_DIGITS, AIRDROP_MAX_LEGS, MAX_TOUCHED_KEYS_PER_TX,
    MAX_DECIDE_POLL_BLOCKS, activationPlane,
    activationThreshold, activeAtHeight, activeByWallClock, describeActivation, describeActivationHere,
};
