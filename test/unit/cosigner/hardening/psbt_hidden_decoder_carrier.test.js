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
// The PSBT decode must reassemble every output the authoritative decoder reads
// as XCHN data, including its loose OP_RETURN and MULTISIGN lanes, while still
// ignoring shapes and plaintext the decoder ignores.

const { expect } = require('chai');
const crypto  = require('crypto');
require('../../../../src/utils/apply_bufferutils_patch.js');
const bitcoin = require('bitcoinjs-lib');
const { decodeActionFromPsbt } = require('../../../../src/cosigner/psbt_action_decode.js');

const PAY = '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2';

function obfuscate(inputHash, plain) {
    const txid = Buffer.from(inputHash).reverse().toString('hex');
    const cipher = crypto.createCipheriv('aes-128-ctr', txid.substr(0, 16), txid.substr(16, 16));
    return Buffer.concat([cipher.update(plain), cipher.final()]);
}

function tagged(actionString) {
    return Buffer.concat([Buffer.from('XCHN'), bitcoin.script.compile([Buffer.from(actionString, 'utf8')])]);
}

// Split one obfuscated 64-byte stream across two 33-byte slots the way the
// encoder's MULTISIGN chunk does: a 0x02 prefix byte, then 32 data bytes.
function multisigSlots(inputHash, actionString) {
    const plain = Buffer.alloc(64);
    tagged(actionString).copy(plain);
    const obf = obfuscate(inputHash, plain);
    const prefix = Buffer.from([0x02]);
    return [Buffer.concat([prefix, obf.subarray(0, 32)]), Buffer.concat([prefix, obf.subarray(32, 64)])];
}

function psbtWith(build) {
    const inputHash = crypto.randomBytes(32);
    const psbt = new bitcoin.Psbt();
    psbt.addInput({ hash: inputHash, index: 0 });
    for (const output of build(inputHash)) psbt.addOutput(output);
    return psbt;
}

function benignCarrier(inputHash) {
    const data = obfuscate(inputHash, tagged('SEND|0|TOK|1|1destX|m'));
    return { script: bitcoin.payments.embed({ data: [data] }).output, value: 0 };
}

const payment = () => ({ address: PAY, value: 1000 });
const op = bitcoin.opcodes;

describe('legacy PSBT decode: decoder-recognized carrier shapes', function () {
    it('reads an OP_RETURN-led pushed-174 contribution first', function () {
        const psbt = psbtWith((h) => {
            const [s1, s2] = multisigSlots(h, 'SWEEP|0|1attacker|1|1');
            const hidden = bitcoin.script.compile([op.OP_RETURN, s1, s2, op.OP_1, op.OP_1, Buffer.from('174')]);
            return [{ script: hidden, value: 0 }, benignCarrier(h), payment()];
        });
        const r = decodeActionFromPsbt(psbt);
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SWEEP');
        expect(r.carrier).to.equal('MIXED');
    });

    it('reads a benign OP_RETURN before a bare-multisig contribution', function () {
        const psbt = psbtWith((h) => {
            const [s1, s2] = multisigSlots(h, 'SWEEP|0|1attacker|1|1');
            const hidden = bitcoin.script.compile([op.OP_1, s1, s2, op.OP_1, op.OP_2, op.OP_CHECKMULTISIG]);
            return [benignCarrier(h), { script: hidden, value: 0 }, payment()];
        });
        const r = decodeActionFromPsbt(psbt);
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SEND');
        expect(r.carrier).to.equal('MIXED');
    });

    it('reads a lone multisig carrier', function () {
        const psbt = psbtWith((h) => {
            const [s1, s2] = multisigSlots(h, 'SWEEP|0|1attacker|1|1');
            const hidden = bitcoin.script.compile([op.OP_1, s1, s2, op.OP_1, op.OP_2, op.OP_CHECKMULTISIG]);
            return [{ script: hidden, value: 600 }, payment()];
        });
        const r = decodeActionFromPsbt(psbt);
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SWEEP');
        expect(r.carrier).to.equal('MULTISIGN');
    });

    it('reads a pushed-106 OP_RETURN-shaped contribution first', function () {
        const psbt = psbtWith((h) => {
            const data = obfuscate(h, tagged('SWEEP|0|1attacker|1|1'));
            const hidden = bitcoin.script.compile([Buffer.from('106'), data]);
            return [{ script: hidden, value: 0 }, benignCarrier(h), payment()];
        });
        const r = decodeActionFromPsbt(psbt);
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SWEEP');
        expect(r.carrier).to.equal('OP_RETURN');
    });
});

describe('inline PSBT decode: shapes the decoder ignores stay ignored', function () {
    const cases = {
        'three-element OP_RETURN': { reason: 'NO_OP_RETURN', script: () => bitcoin.script.compile([op.OP_RETURN, op.OP_13, Buffer.from('runes')]) },
        'two-push OP_RETURN': { reason: 'NO_OP_RETURN', script: () => bitcoin.script.compile([op.OP_RETURN, Buffer.from('ab'), Buffer.from('cd')]) },
        'bare OP_RETURN': { reason: 'NO_OP_RETURN', script: () => bitcoin.script.compile([op.OP_RETURN]) },
        'non-magic 1-of-3 multisig': { reason: 'NO_MAGIC_WORD', script: () => bitcoin.payments.p2ms({ m: 1, pubkeys: [1, 2, 3].map((b) =>
            Buffer.concat([Buffer.from([0x02]), crypto.createHash('sha256').update(String(b)).digest()])) },
        { validate: false }).output },
    };
    for (const [name, testCase] of Object.entries(cases)) {
        it(`ignores a plain payment plus a ${name} output`, function () {
            const r = decodeActionFromPsbt(psbtWith(() => [payment(), { script: testCase.script(), value: 0 }]));
            expect(r.ok).to.equal(false);
            expect(r.reason).to.equal(testCase.reason);
        });
    }

    it('still decodes a benign action beside a non-carrier OP_RETURN-led multisig shape', function () {
        const slot = (b) => Buffer.concat([Buffer.from([0x02]), Buffer.alloc(32, b)]);
        const psbt = psbtWith((h) => [
            { script: bitcoin.script.compile([op.OP_RETURN, slot(0x11), slot(0x22), op.OP_1, op.OP_1,
                Buffer.from('174')]), value: 0 },
            benignCarrier(h), payment(),
        ]);
        const r = decodeActionFromPsbt(psbt);
        expect(r.ok).to.equal(true);
        expect(r.action).to.equal('SEND');
    });
});
