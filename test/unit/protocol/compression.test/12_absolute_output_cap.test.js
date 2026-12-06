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
 **********************************************************************/

'use strict';

const assert = require('assert');
const crypto = require('crypto');
const zlib = require('zlib');

const CompressionUtils = require('../../../../src/protocol/compression.js');
const GatedFileUtils = require('../../../../src/actions/gated_file.js');

function moderateRatioFixture() {
    const seed = crypto.randomBytes(512 * 1024);
    const original = Buffer.concat([seed, seed]);
    return { original, stored: zlib.deflateRawSync(original) };
}

describe('CompressionUtils absolute output cap', function () {
    const compression = new CompressionUtils();

    it('aborts before a low absolute output limit', async function () {
        const fixture = moderateRatioFixture();
        assert.ok(fixture.original.length < fixture.stored.length * CompressionUtils.COMPRESSION_MAX_RATIO);
        const result = await compression.inflate(fixture.stored, { maxOutputBytes: 100_000 });
        assert.strictEqual(result.inflated, false);
        assert.strictEqual(result.storedForm, true);
        assert.strictEqual(result.error, 'OUTPUT_LIMIT_EXCEEDED');
        assert.ok(result.bytes.equals(fixture.stored));
    });

    it('inflates the same bytes when the absolute limit allows them', async function () {
        const fixture = moderateRatioFixture();
        const result = await compression.inflate(fixture.stored, { maxOutputBytes: 2_000_000 });
        assert.strictEqual(result.inflated, true);
        assert.ok(result.bytes.equals(fixture.original));
    });

    it('uses a finite default and rejects unusable cap values', function () {
        const expected = CompressionUtils.INFLATE_DEFAULT_MAX_OUTPUT_BYTES;
        assert.strictEqual(CompressionUtils.inflationCeiling(1000), 150_000);
        assert.strictEqual(CompressionUtils.inflationCeiling(10_000_000), expected);
        const unusable = [NaN, Infinity, -1, 0, 1.5, null, {}, 'abc', '1e999'];
        for (const maxOutputBytes of unusable) {
            assert.strictEqual(
                CompressionUtils.inflationCeiling(10_000_000, { maxOutputBytes }),
                expected
            );
        }
        assert.strictEqual(
            CompressionUtils.inflationCeiling(10_000_000, { maxOutputBytes: '100000' }),
            100_000
        );
    });

    it('applies the absolute cap after gated-file decryption', async function () {
        const fixture = moderateRatioFixture();
        const gatedFile = new GatedFileUtils();
        const key = gatedFile.generateKey().key;
        const ciphertext = gatedFile.encryptWithKey(fixture.stored, key);
        const result = await gatedFile.decryptAndInflateFileBytes(ciphertext, key, {
            compressed: '1', maxOutputBytes: 100_000
        });
        assert.strictEqual(result.inflated, false);
        assert.strictEqual(result.storedForm, true);
        assert.strictEqual(result.error, 'OUTPUT_LIMIT_EXCEEDED');
        assert.ok(result.bytes.equals(fixture.stored));
    });
});
