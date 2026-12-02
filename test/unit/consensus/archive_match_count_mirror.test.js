/*********************************************************************
 *
 * Copyright © 2025-2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC - https://dankest.llc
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
const fs = require('fs');
const Module = require('module');
const path = require('path');
const { execFileSync } = require('child_process');

const sdkConstants = require('../../../src/protocol/constants.js');
const { siblingCheckout, skipOrFail } = require('../../helpers/sibling_checkout.js');

const { ARCHIVE_MATCH_COUNT_ACTIVATION } = sdkConstants;
const sdkConstantsSource = fs.readFileSync(require.resolve('../../../src/protocol/constants.js'), 'utf8');

// Name the flag-day maps the SDK exports today, so discovery can never pass on an empty list.
const KNOWN_ACTIVATION_MAPS = [
    'STAKE_WEIGHTED_QUORUM_ACTIVATION',
    'EQUIV_HEADER_ACTIVATION',
    'STATE_COMMITMENT_ACTIVATION',
    'CHECKPOINT_COMMITMENT_ACTIVATION',
    'ANCHOR_REWARD_ACTIVATION',
    'ARCHIVE_REWARD_ACTIVATION',
    'ANCHOR_ACTIVATION',
    'ARCHIVE_MATCH_COUNT_ACTIVATION',
    'CROSS_CHAIN_ROYALTY_ACTIVATION',
];

// Find every exported activation map by name, so a newly added map is compared automatically.
const SDK_ACTIVATION_MAPS = Object.keys(sdkConstants).filter((name) => /_ACTIVATION$/.test(name));

const docsDir = process.env.XCHAIN_DOCS_DIR || process.env.XCHAIN_DOCUMENTATION_DIR
    || path.join(__dirname, '..', '..', '..', '..', 'xchain-documentation');
const canonicalConstants = path.join(docsDir, 'protocol', 'constants.js');

function requireCommitted(canonicalPath) {
    const root = path.dirname(path.dirname(fs.realpathSync(canonicalPath)));
    const source = execFileSync('git', ['-C', root, 'show', 'HEAD:protocol/constants.js'], {
        encoding: 'utf8',
    });
    const canonicalModule = new Module(canonicalPath, module);
    canonicalModule.filename = canonicalPath;
    canonicalModule.paths = Module._nodeModulePaths(root);
    canonicalModule._compile(source, canonicalPath);
    return canonicalModule.exports;
}

function canonicalExports(ctx, what = 'the archive MATCH_COUNT activation mirror') {
    const canon = siblingCheckout(__dirname, canonicalConstants);
    if (canon.usable) return require(canon.path);
    if (!fs.existsSync(canon.path)) {
        skipOrFail(ctx, canon, what);
        return null;
    }
    return requireCommitted(canon.path);
}

describe('archive MATCH_COUNT activation mirror', function () {
    it('pins the activation map', function () {
        assert.deepStrictEqual(ARCHIVE_MATCH_COUNT_ACTIVATION, {
            mainnet: 0,
            'BTC:testnet': 155001,
            'LTC:testnet': 4906040,
            'DOGE:testnet': 67962387,
            testnet: 9999999999,
            regtest: 0,
        });

        const mapSource = sdkConstantsSource.match(
            /const ARCHIVE_MATCH_COUNT_ACTIVATION = \{[\s\S]*?\n\};/
        )[0];
        assert.doesNotMatch(mapSource, /9999999999/);
        // Mainnet is armed from genesis (MR-61); only the bare testnet fallback keeps the sentinel.
        assert.match(mapSource, /\n {4}mainnet: 0,\n/);
        assert.strictEqual((mapSource.match(/\bUNARMED\b/g) || []).length, 1);
    });

    it('matches the documentation canon', function () {
        const { ARCHIVE_MATCH_COUNT_ACTIVATION: expected } = canonicalExports(this);
        assert.deepStrictEqual(ARCHIVE_MATCH_COUNT_ACTIVATION, expected);
    });
});

// Wallets and tools require these maps from the SDK, so a canon re-pin must turn this red.
describe('SDK activation maps mirror the documentation canon', function () {
    let canon = null;

    before(function () {
        canon = canonicalExports(this, 'the SDK activation-map mirror');
    });

    it('discovers every known activation map export', function () {
        const missing = KNOWN_ACTIVATION_MAPS.filter((name) => !SDK_ACTIVATION_MAPS.includes(name));
        assert.deepStrictEqual(missing, [], 'src/protocol/constants.js stopped exporting: ' + missing.join(', '));
    });

    SDK_ACTIVATION_MAPS.forEach((name) => {
        it(name + ' equals the documentation canon', function () {
            assert.ok(Object.prototype.hasOwnProperty.call(canon, name),
                'the SDK exports ' + name + ' but xchain-documentation/protocol/constants.js publishes no such map');
            assert.deepStrictEqual(sdkConstants[name], canon[name],
                name + ' diverges from xchain-documentation/protocol/constants.js');
        });
    });
});
