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

const assert = require('assert');
const zlib = require('zlib');
const CompressionUtils = require('../../../../src/protocol/compression.js');
const GatedFileUtils = require('../../../../src/actions/gated_file.js');
const { rawDataMatches } = require('../../../../src/carrier/verify_carrier_scripts.js');

const ORIGINAL = Buffer.from('hello hello hello '.repeat(40), 'utf8');
const DEFLATED = zlib.deflateRawSync(ORIGINAL);
const TAILS = { 'one zero byte': Buffer.from([0]), JUNK: Buffer.from('JUNK'), 'a second stream': DEFLATED, '70000 bytes': Buffer.alloc(70000, 7) };

describe('CompressionUtils bytes after the end of the deflate stream', function () {
    for (const [name, tail] of Object.entries(TAILS)) {
        it('serves stored form when followed by ' + name, async function () {
            const stored = Buffer.concat([DEFLATED, tail]);
            const r = await new CompressionUtils().inflate(stored);
            assert.strictEqual(r.inflated, false);
            assert.strictEqual(r.storedForm, true);
            assert.strictEqual(r.error, 'INVALID_DEFLATE_STREAM');
            assert.ok(r.bytes.equals(stored));
        });
    }

    it('still inflates clean streams at zlib chunk boundaries', async function () {
        for (const size of [0, 1, 16383, 16384, 16385, 49152]) {
            const raw = Buffer.alloc(size, 'abcdefg');
            const r = await new CompressionUtils().inflate(zlib.deflateRawSync(raw), { maxRatio: 2000 });
            assert.strictEqual(r.error, null, 'size ' + size);
            assert.ok(r.bytes.equals(raw), 'size ' + size);
        }
    });

    it('serves a decrypted gated payload in stored form', async function () {
        const gated = new GatedFileUtils();
        const plaintext = Buffer.concat([DEFLATED, TAILS.JUNK]);
        const sealed = await gated.compressAndEncryptFileBytes(plaintext, { compress: false });
        const back = await gated.decryptAndInflateFileBytes(sealed.ciphertext, sealed.key, { compressed: '1' });
        assert.strictEqual(back.error, 'INVALID_DEFLATE_STREAM');
        assert.ok(back.bytes.equals(plaintext));
    });

    it('refuses a compressed carrier push with bytes after its stream', function () {
        const action = Buffer.from('FILE');
        assert.strictEqual(rawDataMatches([action, DEFLATED], ORIGINAL, true), true);
        for (const tail of [TAILS['one zero byte'], TAILS.JUNK])
            assert.strictEqual(rawDataMatches([action, Buffer.concat([DEFLATED, tail])], ORIGINAL, true), false);
    });
});
