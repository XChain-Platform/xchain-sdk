'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Cover the drift gate's activation-row leg: pinned tables against the indexer's addGate rows.

const { expect } = require('chai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const constants = require('../../../../../src/preflight/constants.js');
const { checkActivationMirrors } = require('../../../../../bin/check-preflight-drift.js');

const {
    LIST_ADDRESS_REF: LIST_ADDR,
    LIST_TICK_COIN,
    LIST_META,
    LIST_REFERENCE_VALIDITY: LIST,
    DISPENSER_SETTLEMENT_PRICE: DISP,
    TICK_NAMESPACE: TICK_NS,
    TOKEN_BRIDGE: BRIDGE,
    AMOUNT_REPRESENTABILITY: REPR,
    BATCH_AIRDROP_LEG_WEIGHT: AIRDROP_WEIGHT,
    AIRDROP_LEG_CAP,
    DISPENSER_CANONICAL_WIRE,
    BRIDGE_TICK_HARDENING,
    SAME_TOKEN_OFFER_REFUSAL: SAME_TOKEN,
    TOUCHED_KEY_CAP,
    TOUCHED_KEY_CAP_DEACTIVATION,
    SEND_REQUIRED_FIELDS,
    SWAP_POSITIVE_BALANCE_AMOUNTS: SWAP_ASK,
    CROSS_CHAIN_OFFERS_CLOSED: OFFERS_CLOSED,
    CROSS_CHAIN_TRANSFERS_CLOSED: TRANSFERS_CLOSED,
    VOTE_DECIDE_HORIZON: VOTE_HORIZON,
    VM_ALLOCATION_METER: ALLOC_METER,
    VM_METERED_SIZE_LIMIT: METERED_SIZE_LIMIT,
    EXECUTE_NATIVE_METERED_GAS,
    DISPENSE_CANCELLING_MATCH: CANCEL
} = constants.ACTIVATION_MIRRORS;

function row(mirror, over = {}, unit = mirror.unit) {
    const table = Object.assign({}, mirror.table, over);
    const lines = Object.keys(table).filter((k) => table[k] !== undefined)
        .map((k) => `    '${k}': ${table[k]},   // note`);
    return `addGate('${mirror.key}', '${unit}', {\n${lines.join('\n')}\n});\n`;
}

function indexerRoot(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-gate-activation-'));
    const dir = path.join(root, 'src', 'protocol_changes');
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
    return root;
}

// Write the bare testnet column with the indexer's UNARMED identifier; mainnet keeps its armed 0 (MR-61).
const unarmed = (mirror, over = {}) => row(mirror, Object.assign({ testnet: 'UNARMED' }, over));

const allRows = (listOver, unit, nsOver = {}, bridgeOver = {}, gates1 = row(REPR) + row(CANCEL) + row(SAME_TOKEN)) => ({
    'gates_1.js': gates1,
    'gates_4.js': row(LIST, listOver, unit) + row(DISP) + row(LIST_ADDR) + row(LIST_TICK_COIN) + row(LIST_META),
    'gates_6.js': row(AIRDROP_WEIGHT) + row(AIRDROP_LEG_CAP)
        + row(DISPENSER_CANONICAL_WIRE) + row(BRIDGE_TICK_HARDENING),
    'gates_3.js': unarmed(TICK_NS, nsOver),
    'shared_rows_4.js': unarmed(BRIDGE, bridgeOver),
    'gates_7.js': row(TOUCHED_KEY_CAP) + row(TOUCHED_KEY_CAP_DEACTIVATION) + row(SEND_REQUIRED_FIELDS) + row(SWAP_ASK) + row(VOTE_HORIZON),
    'gates_9.js': row(OFFERS_CLOSED) + row(TRANSFERS_CLOSED),
    'gates_8.js': row(ALLOC_METER) + row(METERED_SIZE_LIMIT)
        + row(EXECUTE_NATIVE_METERED_GAS)
});

describe('pre-flight drift gate: mirrored activation rows', function () {
    it('passes when every pinned table matches the indexer row', function () {
        expect(checkActivationMirrors(indexerRoot(allRows()))).to.equal(0);
    });

    it('passes when a row moves to a differently named part file', function () {
        expect(checkActivationMirrors(indexerRoot({
            'gates_9.js': row(LIST) + row(LIST_ADDR),
            'shared_rows_7.js': row(DISP) + row(LIST_TICK_COIN) + row(LIST_META) + unarmed(TICK_NS) + unarmed(BRIDGE)
                + row(REPR) + row(AIRDROP_WEIGHT) + row(AIRDROP_LEG_CAP)
                + row(DISPENSER_CANONICAL_WIRE) + row(BRIDGE_TICK_HARDENING)
                + row(CANCEL) + row(SAME_TOKEN) + row(TOUCHED_KEY_CAP)
                + row(TOUCHED_KEY_CAP_DEACTIVATION) + row(SEND_REQUIRED_FIELDS) + row(SWAP_ASK) + row(VOTE_HORIZON)
                + row(OFFERS_CLOSED) + row(TRANSFERS_CLOSED) + row(ALLOC_METER) + row(METERED_SIZE_LIMIT) + row(EXECUTE_NATIVE_METERED_GAS)
        }))).to.equal(0);
    });

    it('fails when the representability or cancelling-match row moves', function () {
        const reprMoved = allRows({}, undefined, {}, {},
            row(REPR, { 'LTC:testnet': 1791061098 }) + row(CANCEL) + row(SAME_TOKEN));
        const cancelMoved = allRows({}, undefined, {}, {},
            row(REPR) + row(CANCEL, { mainnet: 'UNARMED' }) + row(SAME_TOKEN));
        expect(checkActivationMirrors(indexerRoot(reprMoved))).to.equal(1);
        expect(checkActivationMirrors(indexerRoot(cancelMoved))).to.equal(1);
    });

    it('fails when a per-coin testnet key is armed', function () {
        expect(checkActivationMirrors(indexerRoot(allRows({ 'BTC:testnet': 812345 })))).to.equal(1);
    });

    it('fails when an AIRDROP leg-weight height moves', function () {
        const rows = allRows();
        rows['gates_6.js'] = row(AIRDROP_WEIGHT, { 'BTC:testnet': 157296 })
            + row(AIRDROP_LEG_CAP) + row(DISPENSER_CANONICAL_WIRE) + row(BRIDGE_TICK_HARDENING);
        expect(checkActivationMirrors(indexerRoot(rows))).to.equal(1);
    });
});

describe('pre-flight drift gate: mirrored activation rows', function () {
    it('fails when a touched-key interval boundary moves', function () {
        const activation = allRows();
        activation['gates_7.js'] = row(TOUCHED_KEY_CAP, { 'BTC:testnet': 166301 })
            + row(TOUCHED_KEY_CAP_DEACTIVATION) + row(SEND_REQUIRED_FIELDS) + row(SWAP_ASK) + row(VOTE_HORIZON);
        const deactivation = allRows();
        deactivation['gates_7.js'] = row(TOUCHED_KEY_CAP)
            + row(TOUCHED_KEY_CAP_DEACTIVATION, { 'DOGE:testnet': 68199701 }) + row(SEND_REQUIRED_FIELDS) + row(SWAP_ASK) + row(VOTE_HORIZON);
        expect(checkActivationMirrors(indexerRoot(activation))).to.equal(1);
        expect(checkActivationMirrors(indexerRoot(deactivation))).to.equal(1);
    });

    it('fails when a touched-key plane is pinned again', function () {
        const rows = allRows();
        rows['gates_7.js'] = row(TOUCHED_KEY_CAP, { 'BTC:mainnet': 981500 })
            + row(TOUCHED_KEY_CAP_DEACTIVATION) + row(SEND_REQUIRED_FIELDS) + row(SWAP_ASK) + row(VOTE_HORIZON);
        expect(checkActivationMirrors(indexerRoot(rows))).to.equal(1);
    });

    it('fails when the SWAP positive-ask row is armed on a live chain', function () {
        const rows = allRows();
        rows['gates_7.js'] = row(TOUCHED_KEY_CAP) + row(TOUCHED_KEY_CAP_DEACTIVATION)
            + row(SEND_REQUIRED_FIELDS) + row(SWAP_ASK, { 'BTC:testnet': 170000 }) + row(VOTE_HORIZON);
        expect(checkActivationMirrors(indexerRoot(rows))).to.equal(1);
    });

    it('fails when the VOTE early-close length row is armed on a live chain', function () {
        const rows = allRows();
        rows['gates_7.js'] = row(TOUCHED_KEY_CAP) + row(TOUCHED_KEY_CAP_DEACTIVATION)
            + row(SEND_REQUIRED_FIELDS) + row(SWAP_ASK) + row(VOTE_HORIZON, { 'DOGE:mainnet': 7000000 });
        expect(checkActivationMirrors(indexerRoot(rows))).to.equal(1);
    });

    it('fails when mainnet is disarmed off genesis', function () {
        expect(checkActivationMirrors(indexerRoot(allRows({ mainnet: 'UNARMED' })))).to.equal(1);
    });

    it('fails when a key is added or removed', function () {
        expect(checkActivationMirrors(indexerRoot(allRows({ 'XYZ:testnet': 'UNARMED' })))).to.equal(1);
        expect(checkActivationMirrors(indexerRoot(allRows({ 'DOGE:testnet': undefined })))).to.equal(1);
    });
});

describe('pre-flight drift gate: mirrored activation rows', function () {
    it('fails when the unit changes', function () {
        expect(checkActivationMirrors(indexerRoot(allRows({}, 'time')))).to.equal(1);
    });

    it('fails when the protocol_changes directory is missing', function () {
        expect(checkActivationMirrors(fs.mkdtempSync(path.join(os.tmpdir(), 'drift-gate-activation-')))).to.equal(1);
    });

    it('throws when a key is absent or declared twice', function () {
        expect(() => checkActivationMirrors(indexerRoot({ 'gates_4.js': row(DISP) + row(LIST_ADDR) }))).to.throw(/exactly one/);
        expect(() => checkActivationMirrors(indexerRoot({
            'a.js': row(LIST),
            'b.js': row(LIST) + row(DISP) + row(LIST_ADDR)
        }))).to.throw(/exactly one/);
    });

    it('throws on a value it does not understand', function () {
        expect(() => checkActivationMirrors(indexerRoot(allRows({ testnet: 'NEVER' })))).to.throw(/cannot read/);
    });
});

describe('pre-flight drift gate: tick-namespace and token-bridge rows', function () {
    it('passes when the indexer writes UNARMED where the SDK pins UNARMED', function () {
        expect(checkActivationMirrors(indexerRoot(allRows()))).to.equal(0);
    });

    it('still recognizes the legacy numeric UNARMED spelling', function () {
        expect(checkActivationMirrors(indexerRoot(allRows({}, undefined,
            { testnet: 9999999999 },
            { testnet: 9999999999 })))).to.equal(0);
    });

    it('fails when a TICK_NAMESPACE or TOKEN_BRIDGE testnet height moves', function () {
        expect(checkActivationMirrors(indexerRoot(allRows({}, undefined, { 'BTC:testnet': 154568 })))).to.equal(1);
        expect(checkActivationMirrors(indexerRoot(allRows({}, undefined, {}, { 'DOGE:testnet': 67951141 })))).to.equal(1);
    });

    it('fails when the indexer moves or disarms mainnet for either row', function () {
        expect(checkActivationMirrors(indexerRoot(allRows({}, undefined, { mainnet: 900000 })))).to.equal(1);
        expect(checkActivationMirrors(indexerRoot(allRows({}, undefined, {}, { mainnet: 900000 })))).to.equal(1);
        expect(checkActivationMirrors(indexerRoot(allRows({}, undefined, { mainnet: 'UNARMED' })))).to.equal(1);
        expect(checkActivationMirrors(indexerRoot(allRows({}, undefined, {}, { mainnet: 'UNARMED' })))).to.equal(1);
    });
});

describe('pre-flight activation lookup', function () {
    const sdk = (network, coin) => ({ config: { network }, explorer: { coin } });

    it('resolves the network and per-coin keys with registry precedence', function () {
        expect(constants.activationThreshold('LIST_REFERENCE_VALIDITY', sdk('bitcoin-regtest'))).to.equal(0);
        expect(constants.activationThreshold('LIST_REFERENCE_VALIDITY', sdk('bitcoin-mainnet'))).to.equal(0);
        expect(constants.activationThreshold('LIST_REFERENCE_VALIDITY', sdk(undefined, 'RLTC'))).to.equal(0);
        expect(constants.activationThreshold('LIST_REFERENCE_VALIDITY', sdk('nonsense'))).to.equal(undefined);
        expect(constants.activationThreshold('LIST_ADDRESS_REF', sdk('bitcoin-regtest'))).to.equal(0);
        expect(constants.activationThreshold('LIST_ADDRESS_REF', sdk('bitcoin-mainnet'))).to.equal(0);
        expect(constants.activationThreshold('LIST_TICK_COIN', sdk('bitcoin-regtest'))).to.equal(0);
        expect(constants.activationThreshold('LIST_TICK_COIN', sdk('bitcoin-mainnet'))).to.equal(0);
        // v0.21.1 arms both list rows per testnet chain; the bare testnet key stays dark.
        expect(constants.activationThreshold('LIST_ADDRESS_REF', sdk('bitcoin-testnet'))).to.equal(154777);
        expect(constants.activationThreshold('LIST_TICK_COIN', sdk('dogecoin-testnet'))).to.equal(67956922);
    });

    it('resolves the tick-namespace and token-bridge rows per testnet chain', function () {
        expect(constants.activationThreshold('TICK_NAMESPACE', sdk('bitcoin-testnet'))).to.equal(154567);
        expect(constants.activationThreshold('TOKEN_BRIDGE', sdk('dogecoin-testnet'))).to.equal(67951140);
        expect(constants.activationThreshold('TICK_NAMESPACE', sdk('bitcoin-mainnet'))).to.equal(980201);
        expect(constants.activationThreshold('TOKEN_BRIDGE', sdk('bitcoin-mainnet'))).to.equal(980201);
        expect(constants.activationThreshold('TICK_NAMESPACE', sdk('bitcoin-regtest'))).to.equal(0);
        expect(constants.activationThreshold('TOKEN_BRIDGE', sdk('bitcoin-regtest'))).to.equal(0);
    });

    it('resolves the same-token refusal row and evaluates height gates', function () {
        expect(constants.activationThreshold('SAME_TOKEN_OFFER_REFUSAL', sdk('bitcoin-mainnet'))).to.equal(0);
        // v0.27.0 arms the same-token row per testnet chain; the bare testnet key stays dark.
        expect(constants.activationThreshold('SAME_TOKEN_OFFER_REFUSAL', sdk('bitcoin-testnet'))).to.equal(158557);
        expect(constants.activationThreshold('SAME_TOKEN_OFFER_REFUSAL', sdk('bitcoin-regtest'))).to.equal(0);
        expect(constants.activeAtHeight('SAME_TOKEN_OFFER_REFUSAL', sdk('bitcoin-regtest'), 0)).to.equal(true);
        expect(constants.activeAtHeight('SAME_TOKEN_OFFER_REFUSAL', sdk('bitcoin-regtest'), null)).to.equal(undefined);
        // Mainnet is armed from genesis (MR-61): an unknown height is undecidable, any height is active.
        expect(constants.activeAtHeight('SAME_TOKEN_OFFER_REFUSAL', sdk('bitcoin-mainnet'), null)).to.equal(undefined);
        expect(constants.activeAtHeight('SAME_TOKEN_OFFER_REFUSAL', sdk('bitcoin-mainnet'), 0)).to.equal(true);
        // The coinless testnet plane is the one still unarmed, so it answers false without a height.
        expect(constants.activeAtHeight('SAME_TOKEN_OFFER_REFUSAL', sdk('testnet'), null)).to.equal(false);
        expect(constants.activeAtHeight('LIST_ADDRESS_REF', sdk('bitcoin-testnet'), 154776)).to.equal(false);
    });
});
