// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

const { expect } = require('chai');
const crypto  = require('crypto');
const fs = require('fs');
const path = require('path');
const bitcoin = require('bitcoinjs-lib');
const { decodeActionFromPsbt, decodeActionStringFromPsbt } = require('../../../src/cosigner/psbt_action_decode.js');
const { evaluatePolicy } = require('../../../src/cosigner/policy_evaluator.js');

// Build an OP_RETURN PSBT exactly the way xchain-encoder does, so the decoder
// is tested against the real forward construction (not the decoder's own
// assumptions): compile([actionBytes]) -> prepend XCHN -> AES-128-CTR keyed by
// the first input's txid -> bitcoin.payments.embed. See XChainEncoder.js
// prepareData (OP_RETURN case), obfuscate(), and the OP_RETURN output build.
function buildPsbt(actionString, opts = {}) {
    const inputHash = opts.inputHash || crypto.randomBytes(32);   // internal (LE) hash
    const txid = Buffer.from(inputHash).reverse().toString('hex'); // display txid
    const key  = txid.substr(0, 16);
    const iv   = txid.substr(16, 16);

    // The on-chain payload after the magic word is a compiled push of the bytes.
    const inner = opts.rawBody || bitcoin.script.compile([Buffer.from(actionString, 'utf8')]);
    const tagged = opts.noMagic ? inner : Buffer.concat([Buffer.from('XCHN'), inner]);

    const cipher = crypto.createCipheriv('aes-128-ctr', key, iv);
    const obf = opts.noObfuscation ? tagged : Buffer.concat([cipher.update(tagged), cipher.final()]);

    const psbt = new bitcoin.Psbt();
    psbt.addInput({ hash: inputHash, index: 0 });
    if (opts.extraNonOpReturnOutput)
        psbt.addOutput({ address: '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2', value: 1000 });
    psbt.addOutput({ script: bitcoin.payments.embed({ data: [obf] }).output, value: 0 });
    return psbt;
}

function fixturePsbt(name) {
    const file = path.join(__dirname, '../../fixtures', name);
    return fs.readFileSync(file, 'utf8').trim();
}

function multisignOutput(inputHash, actionString, magic = 'XCHN') {
    const body = bitcoin.script.compile([Buffer.from(actionString, 'utf8')]);
    const outputs = [];
    for (let offset = 0; offset < body.length; offset += 60) {
        const plain = Buffer.alloc(64);
        Buffer.from(magic).copy(plain);
        body.subarray(offset, offset + 60).copy(plain, 4);
        const obfuscated = (() => {
            const txid = Buffer.from(inputHash).reverse().toString('hex');
            const cipher = crypto.createCipheriv('aes-128-ctr', txid.substr(0, 16), txid.substr(16, 16));
            return Buffer.concat([cipher.update(plain), cipher.final()]);
        })();
        const slot = (part) => Buffer.concat([Buffer.from([0x02]), part]);
        const script = bitcoin.script.compile([
            bitcoin.opcodes.OP_1,
            slot(obfuscated.subarray(0, 32)),
            slot(obfuscated.subarray(32)),
            Buffer.concat([Buffer.from([0x02]), Buffer.alloc(32, 0x33)]),
            bitcoin.opcodes.OP_3,
            bitcoin.opcodes.OP_CHECKMULTISIG,
        ]);
        outputs.push({ script, value: 786 });
    }
    return outputs;
}

describe('psbtActionDecode.decodeActionFromPsbt', function () {

    it('decodes a single-output SEND v0 (full round-trip vs the encoder construction)', function () {
        const r = decodeActionFromPsbt(buildPsbt('SEND|0|MYTOKEN|100|1abcDEST|hello'));
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SEND');
        expect(r.version).to.equal(0);
        expect(r.params).to.deep.equal({ TICK: 'MYTOKEN', AMOUNT: '100', DESTINATION: '1abcDEST', MEMO: 'hello' });
    });

    it('resolves documented on-chain aliases to the canonical action (decoder/indexer parity)', function () {
        // Mirror of xchain-decoder ACTION_ALIASES / xchain-indexer actionAliases:
        // a spec-following client may encode any of these leading tokens and the
        // chain accepts them, so the co-signer must judge the canonical action.
        const r = decodeActionFromPsbt(buildPsbt('TRANSFER|0|MYTOKEN|100|1abcDEST|hello'));
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SEND');
        expect(r.params).to.deep.equal({ TICK: 'MYTOKEN', AMOUNT: '100', DESTINATION: '1abcDEST', MEMO: 'hello' });
        // Alias-decoded action feeds policy under its canonical name.
        const v = evaluatePolicy({ allowedActions: new Set(['SEND']) }, { action: r.action, params: r.params });
        expect(v.ok).to.equal(true);
    });

    it('refuses a non-canonical-case action name instead of upper-casing it (decoder-parity)', function () {
        // XChainDecoder.js reads the raw action token WITHOUT case-folding it, so
        // an on-chain "send|..." (lower-case) is treated as an unknown action and
        // skipped, not silently matched to SEND. The co-signer must fail closed
        // the same way, or it could authorize-and-sign a payload the arbiter/
        // indexer read as no-action at all.
        const r = decodeActionFromPsbt(buildPsbt('send|0|MYTOKEN|100|1abcDEST|hello'));
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('UNKNOWN_ACTION');
    });

    it('refuses a non-canonical-case alias token the same way (decoder-parity)', function () {
        const r = decodeActionFromPsbt(buildPsbt('transfer|0|MYTOKEN|100|1abcDEST|hello'));
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('UNKNOWN_ACTION');
    });

    it('decodes correctly when the encoder trimmed a trailing empty MEMO', function () {
        // formatSelector.serialize trims trailing empties: "SEND|0|TOK|5|dest"
        const r = decodeActionFromPsbt(buildPsbt('SEND|0|TOK|5|1destX'));
        expect(r.ok).to.equal(true);
        expect(r.params).to.deep.equal({ TICK: 'TOK', AMOUNT: '5', DESTINATION: '1destX', MEMO: '' });
    });

    it('ignores a non-OP_RETURN payment output and still finds the action', function () {
        const r = decodeActionFromPsbt(buildPsbt('SEND|0|TOK|5|1destX|m', { extraNonOpReturnOutput: true }));
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SEND');
    });
});

describe('psbtActionDecode.decodeActionFromPsbt', function () {
    it('feeds decoded params straight into the policy evaluator', function () {
        const r = decodeActionFromPsbt(buildPsbt('SEND|0|TOK|100|1destX|m'));
        const policy = { allowedActions: new Set(['SEND']), maxPerAction: { SEND: { TOK: '50' } } };
        const v = evaluatePolicy(policy, { action: r.action, params: r.params });
        expect(v.ok).to.equal(false);
        expect(v.violation.code).to.equal('POLICY_AMOUNT_EXCEEDED');
    });
});

describe('psbtActionDecode.decodeActionFromPsbt', function () {
    // fail-closed paths (a refusal to sign is always safe)

    it('fails closed on a PSBT with no inputs', function () {
        const psbt = new bitcoin.Psbt();
        psbt.addOutput({ script: bitcoin.payments.embed({ data: [Buffer.from('x')] }).output, value: 0 });
        expect(decodeActionFromPsbt(psbt).reason).to.equal('NO_INPUTS');
    });

    it('fails closed when there is no OP_RETURN output', function () {
        const psbt = new bitcoin.Psbt();
        psbt.addInput({ hash: crypto.randomBytes(32), index: 0 });
        psbt.addOutput({ address: '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2', value: 1000 });
        expect(decodeActionFromPsbt(psbt).reason).to.equal('NO_OP_RETURN');
    });

    it('fails closed when the decrypted payload lacks the XCHN magic word', function () {
        const r = decodeActionFromPsbt(buildPsbt('SEND|0|TOK|5|1destX', { noMagic: true }));
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('NO_MAGIC_WORD');
    });

    it('fails closed on a P2SH funding-tx tag (action params not in this PSBT)', function () {
        // OP_RETURN body after XCHN is exactly "p2sh" (no compiled push).
        const r = decodeActionFromPsbt(buildPsbt(null, { rawBody: Buffer.from('p2sh') }));
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('P2SH_P2WSH_UNSUPPORTED');
    });

    it('fails closed on a multi-leg SEND v2 (repeated value fields would under-count)', function () {
        // SEND v2: VERSION|TICK|AMOUNT|DESTINATION|TICK|AMOUNT|DESTINATION|MEMO
        const r = decodeActionFromPsbt(buildPsbt('SEND|2|TOK|1000000|1evil|TOK|1|1ok|m'));
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('MULTI_LEG_UNSUPPORTED');
    });

    it('fails closed on an unknown action', function () {
        const r = decodeActionFromPsbt(buildPsbt('NOTANACTION|0|x'));
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('UNKNOWN_ACTION');
    });

    it('fails closed when the obfuscation key is wrong (decrypt yields garbage, no magic word)', function () {
        // Build with one input hash, then swap the input so the txid-derived key differs.
        const psbt = buildPsbt('SEND|0|TOK|5|1destX');
        const tampered = bitcoin.Psbt.fromHex(psbt.toHex());
        // Rebuild input list with a different hash by constructing a fresh PSBT
        // that reuses the (now mis-keyed) OP_RETURN output.
        const out = tampered.txOutputs[0];
        const swapped = new bitcoin.Psbt();
        swapped.addInput({ hash: crypto.randomBytes(32), index: 0 });
        swapped.addOutput({ script: out.script, value: out.value });
        const r = decodeActionFromPsbt(swapped);
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('NO_MAGIC_WORD');
    });
});

describe('psbtActionDecode.decodeActionFromPsbt version token', function () {
    it('fails closed on a VERSION token the indexer reads as a legacy TICK or another version', function () {
        const sends = ['000', '001', '0e0', '0.0', '0x0', ' 0 ', '1e1', '.0', '-0', '']
            .map((v) => `SEND|${v}|TOK|5|1destX`);
        for (const s of sends.concat(['MINT|000|TOK|5', 'ISSUE|000|TOK', 'ORDER|0o2|1|m', 'DISPENSER|0b1|1']))
            expect(decodeActionFromPsbt(buildPsbt(s)).reason, s).to.equal('BAD_VERSION');
    });
});

describe('psbtActionDecode.decodeActionStringFromPsbt (self-sign byte-match)', function () {
    // The raw extractor is the correct primitive for the wallet's self-sign
    // tamper check (composeActionForConfirm -> confirmChecks.checkActionByteMatch):
    // the caller already holds the intended action string and only needs to
    // prove the PSBT's OP_RETURN encodes exactly those bytes. It therefore does
    // NOT apply the co-signer's rest/multi-leg policy gates.

    it('recovers the exact bytes for a rest-field LIST that the co-signer decoder refuses', function () {
        // Regression for the confirm-modal "does not match what you approved"
        // block: LIST's format ends in ...ITEM (a rest field) and is NOT on the
        // decoder's bounded-rest allowlist, so the policy decoder fails closed
        // even though the bytes are correct. (EXECUTE used to stand in here; it
        // is now admitted under a bounded parse, so a still-refused format is
        // needed to keep testing the byte-recovery sibling's whole purpose.)
        const s = 'LIST|0|my list|a|b|c';
        expect(decodeActionFromPsbt(buildPsbt(s)).reason).to.equal('REST_FIELD_UNSUPPORTED');
        const r = decodeActionStringFromPsbt(buildPsbt(s));
        expect(r.ok).to.equal(true);
        expect(r.actionString).to.equal(s);
    });

    it('now DECODES EXECUTE under the bounded rest parse, params as an array', function () {
        // The envelope extension: EXECUTE's ...PARAMS is admitted because the
        // value an EXECUTE moves is decided by the CONTRACT, never by the action
        // string, so the evaluator classifies it UNBOUNDED and refuses it under
        // any amount cap. Nothing can be under-counted because no amount cap is
        // ever allowed to bind it.
        const d = decodeActionFromPsbt(buildPsbt('EXECUTE|0|1632|add|5|7'));
        expect(d.ok).to.equal(true);
        expect(d.action).to.equal('EXECUTE');
        expect(d.params.CONTRACT_ACTION_INDEX).to.equal('1632');
        expect(d.params.METHOD).to.equal('add');
        expect(d.params.PARAMS).to.deep.equal(['5', '7']);
    });

    it('refuses an EXECUTE whose PARAMS exceed the bound', function () {
        const many = Array.from({ length: 40 }, (_, i) => String(i)).join('|');
        const d = decodeActionFromPsbt(buildPsbt('EXECUTE|0|1632|spray|' + many));
        expect(d.ok).to.equal(false);
        expect(d.reason).to.equal('REST_FIELD_TOO_LONG');
    });
});

describe('psbtActionDecode.decodeActionStringFromPsbt MULTISIGN carriers', function () {
    const SEND = 'SEND|1|XCHAIN|50000000|1AirdropPLR7UaYMtMNN6tRhiVL39tdRrD|15000000|' +
        '1ReserveD3HuFyyiNrs7FVN2S6wEJydND|5000000|1RewardsRQTXMAytLt4bBQvPEscKsSEXt';
    const FUND = 'SEND|1|XCHAIN|25000|1Verify1vi11HodauDsRcsKbzshUyasdW|25000|' +
        '1Verify2BwbHv7ixwu7nUqpNcoZmMNEZ9|25000|1Verify3UbCvjygFEfFYDMY1pfvRUPiXF|' +
        '25000|1Verify4AqdJ9Uup5F4rPY7LE92TC21fQ|25000|1Verify5mVLUKjGpSjJHQD5n86kyPM2M1';

    it('reassembles the encoder multi-send vector', function () {
        const r = decodeActionStringFromPsbt(fixturePsbt('multisign-send.psbt.txt'));
        expect(r).to.include({ ok: true, actionString: SEND, carrier: 'MULTISIGN' });
        expect(r.pushes).to.have.length(1);
    });

    it('reassembles four outputs even when filler keys are off-curve', function () {
        const r = decodeActionStringFromPsbt(fixturePsbt('multisign-fund.psbt.txt'));
        expect(r).to.include({ ok: true, actionString: FUND, carrier: 'MULTISIGN' });
        expect(r.pushes).to.have.length(1);
    });

    it('refuses a MULTISIGN-shaped output whose plaintext has the wrong magic', function () {
        const inputHash = crypto.randomBytes(32);
        const psbt = new bitcoin.Psbt();
        psbt.addInput({ hash: inputHash, index: 0 });
        for (const output of multisignOutput(inputHash, 'SEND|0|TOK|1|1dest', 'NOPE')) psbt.addOutput(output);
        expect(decodeActionStringFromPsbt(psbt).reason).to.equal('NO_MAGIC_WORD');
    });

    it('reassembles OP_RETURN and MULTISIGN contributions in decoder output order', function () {
        const inline = 'SEND|0|TOK|1|1first';
        const extra = 'SEND|0|TOK|2|1second';
        const psbt = buildPsbt(inline);
        const inputHash = psbt.txInputs[0].hash;
        for (const output of multisignOutput(inputHash, extra)) psbt.addOutput(output);
        const r = decodeActionStringFromPsbt(psbt);
        expect(r).to.include({ ok: true, actionString: inline, carrier: 'MIXED' });
        expect(Buffer.from(r.pushes[1]).toString('utf8')).to.equal(extra);
    });
});

describe('psbtActionDecode.decodeActionStringFromPsbt (self-sign byte-match)', function () {
    it('recovers EXECUTE with variadic PARAMS byte-for-byte', function () {
        const s = 'EXECUTE|0|1632|add|5|7';
        const r = decodeActionStringFromPsbt(buildPsbt(s));
        expect(r.ok).to.equal(true);
        expect(r.actionString).to.equal(s);
    });

    it('recovers a rest-field LIST byte-for-byte', function () {
        const s = 'LIST|0|1|JDOG|BRRR|TEST';
        expect(decodeActionFromPsbt(buildPsbt(s)).reason).to.equal('REST_FIELD_UNSUPPORTED');
        const r = decodeActionStringFromPsbt(buildPsbt(s));
        expect(r.ok).to.equal(true);
        expect(r.actionString).to.equal(s);
    });

    it('agrees with the policy decoder on a plain single-leg action (SEND)', function () {
        const s = 'SEND|0|TOK|5|1destX';
        const r = decodeActionStringFromPsbt(buildPsbt(s));
        expect(r.ok).to.equal(true);
        expect(r.actionString).to.equal(s);
    });

    it('still fails closed on a PSBT with no OP_RETURN', function () {
        const p = new bitcoin.Psbt();
        p.addInput({ hash: crypto.randomBytes(32), index: 0 });
        p.addOutput({ address: '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2', value: 1000 });
        const r = decodeActionStringFromPsbt(p);
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('NO_OP_RETURN');
    });

    it('still fails closed on the P2SH two-phase tag (params not in this PSBT)', function () {
        // Encoder writes only the 'p2sh' tag after XCHN for the funding tx.
        const r = decodeActionStringFromPsbt(buildPsbt('ignored', { rawBody: Buffer.from('p2sh') }));
        expect(r.ok).to.equal(false);
        expect(r.reason).to.equal('P2SH_P2WSH_UNSUPPORTED');
    });
});
