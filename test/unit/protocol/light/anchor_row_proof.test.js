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
const { verifyAnchorRow, proveAnchorRow } = require('../../../../src/protocol/light_client/anchor_row_proof.js');

const signer = (() => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const spki = publicKey.export({ format: 'der', type: 'spki' });
    return { privateKey, pubkey: spki.subarray(spki.length - 32).toString('hex') };
})();

function rowLeaf(kind, rowJson){
    return M.leafHash(M.joinFields(['XCAROW', '1', kind, rowJson]));
}

function fixture(){
    const rows = [
        { kind: 'matches', rowJson: '{"id":1,"amount":"2"}' },
        { kind: 'calls', rowJson: '{"id":2,"method":"settle"}' },
        { kind: 'rewards', rowJson: '{"id":3,"amount":"1"}' }
    ];
    const leaves = rows.map((row) => rowLeaf(row.kind, row.rowJson));
    const root = M.toHex(M.fixedMerkleRoot(leaves));
    const path = M.fixedMerkleProof(leaves, 1);
    return Object.assign({}, rows[1], { leafIndex: 1, siblings: path.siblings,
        rowCount: rows.length, rowRoot: root });
}

function signedCheckpoint(fields){
    const cp = {
        chain: 'BTC', network: 'mainnet', block_index: 981600,
        block_hash: '11'.repeat(32), ledger_hash: '22'.repeat(32),
        actions_hash: '33'.repeat(32), contract_hash: '44'.repeat(32),
        checkpoint_seq: 9, snapshot_block: 981600,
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

describe('anchor row proofs', function () {
    it('accepts a row whose inclusion root has a signed wrapper quorum', async function () {
        const fields = fixture();
        const cp = signedCheckpoint(fields);
        const result = await proveAnchorRow({ explorerUrl: 'https://fixture.invalid',
            network: 'mainnet', rowRoot: fields.rowRoot, leafIndex: fields.leafIndex,
            validators: [{ pubkey: signer.pubkey, source: signer.pubkey, weight: '100' }],
            fetchImpl: async () => response({ proof: fields, checkpoint: cp }) });
        assert.strictEqual(result.verified, true);
        assert.strictEqual(result.reason, null);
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

    it('rejects a valid inclusion path when the wrapper did not sign the row root', async function () {
        const fields = fixture();
        const cp = signedCheckpoint(fields);
        delete cp.fold_archive;
        const result = await proveAnchorRow({ explorerUrl: 'https://fixture.invalid',
            network: 'mainnet', rowRoot: fields.rowRoot, leafIndex: fields.leafIndex,
            validators: [{ pubkey: signer.pubkey, source: signer.pubkey, weight: '100' }],
            fetchImpl: async () => response({ proof: fields, checkpoint: cp }) });
        assert.strictEqual(result.verified, false);
        assert.strictEqual(result.reason, 'ROW_ROOT_NOT_SIGNED');
    });
});
