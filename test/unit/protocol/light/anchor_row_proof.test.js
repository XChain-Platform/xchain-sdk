/*********************************************************************
 *
 * Copyright © 2025-2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC - https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 ********************************************************************/

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const checkpoint = require('../../../../src/checkpoint.js');
const M = require('../../../../src/merkle.js');
const vectors = require('../../../fixtures/anchor_row_root.json');
const { verifyAnchorRow, proveAnchorRow } = require('../../../../src/protocol/light_client/anchor_row_proof.js');

const signer = (() => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const spki = publicKey.export({ format: 'der', type: 'spki' });
    return { privateKey, pubkey: spki.subarray(spki.length - 32).toString('hex') };
})();

// Rows, roots and proofs come from the seam's frozen vectors and Merkle helpers.
function bodyOf(count){
    const body = {};
    for (const [kind, row] of vectors.rows.slice(0, count)){
        if (!body[kind]) body[kind] = [];
        body[kind].push(row);
    }
    return body;
}

function fixture(count, leafIndex){
    count = count || 3;
    leafIndex = leafIndex === undefined ? count - 1 : leafIndex;
    const [kind, row] = vectors.rows[leafIndex];
    const proof = M.archiveRowProof(bodyOf(count), leafIndex);
    return { kind, rowJson: JSON.stringify(row), leafIndex: proof.index,
        siblings: proof.siblings, rowCount: count, rowRoot: M.archiveRowRoot(bodyOf(count)) };
}

function signedCheckpoint(fields){
    const cp = {
        chain: 'BTC', network: 'mainnet', block_index: 981280,
        block_hash: '11'.repeat(32), ledger_hash: '22'.repeat(32),
        actions_hash: '33'.repeat(32), contract_hash: '44'.repeat(32),
        checkpoint_seq: 9, snapshot_block: 981280,
        state_root: '55'.repeat(32), state_root_version: 1,
        block_merkle_root: '66'.repeat(32), block_merkle_version: 1,
        fold_archive: { match_batch_seq: 7, row_count: fields.rowCount,
            match_count: 1, row_root: fields.rowRoot }
    };
    const sig = crypto.sign(null, Buffer.from(checkpoint.canonicalCheckpoint(cp), 'utf8'),
        signer.privateKey).toString('hex');
    cp.validator_signatures = [{ pubkey: signer.pubkey, sig }];
    return cp;
}

function response(body){
    return new Response(JSON.stringify(body), {
        status: 200, headers: { 'content-type': 'application/json' }
    });
}

// Runs the explorer-backed proof for a fixture against a one-validator quorum.
function proveFixture(fields, cp){
    return proveAnchorRow({ explorerUrl: 'https://fixture.invalid',
        network: 'mainnet', rowRoot: fields.rowRoot, leafIndex: fields.leafIndex,
        validators: [{ pubkey: signer.pubkey, source: signer.pubkey, weight: '100' }],
        fetchImpl: async () => response({ proof: fields, checkpoint: cp }) });
}

describe('anchor row proofs: wrapper quorum', function () {
    it('accepts a row whose inclusion root has a signed wrapper quorum', async function () {
        const fields = fixture();
        const result = await proveFixture(fields, signedCheckpoint(fields));
        assert.strictEqual(result.verified, true);
        assert.strictEqual(result.reason, null);
    });

    it('rejects a valid proof whose wrapper signature does not come from the quorum', async function () {
        const fields = fixture();
        const cp = signedCheckpoint(fields);
        cp.validator_signatures[0].pubkey = 'ab'.repeat(32);
        const result = await proveFixture(fields, cp);
        assert.strictEqual(result.verified, false);
        assert.strictEqual(result.reason, 'CHECKPOINT_QUORUM_FAILED');
    });

    it('rejects a valid inclusion path when the wrapper did not sign the row root', async function () {
        const fields = fixture();
        const cp = signedCheckpoint(fields);
        delete cp.fold_archive;
        const result = await proveFixture(fields, cp);
        assert.strictEqual(result.verified, false);
        assert.strictEqual(result.reason, 'ROW_ROOT_NOT_SIGNED');
    });
});

describe('anchor row proofs: reply shape', function () {
    function proveReply(fields, reply){
        return proveAnchorRow({ explorerUrl: 'https://fixture.invalid',
            network: 'mainnet', rowRoot: fields.rowRoot, leafIndex: fields.leafIndex,
            validators: [{ pubkey: signer.pubkey, source: signer.pubkey, weight: '100' }],
            fetchImpl: async () => response(reply) });
    }

    it('accepts the flat reply and the wrapper key spelling', async function () {
        const fields = fixture();
        const flat = { row_json: fields.rowJson, kind: fields.kind, leaf_index: fields.leafIndex,
            siblings: fields.siblings, row_count: fields.rowCount, row_root: fields.rowRoot,
            wrapper: signedCheckpoint(fields) };
        const result = await proveReply(fields, flat);
        assert.strictEqual(result.verified, true);
    });

    it('does not read the proof from a second spelling', async function () {
        const fields = fixture();
        const result = await proveReply(fields, { row_proof: fields, checkpoint: signedCheckpoint(fields) });
        assert.strictEqual(result.verified, false);
    });

    it('does not read the wrapper from a second spelling', async function () {
        const fields = fixture();
        const result = await proveReply(fields, { proof: fields, wrapper_checkpoint: signedCheckpoint(fields) });
        assert.strictEqual(result.verified, false);
        assert.strictEqual(result.reason, 'NO_WRAPPER_CHECKPOINT');
    });
});

describe('anchor row proofs: inclusion path', function () {
    it('accepts the last row at every frozen row count and matches the seam roots', function () {
        for (const count of [1, 2, 3, 5, 8]){
            const fields = fixture(count);
            assert.strictEqual(fields.rowRoot, vectors.roots[count]);
            assert.deepStrictEqual(fields.siblings, vectors.proofs[count].siblings);
            assert.strictEqual(verifyAnchorRow(fields), true);
        }
    });

    it('rejects a proof checked against another batch root', function () {
        const fields = fixture(5);
        fields.rowRoot = vectors.roots[8];
        assert.strictEqual(verifyAnchorRow(fields), false);
    });

    it('rejects a forged leaf', function () {
        const fields = fixture();
        fields.rowJson = '{"id":2,"method":"forged"}';
        assert.strictEqual(verifyAnchorRow(fields), false);
    });

    it('rejects an index at or above the signed row count', function () {
        const fields = fixture();
        fields.leafIndex = fields.rowCount;
        assert.strictEqual(verifyAnchorRow(fields), false);
    });

    it('rejects a proof with the wrong tree depth', function () {
        const fields = fixture();
        fields.siblings = fields.siblings.slice(1);
        assert.strictEqual(verifyAnchorRow(fields), false);
    });
});
