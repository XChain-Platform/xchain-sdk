'use strict';

// Copyright © 2025-2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
require('../../../src/utils/apply_bufferutils_patch.js');
const bitcoin = require('bitcoinjs-lib');

const bindingRegistry = require('../../../src/carrier/bind_action_carrier.js');
const actionlessRegistry = require('../../../src/carrier/assert_no_action_carrier.js');

const NET = bitcoin.networks.bitcoin;
const OWN = bitcoin.payments.p2wpkh({ hash: Buffer.alloc(20, 0xab), network: NET }).output;
const INTENT = 'SEND|0|TOK|1|1RecipientAAAAAAAAAAAAAAAAAAAAAAAA|m';
const SUBSTITUTE = 'SEND|0|TOK|1000|1RecipientBBBBBBBBBBBBBBBBBBBBBBBB|m';

function carrierScript(prevHash, action) {
    const txid = Buffer.from(prevHash).reverse().toString('hex');
    const cipher = crypto.createCipheriv('aes-128-ctr', txid.slice(0, 16), txid.slice(16, 32));
    const tagged = Buffer.concat([Buffer.from('XCHN'), bitcoin.script.compile([Buffer.from(action)])]);
    return bitcoin.payments.embed({ data: [Buffer.concat([cipher.update(tagged), cipher.final()])] }).output;
}

function psbtWith(action) {
    const prevHash = crypto.randomBytes(32);
    const psbt = new bitcoin.Psbt({ network: NET });
    psbt.addInput({ hash: prevHash, index: 0, witnessUtxo: { script: OWN, value: 100000 } });
    if (action) psbt.addOutput({ script: carrierScript(prevHash, action), value: 0 });
    psbt.addOutput({ script: OWN, value: 90000 });
    return psbt;
}

function exportedChecks(registry, prefix) {
    return Object.entries(registry).filter(([name, value]) => name.startsWith(prefix) && typeof value === 'function');
}

describe('exported carrier pre-sign check registry', function () {
    it('drives every assertCarrierBinding export against a substituted action', function () {
        const checks = exportedChecks(bindingRegistry, 'assertCarrierBinding');
        assert.ok(checks.length > 0, 'no carrier-binding check is exported');
        for (const [name, check] of checks) {
            const args = { actionString: INTENT, encoding: 'OP_RETURN', rawData: null, network: NET };
            assert.doesNotThrow(() => check({ ...args, psbt: psbtWith(INTENT) }), name + ' refused its own intent');
            assert.throws(() => check({ ...args, psbt: psbtWith(SUBSTITUTE) }), undefined,
                name + ' accepted an action other than the caller intent');
        }
    });

    it('drives every assertNoActionCarrier export against a hidden action', function () {
        const checks = exportedChecks(actionlessRegistry, 'assertNoActionCarrier');
        assert.ok(checks.length > 0, 'no actionless carrier check is exported');
        for (const [name, check] of checks) {
            assert.doesNotThrow(() => check({ psbt: psbtWith(null), network: NET }), name + ' refused ordinary outputs');
            assert.throws(() => check({ psbt: psbtWith(SUBSTITUTE), network: NET }), undefined,
                name + ' accepted an action carrier');
        }
    });
});
