/*********************************************************************
 *
 * Copyright © 2025-2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC - https://dankest.llc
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
 * XChain SDK - anchored archive row proofs
 *
 * The row string is hashed exactly as served. The wrapper checkpoint binds
 * its row root and count through the archive form-2 canonical before any
 * inclusion proof is accepted.
 *
 ********************************************************************/

'use strict';

const checkpoint = require('../../checkpoint.js');
const M = require('../../merkle.js');
const { anchorToCheckpoint } = require('./anchored_checkpoint.js');
const { resolveFetch, baseUrl, fetchJson, lowerHex } = require('./fetch_helpers.js');
const { resolveQuorum } = require('./quorum_resolution.js');
const gateRegistry = require('../../consensus/gate_registry');

const ROOT_RE = /^[0-9a-f]{64}$/;
const HEX_32_RE = /^[0-9a-fA-F]{64}$/;
const ANCHOR_ROW_ROOT_KEY = 'anchor_row_root_activation.ANCHOR_ROW_ROOT_ACTIVATION';

function proofDepth(rowCount){
    let width = 1;
    let depth = 0;
    while (width < rowCount){ width *= 2; depth++; }
    return depth;
}

function verifyAnchorRow(opts){
    opts = opts || {};
    const rowCount = Number(opts.rowCount);
    const leafIndex = Number(opts.leafIndex);
    if (typeof opts.rowJson !== 'string' || typeof opts.kind !== 'string' || !opts.kind
        || !Number.isSafeInteger(rowCount) || rowCount < 1
        || !Number.isSafeInteger(leafIndex) || leafIndex < 0 || leafIndex >= rowCount
        || !ROOT_RE.test(String(opts.rowRoot || '')) || !Array.isArray(opts.siblings)
        || opts.siblings.length !== proofDepth(rowCount)
        || opts.siblings.some((s) => !HEX_32_RE.test(String(s || '')))) return false;
    try {
        return M.verifyArchiveRowProof(opts.rowRoot, rowCount, opts.kind, opts.rowJson,
            leafIndex, opts.siblings) === true;
    } catch (_){
        return false;
    }
}

function coinFor(chain, network){
    const tier = String(network || '').toLowerCase().split('-').pop();
    const prefix = tier === 'testnet' ? 'T' : (tier === 'regtest' ? 'R' : '');
    return prefix + chain;
}

function valueAt(obj, snake, camel){
    if (!obj) return undefined;
    return obj[snake] !== undefined ? obj[snake] : obj[camel];
}

function normalizeReply(body){
    let payload = body && (body.data || body.result || body);
    if (Array.isArray(payload)) payload = payload[0];
    const proof = payload && (payload.proof || payload.row_proof || payload);
    const path = proof && (proof.merkle_proof || proof.path || proof);
    return { payload, proof, path };
}

function proofFields(reply){
    const { payload, proof, path } = reply;
    return {
        rowJson: valueAt(proof, 'row_json', 'rowJson'),
        kind: proof && proof.kind,
        leafIndex: valueAt(proof, 'leaf_index', 'leafIndex'),
        siblings: path && path.siblings,
        rowCount: valueAt(proof, 'row_count', 'rowCount') !== undefined
            ? valueAt(proof, 'row_count', 'rowCount') : valueAt(payload, 'row_count', 'rowCount'),
        rowRoot: valueAt(proof, 'row_root', 'rowRoot') !== undefined
            ? valueAt(proof, 'row_root', 'rowRoot') : valueAt(payload, 'row_root', 'rowRoot')
    };
}

function wrapperCheckpoint(payload){
    const row = payload && (payload.checkpoint || payload.wrapper_checkpoint
        || payload.wrapper || payload.anchor);
    if (!row) return null;
    return row.fold_archive ? row : anchorToCheckpoint(row);
}

function refusal(reason, fields, cp, q){
    return Object.assign({ verified: false, reason, checkpoint: cp || null,
        quorum: q ? q.quorum : null, weighted: q ? q.weighted : null }, fields || {});
}

async function proveAnchorRow(opts){
    opts = opts || {};
    const requestedRoot = String(opts.rowRoot || '');
    const requestedIndex = Number(opts.leafIndex);
    if (!ROOT_RE.test(requestedRoot) || !Number.isSafeInteger(requestedIndex) || requestedIndex < 0)
        return refusal('MALFORMED_REQUEST');
    const network = String(opts.network || '').toLowerCase().split('-').pop();
    if (!['mainnet', 'testnet', 'regtest'].includes(network)) return refusal('MALFORMED_REQUEST');
    const dogeCoin = opts.dogeCoin || coinFor('DOGE', network);
    const url = baseUrl(opts.explorerUrl) + '/' + encodeURIComponent(dogeCoin)
        + '/api/proof/anchor-row/' + encodeURIComponent(network) + '/'
        + encodeURIComponent(requestedRoot) + '/' + encodeURIComponent(String(requestedIndex));
    const f = resolveFetch(opts.fetchImpl);
    const reply = normalizeReply(await fetchJson(f, url));
    const fields = proofFields(reply);
    const cp = wrapperCheckpoint(reply.payload);
    if (!cp) return refusal('NO_WRAPPER_CHECKPOINT', fields);
    const fold = cp.fold_archive;
    if (!fold || fold.row_root == null || fold.row_count == null)
        return refusal('ROW_ROOT_NOT_SIGNED', fields, cp);
    if (!gateRegistry.activeAt(ANCHOR_ROW_ROOT_KEY, cp.network, 'BTC', cp.snapshot_block, null))
        return refusal('ROW_ROOT_NOT_ACTIVE', fields, cp);
    if (lowerHex(cp.network) !== network || String(fold.row_root) !== requestedRoot
        || lowerHex(fields.rowRoot) !== requestedRoot
        || Number(fields.leafIndex) !== requestedIndex
        || Number(fold.row_count) !== Number(fields.rowCount))
        return refusal('ROW_PROOF_BINDING_MISMATCH', fields, cp);
    const quorumOpts = Object.assign({}, opts, { coin: opts.coin || coinFor('BTC', network) });
    const q = await resolveQuorum(f, quorumOpts, cp);
    if (!q.valid) return refusal('CHECKPOINT_QUORUM_FAILED', fields, cp, q);
    const verified = verifyAnchorRow(fields);
    return Object.assign({ verified, reason: verified ? null : 'ROW_PROOF_INVALID',
        checkpoint: cp, quorum: q.quorum, weighted: q.weighted }, fields);
}

module.exports = { verifyAnchorRow, proveAnchorRow };
