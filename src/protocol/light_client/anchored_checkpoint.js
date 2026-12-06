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
 * XChain SDK - Light Client (SPV, spec §8)
 *
 * Verifies XChain facts (a balance, an action) without a full node, by checking
 * a compact Merkle proof against a quorum-signed checkpoint's committed roots.
 * The trust spine, in order:
 *   1. A checkpoint's signatures meet a stake-weighted `oracle_publish` quorum
 *      (sdk.checkpoint.verifyCheckpoint, pure local Ed25519).
 *   2. The proof recomputes the committed root with the merkle.js twin (the SAME
 *      module the indexer commits with and the explorer serves with).
 *   3. Nothing trusts the server's own `verified` / `amount`; only local
 *      recomputation against the quorum-signed root decides.
 *
 * The server (explorer) only transports proofs; it is never trusted. The
 * trust-minimized path supplies the qualifying validator set (`validators`) out
 * of band (a pinned launch set / a prior self-verified set); the convenience
 * path lets the explorer's verify endpoint supply it.
 *
 * SPV light client: verifies balances, actions, and validator sets against
 * quorum-signed checkpoints (spec §4.4, §5, §7, §8).
 *
 ********************************************************************/

'use strict';

const checkpoint = require('../../checkpoint.js');
const { parseCoinCode } = require('../../utils/endpoints.js');
// Anchor gates are registry rows read by their literal keys (W5). The CHECKPOINT_COMMITMENT
// flag day is not read here: checkpoint.commitmentActive is the one predicate for it.
const gateRegistry = require('../../consensus/gate_registry');
const ANCHOR_BUNDLE_ORDER_KEY = 'anchor_bundle_order_activation.ANCHOR_BUNDLE_ORDER_ACTIVATION';
const ANCHOR_FOLD_KEY = 'anchor_fold_activation.ANCHOR_FOLD_ACTIVATION';
const { lowerHex, resolveFetch, networkContextCoin, baseUrl, fetchJson } = require('./fetch_helpers.js');
const { resolveValidatorSet } = require('./quorum_resolution.js');
const { attachFoldArchiveFromExplorer } = require('./fold_archive_attach.js');
const { supersessionFields, refuseSuperseded } = require('./checkpoint_supersession.js');

// Default DOGE confirmation depth a cold-start anchor must be buried under before
// it is trusted. DOGE blocks ~1 min and ANCHORs land ~daily, so a recent valid
// anchor is normally far deeper than this; callers SHOULD set their own policy.
const DEFAULT_ANCHOR_MIN_DEPTH = 60;
// ── DOGE-anchor cold-start trust (spec §7.2 b / D4) ───────────────────────────
// A client with no prior trust root bootstraps from the on-chain ANCHOR: read the
// latest root-bearing ANCHOR v0 bundle off DOGE, confirm it is buried under a
// chosen PoW depth, and adopt the quorum-signed checkpoint of the section for the
// chain it cares about. Trust still bottoms out at the federation quorum (the DOGE
// PoW only hardens delivery/timing, §7.4); the SDK has no DOGE backend, so the
// caller supplies the confirmation depth from its own DOGE source.

// The single-wire ANCHOR family (anchor-v0-single-wire spec §2.1) is three
// version-disjoint shapes on one wire:
//
//   v0 is the checkpoint BUNDLE: one anchor per network per cycle carrying every
//   chain's checkpoint as a section (this is what parseAnchorV0 below parses;
//   this constant was ANCHOR_BUNDLE_VERSION = 7 before the 2026-08-30 flag day):
//
//     ANCHOR|0|NETWORK|SNAPSHOT_BLOCK|SECTION_COUNT
//       {CHAIN|BLOCK_INDEX|BLOCK_HASH|LEDGER_HASH|ACTIONS_HASH|CONTRACT_HASH
//        |CHECKPOINT_SEQ|SECTION_SNAPSHOT_BLOCK|STATE_ROOT|STATE_ROOT_VERSION
//        |BLOCK_MERKLE_ROOT|BLOCK_MERKLE_VERSION|SIG_COUNT|(PUBKEY|SIG)...} x N
//       |PUBLISHER|ATTEST_SIG_COUNT|(APUBKEY|ASIG)...
//
//   v1 is the archive head plus its publisher tail (ATTEST_SIG_COUNT MAY be 0 on
//   a degraded round); v2 is an archive continuation chunk. Neither carries an SPV
//   checkpoint, so the light client SKIPS both: only v0 bundle rows are ever
//   passed to parseAnchorV0.
//
//   v3 is the fold bundle the hub emits at/above ANCHOR_FOLD_ACTIVATION: the v0
//   sections plus an optional folded archive (parseAnchorV3 in light_client.js).
//   The fetchAnchoredCheckpoint filter admits a v0 section row, and a v3 section row
//   only where ANCHOR_FOLD is active at that anchor's DOGE height, the indexer's rule.
//
//   ACTIVATION: an ANCHOR of any version mined below ANCHOR_ACTIVATION[network]
//   (protocol/constants.js, which carries the per-network heights and the
//   rulings behind them; both are already past) is invalid on the wire and never
//   reaches this parser; at/above it 0/1/2 exist, and 3 at/above ANCHOR_FOLD. The SDK trusts the
//   indexer/explorer to have already applied that gate. ANCHOR_BUNDLE_ORDER_ACTIVATION
//   gates v0 section and signature order at the caller-supplied DOGE height.
//
// Sections are variable-width (their signature lists differ), so the bundle is
// walked with a cursor rather than read at the fixed offsets the retired v3/v5
// single-chain wires allowed. Versions 1/2 are skipped as above; the pre-launch
// v0/v3/v4/v5 per-chain wires (a disjoint, now-retired numbering that predates
// this family, D2) are refused by the version check below, and a v3 row below
// ANCHOR_FOLD is refused by the fetch filter, since only that gate tells the two v3s apart.
const ANCHOR_BUNDLE_VERSION = 0;
const ANCHOR_FOLD_VERSION = 3;

// Admit a checkpoint section row at a DOGE height: v0 always, v3 only where ANCHOR_FOLD is active.
function isCheckpointSectionRow(r, dogeHeight){
    const v = Number(r.version);
    return v === ANCHOR_BUNDLE_VERSION || (v === ANCHOR_FOLD_VERSION
        && gateRegistry.activeAt(ANCHOR_FOLD_KEY, String(r.network), 'DOGE', Number(dogeHeight), null));
}

function sectionsChainOrderReason(sections){
    for (let i = 1; i < sections.length; i++){
        if (String(sections[i].chain) < String(sections[i - 1].chain))
            return 'ANCHOR sections not CHAIN-ascending';
    }
    return null;
}

function sigsPubkeyOrderReason(sigs){
    for (let i = 1; i < sigs.length; i++){
        if (String(sigs[i].pubkey) < String(sigs[i - 1].pubkey))
            return 'ANCHOR section signatures not PUBKEY-ascending';
    }
    return null;
}

function enforceAnchorBundleOrder(network, blockIndex, sections){
    if (!Number.isFinite(blockIndex)
        || !gateRegistry.activeAt(ANCHOR_BUNDLE_ORDER_KEY, network, 'DOGE', blockIndex, null)) return;
    const sectionReason = sectionsChainOrderReason(sections);
    if (sectionReason) throw new Error('LightClient: ' + sectionReason);
    for (let s = 0; s < sections.length; s++){
        const sigReason = sigsPubkeyOrderReason(sections[s].validator_signatures);
        if (sigReason)
            throw new Error('LightClient: ' + sigReason.replace('section ', 'section ' + s + ' '));
    }
}

// Parse an ANCHOR v0 bundle wire string (optional leading "ANCHOR|") into
// { version, network, snapshot_block, section_count, sections, publisher,
//   publisher_attestations }, where each section is the checkpoint shape
// sdk.checkpoint.verifyCheckpoint consumes. Pure; for callers who decode the raw
// DOGE transaction themselves. The optional blockIndex is the bundle's DOGE
// inclusion height. Throws on a malformed / non-v0 string.
//
// A section omits NETWORK on the wire, so every section takes the HEADER network:
// that is the string the signed per-chain canonical (XCHECKPOINT|CHAIN|NETWORK|...)
// was built with, and taking it from anywhere else would verify a different
// canonical than the validators signed.
function parseAnchorV0(wire, { blockIndex } = {}){
    let p = String(wire || '').split('|');
    if (p.length && /^anchor$/i.test(p[0])) p = p.slice(1);
    const ver = String(p[0]);
    if (ver !== String(ANCHOR_BUNDLE_VERSION))
        throw new Error('LightClient: not an ANCHOR bundle (need v0, got VERSION ' + p[0] + ')');
    const network = String(p[1] || '');
    const snapshotBlock = Number(p[2]);
    const count = parseInt(p[3], 10);
    if (!Number.isFinite(count) || count < 1) throw new Error('LightClient: bad ANCHOR SECTION_COUNT');
    let i = 4;
    const sections = [];
    for (let s = 0; s < count; s++){
        // 13 fixed section fields (CHAIN..BLOCK_MERKLE_VERSION) then SIG_COUNT.
        if (i + 12 >= p.length) throw new Error('LightClient: truncated ANCHOR section ' + s);
        const sec = {
            chain: String(p[i] || '').toUpperCase(), network,
            block_index: Number(p[i + 1]), block_hash: lowerHex(p[i + 2]),
            ledger_hash: lowerHex(p[i + 3]), actions_hash: lowerHex(p[i + 4]), contract_hash: lowerHex(p[i + 5]),
            checkpoint_seq: Number(p[i + 6]), snapshot_block: Number(p[i + 7]),
            state_root: lowerHex(p[i + 8]), state_root_version: Number(p[i + 9]),
            block_merkle_root: lowerHex(p[i + 10]), block_merkle_version: Number(p[i + 11]),
            validator_signatures: []
        };
        const n = parseInt(p[i + 12], 10);
        if (!Number.isFinite(n) || n < 1) throw new Error('LightClient: bad ANCHOR SIG_COUNT in section ' + s);
        i += 13;
        for (let k = 0; k < n; k++){
            const pubkey = p[i], sig = p[i + 1];
            if (!pubkey || !sig) throw new Error('LightClient: missing ANCHOR sig at section ' + s + ' index ' + k);
            sec.validator_signatures.push({ pubkey: String(pubkey).toLowerCase(), sig: String(sig).toLowerCase() });
            i += 2;
        }
        sections.push(sec);
    }
    enforceAnchorBundleOrder(network, blockIndex, sections);
    // Tail: one publisher attestation, a reward artifact outside SPV trust, so this
    // reader returns an absent or count-0 tail as parsed. The indexer is stricter and
    // stores a v0/v3 bundle with ATTEST_SIG_COUNT below 1 as invalid (only a v1 head
    // may carry 0), so a successful parse here is not a validity verdict.
    const publisher = lowerHex(p[i]) || null;
    const attestCount = parseInt(p[i + 1], 10);
    const attestations = [];
    if (Number.isFinite(attestCount) && attestCount > 0){
        let j = i + 2;
        for (let k = 0; k < attestCount; k++){
            const pubkey = p[j], sig = p[j + 1];
            if (!pubkey || !sig) throw new Error('LightClient: missing ANCHOR attestation at index ' + k);
            attestations.push({ pubkey: String(pubkey).toLowerCase(), sig: String(sig).toLowerCase() });
            j += 2;
        }
    }
    return {
        version: ANCHOR_BUNDLE_VERSION, network, snapshot_block: snapshotBlock,
        section_count: count, sections, publisher, publisher_attestations: attestations
    };
}

// Pick one chain's section out of a parsed bundle (or a raw v0 wire) as the
// normalized checkpoint verifyAnchoredCheckpoint consumes. Returns null when the
// bundle carries no section for that chain, which is the NORMAL daily case for a
// chain that cut no new checkpoint (spec D4), not an error.
function anchorBundleSection(bundle, chain){
    const b = (typeof bundle === 'string') ? parseAnchorV0(bundle) : bundle;
    if (!b || !Array.isArray(b.sections)) throw new Error('LightClient: not a parsed ANCHOR bundle');
    const want = String(chain || '').toUpperCase();
    return b.sections.find(s => String(s.chain).toUpperCase() === want) || null;
}

// Normalize an explorer /api/anchors record (a full row) into the checkpoint shape.
// Under v0 the explorer serves ONE row per section, each carrying its own chain,
// the header network and its own roots and signatures, so this mapping is
// unchanged from the one-anchor-per-chain era. A v3 wrapper's fold is read here only off
// a row that carries it; stored rows keep it apart, joined by fold_archive_attach.js.
function anchorToCheckpoint(a){
    if (!a) throw new Error('LightClient: empty anchor record');
    let sigs = a.validator_signatures;
    if (typeof sigs === 'string'){ try { sigs = JSON.parse(sigs); } catch (e){ sigs = []; } }
    if (!Array.isArray(sigs)) sigs = [];
    const supersession = supersessionFields(a);
    const cp = {
        chain: a.chain, network: a.network, block_index: Number(a.block_index),
        block_hash: a.block_hash, ledger_hash: a.ledger_hash, actions_hash: a.actions_hash, contract_hash: a.contract_hash,
        checkpoint_seq: Number(a.checkpoint_seq), snapshot_block: Number(a.snapshot_block),
        state_root: a.state_root, state_root_version: a.state_root_version,
        block_merkle_root: a.block_merkle_root, block_merkle_version: a.block_merkle_version,
        supersedes_from: supersession.supersedes_from, rules_digest: supersession.rules_digest,
        validator_signatures: sigs
    };
    const foldFields = ['match_batch_seq', 'match_count', 'batch_crc32', 'total_chunks'];
    if (Number(a.version) === ANCHOR_FOLD_VERSION && foldFields.every((field) => a[field] != null)){
        cp.fold_archive = {
            match_batch_seq: a.match_batch_seq, match_count: a.match_count,
            batch_crc32: lowerHex(a.batch_crc32), total_chunks: a.total_chunks
        };
        if (a.body_sha256 != null) cp.fold_archive.body_sha256 = lowerHex(a.body_sha256);
    }
    return cp;
}

// Shapes the checkpoint canonical assumes for the committed SPV roots: a 32-byte
// hex root and a non-negative integer version (both are stringified into the
// signed bytes, so anything else signs a different string than it reads as).
const ANCHOR_ROOT_RE    = /^[0-9a-f]{64}$/i;
const ANCHOR_VERSION_RE = /^\d+$/;

// Verify a DOGE-anchored checkpoint as a trust root. `checkpoint` is the normalized
// object (a v0 section from anchorBundleSection, or anchorToCheckpoint on an
// explorer section row), which MUST carry the committed roots and match `network` when supplied;
// `confirmations` is the DOGE depth the caller obtained from its own DOGE source.
// Returns { verified, reason, checkpoint, confirmations, minDepth, quorum, weighted }.
function verifyAnchoredCheckpoint(opts){
    opts = opts || {};
    const cp = opts.checkpoint;
    const minDepth = (opts.minDepth != null) ? Number(opts.minDepth) : DEFAULT_ANCHOR_MIN_DEPTH;
    const confirmations = Number(opts.confirmations);
    const safeConf = Number.isFinite(confirmations) ? confirmations : 0;
    if (!cp) return { verified: false, reason: 'NO_CHECKPOINT', checkpoint: null, confirmations: 0, minDepth, quorum: null, weighted: null };
    const reject = (reason) => ({ verified: false, reason, checkpoint: cp, confirmations: safeConf, minDepth, quorum: null, weighted: null });
    const expectedNetwork = String(opts.network || '').toLowerCase().split('-').pop();
    if (expectedNetwork && String(cp.network).toLowerCase() !== expectedNetwork)
        return reject('ANCHOR_NETWORK_MISMATCH');
    // Every v0 section is root-bearing by construction; a rootless row (a pre-launch
    // retired per-chain shape, or a section the hub should have skipped) cannot serve SPV trust.
    // Empty counts as absent: the parser maps a missing wire field to '', not null.
    // The reason string keeps its shipped NOT_A_V3_ANCHOR spelling: it is a public
    // result contract, and it still names the same condition (no committed roots).
    if (cp.state_root == null || cp.block_merkle_root == null
        || String(cp.state_root) === '' || String(cp.block_merkle_root) === '')
        return reject('NOT_A_V3_ANCHOR');
    // The roots are only INSIDE the signed bytes when canonicalCheckpoint appends
    // them, which needs commitment active and all four fields present (checkpoint.js
    // §6.1). Accepting on root presence alone let a legitimately signed pre-activation
    // rootless checkpoint be republished as a buried v3 carrying attacker-chosen roots:
    // the original signature still verifies against the rootless canonical, and SPV
    // adopts roots no validator ever signed. Mirror the append condition exactly, through
    // checkpoint.js's own predicate so the two cannot drift.
    if (!checkpoint.commitmentActive(cp)
        || !ANCHOR_VERSION_RE.test(String(cp.state_root_version))
        || !ANCHOR_VERSION_RE.test(String(cp.block_merkle_version)))
        return reject('ROOTS_NOT_SIGNED');
    // Syntax the canonical assumes: a 32-byte hex root. A value of another shape
    // would sign one string and be consumed downstream as another.
    if (!ANCHOR_ROOT_RE.test(String(cp.state_root)) || !ANCHOR_ROOT_RE.test(String(cp.block_merkle_root)))
        return reject('MALFORMED_ROOT');
    const q = checkpoint.verifyCheckpoint(cp, opts.validators || []);
    const base = { checkpoint: cp, confirmations: safeConf, minDepth, quorum: q.quorum, weighted: q.weighted };
    if (!q.valid) return Object.assign({ verified: false, reason: 'CHECKPOINT_QUORUM_FAILED' }, base);
    if (!(Number.isFinite(confirmations) && confirmations >= minDepth))
        return Object.assign({ verified: false, reason: 'INSUFFICIENT_DOGE_DEPTH' }, base);
    return Object.assign({ verified: true, reason: null }, base);
}

function anchoredCheckpointRows(body, targetChain, network){
    const rows = Array.isArray(body) ? body : ((body && (body.data || body.results || body.rows)) || []);
    const matching = rows.filter(r => r && String(r.network).toLowerCase() === network &&
        isCheckpointSectionRow(r, r.block_index_doge) && r.state_root &&
        String(r.chain).toUpperCase() === String(targetChain).toUpperCase());
    matching.sort((a, b) => Number(b.checkpoint_seq) - Number(a.checkpoint_seq));
    return matching;
}

function requestedNetwork(opts, dogeCoin){
    const dogePlane = parseCoinCode(dogeCoin);
    if (!dogePlane || dogePlane.coin !== 'DOGE') throw new Error('LightClient: dogeCoin ' + dogeCoin + ' does not name a DOGE network');
    const explicit = String(opts.network || '').toLowerCase().split('-').pop();
    if (opts.network != null && explicit !== dogePlane.network) throw new Error('LightClient: network does not match dogeCoin');
    if (opts.targetCoin != null && String(opts.targetCoin) !== '') {
        const targetPlane = parseCoinCode(opts.targetCoin);
        if (!targetPlane || targetPlane.network !== dogePlane.network) throw new Error('LightClient: targetCoin network does not match dogeCoin');
    }
    return dogePlane.network;
}

// Convenience: fetch the latest root-bearing ANCHOR section for `targetChain` from the
// DOGE explorer, confirm its DOGE depth (caller supplies the tip via dogeTipHeight or
// getDogeTipHeight), and verify it. Anchors are DOGE-only, so the list is served by the
// DOGE explorer; each record's `chain` is the chain whose checkpoint it commits. A v0
// bundle is served as one row PER SECTION, so the per-chain filter below is exactly the
// one that ran when each chain had its own anchor. Returns the
// verifyAnchoredCheckpoint result plus { anchor, dogeTxid, depthSource }.
//
// DEPTH IS TWO-TIER, like `validators` (module header). The trust-minimized tier
// takes the anchor's DOGE inclusion height from the caller's own DOGE source
// (dogeTxHeight, or getDogeTxHeight(txHash)) and IGNORES the explorer entirely.
// The convenience tier falls back to the record's block_index_doge, which is the
// EXPLORER's unverified claim about where its own anchor tx landed: a hostile
// explorer names any height it likes and mints any depth it likes, so the
// buried-anchor gate is forgeable on that tier and is a convenience, not a trust
// boundary. `depthSource` on the result reports which tier ran ('caller' or
// 'explorer'); pass requireTrustedDepth to refuse the convenience tier outright
// (reason UNTRUSTED_DOGE_DEPTH) rather than accept a depth nobody proved.
//
// THE SIGNER SET follows the same ladder as every other network call
// (resolveValidatorSet). `targetCoin` names the explorer coin prefix of
// `targetChain` for the pinned lookup and the /verify fetch; omit it only when
// `validators` is supplied, since without either the call fails closed with
// CHECKPOINT_QUORUM_FAILED.
async function fetchAnchoredCheckpoint(opts){
    opts = opts || {};
    const dogeCoin = networkContextCoin(opts, 'dogeCoin', 'DOGE');
    const network = requestedNetwork(opts, dogeCoin);
    const f = resolveFetch(opts.fetchImpl);
    const minDepth = (opts.minDepth != null) ? Number(opts.minDepth) : DEFAULT_ANCHOR_MIN_DEPTH;
    const url = baseUrl(opts.explorerUrl) + '/' + encodeURIComponent(String(dogeCoin)) +
                '/api/anchors/' + encodeURIComponent(String(opts.targetChain)) + '/chain';
    const body = await fetchJson(f, url);
    // Checkpoint section rows only: v0, and fold v3 at/above ANCHOR_FOLD at the row's DOGE
    // height. v1 (archive head) and v2 (chunk) carry no SPV checkpoint and are skipped,
    // as is any pre-launch retired per-chain shape, by version rather than by root
    // presence, so a replayed pre-launch anchor cannot serve as a trust root; the
    // state_root check still guards a malformed section.
    const rows = anchoredCheckpointRows(body, opts.targetChain, network);
    if (!rows.length)
        return { verified: false, reason: 'NO_ROOT_ANCHOR', checkpoint: null, anchor: null, dogeTxid: null, confirmations: 0, minDepth, quorum: null, weighted: null };
    const rec = rows[0];
    const cp = anchorToCheckpoint(rec);
    const supersession = supersessionFields(rec);
    const superseded = refuseSuperseded(rec, opts);
    if (superseded)
        return Object.assign({}, superseded, {
            checkpoint: cp, anchor: rec, dogeTxid: rec.tx_hash || null,
            confirmations: 0, minDepth, quorum: null, weighted: null
        }, supersession);
    let tip = opts.dogeTipHeight;
    if (tip == null && typeof opts.getDogeTipHeight === 'function') tip = await opts.getDogeTipHeight();
    // Inclusion height: caller's own DOGE source first, explorer claim only as fallback.
    let txHeight = opts.dogeTxHeight;
    if (txHeight == null && typeof opts.getDogeTxHeight === 'function')
        txHeight = await opts.getDogeTxHeight(rec.tx_hash || null);
    const depthSource  = (txHeight != null) ? 'caller' : 'explorer';
    // A caller's own DOGE height re-judges the fold gate, so an explorer cannot pass off a
    // retired v3 row by claiming a post-fold height for it.
    const refusal = (opts.requireTrustedDepth && depthSource !== 'caller') ? 'UNTRUSTED_DOGE_DEPTH'
        : (depthSource === 'caller' && !isCheckpointSectionRow(rec, txHeight)) ? 'ANCHOR_FOLD_NOT_ACTIVE' : null;
    if (refusal)
        return Object.assign({ verified: false, reason: refusal, checkpoint: cp,
                 anchor: rec, dogeTxid: rec.tx_hash || null, confirmations: 0, minDepth,
                 quorum: null, weighted: null, depthSource }, supersession);
    const anchorHeight = (txHeight != null) ? txHeight : rec.block_index_doge;
    const confirmations = (tip != null && anchorHeight != null)
        ? (Number(tip) - Number(anchorHeight) + 1) : NaN;
    // A v3 list row never carries its wrapper fold; it lives on the action's archive row.
    if (Number(rec.version) === ANCHOR_FOLD_VERSION && !cp.fold_archive)
        await attachFoldArchiveFromExplorer(f, opts, dogeCoin, rec, cp);
    const targetCoin = (opts.targetCoin == null || String(opts.targetCoin) === '') ? null : opts.targetCoin;
    const validators = await resolveValidatorSet(f, opts, cp, targetCoin);
    const res = verifyAnchoredCheckpoint({ checkpoint: cp, validators, confirmations, minDepth, network });
    return Object.assign({}, res, supersession,
        { anchor: rec, dogeTxid: rec.tx_hash || null, depthSource });
}

module.exports = { DEFAULT_ANCHOR_MIN_DEPTH, ANCHOR_BUNDLE_VERSION, ANCHOR_FOLD_VERSION, sectionsChainOrderReason, sigsPubkeyOrderReason, enforceAnchorBundleOrder, parseAnchorV0, anchorBundleSection, anchorToCheckpoint, ANCHOR_ROOT_RE, ANCHOR_VERSION_RE, verifyAnchoredCheckpoint, fetchAnchoredCheckpoint };
