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
// Unit: DELEGATE (signing-capability rotate/revoke) raw wrapper. Pins the
// PUBLIC surface, which is where the fee is spent: validator.test.js proves
// validateDelegate's per-version field lists, and this file proves the same
// rules actually reach a caller who goes through sdk.delegate(). VOTE's half of
// the same defect is pinned in vote.test.js.

const { expect } = require('chai');
const { XChainSDK, buildKeyProof, decoder } = require('../../../index.js');

describe('DELEGATE raw wrapper refuses commands the consumer rejects', function () {
    // compactTickers:false so createAction never reaches the network to resolve
    // ticker names; we assert on serialization only.
    const sdk = new XChainSDK({ network: 'bitcoin-mainnet', compactTickers: false });
    const PUB = 'a'.repeat(64);

    // The empty payload auto-selects the shortest fitting format, v0, and used to
    // serialize a bare `DELEGATE|0` the indexer refuses as SIGNING_PUBKEY
    // (required), with the miner fee already spent.
    it('refuses a wholly empty delegate instead of building DELEGATE|0', async function () {
        let err = null;
        try { await sdk.delegate({}); } catch (e) { err = e; }
        expect(err, 'sdk.delegate({}) must not build a command').to.not.equal(null);
        expect(err.code).to.equal('MISSING_REQUIRED_FIELD');
        expect(err.message).to.match(/NEW_SIGNING_PUBKEY/);
    });

    it('refuses a hand-rolled v2 revoke carrying no SIGNING_PUBKEY', async function () {
        let err = null;
        try { await sdk.delegate({ version: 2 }); } catch (e) { err = e; }
        expect(err, 'a pubkey-less v2 must not serialize').to.not.equal(null);
        expect(err.code).to.equal('MISSING_REQUIRED_FIELD');
        expect(err.message).to.match(/SIGNING_PUBKEY/);
    });

    it('refuses a contract-targeted v1 rotate missing its TARGET_CONTRACT_INDEX and TICK', async function () {
        let err = null;
        try { await sdk.delegate({ version: 1, newSigningPubkey: PUB }); } catch (e) { err = e; }
        expect(err, 'an unanchored v1 must not serialize').to.not.equal(null);
        expect(err.code).to.equal('MISSING_REQUIRED_FIELD');
    });

    it('still builds a complete v0 capability rotate', async function () {
        const built = await sdk.delegate({ version: 0, newSigningPubkey: PUB });
        const wire = typeof built === 'string' ? built : (built.actionString || built.command);
        expect(wire).to.equal('DELEGATE|0|' + PUB);
    });
});

describe('STAKE and DELEGATE key proof serialization', function () {
    const SOURCE = 'bcrt1qtestsource0000000000000000000000000';
    const SEED = Buffer.alloc(32, 1);
    const PUB = '8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c';
    const SIG = '2ba151b683ee137e1cc6add5ee8f621862fb7eafa5fc5f74226c3c244093e1dfc25991f6dc666d8c7093dd452c176236f2e5fb59717e9df3d0cd9a9be94b7d08';
    const sdk = new XChainSDK({ network: 'bitcoin-regtest', compactTickers: false, preflight: false });

    it('matches the fixed Ed25519 test vector', function () {
        const proof = buildKeyProof(SEED, {
            network: 'regtest', coin: 'BTC', source: SOURCE, action: 'STAKE', version: 1,
        });
        expect(proof.message).to.equal('XCHAIN-KEY-PROOF|1|regtest|BTC|' + SOURCE + '|STAKE|1');
        expect(proof.signingPubkey).to.equal(PUB);
        expect(proof.keyProof).to.equal(SIG);
    });

    it('round trips the legacy proof-free STAKE and DELEGATE forms', async function () {
        const stake = await sdk.stake({ version: 1, amount: '1', signingPubkey: PUB });
        const delegate = await sdk.delegate({ version: 0, newSigningPubkey: PUB });
        expect(stake.actionString).to.equal('STAKE|1|1|' + PUB);
        expect(delegate.actionString).to.equal('DELEGATE|0|' + PUB);
        expect(decoder.parse(stake.actionString).actionString).to.equal(stake.actionString);
        expect(decoder.parse(delegate.actionString).actionString).to.equal(delegate.actionString);
    });

    it('builds and round trips key proofs for STAKE v1 and DELEGATE v0', async function () {
        const encoder = { sourceAddress: SOURCE };
        const stake = await sdk.stake({ version: 1, amount: '1', signingPubkey: PUB }, encoder, SEED);
        const delegated = await sdk.delegate({ version: 0, newSigningPubkey: PUB }, encoder,
            { privateKey: SEED });
        for (const built of [stake, delegated]) {
            const parsed = decoder.parse(built.actionString);
            expect(parsed.ok).to.equal(true);
            expect(parsed.params.KEY_PROOF).to.match(/^[0-9a-f]{128}$/);
            expect(parsed.actionString).to.equal(built.actionString);
        }
    });
});

describe('contract key proof serialization and refusals', function () {
    const SOURCE = 'bcrt1qtestsource0000000000000000000000000';
    const SEED = Buffer.alloc(32, 1);
    const PUB = '8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c';
    const SIG = '2ba151b683ee137e1cc6add5ee8f621862fb7eafa5fc5f74226c3c244093e1dfc25991f6dc666d8c7093dd452c176236f2e5fb59717e9df3d0cd9a9be94b7d08';
    const sdk = new XChainSDK({ network: 'bitcoin-regtest', compactTickers: false, preflight: false });

    it('builds contract-bound proofs for STAKE v3 and DELEGATE v1', async function () {
        const encoder = { sourceAddress: SOURCE };
        const stakeParams = { version: 3, amount: '1', signingPubkey: PUB, targetContractIndex: 7, tick: 'TOK' };
        const delegateParams = { version: 1, newSigningPubkey: PUB, targetContractIndex: 7, tick: 'TOK' };
        const stake = await sdk.stake(stakeParams, encoder, SEED);
        const delegated = await sdk.delegate(delegateParams, encoder, SEED);
        const stakeProof = buildKeyProof(SEED, {
            network: 'regtest', coin: 'BTC', source: SOURCE, action: 'STAKE', version: 3,
            targetContractIndex: '7', tick: 'TOK',
        });
        const delegateProof = buildKeyProof(SEED, {
            network: 'regtest', coin: 'BTC', source: SOURCE, action: 'DELEGATE', version: 1,
            targetContractIndex: '7', tick: 'TOK',
        });
        expect(stake.actionString).to.equal('STAKE|3|1|' + PUB + '|7|TOK|' + stakeProof.keyProof);
        expect(delegated.actionString).to.equal('DELEGATE|1|' + PUB + '|7|TOK|' + delegateProof.keyProof);
    });

    it('refuses caller-provided KEY_PROOF hex that is not lowercase', async function () {
        let error = null;
        try {
            await sdk.stake({ version: 1, amount: '1', signingPubkey: PUB, keyProof: SIG.toUpperCase() });
        } catch (e) { error = e; }
        expect(error).to.not.equal(null);
        expect(error.code).to.equal('INVALID_KEY_PROOF');
        expect(error.message).to.include('invalid: KEY_PROOF (bad signature)');

        const uppercaseWire = 'STAKE|1|1|' + PUB + '|' + SIG.toUpperCase();
        const parsed = decoder.parse(uppercaseWire);
        expect(parsed).to.deep.equal({
            ok: false, code: 'INVALID_KEY_PROOF', detail: 'invalid: KEY_PROOF (bad signature)',
        });
    });

    it('refuses malformed lowercase KEY_PROOF values in serializer and decoder', async function () {
        const malformed = 'g'.repeat(128);
        let error = null;
        try {
            await sdk.delegate({ version: 0, newSigningPubkey: PUB, keyProof: malformed });
        } catch (e) { error = e; }
        expect(error).to.not.equal(null);
        expect(error.code).to.equal('INVALID_KEY_PROOF');
        expect(error.message).to.include('invalid: KEY_PROOF (bad signature)');
        expect(decoder.parse('DELEGATE|0|' + PUB + '|' + malformed)).to.deep.equal({
            ok: false, code: 'INVALID_KEY_PROOF', detail: 'invalid: KEY_PROOF (bad signature)',
        });
    });
});

describe('key proof source and key refusals', function () {
    const SOURCE = 'bcrt1qtestsource0000000000000000000000000';
    const SEED = Buffer.alloc(32, 1);
    const PUB = '8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c';
    const sdk = new XChainSDK({ network: 'bitcoin-regtest', compactTickers: false, preflight: false });

    it('refuses a signing key that does not own the claimed pubkey', async function () {
        let error = null;
        try {
            await sdk.stake({ version: 1, amount: '1', signingPubkey: 'a'.repeat(64) },
                { sourceAddress: SOURCE }, SEED);
        } catch (e) { error = e; }
        expect(error).to.not.equal(null);
        expect(error.code).to.equal('SIGNING_KEY_MISMATCH');
    });

    it('refuses a signing key that does not own NEW_SIGNING_PUBKEY', async function () {
        let error = null;
        try {
            await sdk.delegate({ version: 0, newSigningPubkey: 'a'.repeat(64) },
                { sourceAddress: SOURCE }, SEED);
        } catch (e) { error = e; }
        expect(error).to.not.equal(null);
        expect(error.code).to.equal('SIGNING_KEY_MISMATCH');
    });

    it('refuses encoder.pubkey as an ambiguous key-proof source', async function () {
        let error = null;
        try {
            await sdk.stake({ version: 1, amount: '1', signingPubkey: PUB },
                { pubkey: '02' + '11'.repeat(32) }, SEED);
        } catch (e) { error = e; }
        expect(error).to.not.equal(null);
        expect(error.code).to.equal('KEY_PROOF_SOURCE_REQUIRED');
        expect(error.message).to.include('explicit sourceAddress or a WalletSession address');
    });
});
