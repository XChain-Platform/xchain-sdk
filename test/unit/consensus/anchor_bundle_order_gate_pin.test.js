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
const { registry } = require('../../../src/consensus/gate_registry/core');

const KEY = 'anchor_bundle_order_activation.ANCHOR_BUNDLE_ORDER_ACTIVATION';

describe('anchor bundle order activation registry pin', function () {
    it('pins the height row and activation behavior', function () {
        assert.strictEqual(gates.has(KEY), true);
        assert.strictEqual(registry.unitOf(KEY), 'height');
        assert.deepStrictEqual(gates.get(KEY), {
            mainnet: 0,
            'BTC:testnet': 155001,
            'LTC:testnet': 4906040,
            'DOGE:testnet': 67962387,
            testnet: 9999999999,
            regtest: 0,
        });

        assert.strictEqual(gates.activeAt(KEY, 'regtest', null, 0, null), true);
        assert.strictEqual(gates.activeAt(KEY, 'regtest', null, 70000000, null), true);
        assert.strictEqual(gates.activeAt(KEY, 'testnet', null, 70000000, null), false);
        assert.strictEqual(gates.activeAt(KEY, 'testnet', 'DOGE', 67962386, null), false);
        assert.strictEqual(gates.activeAt(KEY, 'testnet', 'DOGE', 67962387, null), true);
        assert.strictEqual(gates.activeAt(KEY, 'mainnet', null, -1, null), false);
        assert.strictEqual(gates.activeAt(KEY, 'mainnet', null, 0, null), true);
    });
});
