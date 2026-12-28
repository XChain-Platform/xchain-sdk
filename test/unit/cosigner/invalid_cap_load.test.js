// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md.

'use strict';

const { expect } = require('chai');
const ecc = require('@bitcoinerlab/secp256k1');
const AgentSession = require('../../../src/cosigner/agent_session.js');
const CoSigner = require('../../../src/cosigner/co_signer.js');
const { SDKPolicyError } = require('../../../src/utils/errors.js');

const fakeSdk = {
    wallet: {
        importWIF: () => ({ publicKeyHex: '02ab', publicKey: Buffer.from('02ab', 'hex'), compressed: true }),
        deriveAddress: () => 'agent1testaddress',
    },
};

function agent(policy) {
    return () => new AgentSession(fakeSdk, 'WIF', Object.assign({ allowedActions: ['SEND'] }, policy));
}

function coSigner(policy) {
    const secretKey = Buffer.alloc(32);
    secretKey[31] = 1;
    const otherKey = Buffer.alloc(32);
    otherKey[31] = 2;
    return () => new CoSigner({
        secretKey,
        publicKeys: [Buffer.from(ecc.pointFromScalar(otherKey, true)), Buffer.from(ecc.pointFromScalar(secretKey, true))],
        policy: Object.assign({ allowedActions: ['SEND'] }, policy),
    });
}

describe('policy cap validation at load', function () {
    it('AgentSession rejects malformed caps even with allowUnbounded', function () {
        const malformed = [
            { maxPerAction: { SEND: { '*': 'NaN' } } },
            { maxPerAction: { SEND: { '*': 'Infinity' } } },
            { maxPerAction: { SEND: { '*': '1,000' } } },
            { maxPerAction: { SEND: { '*': '1e5' } } },
            { maxPerAction: { SEND: { '*': -1 } } },
            { maxPerAction: { SEND: { '*': NaN } } },
            { maxPerWindow: { hours: 1, perTick: { '*': 'Infinity' } } },
            { maxPerAction: { SEND: { '*': '10', TOK: 'NaN' } } },
            { confirmAbove: { perTick: { '*': 'NaN' }, handler: async () => true } },
            { maxPerAction: { SEND: { '*': 'NaN' } }, allowUnbounded: true },
        ];
        for (const policy of malformed)
            expect(agent(policy), JSON.stringify(policy)).to.throw(SDKPolicyError).with.property('code', 'POLICY_INVALID');
    });

    it('AgentSession accepts supported cap values', function () {
        for (const cap of ['0', '10', '0.5', 10])
            expect(agent({ maxPerAction: { SEND: { '*': cap } } }), String(cap)).to.not.throw();
    });

    it('CoSigner rejects a malformed cap during construction', function () {
        expect(coSigner({ maxPerAction: { SEND: { '*': 'NaN' } } }))
            .to.throw(/maxPerAction\.SEND\.\*/);
    });
});
