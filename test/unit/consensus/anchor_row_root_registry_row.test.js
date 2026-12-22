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

const gates = require('../../../src/consensus/gate_registry');
const config = require('../../../src/config');

const ENV = 'XC_ANCHOR_ROW_ROOT_REGTEST_ACTIVATION';
const KEY = 'anchor_row_root_activation.ANCHOR_ROW_ROOT_ACTIVATION';

function withEnv(value, fn) {
    const saved = process.env[ENV];
    try {
        if (value === undefined) delete process.env[ENV];
        else process.env[ENV] = value;
        return fn();
    } finally {
        if (saved === undefined) delete process.env[ENV];
        else process.env[ENV] = saved;
    }
}

describe('anchor row root activation registry row', function () {
    it('reads the regtest arm through the config accessor', function () {
        withEnv(undefined, () => assert.strictEqual(config.env.anchorRowRootRegtestActivation(), undefined));
        withEnv('0', () => assert.strictEqual(config.env.anchorRowRootRegtestActivation(), '0'));
    });

    it('pins the public heights and leaves regtest unpinned', function () {
        withEnv(undefined, () => {
            assert.deepStrictEqual(gates.get(KEY), {
                'BTC:mainnet': 981406,
                'LTC:mainnet': 3235009,
                'DOGE:mainnet': 6510118,
                mainnet: 9999999999,
                'BTC:testnet': 167982,
                'LTC:testnet': 5205393,
                'DOGE:testnet': 68206700,
                testnet: 9999999999,
                regtest: null,
            });
        });
    });

    it('arms the regtest entry from the shared variable at height 0', function () {
        withEnv('0', () => assert.strictEqual(gates.get(KEY).regtest, 0));
    });

    it('is inactive on regtest unarmed and active once armed', function () {
        withEnv(undefined, () => assert.strictEqual(gates.activeAt(KEY, 'regtest', 'BTC', 100, null), false));
        withEnv('0', () => assert.strictEqual(gates.activeAt(KEY, 'regtest', 'BTC', 100, null), true));
    });

    it('activates mainnet at the BTC height and not one block before', function () {
        withEnv(undefined, () => {
            assert.strictEqual(gates.activeAt(KEY, 'mainnet', 'BTC', 981405, null), false);
            assert.strictEqual(gates.activeAt(KEY, 'mainnet', 'BTC', 981406, null), true);
        });
    });
});
