// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const zlib = require('zlib');
const checkpoint = require('../../../../src/checkpoint.js');
const light = require('../../../../src/protocol/light_client.js');
const { attachFoldArchive } = require('../../../../src/protocol/light_client/fold_archive_attach.js');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const pubkey = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const validators = [{ pubkey, source: pubkey, weight: '100' }];
const json = '{"matches":[]}';
const digest = crypto.createHash('sha256').update(json, 'utf8').digest('hex');
const archiveB64 = zlib.gzipSync(Buffer.from(json, 'utf8')).toString('base64url');
const fold = { match_batch_seq: 42, match_count: 0, batch_crc32: '28cc9f07', total_chunks: 1 };

function signedCheckpoint(bodyDigest) {
    const cp = {
        chain: 'BTC', network: 'regtest', block_index: 100, block_hash: 'c0'.repeat(32),
        ledger_hash: 'a1'.repeat(32), actions_hash: 'b2'.repeat(32), contract_hash: 'c3'.repeat(32),
        checkpoint_seq: 7, snapshot_block: 100, state_root: 'd4'.repeat(32), state_root_version: 1,
        block_merkle_root: 'e5'.repeat(32), block_merkle_version: 1, fold_archive: { ...fold }
    };
    const raw = ['XCHECKPOINT', 'BTC', 'regtest', 100, cp.block_hash, cp.ledger_hash,
        cp.actions_hash, cp.contract_hash, 7, 100, cp.state_root, 1, cp.block_merkle_root, 1,
        42, 0, fold.batch_crc32, 1].join('|');
    const canonical = 'EQUIV|XCHECKPOINT|BTC|regtest|100|7|42|0||' + raw
        + (bodyDigest == null ? '' : '|' + bodyDigest);
    if (bodyDigest != null) cp.fold_archive.body_sha256 = bodyDigest;
    cp.validator_signatures = [{ pubkey,
        sig: crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey).toString('hex') }];
    return cp;
}

function wire(cp) {
    const a = cp.fold_archive;
    return ['ANCHOR', 3, cp.network, cp.snapshot_block, 1,
        cp.chain, cp.block_index, cp.block_hash, cp.ledger_hash, cp.actions_hash, cp.contract_hash,
        cp.checkpoint_seq, cp.snapshot_block, cp.state_root, cp.state_root_version,
        cp.block_merkle_root, cp.block_merkle_version, 1, pubkey, cp.validator_signatures[0].sig,
        1, 0, a.match_batch_seq, a.match_count, a.batch_crc32, a.total_chunks,
        ...(a.body_sha256 == null ? [] : [a.body_sha256]), archiveB64,
        'ab'.repeat(32), 1, pubkey, cp.validator_signatures[0].sig].join('|');
}

const paths = {
    checkpoint: cp => cp,
    'v3 wire': cp => light.anchorBundleSection(wire(cp), 'BTC'),
    'explorer row': cp => light.anchorToCheckpoint({ ...cp, ...cp.fold_archive, version: 3, fold_archive: undefined }),
    'split archive row': cp => attachFoldArchive({ ...cp, fold_archive: undefined }, [
        { chain: null, ...cp.fold_archive, validator_signatures: JSON.stringify(cp.validator_signatures) }
    ])
};

describe('archive body digest signature binding', function () {
    for (const [name, parse] of Object.entries(paths)) {
        it('verifies a legacy wrapper through ' + name, function () {
            const cp = parse(signedCheckpoint());
            assert.strictEqual(Object.hasOwn(cp.fold_archive, 'body_sha256'), false);
            assert.strictEqual(checkpoint.verifyCheckpoint(cp, validators).valid, true);
        });

        it('preserves and verifies a digest-bearing wrapper through ' + name, function () {
            const cp = parse(signedCheckpoint(digest));
            assert.strictEqual(cp.fold_archive.body_sha256, digest);
            assert.strictEqual(checkpoint.verifyCheckpoint(cp, validators).valid, true);
            assert.strictEqual(light.verifyAnchoredCheckpoint({ checkpoint: cp, validators, confirmations: 1000 }).verified, true);
        });

        it('rejects a forged digest through ' + name, function () {
            const cp = signedCheckpoint(digest);
            cp.fold_archive.body_sha256 = 'ff'.repeat(32);
            assert.strictEqual(checkpoint.verifyCheckpoint(parse(cp), validators).valid, false);
        });

        it('rejects an unsigned digest appended to a legacy wrapper through ' + name, function () {
            const cp = signedCheckpoint();
            cp.fold_archive.body_sha256 = digest;
            assert.strictEqual(checkpoint.verifyCheckpoint(parse(cp), validators).valid, false);
        });
    }

    it('keeps the archive payload and publisher tail aligned in both v3 forms', function () {
        for (const bodyDigest of [undefined, digest]) {
            const cp = signedCheckpoint(bodyDigest);
            const parsed = light.parseAnchorV3(wire(cp));
            assert.strictEqual(parsed.archive.body_sha256, bodyDigest);
            assert.strictEqual(parsed.archive.archive_b64, archiveB64);
            assert.strictEqual(parsed.publisher, 'ab'.repeat(32));
            assert.deepStrictEqual(parsed.publisher_attestations, cp.validator_signatures);
        }
    });
});
