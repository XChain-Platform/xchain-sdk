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
const crypto = require('crypto');
const MessagingUtils = require('../../../../src/actions/messaging.js');
const WalletUtils = require('../../../../src/utils/wallet.js');

const NETWORK = 'bitcoin-regtest';
const ORDER = 'fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141';
const TEXT = 'made-up text \u00fc';
const createECDH = crypto.createECDH;
const keypair = () => new WalletUtils(NETWORK).generateKeyPair();

// Electron's crypto library knows no secp256k1: creating the exchange throws.
function withoutCurve(run) {
    let asked = 0;
    crypto.createECDH = () => {
        asked++;
        throw Object.assign(new Error('Failed to create key using named curve'), { code: 'ERR_CRYPTO_OPERATION_FAILED' });
    };
    try { return run(); } finally {
        crypto.createECDH = createECDH;
        expect(asked).to.be.greaterThan(0);
    }
}

// The older ECIES envelope: no version byte, key from a bare SHA-256.
function sealVersion0(msg, publicKey) {
    const once = keypair();
    const key = msg.deriveECDHSecretLegacy(once.privateKey, publicKey);
    return once.publicKeyHex + msg.aesEncryptWithKey(TEXT, key).ciphertext;
}

// The same results on either engine.
describe('Messages in an engine without secp256k1 @crypto @regression', function () {
    let msg;
    beforeEach(function () { msg = new MessagingUtils(NETWORK); });
    afterEach(function () { crypto.createECDH = createECDH; });

    it('derives the same product, padded to 32 bytes, for both public key forms', function () {
        let padded = 0;
        for (let i = 1; i <= 600; i++) {
            const key = crypto.createHash('sha256').update('made-up key ' + i).digest();
            const other = createECDH('secp256k1');
            other.setPrivateKey(crypto.createHash('sha256').update('made-up peer ' + i).digest());
            for (const form of ['compressed', 'uncompressed']) {
                const publicKey = other.getPublicKey(null, form);
                const engine = msg.ecdhProduct(key, publicKey);
                // The library is slow: a sample, and every product that starts with a zero byte.
                if (i > 20 && engine[0] !== 0) continue;
                const ours = withoutCurve(() => msg.ecdhProduct(key, publicKey));
                expect(Buffer.isBuffer(ours)).to.equal(true);
                expect(ours.toString('hex')).to.equal(engine.toString('hex'));
                if (ours[0] === 0) padded++;
            }
        }
        expect(padded).to.be.greaterThan(0);
    });

    it('opens on either engine what the other one sealed, in the current and the older version', function () {
        const from = keypair(), to = keypair(), bytes = Buffer.from([0, 255, 128, 1]);
        const secret = (own, other, legacy) => msg.deriveSharedSecret(own.wif, other.publicKeyHex, { legacy }).sharedSecret;
        const seal = () => [
            msg.eciesEncrypt(TEXT, to.publicKeyHex).ciphertext,
            sealVersion0(msg, to.publicKey),
            msg.sessionEncrypt(TEXT, secret(from, to, false)).ciphertext,
            msg.sessionEncrypt(TEXT, secret(from, to, true)).ciphertext,
            msg.eciesEncryptBytes(bytes, to.publicKeyHex).ciphertext,
        ];
        const open = ([ecies, older, shared, olderShared, binary]) => [
            msg.eciesDecrypt(ecies, to.wif).plaintext,
            msg.eciesDecrypt(older, to.wif).plaintext,
            msg.sessionDecrypt(shared, secret(to, from, false)).plaintext,
            msg.sessionDecrypt(olderShared, secret(to, from, true)).plaintext,
            msg.eciesDecryptBytes(binary, to.wif).plaintext.toString('hex'),
        ];
        const all = [TEXT, TEXT, TEXT, TEXT, bytes.toString('hex')];
        expect(open(withoutCurve(seal))).to.deep.equal(all);
        const sealed = seal();
        expect(withoutCurve(() => open(sealed))).to.deep.equal(all);
        expect(withoutCurve(() => open(seal()))).to.deep.equal(all);
    });
});

// Refusals, the wiped product and the choice of engine.
describe('Messages in an engine without secp256k1 @crypto @regression', function () {
    let msg;
    beforeEach(function () { msg = new MessagingUtils(NETWORK); });
    afterEach(function () { crypto.createECDH = createECDH; });

    it('refuses a key or a point that is not on the curve', function () {
        const good = keypair();
        for (const key of [Buffer.alloc(32), Buffer.from(ORDER, 'hex'), Buffer.alloc(31, 1), Buffer.alloc(33, 1)])
            expect(() => withoutCurve(() => msg.ecdhProduct(key, good.publicKey))).to.throw().with.property('code', 'INVALID_KEY');
        const offCurve = Buffer.concat([Buffer.from([2]), Buffer.alloc(31), Buffer.from([5])]);
        for (const point of [offCurve, Buffer.alloc(33), Buffer.alloc(0), good.publicKey.subarray(1)])
            expect(() => withoutCurve(() => msg.ecdhProduct(good.privateKey, point))).to.throw().with.property('code', 'INVALID_PUBKEY');
    });

    it('leaves no second copy of the product behind when the result is wiped', function () {
        const from = keypair(), to = keypair();
        const product = withoutCurve(() => msg.ecdhProduct(from.privateKey, to.publicKey));
        const whole = new Uint8Array(product.buffer);
        expect(whole.length).to.equal(33);
        product.fill(0);
        expect(whole.subarray(1).every(byte => byte === 0)).to.equal(true);
    });

    it('uses the engine wherever it has the curve, and never hides its refusal of a key', function () {
        const from = keypair(), to = keypair();
        let made = 0;
        crypto.createECDH = name => { made++; return createECDH(name); };
        msg.ecdhProduct(from.privateKey, to.publicKey);
        expect(made).to.equal(1);
        const refusal = new Error('refused by the engine');
        crypto.createECDH = () => ({ setPrivateKey() { throw refusal; } });
        expect(() => msg.ecdhProduct(from.privateKey, to.publicKey)).to.throw(refusal);
    });
});
