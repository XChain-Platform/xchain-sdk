/*********************************************************************
 *
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC – https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of XChain Platform. Licensed under the GNU Affero
 * General Public License v3.0 or later; see LICENSE.md. A commercial
 * license (without AGPL source-disclosure terms) is available -
 * contact legal@dankest.llc.
 *
 ********************************************************************/

'use strict';

const crypto = require('crypto');
const bitcoin = require('bitcoinjs-lib');
const { envelopeLeafFromPsbtInput } = require('../envelope.js');
const { ENVELOPE_MAX_PAYLOAD } = require('../../protocol/constants.js');
const { MAX_ACTION_DATA_LENGTH, compiledPushSize } = require('../../contract/chunk_helper.js');
const { isBytes } = require('../../utils/bytes');
const {
    isCanonicalOpReturnCarrier,
    isDecoderOpReturnCarrierShape,
    isDecoderMultisigCarrierShape,
} = require('../../carrier/decoder_carrier_shape.js');

function fail(reason, detail) { return { ok: false, reason, detail: detail || null }; }

// Mirror xchain-decoder/src/XChainDecoder.js:44-63. The action-data cap is
// imported from chunk_helper.js (the SDK's single parity-guarded copy) so the
// co-signer's OVERSIZED gate cannot drift from the rest of the SDK.
//
// These carrier constants are re-declared rather than imported because the
// arbiter is service-bound (see the file header), so they are pinned instead by
// test/unit/cosigner_roundtrip_conformance.test.js, which decodes the SHARED
// encoder->decoder roundtrip-conformance fixture through this module. If the
// encoder/decoder ever changes the magic word, the P2SH/P2WSH tags or the
// key/IV derivation, the regenerated fixture stops decoding here and that test
// fails, instead of hardware co-signer decode silently breaking in the field.
const MAGIC_WORD = Buffer.from('XCHN');
const P2SH_TAG   = Buffer.from('p2sh');
const P2WSH_TAG  = Buffer.from('p2wsh');

// AES-128-CTR de-obfuscation, key/iv = first 16 / next 16 hex chars of the
// first input's txid. Verbatim from XChainDecoder.removeObfuscation (and the
// inverse of XChainEncoder.obfuscate). The derivation lives in this one frozen
// descriptor so the conformance test can assert against the code that actually
// runs rather than against a second copy of the offsets.
const OBFUSCATION = Object.freeze({
    algorithm: 'aes-128-ctr',
    keyOffset: 0,  keyLength: 16,
    ivOffset:  16, ivLength:  16,
});

function deobfuscate(data, txidHex) {
    const key = txidHex.substr(OBFUSCATION.keyOffset, OBFUSCATION.keyLength);
    const iv  = txidHex.substr(OBFUSCATION.ivOffset,  OBFUSCATION.ivLength);
    const d   = crypto.createDecipheriv(OBFUSCATION.algorithm, key, iv);
    return Buffer.concat([d.update(data), d.final()]);
}

function parsePsbtString(value, network) {
    const opts = network ? { network } : undefined;
    return /^[0-9a-fA-F]+$/.test(value)
        ? bitcoin.Psbt.fromHex(value, opts)
        : bitcoin.Psbt.fromBase64(value, opts);
}

function carrierCandidate(decompiled) {
    if (isDecoderOpReturnCarrierShape(decompiled))
        return { carrier: 'OP_RETURN', data: Buffer.from(decompiled[1]) };
    if (isDecoderMultisigCarrierShape(decompiled)) {
        const data = Buffer.concat([
            Buffer.from(decompiled[1]).subarray(1),
            Buffer.from(decompiled[2]).subarray(1),
        ]);
        return { carrier: 'MULTISIGN', data };
    }
    return null;
}

function isCanonicalMultisignCarrier(decompiled) {
    if (!isDecoderMultisigCarrierShape(decompiled)
        || decompiled[0] !== bitcoin.opcodes.OP_1
        || decompiled[4] !== bitcoin.opcodes.OP_3) return false;
    return decompiled.slice(1, 4).every((slot) => isBytes(slot)
        && slot.length === 33 && (slot[0] === 0x02 || slot[0] === 0x03));
}

// Accept only one canonical OP_RETURN carrier or canonical 1-of-3 MULTISIGN
// carriers. Keep decoder-recognized loose shapes as refusals, and classify the
// whole output set before handling a reveal tag so no earlier carrier is lost.
function scanLegacyCarriers(psbt, txidHex) {
    const multisignPieces = [];
    let opReturnCount = 0, opReturnBody = null;
    let hiddenCarrier = false;
    for (const out of psbt.txOutputs) {
        let decompiled;
        try { decompiled = bitcoin.script.decompile(out.script); } catch (e) { continue; }
        const candidate = carrierCandidate(decompiled);
        if (!candidate) continue;
        const canonicalOpReturn = isCanonicalOpReturnCarrier(decompiled);
        const canonicalMultisign = isCanonicalMultisignCarrier(decompiled);
        if (canonicalOpReturn) opReturnCount++;
        let plain;
        try { plain = deobfuscate(candidate.data, txidHex); } catch (e) { return fail('DEOBFUSCATION_FAILED', e.message); }
        if (plain.length < MAGIC_WORD.length || !plain.subarray(0, MAGIC_WORD.length).equals(MAGIC_WORD)) continue;
        const body = plain.subarray(MAGIC_WORD.length);
        if (canonicalOpReturn) opReturnBody = body;
        else if (canonicalMultisign) multisignPieces.push(body);
        else hiddenCarrier = true;
    }
    if (opReturnCount > 1) return fail('MULTI_OP_RETURN');
    if (hiddenCarrier) return fail('MIXED_CARRIER');
    if (opReturnCount === 1) {
        if (multisignPieces.length > 0) return fail('MIXED_CARRIER');
        if (opReturnBody === null) return fail('NO_MAGIC_WORD');
        if (opReturnBody.equals(P2SH_TAG) || opReturnBody.equals(P2WSH_TAG))
            return fail('P2SH_P2WSH_UNSUPPORTED');
        return { ok: true, body: opReturnBody, carrier: 'OP_RETURN', carrierOutputs: 1 };
    }
    if (multisignPieces.length > 0)
        return { ok: true, body: Buffer.concat(multisignPieces), carrier: 'MULTISIGN',
            carrierOutputs: multisignPieces.length };
    return fail('NO_OP_RETURN');
}

// Keep only the action and optional raw-data pushes the decoder consumes. A
// final MULTISIGN chunk is zero-padded to 64 plaintext bytes; decompile exposes
// that padding as trailing OP_0 elements, which the decoder ignores after the
// first two elements.
function decodeLegacyBody(body, carrier) {
    if (carrier === 'OP_RETURN' && body.length > MAX_ACTION_DATA_LENGTH) return fail('OVERSIZED');
    let decompiled;
    try { decompiled = bitcoin.script.decompile(body); }
    catch (e) { return fail('INNER_DECOMPILE_FAILED', e.message); }
    if (!decompiled || decompiled.length === 0 || !isBytes(decompiled[0]))
        return fail('INNER_DECOMPILE_FAILED');

    let pushes = decompiled;
    if (carrier === 'MULTISIGN') {
        pushes = [Buffer.from(decompiled[0])];
        if (decompiled.length > 1 && isBytes(decompiled[1])) pushes.push(Buffer.from(decompiled[1]));
        const compiledLength = pushes.reduce((total, push) => total + compiledPushSize(push.length), 0);
        if (compiledLength > MAX_ACTION_DATA_LENGTH) return fail('OVERSIZED');
    }

    let actionString;
    try { actionString = new TextDecoder('utf-8', { fatal: true }).decode(pushes[0]); }
    catch (e) { return fail('NOT_UTF8'); }
    return { ok: true, actionString, pushes };
}

/*
 * Decode an XChain action from a PSBT.
 *
 * @param {bitcoin.Psbt|string} psbtOrHex  a bitcoinjs Psbt, hex or base64
 * @param {object} [opts]   { network } for string parsing
 * @returns {object}
 *   { ok:true,  action, version, params:{FIELD:value}, actionString }
 *   { ok:false, reason, detail }   (fail closed - the co-signer must refuse)
 */
// Recover the raw legacy action-string bytes from OP_RETURN and MULTISIGN
// carriers with no format, field, rest or multi-leg judgment. Callers that need
// policy judgment layer those gates on top.
//
// @returns { ok:true, actionString } | { ok:false, reason, detail }
function extractLegacyActionString(psbtOrHex, opts = {}) {
    let psbt;
    try {
        psbt = (typeof psbtOrHex === 'string')
            ? parsePsbtString(psbtOrHex, opts.network)
            : psbtOrHex;
    } catch (e) { return fail('PSBT_PARSE_FAILED', e.message); }

    if (!psbt || !psbt.txInputs || psbt.txInputs.length === 0) return fail('NO_INPUTS');

    // Obfuscation key = first input's txid (display order = reverse of the
    // internal hash). Mirrors XChainDecoder.js:384.
    const firstInputTxid = Buffer.from(psbt.txInputs[0].hash).reverse().toString('hex');

    const scanned = scanLegacyCarriers(psbt, firstInputTxid);
    if (!scanned.ok) return scanned;
    const decoded = decodeLegacyBody(scanned.body, scanned.carrier);
    return decoded.ok ? Object.assign(decoded, {
        carrier: scanned.carrier,
        carrierOutputs: scanned.carrierOutputs,
    }) : decoded;
}

/*
 * Recover the action-string bytes from a Taproot ENVELOPE reveal PSBT
 * (§3.9 delta c). The envelope carries the action in input 0's tapleaf
 * script instead of an OP_RETURN, and carries it RAW (§3.3: there is no
 * deobfuscation step for the envelope, and none is possible - the key would be
 * the commit txid, which the commit output's own contents determine).
 *
 * The refusals below cover the authoritative decoder's §3.8 arbitration,
 * refusing at least everything it refuses, because a co-signer that read an
 * action the chain will not execute is the whole failure mode this decoder
 * exists to avoid: an envelope anywhere other than input 0, more than one
 * envelope input, or an envelope mixed with any OP_RETURN or bare-multisig
 * (MULTISIGN) output is NOT an action.
 *
 * @returns { ok:true, actionString } | { ok:false, reason, detail }
 */
function extractEnvelopeActionString(psbt) {
    if (!psbt || !psbt.data || !Array.isArray(psbt.data.inputs) || psbt.data.inputs.length === 0)
        return fail('NO_INPUTS');

    const envelopeIndexes = [];
    for (let i = 0; i < psbt.data.inputs.length; i++) {
        if (envelopeLeafFromPsbtInput(psbt.data.inputs[i])) envelopeIndexes.push(i);
    }
    if (envelopeIndexes.length === 0) return fail('NO_ENVELOPE');
    // Both are deterministic no-action outcomes on chain (§3.8), so they must be
    // refusals here rather than a decode of whichever one we happened to find.
    if (envelopeIndexes.length > 1) return fail('MULTI_ENVELOPE');
    if (envelopeIndexes[0] !== 0) return fail('ENVELOPE_NOT_INPUT_ZERO');

    // Mixed carriers are no-action on chain. Any OP_RETURN output at all is
    // refused here rather than only an XCHN-magic one: the co-signer's job is to
    // be a strict subset of the decoder, and refusing more is always safe.
    for (const out of psbt.txOutputs) {
        let decomp;
        try { decomp = bitcoin.script.decompile(out.script); } catch (e) { continue; }
        if (decomp && decomp.length >= 1 && (decomp[0] === bitcoin.opcodes.OP_RETURN
            || isDecoderOpReturnCarrierShape(decomp)))
            return fail('ENVELOPE_MIXED_CARRIER');
        if (isDecoderMultisigCarrierShape(decomp)) return fail('ENVELOPE_MIXED_CARRIER');
        // Refuse any bare-multisig output too: the decoder reads one as a MULTISIGN carrier.
        if (decomp && decomp.length >= 1 && decomp[decomp.length - 1] === bitcoin.opcodes.OP_CHECKMULTISIG)
            return fail('ENVELOPE_MIXED_CARRIER');
    }

    const leaf = envelopeLeafFromPsbtInput(psbt.data.inputs[0]);
    if (leaf.payload.length > ENVELOPE_MAX_PAYLOAD) return fail('OVERSIZED');

    // The payload is the compiled data stream: the action-string push, then the
    // rawData push. Identical to what the decoder decompiles (XChainDecoder.js:
    // `dataBuffer = envelopeInputs[0].payload`, feeding the shared decompile).
    let decompiled;
    try { decompiled = bitcoin.script.decompile(leaf.payload); }
    catch (e) { return fail('INNER_DECOMPILE_FAILED', e.message); }
    if (!decompiled || decompiled.length === 0 || !isBytes(decompiled[0]))
        return fail('INNER_DECOMPILE_FAILED');

    let actionString;
    try { actionString = new TextDecoder('utf-8', { fatal: true }).decode(decompiled[0]); }
    catch (e) { return fail('NOT_UTF8'); }

    return { ok: true, actionString, envelope: leaf };
}

module.exports = { fail, MAGIC_WORD, P2SH_TAG, P2WSH_TAG, OBFUSCATION,
                   deobfuscate, extractLegacyActionString, extractEnvelopeActionString };
