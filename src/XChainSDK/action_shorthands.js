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
 * XChain Platform SDK - XChainSDK (Software Development Kit)
 *
 * This file handles parsing XChain Platform SDK requests
 *
 ********************************************************************/

const EncoderClient = require('../clients/encoder.js');
const LifecycleManager = require('../carrier/lifecycle_manager.js');
const { reconcileSignableResult } = require('../carrier/reconcile_signable_result.js');
const bitcoin = require('bitcoinjs-lib');
const { SDKActionError } = require('../utils/errors.js');

function outpointKey(txid, vout) {
    return String(txid).toLowerCase() + ':' + Number(vout);
}

function inputIsPresigned(input) {
    return !!(input.partialSig || input.finalScriptSig || input.finalScriptWitness
        || input.tapKeySig || input.tapScriptSig);
}

// Indices of the unsigned inputs that spend the caller-approved outpoints.
// Throws when the encoder added any input the caller never named: an unsigned
// one would be signed along with the approved set, and a pre-signed one can carry
// data the decoder reads and attributes to the caller's own first input.
function approvedInputIndices(psbtHex, approved, net) {
    const psbt = bitcoin.Psbt.fromHex(psbtHex, { network: net });
    const indices = [];
    psbt.txInputs.forEach((txIn, i) => {
        const presigned = inputIsPresigned(psbt.data.inputs[i]);
        const key = outpointKey(Buffer.from(txIn.hash).reverse().toString('hex'), txIn.index);
        if (!approved.has(key))
            throw new SDKActionError('UNAPPROVED_INPUT',
                `the encoder response spends ${key}${presigned ? ' (arrived pre-signed)' : ''}, which is not among the supplied utxos; refusing to sign`);
        if (presigned) return;
        indices.push(i);
    });
    if (!indices.length)
        throw new SDKActionError('UNAPPROVED_INPUT',
            'none of the supplied utxos is spent by the encoder response; refusing to sign');
    return indices;
}

// A view of the SDK whose commit signing is limited to the caller's utxos.
function scopeSigningToUtxos(sdk, utxos) {
    const approved = new Set(utxos.map(u => outpointKey(u.txid, u.vout)));
    const wallet = Object.create(sdk.wallet);
    Object.defineProperty(wallet, 'signPsbt', {
        value(psbtHex, wif, signOpts) {
            const inputIndices = approvedInputIndices(psbtHex, approved, sdk.wallet.resolveNet());
            const signed = sdk.wallet.signPsbt(psbtHex, wif, Object.assign({}, signOpts, { inputIndices }));
            if (!signed.txHex)
                throw new SDKActionError('SIGN_SCOPE_INCOMPLETE',
                    'signing only the supplied utxos left the transaction unfinalized; refusing to broadcast');
            return signed;
        }
    });
    const scoped = Object.create(sdk);
    Object.defineProperty(scoped, 'wallet', { value: wallet });
    return scoped;
}

function applyEncodedActionResult(sdk, result, encoded, encoderOpts) {
    const compression = encoded.compression;
    if (compression && compression.compressed
        && (typeof compression.data !== 'string' || !compression.data.length
            || typeof compression.rawData !== 'string'))
        throw new SDKActionError('COMPRESSION_BYTES_UNREPORTED',
            'the encoder compressed the payload but did not report the action string and ' +
            'stored bytes it wrote, so the result cannot be checked or reproduced safely');
    result.encoding = encoded.encoding;
    if (encoded.revealPsbt) {
        result.psbt = null;
        result.signable = false;
        result.unsignableReason = 'ENVELOPE_PAIR_SIGN_VIA_SUBMIT_ACTION';
        return;
    }
    reconcileSignableResult(sdk, encoded, result.actionString, encoderOpts, {
        customOutputs: encoderOpts.customOutputs,
        label: 'createAction',
        requireCarrier: true,
    });
    result.psbt = encoded.psbt;
    if (encoded.carrierScripts !== undefined) result.carrierScripts = encoded.carrierScripts;
    if (compression !== undefined) result.compression = compression;
    const twoPhase = encoded.encoding === 'P2SH' || encoded.encoding === 'P2WSH';
    result.signable = !twoPhase;
    if (twoPhase) result.unsignableReason = 'TWO_PHASE_SIGN_VIA_SUBMIT_ACTION';
}

function createActionRequest(result, encoderOpts) {
    const request = EncoderClient.pickCreateTxOptions(encoderOpts, {
        data: result.actionString,
        pubkey: encoderOpts.pubkey,
    });
    if (request.attachPrevTx === undefined) request.attachPrevTx = true;
    return request;
}

function actionVersion(sdk, params) {
    if (!params || typeof params !== 'object') return null;
    for (const key of Object.keys(params)) {
        if (sdk.util.camelToUpperSnake(key) === 'VERSION') return String(params[key]);
    }
    return null;
}

function preservesXbridgeTick(sdk, action, params) {
    if (String(action || '').toUpperCase() !== 'XBRIDGE') return false;
    return actionVersion(sdk, params) === '3' || actionVersion(sdk, params) === '4';
}

function resolveActionTickParams(sdk, action, params) {
    if (preservesXbridgeTick(sdk, action, params)) return params;
    return sdk.tickResolver.resolveActionParams(action, params);
}

function scopeXbridgeTickResolution(sdk) {
    const baseResolver = sdk.tickResolver;
    const tickResolver = Object.create(baseResolver);
    Object.defineProperty(tickResolver, 'resolveActionParams', {
        value(action, params) {
            if (preservesXbridgeTick(sdk, action, params)) return params;
            return baseResolver.resolveActionParams(action, params);
        }
    });
    const scoped = Object.create(sdk);
    Object.defineProperty(scoped, 'tickResolver', { value: tickResolver });
    return scoped;
}

// Keep action delegates together so the public action surface stays easy to audit.
module.exports = {


    /*
     *  ACTION Methods
     */

    // Create an action string and optionally encode it into a checked PSBT. Replies
    // that cannot be reconciled throw; managed two-phase results stay unsignable.
    async createAction(data) {
        // Compact ticker names and addresses to their `^<id>` wire form before
        // serializing (on by default; each falls back to the supplied value when an
        // id can't be resolved). The two resolvers touch disjoint fields and each
        // returns a fresh shallow copy, so chaining them never mutates the caller's
        // data object.
        if (data && data.params) {
            let params = await resolveActionTickParams(this, data.action, data.params);
            params = await this.addressResolver.resolveActionParams(data.action, params);
            data = Object.assign({}, data, { params });
        }
        const result = this.actions.createAction(data);

        if (data.encoder && data.encoder.pubkey) {
            const encoder = this.requireEncoder();
            // Forward every optional createTx field through the ONE shared list
            // (EncoderClient.CREATE_TX_OPTION_FIELDS), never a hand-copied subset:
            // the hand-copied version had silently fallen behind createTx and was
            // dropping feeQuote, compress, options and sourceAddress.
            // Same serialized-boundary gate submitAction crosses: a halt-class field
            // in any spelling is refused before the encoder is contacted.
            LifecycleManager.assertNoHaltClassFields(this, result.actionString);
            const txResult = await encoder.createTx(createActionRequest(result, data.encoder));
            applyEncodedActionResult(this, result, txResult, data.encoder);
        }

        return result;
    },

    // Submit an action through the full lifecycle: create, encode, sign, broadcast, wait.
    // actionData = { action, params }; encoderOpts contains createTx fields and optional fee caps.
    // opts includes wif, lifecycle controls, signer, maxFeeSats and maxPhaseFundingSats.
    // A cap in opts wins over encoderOpts; caps are local and never sent to the encoder.
    // See LifecycleManager.submitAction for the complete option list.
    // With waitForIndexer (default), a chain-REJECTED action REJECTS this call with
    // SDKActionError ACTION_REJECTED carrying the indexer's reason; the resolved
    // result's `indexed.statusKnown` says whether the status was read or assumed
    // (strictStatus:true rejects rather than assume - see actionWaiter).
    async submitAction(actionData, encoderOpts, opts) {
        let utxos = encoderOpts && encoderOpts.utxos;
        let scoped = Array.isArray(utxos) && utxos.length > 0 && !(opts && typeof opts.signer === 'function');
        let sdk = scoped ? scopeSigningToUtxos(this, utxos) : this;
        if (preservesXbridgeTick(this, actionData.action, actionData.params))
            sdk = scopeXbridgeTickResolution(sdk);
        let mgr = new LifecycleManager(sdk);
        return mgr.submitAction(actionData, encoderOpts, opts);
    },

    validateAction(action, params) {
        return this.actions.validateAction(action, params);
    },

    getActions() {
        return this.actions.getActions();
    },

    getActionFormats(action) {
        return this.actions.getActionFormats(action);
    },

    getActionFields(action, version) {
        return this.actions.getActionFields(action, version);
    },


    /*
     *  Convenience Action Methods
     *  Each wraps createAction with a fixed action name.
     *  sdk.send(params, encoderOpts?) is shorthand for
     *  sdk.createAction({ action: 'SEND', params, encoder: encoderOpts })
     */

    async send(params, encoder)      { return this.createAction({ action: 'SEND', params, encoder }); },
    async issue(params, encoder)     { return this.createAction({ action: 'ISSUE', params, encoder }); },
    async mint(params, encoder)      { return this.createAction({ action: 'MINT', params, encoder }); },
    async destroy(params, encoder)   { return this.createAction({ action: 'DESTROY', params, encoder }); },
    async order(params, encoder)     { return this.createAction({ action: 'ORDER', params, encoder }); },
    async transfer(params, encoder)  { return this.createAction({ action: 'SEND', params, encoder }); },
    async broadcast(params, encoder) { return this.createAction({ action: 'BROADCAST', params, encoder }); },
    async dispenser(params, encoder) { return this.createAction({ action: 'DISPENSER', params, encoder }); },
    async dividend(params, encoder)  { return this.createAction({ action: 'DIVIDEND', params, encoder }); },
    async sweep(params, encoder)     { return this.createAction({ action: 'SWEEP', params, encoder }); },
    async swap(params, encoder)      { return this.createAction({ action: 'SWAP', params, encoder }); },
    async callback(params, encoder)  { return this.createAction({ action: 'CALLBACK', params, encoder }); },
    async coinpay(params, encoder)   { return this.createAction({ action: 'COINPAY', params, encoder }); },
    async sleep(params, encoder)     { return this.createAction({ action: 'SLEEP', params, encoder }); },
    async airdrop(params, encoder)   { return this.createAction({ action: 'AIRDROP', params, encoder }); },
    async message(params, encoder)   { return this.createAction({ action: 'MESSAGE', params, encoder }); },
    async list(params, encoder)      { return this.createAction({ action: 'LIST', params, encoder }); },
    async link(params, encoder)      { return this.createAction({ action: 'LINK', params, encoder }); },
    async file(params, encoder)      { return this.createAction({ action: 'FILE', params, encoder }); },
    async address(params, encoder)   { return this.createAction({ action: 'ADDRESS', params, encoder }); },
    // PRICE: only v1 (permissionless user-run TOKEN/FIAT oracle) is SDK-encodable;
    // formats.js has no v0, so the validator COIN/FIAT snapshot can never be built here.
    // Params: { coin, tick, fiat, value, fee, memo }. See protocol/actions/PRICE.md.
    async price(params, encoder)     { return this.createAction({ action: 'PRICE', params, encoder }); },

    // VOTE (token-weighted governance). Raw wrapper: the version is taken from
    // params.version (0 create / 1 ballot / 3 delegate). Build the params with
    // sdk.voting.* or hand-roll them. v2 (finalize) is system-only. For a
    // signed+broadcast round-trip use sdk.createPoll / castBallot / delegateVote.
    async vote(params, encoder)             { return this.createAction({ action: 'VOTE', params, encoder }); },

    // BET (parimutuel betting). Raw wrapper: the version is taken from
    // params.version (0 create / 1 cancel / 2 place / 3 resolve / 4 edit lists).
    // Build the params with sdk.betting.* so OUTCOMES and DETAILS are composed
    // together and the version is pinned; auto-selection would otherwise read a
    // resolve with no AMOUNT and a place-bet as neighbouring shapes. For a
    // signed+broadcast round-trip use sdk.workflows.openMarket / placeBet /
    // resolveMarket / cancelMarket; a v4 list edit has no recipe, so submit
    // sdk.betting.editMarketListsParams() through this wrapper or session.bet().
    async bet(params, encoder)              { return this.createAction({ action: 'BET', params, encoder }); },

    // XBRIDGE (cross-chain lock/burn/settle, xchain-bridge.md / xchain-token-bridge.md).
    // Raw wrapper: the version is taken from params.version (0 lock XCHAIN / 1 burn
    // XCHAIN / 3 lock a token / 4 burn a bridged token). v2 and v5 are the
    // system-injected settle legs and are refused if broadcast. opts is accepted
    // for symmetry with the other builders (deploy, submitAction) but is not
    // required here: the coin-and-network-aware address validation lives in the
    // sdk.workflows.bridgeLock / bridgeBurn / bridgeTokenLock / bridgeTokenBurn
    // recipes, which pin the version and validate the destination before this
    // builder is ever reached. Use those for a signed+broadcast round trip.
    async xbridge(params, encoder, opts = {}) { return this.createAction({ action: 'XBRIDGE', params, encoder }); },

    async stake(params, encoder)            { return this.createAction({ action: 'STAKE', params, encoder }); },
    async unstake(params, encoder)          { return this.createAction({ action: 'UNSTAKE', params, encoder }); },
    async delegate(params, encoder)         { return this.createAction({ action: 'DELEGATE', params, encoder }); },
    async collect(params, encoder)          { return this.createAction({ action: 'COLLECT', params, encoder }); },
};
