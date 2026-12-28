'use strict';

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
// Carrier-script verification for the P2SH / P2WSH chunk lanes.
//
// An inline OP_RETURN action can be read back out of the PSBT and compared
// to what the caller asked for (`decodeActionFromPsbt`). A chunked action
// cannot: its payload lives in redeem scripts that exist only inside the
// encoder, and the commit outputs are just hashes of them. So the one
// encoding that carries the LARGEST payloads was also the one the wallet
// had to take on trust: a compromised encoder could swap the payload while
// leaving the signer to approve only its opaque hash. Checking both the script
// commitment and its content closes that gap on the signing side.
//
// The encoder now returns those scripts (`carrierScripts`). Verification is
// therefore a check, not a re-derivation - deliberately, because a second
// copy of the encoder's script construction would need a byte-parity gate
// forever and would drift the moment the encoder changed.
//
// Three checks, and a forged script has to survive all three:
//
//   1. BINDING - each script hashes to a P2SH/P2WSH output actually present
//      in the PSBT. A script the encoder invented but did not commit to
//      fails here.
//   2. CONTENT - the leading data pushes, concatenated in order, are exactly
//      the action bytes the caller intended, and the rawData push (FILE,
//      artwork or label bytes, or gated ciphertext) is the caller's rawData
//      when the caller passes it. A script that IS committed but carries a
//      different payload fails here.
//   3. SPEND GATE - every script ends in the exact P2PKH gate for a caller
//      identity. Matching payload bytes say nothing about who can spend the
//      funded output, so an extra branch or foreign key fails here.
//
// Binding alone accepts a faithful hash of the wrong payload, content alone
// accepts bytes outside the signed transaction, and both together still say
// nothing about who can spend the output. All three are mandatory.

const bitcoin = require('bitcoinjs-lib');
const zlib = require('zlib');
const { isBytes, toBuffer, bytesEqual } = require('../utils/bytes');
const { getNetwork } = require('../protocol/networks.js');
const { callerHash160s } = require('./caller_hash160.js');

const CHUNK_ENCODINGS = ['P2SH', 'P2WSH'];

// Reasons are returned rather than thrown: the caller (the wallet's tamper
// check) decides the severity, and a blocking error there is a better UX
// than an exception escaping a compose path.
const REASONS = {
    NOT_CHUNKED:        'NOT_CHUNKED',
    SCRIPTS_MISSING:    'SCRIPTS_MISSING',
    SCRIPT_UNPARSEABLE: 'SCRIPT_UNPARSEABLE',
    OUTPUT_NOT_FOUND:   'OUTPUT_NOT_FOUND',
    PAYLOAD_MISMATCH:   'PAYLOAD_MISMATCH',
    SPEND_GATE_MISMATCH:'SPEND_GATE_MISMATCH',
    CALLER_IDENTITY_MISSING: 'CALLER_IDENTITY_MISSING',
    SEGWIT_UNSUPPORTED: 'SEGWIT_UNSUPPORTED',
};

// Resolve the caller's network: a bitcoinjs network object as given, a known name
// through the coin registry, and anything else as bitcoin. Callers pass sdk.config.network,
// a NAME such as 'litecoin-regtest', as readily as an object, and payments only ever see an object.
function resolveNetwork(network) {
    if (network && typeof network === 'object' && network.pubKeyHash !== undefined) return network;
    if (typeof network === 'string' && network.length) {
        try { return getNetwork(network); } catch (e) { /* unknown name: bitcoin below */ }
    }
    return bitcoin.networks.bitcoin;
}

// Accepts a PSBT as hex/base64 (the shape that survives the wallet's host
// messaging boundary) or as an already-parsed bitcoinjs Psbt. Reads the
// underlying tx rather than psbt.data.outputs, because the output SCRIPT is
// what actually gets committed to and that lives on the tx.
function outputScriptsOf(psbt) {
    if (!psbt) return [];
    let p = psbt;
    if (typeof psbt === 'string') {
        const s = psbt.trim();
        try {
            p = /^[0-9a-fA-F]+$/.test(s) ? bitcoin.Psbt.fromHex(s) : bitcoin.Psbt.fromBase64(s);
        } catch (e) { return []; }
    }
    const tx = p.__CACHE && p.__CACHE.__TX ? p.__CACHE.__TX : null;
    if (tx && Array.isArray(tx.outs)) return tx.outs.map(o => o.script);
    // Fall back to a plain {outputs:[{script}]} shape (a decomposed PSBT),
    // accepting hex strings for the script as well as buffers.
    const outs = Array.isArray(p.outputs) ? p.outputs : [];
    return outs.map(o => {
        const s = o && o.script;
        if (isBytes(s)) return s;
        if (typeof s === 'string') { try { return Buffer.from(s, 'hex'); } catch (e) { return null; } }
        return null;
    }).filter(Boolean);
}

// The committed output script for a redeem script, per encoding. p2sh wraps
// in HASH160, p2wsh in SHA256; using the library's own payments keeps this a
// hash of the encoder's bytes rather than a second opinion about them.
function committedScriptFor(encoding, redeem, network) {
    if (encoding === 'P2SH')
        return bitcoin.payments.p2sh({ redeem: { output: redeem }, network }).output;
    return bitcoin.payments.p2wsh({ redeem: { output: redeem }, network }).output;
}

// The data chunk is the LEADING push of the redeem script; everything after
// it is the P2PKH spend gate (OP_DROP OP_DUP OP_HASH160 <h160> OP_EQUALVERIFY
// OP_CHECKSIG). A script whose first element is not a Buffer carries no data
// chunk, which is the same condition the decoder skips on.
function decompileRedeem(redeem) {
    let decompiled;
    try { decompiled = bitcoin.script.decompile(redeem); } catch (e) { return null; }
    if (!Array.isArray(decompiled) || !decompiled.length) return null;
    return decompiled;
}

function hasCallerSpendGate(decompiled, callerHashes) {
    return decompiled.length === 7
        && isBytes(decompiled[0])
        && decompiled[1] === bitcoin.opcodes.OP_DROP
        && decompiled[2] === bitcoin.opcodes.OP_DUP
        && decompiled[3] === bitcoin.opcodes.OP_HASH160
        && isBytes(decompiled[4]) && decompiled[4].length === 20
        && callerHashes.some((hash) => bytesEqual(hash, decompiled[4]))
        && decompiled[5] === bitcoin.opcodes.OP_EQUALVERIFY
        && decompiled[6] === bitcoin.opcodes.OP_CHECKSIG;
}

function verifiedChunks(carrierScripts, enc, net, present, callerHashes) {
    const chunks = [];
    for (const hex of carrierScripts) {
        let redeem;
        try { redeem = Buffer.from(String(hex), 'hex'); } catch (e) { redeem = null; }
        if (!redeem || !redeem.length)
            return { ok: false, reason: REASONS.SCRIPT_UNPARSEABLE, checked: chunks.length };

        // [1] BINDING
        let committed;
        try { committed = committedScriptFor(enc, redeem, net); }
        catch (e) { return { ok: false, reason: REASONS.SCRIPT_UNPARSEABLE, checked: chunks.length }; }
        if (!present.some(s => bytesEqual(s, committed)))
            return { ok: false, reason: REASONS.OUTPUT_NOT_FOUND, checked: chunks.length };

        const decompiled = decompileRedeem(redeem);
        if (!decompiled || !isBytes(decompiled[0]))
            return { ok: false, reason: REASONS.SCRIPT_UNPARSEABLE, checked: chunks.length };
        if (!hasCallerSpendGate(decompiled, callerHashes))
            return { ok: false, reason: REASONS.SPEND_GATE_MISMATCH, checked: chunks.length };
        chunks.push(toBuffer(decompiled[0]));
    }
    return chunks;
}

// A push the compiler minimized to an opcode carries bytes too; OP_0 is the empty payload.
function pushBytes(el) {
    if (isBytes(el)) return toBuffer(el);
    return el === bitcoin.opcodes.OP_0 ? Buffer.alloc(0) : null;
}

// Match the rawData push to the caller's latin-1 bytes; a compressed push must be shorter and
// inflate, capped at their length, to exactly them (the encoder compresses only to save bytes).
function rawDataMatches(pushes, rawData, rawDataCompressed) {
    if (rawData === undefined) return true;
    if (rawData === null) return pushes.length === 1;
    const carried = pushes.length === 2 ? pushBytes(pushes[1]) : null;
    if (!carried) return false;
    const expected = isBytes(rawData) ? toBuffer(rawData) : Buffer.from(String(rawData), 'binary');
    if (rawDataCompressed !== true) return carried.equals(expected);
    if (!expected.length || carried.length >= expected.length) return false;
    const options = { maxOutputLength: expected.length };
    try { return zlib.inflateRawSync(carried, options).equals(expected) && !endsEarly(carried, options); }
    catch (e) { return false; }
}

// A stream that still completes without its last byte has bytes after its end, which readers refuse.
function endsEarly(carried, options) {
    try { zlib.inflateRawSync(carried.subarray(0, -1), options); return true; }
    catch (e) { return false; }
}

// Decode and compare the reassembled carrier payload after its outputs and spend gates pass.
function verifyPayload(chunks, actionString, rawData, rawDataCompressed) {
    const carried = Buffer.concat(chunks);
    let payload, pushes;
    try {
        pushes = bitcoin.script.decompile(carried);
        payload = Array.isArray(pushes) && isBytes(pushes[0]) ? toBuffer(pushes[0]) : null;
    } catch (e) { payload = null; }
    if (!payload)
        return { ok: false, reason: REASONS.PAYLOAD_MISMATCH, checked: chunks.length };

    const intended = Buffer.from(String(actionString == null ? '' : actionString), 'utf8');
    if (!payload.equals(intended) || !rawDataMatches(pushes, rawData, rawDataCompressed))
        return { ok: false, reason: REASONS.PAYLOAD_MISMATCH, checked: chunks.length };
    return { ok: true, reason: null, checked: chunks.length };
}

/**
 * @param {object}   args
 * @param {object}   args.psbt            a bitcoinjs Psbt (the one about to be signed)
 * @param {string[]} args.carrierScripts  hex redeem scripts, as create_tx returned them
 * @param {string}   args.encoding        the encoder-reported encoding
 * @param {string}   args.actionString    the action the caller intended to send
 * @param {string|Buffer|null} [args.rawData] the rawData the caller gave the encoder; null
 *                                        demands no rawData push, omitted leaves it unchecked
 * @param {boolean}  [args.rawDataCompressed] the push is the deflate-raw form of rawData
 * @param {object}   [args.network]       bitcoinjs network (defaults to bitcoin)
 * @param {string|string[]} args.callerIdentities caller pubkey or address identities
 * @returns {{ok: boolean, reason: string|null, checked: number}}
 */
function verifyCarrierScripts({ psbt, carrierScripts, encoding, actionString, rawData, rawDataCompressed,
                                network, callerIdentities } = {}) {
    const enc = String(encoding || '').toUpperCase();
    // Not a chunk lane: nothing here to verify, and saying so is not a pass.
    // The caller keeps using decodeActionFromPsbt for inline OP_RETURN.
    if (!CHUNK_ENCODINGS.includes(enc))
        return { ok: true, reason: REASONS.NOT_CHUNKED, checked: 0 };

    // Refuse P2WSH on a chain without segwit, as the encoder and decoder do (`=== false`:
    // native bitcoinjs networks lack the field). The committed output SCRIPT is a bare hash
    // push, identical on every network, so legality of the lane is all the network decides.
    const net = resolveNetwork(network);
    if (enc === 'P2WSH' && net.supportsSegwit === false)
        return { ok: false, reason: REASONS.SEGWIT_UNSUPPORTED, checked: 0 };

    // A chunked encoding with no scripts is an encoder that predates
    // carrier-script support, or a stripped response. Fail closed: this is
    // exactly the case that used to be silently trusted, so treating
    // "cannot check" as "fine" would reintroduce the gap it exists to close.
    if (!Array.isArray(carrierScripts) || !carrierScripts.length)
        return { ok: false, reason: REASONS.SCRIPTS_MISSING, checked: 0 };

    const callerHashes = callerHash160s(callerIdentities);
    if (!callerHashes.length)
        return { ok: false, reason: REASONS.CALLER_IDENTITY_MISSING, checked: 0 };

    const present = outputScriptsOf(psbt);
    const chunks = verifiedChunks(carrierScripts, enc, net, present, callerHashes);
    if (!Array.isArray(chunks)) return chunks;

    // [2] CONTENT. Chunks concatenate in the order the encoder emitted them,
    // which is the order the decoder reassembles them in.
    //
    // What they concatenate INTO is a compiled script, not the bare action:
    // the encoder chunks `script.compile([action])` (plus a second push for a
    // rawData payload), so the reassembled bytes carry the push prefix - 0x4c
    // 0x9a ahead of a 154-byte SEND, for instance. The decoder strips it by
    // decompiling the reassembly and reading push[0] (XChainDecoder.js), so
    // that is what this mirrors. Comparing the raw concatenation to the action
    // string instead made every real chunked action look tampered: it was
    // PAYLOAD_MISMATCH for a correctly encoded three-recipient SEND on
    // regtest, and the wallet's confirm surface refused to open.
    // The fixtures here had the same gap in mirror image, which is why no test
    // caught it - they compiled the chunks from the bare action bytes, a shape
    // the encoder never emits.
    return verifyPayload(chunks, actionString, rawData, rawDataCompressed);
}

module.exports = { verifyCarrierScripts, rawDataMatches, committedScriptFor, REASONS, CHUNK_ENCODINGS };
