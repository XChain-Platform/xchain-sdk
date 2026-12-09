// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.
//
// Unit: SLASH v0 equivocation-proof builder. Proves a proof built from two
// conflicting EQUIV-headered canonicals serializes to the slash.md wire format
// with CAPABILITY derived from the engine tag, and that every proof the chain
// would record invalid is refused before a fee is spent.

const { expect } = require('chai');
const { ed25519 } = require('@noble/curves/ed25519.js');
const { XChainSDK, SlashHelpers } = require('../../../index.js');
const eq = require('../../../src/consensus/equivocation_header.js');

const sdk = new XChainSDK({ network: 'bitcoin-mainnet', compactTickers: false });
const seed = Buffer.alloc(32, 7);
const pub = Buffer.from(ed25519.getPublicKey(seed)).toString('hex');
const sign = (m) => Buffer.from(ed25519.sign(Buffer.from(m, 'utf8'), seed)).toString('hex');

function proof(tag, extra) {
    const a = eq.buildEquivCanonical(tag, 'm_42', 3, 'one|x');
    const b = eq.buildEquivCanonical(tag, 'm_42', 3, 'two|y');
    return Object.assign({ offenderPubkey: pub, msgA: a, sigA: sign(a), msgB: b, sigB: sign(b) }, extra);
}

describe('SLASH equivocation-proof builder', function () {
    it('exposes the builder', function () {
        expect(sdk.slashing).to.be.instanceOf(SlashHelpers);
    });

    it('derives CAPABILITY from the engine tag and base64url-encodes both canonicals', function () {
        const p = sdk.slashing.proofParams(proof(eq.ENGINE_TAGS.DEX));
        expect(p.version).to.equal(0);
        expect(p.capability).to.equal('cross_chain');
        expect(Buffer.from(p.msgA, 'base64url').toString('utf8')).to.equal('EQUIV|XDEX|m_42|3||one|x');
        expect(Buffer.from(p.msgB, 'base64url').toString('utf8')).to.equal('EQUIV|XDEX|m_42|3||two|y');
    });

    it('maps every slashable engine to its membership label', function () {
        const t = eq.ENGINE_TAGS;
        const want = { DEX: 'cross_chain', XCALL: 'cross_chain', CHECKPOINT: 'oracle_publish', ORACLE: 'price',
            ORACLE_BATCH: 'price', ATTEST: 'attestation', BRIDGE: 'cross_chain', POLICY: 'cross_chain',
            LIST_SHARE: 'cross_chain', CONFIG: 'config' };
        Object.keys(want).forEach((k) => {
            expect(sdk.slashing.proofParams(proof(t[k])).capability, k).to.equal(want[k]);
        });
    });

    it('serializes to the SLASH v0 wire format', function () {
        const p = sdk.slashing.proofParams(proof(eq.ENGINE_TAGS.CHECKPOINT));
        const line = p.actionString;
        expect(line).to.equal(['SLASH', '0', p.capability, p.offenderPubkey, p.msgA, p.sigA, p.msgB, p.sigB].join('|'));
    });

    it('refuses proofs the chain would record invalid', function () {
        const h = sdk.slashing;
        const good = proof(eq.ENGINE_TAGS.DEX);
        expect(() => h.proofParams(Object.assign({}, good, { msgA: 'no header', sigA: sign('no header') }))).to.throw(/EQUIV header/);
        expect(() => h.proofParams(Object.assign({}, good, { msgB: 'EQUIV|XDEX|m_42|4||two|y' }))).to.throw(/header/);
        expect(() => h.proofParams(Object.assign({}, good, { msgB: good.msgA, sigB: good.sigA }))).to.throw(/identical/);
        expect(() => h.proofParams(Object.assign({}, good, { sigB: good.sigA }))).to.throw(/sigB does not verify/);
        expect(() => h.proofParams(Object.assign({}, good, { offenderPubkey: 'ab' }))).to.throw(/offenderPubkey/);
        expect(() => h.proofParams(proof(eq.ENGINE_TAGS.NODEPROOF))).to.throw(/not slashable/);
        expect(() => h.proofParams(proof(eq.ENGINE_TAGS.ROLLCALL))).to.throw(/not slashable/);
    });
});
