/*********************************************************************
 *
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC – https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 ********************************************************************/

'use strict';

const assert = require('assert');
const light = require('../../../../src/protocol/light_client.js');

const hash = (char) => char.repeat(64);
const signature = (char) => char.repeat(128);
const ROW_ROOT_ENV = 'XC_ANCHOR_ROW_ROOT_REGTEST_ACTIVATION';

function withRowRootGate(value, fn){
    const saved = process.env[ROW_ROOT_ENV];
    try {
        if (value === undefined) delete process.env[ROW_ROOT_ENV];
        else process.env[ROW_ROOT_ENV] = value;
        return fn();
    } finally {
        if (saved === undefined) delete process.env[ROW_ROOT_ENV];
        else process.env[ROW_ROOT_ENV] = saved;
    }
}

function section(chain, height, char){
    return [
        chain, height, hash(char), hash(char), hash(char), hash(char), height, 100,
        hash(char), 1, hash(char), 1, 1, hash(char), signature(char)
    ];
}

function v3Wire(archiveCount, wrapperSectionIndex){
    const parts = [
        'ANCHOR', '3', 'regtest', 100, 3,
        ...section('BTC', 10, 'a'),
        ...section('DOGE', 20, 'b'),
        ...section('LTC', 30, 'c'),
        archiveCount
    ];
    if (Number(archiveCount) === 1)
        parts.push(wrapperSectionIndex, 42, 17, '9C4E1B22', 1, 'H4sIAAAAAAAAAw==');
    if (Number(archiveCount) === 2)
        parts.push(wrapperSectionIndex, 42, 23, 17, hash('f'));
    parts.push(hash('d'), 1, hash('e'), signature('e'));
    return parts.join('|');
}

function v0Wire(){
    return [
        'ANCHOR', '0', 'regtest', 100, 1,
        ...section('BTC', 10, 'a'), hash('d'), 0
    ].join('|');
}

describe('light client ANCHOR v3 parser', function () {
    it('parses chain sections and binds the archive through WRAPPER_SECTION_INDEX', function () {
        const parsed = light.parseAnchorV3(v3Wire(1, 2));
        assert.strictEqual(parsed.version, 3);
        assert.strictEqual(parsed.network, 'regtest');
        assert.deepStrictEqual(parsed.sections.map((item) => item.chain), ['BTC', 'DOGE', 'LTC']);
        assert.strictEqual(parsed.archive_count, 1);
        assert.strictEqual(parsed.archive.wrapper_section_index, 2);
        assert.strictEqual(parsed.sections[parsed.archive.wrapper_section_index].chain, 'LTC');
        assert.strictEqual(parsed.archive.match_batch_seq, 42);
        assert.strictEqual(parsed.archive.match_count, 17);
        assert.strictEqual(parsed.archive.batch_crc32, '9c4e1b22');
        assert.strictEqual(parsed.archive.total_chunks, 1);
        assert.strictEqual(parsed.publisher_attestations.length, 1);
        assert.strictEqual(light.anchorBundleSection(v3Wire(1, 2), 'doge').block_index, 20);
    });

    it('parses ARCHIVE_COUNT 0 without consuming archive fields', function () {
        const parsed = light.parseAnchorV3(v3Wire(0));
        assert.strictEqual(parsed.archive_count, 0);
        assert.strictEqual(parsed.archive, null);
        assert.strictEqual(parsed.publisher, hash('d'));
        assert.strictEqual(parsed.publisher_attestations.length, 1);
    });

    it('refuses ARCHIVE_COUNT 2 below the gate', function () {
        withRowRootGate(undefined, () => {
            assert.throws(() => light.parseAnchorV3(v3Wire(2, 0)), /invalid: ARCHIVE_COUNT/);
        });
    });

    it('accepts ARCHIVE_COUNT 2 above the gate and binds its root fields', function () {
        withRowRootGate('0', () => {
            const parsed = light.parseAnchorV3(v3Wire(2, 0));
            assert.deepStrictEqual(parsed.archive, {
                wrapper_section_index: 0, match_batch_seq: 42, row_count: 23,
                match_count: 17, row_root: hash('f')
            });
            assert.deepStrictEqual(parsed.sections[0].fold_archive, {
                match_batch_seq: 42, row_count: 23, match_count: 17, row_root: hash('f')
            });
        });
    });

    it('refuses a wrapper index outside the parsed section list', function () {
        assert.throws(() => light.parseAnchorV3(v3Wire(1, 3)), /invalid: WRAPPER_SECTION_INDEX/);
    });

    it('leaves the shipped v0 parser and version boundary unchanged', function () {
        const wire = v0Wire();
        const parsed = light.parseAnchorV0(wire);
        assert.strictEqual(parsed.version, 0);
        assert.strictEqual(parsed.sections[0].chain, 'BTC');
        assert.strictEqual(light.anchorBundleSection(wire, 'BTC').block_index, 10);
        assert.throws(() => light.parseAnchorV0(v3Wire(0)), /not an ANCHOR bundle/);
        for (const version of [0, 1, 2])
            assert.throws(() => light.parseAnchorV3(String(version) + '|x'), /not an ANCHOR v3 bundle/);
    });
});
