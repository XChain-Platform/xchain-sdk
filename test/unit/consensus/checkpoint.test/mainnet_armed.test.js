'use strict';

// Copyright © 2025-2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC - https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

const assert = require('assert');
const Checkpoint = require('../../../../src/checkpoint.js');
const gateRegistry = require('../../../../src/consensus/gate_registry.js');
const { assertCheckpointVectors } = require('../checkpoint.test/helpers/checkpoint_assertions.js');

const CHECKPOINT_SUPERSEDE_KEY =
    'checkpoint_supersede_activation.CHECKPOINT_SUPERSEDE_ACTIVATION';

function makeCheckpoint() {
    return {
        chain: 'BTC', network: 'mainnet', block_index: 900123,
        block_hash: 'ab'.repeat(32), ledger_hash: 'cd'.repeat(32),
        actions_hash: 'ef'.repeat(32), contract_hash: '01'.repeat(32),
        checkpoint_seq: 417, snapshot_block: 900120
    };
}

function canonicalCheckpointForVectors(cp) {
    if (cp.network !== 'mainnet' || cp.supersedes_from === undefined)
        return Checkpoint.canonicalCheckpoint(cp);
    const activation = gateRegistry.get(CHECKPOINT_SUPERSEDE_KEY)['BTC:testnet'];
    return Checkpoint.canonicalCheckpoint(Object.assign({}, cp, {
        network: 'testnet', snapshot_block: activation - 1
    }));
}

describe('CheckpointVerifier (SDK)', function () {
    it('canonical string matches the ANCHOR spec byte-for-byte', function () {
        assert.strictEqual(gateRegistry.activeAt(
            CHECKPOINT_SUPERSEDE_KEY, 'mainnet', 'BTC', 0, null), true);
        assert.strictEqual(
            Checkpoint.canonicalCheckpoint(makeCheckpoint()),
            'XCHECKPOINT|BTC|mainnet|900123|' + 'ab'.repeat(32) + '|' + 'cd'.repeat(32) +
            '|' + 'ef'.repeat(32) + '|' + '01'.repeat(32) + '|417|900120');
        assertCheckpointVectors(canonicalCheckpointForVectors);
    });
});
