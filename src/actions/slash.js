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
 **********************************************************************
 *
 * XChain Platform SDK - SLASH (equivocation proof) Helpers
 *
 * Builds the SLASH v0 wire action from two conflicting EQUIV-headered
 * canonicals and the offender's two signatures (see
 * xchain-documentation/protocol/actions/slash.md). The CAPABILITY field is
 * derived from the engine tag in the header, the same way the indexer derives
 * it, and both signatures are verified here so a proof the chain would record
 * invalid is refused before any fee is spent. Pure: no network, no consensus.
 *
 ********************************************************************/

const { ed25519 } = require('@noble/curves/ed25519.js');
const eq = require('../consensus/equivocation_header.js');

// Engine tag -> the membership label whose locked snapshot signed that engine's
// slot. The shared-list tag is slashable only above its producer activation, a
// height the SDK cannot judge from the proof alone, so the chain stays the arbiter.
const ENGINE_CAPABILITY = {
    [eq.ENGINE_TAGS.DEX]:          'cross_chain',
    [eq.ENGINE_TAGS.XCALL]:        'cross_chain',
    [eq.ENGINE_TAGS.CHECKPOINT]:   'oracle_publish',
    [eq.ENGINE_TAGS.ORACLE]:       'price',
    [eq.ENGINE_TAGS.ORACLE_BATCH]: 'price',
    [eq.ENGINE_TAGS.ATTEST]:       'attestation',
    [eq.ENGINE_TAGS.BRIDGE]:       'cross_chain',
    [eq.ENGINE_TAGS.POLICY]:       'cross_chain',
    [eq.ENGINE_TAGS.LIST_SHARE]:   'cross_chain',
    [eq.ENGINE_TAGS.CONFIG]:       'config',
};

const PUBKEY_RE = /^[0-9a-f]{64}$/;
const SIG_RE    = /^[0-9a-f]{128}$/;

function toCanonical(msg, ctx, name) {
    if (typeof msg === 'string') return msg;
    if (Buffer.isBuffer(msg) || msg instanceof Uint8Array) return Buffer.from(msg).toString('utf8');
    throw new Error(`${ctx}: ${name} must be the signed canonical string`);
}

// MSG_A's header names the slot; the first `||` closes the key (the key has no
// empty segment), so the engine tag is the key's first pipe-delimited segment.
function splitHeader(msg, ctx) {
    const sep = msg.startsWith('EQUIV|') ? msg.indexOf('||') : -1;
    if (sep < 0) throw new Error(`${ctx}: msgA has no EQUIV header`);
    const key = msg.slice('EQUIV|'.length, sep);
    const first = key.indexOf('|');
    const last = key.lastIndexOf('|');
    if (first < 0 || last <= first) throw new Error(`${ctx}: EQUIV key must be ENGINE_TAG|ROUND_ID|VIEW`);
    return { prefix: msg.slice(0, sep + 2), engineTag: key.slice(0, first) };
}

function signatureOk(sig, msg, pubkey) {
    try {
        return ed25519.verify(Buffer.from(sig, 'hex'), Buffer.from(msg, 'utf8'), Buffer.from(pubkey, 'hex'));
    } catch (e) {
        return false;
    }
}

class SlashHelpers {

    // Engine tag -> capability label, exposed so a monitor can pick the label
    // for a proof it found without re-deriving the table.
    get ENGINE_CAPABILITY() { return Object.assign({}, ENGINE_CAPABILITY); }

    // Build SLASH v0 params from two conflicting signed canonicals. `msgA` and
    // `msgB` are the exact strings the offender signed; `sigA` and `sigB` are the
    // 128-hex Ed25519 signatures. `actionString` is the slash.md wire form; the
    // action table has no SLASH row because the encoder path is validator-only.
    proofParams({ offenderPubkey, msgA, sigA, msgB, sigB } = {}) {
        const ctx = 'slashing.proofParams';
        const pubkey = String(offenderPubkey || '').toLowerCase();
        if (!PUBKEY_RE.test(pubkey)) throw new Error(`${ctx}: offenderPubkey must be 64 hex chars`);
        const a = toCanonical(msgA, ctx, 'msgA');
        const b = toCanonical(msgB, ctx, 'msgB');
        const sa = String(sigA || '').toLowerCase();
        const sb = String(sigB || '').toLowerCase();
        if (!SIG_RE.test(sa)) throw new Error(`${ctx}: sigA must be 128 hex chars`);
        if (!SIG_RE.test(sb)) throw new Error(`${ctx}: sigB must be 128 hex chars`);

        const { prefix, engineTag } = splitHeader(a, ctx);
        if (!b.startsWith(prefix)) throw new Error(`${ctx}: msgB does not share msgA's EQUIV header (engine, round and view must match)`);
        if (a === b) throw new Error(`${ctx}: msgA and msgB are identical, which is not equivocation`);
        const capability = ENGINE_CAPABILITY[engineTag];
        if (!capability) throw new Error(`${ctx}: engine ${engineTag} is not slashable`);
        if (!signatureOk(sa, a, pubkey)) throw new Error(`${ctx}: sigA does not verify against offenderPubkey`);
        if (!signatureOk(sb, b, pubkey)) throw new Error(`${ctx}: sigB does not verify against offenderPubkey`);

        const msgA64 = Buffer.from(a, 'utf8').toString('base64url');
        const msgB64 = Buffer.from(b, 'utf8').toString('base64url');
        return {
            actionString: ['SLASH', 0, capability, pubkey, msgA64, sa, msgB64, sb].join('|'),
            version: 0,
            capability,
            offenderPubkey: pubkey,
            msgA: msgA64,
            sigA: sa,
            msgB: msgB64,
            sigB: sb,
        };
    }
}

module.exports = SlashHelpers;
