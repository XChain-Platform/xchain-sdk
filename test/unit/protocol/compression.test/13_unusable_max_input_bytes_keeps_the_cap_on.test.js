'use strict';

const assert = require('assert');
const CompressionUtils = require('../../../../src/protocol/compression.js');
const { SDKCompressionError } = require('../../../../src/utils/errors.js');

const DEFAULT_CAP = 16 * 1024 * 1024;

async function expectInputTooLarge(compression, value, length = DEFAULT_CAP + 1) {
    await assert.rejects(
        compression.compress(Buffer.alloc(length), { maxInputBytes: value }),
        (error) => error instanceof SDKCompressionError && error.code === 'INPUT_TOO_LARGE'
    );
}

describe('CompressionUtils unusable maxInputBytes', function () {
    const compression = new CompressionUtils();

    it('keeps the default cap on for unusable values', async function () {
        for (const value of [NaN, Infinity, -1, 0, 1.5, null, {}, 'abc', '', '1e999'])
            await expectInputTooLarge(compression, value);
    });

    it('does not turn null into a zero-byte cap', async function () {
        const compressed = await compression.compress(Buffer.from('small payload'), { maxInputBytes: null });
        assert.ok(Buffer.isBuffer(compressed));
    });

    it('honors numeric and numeric-string custom caps', async function () {
        await expectInputTooLarge(compression, 1024, 2048);
        await expectInputTooLarge(compression, '1024', 2048);
    });
});
