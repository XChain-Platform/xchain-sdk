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
 *********************************************************************/

'use strict';

/*
 * Reconcile an encoder-authored PSBT against the intent that was submitted, at the
 * last moment before a signature exists.
 *
 * The encoder is a REMOTE service (encoder.createTx / spendP2sh are RPC calls). It
 * chooses the inputs, the outputs and the miner fee, and until this gate existed
 * nothing between that response and wallet.signPsbt asked whether what came back
 * still matched what was asked for. A compromised or misconfigured encoder could
 * therefore point wallet-owned value at an output of its choosing, or burn the whole
 * balance as fee, behind an action string that reads as benign.
 *
 * The daemon co-signer already reconciles its own side (co_signer.js checkOutputs /
 * checkFee); this is the same discipline for the single-WIF path, which has no
 * daemon in it. Rules are chosen to be false-positive-free: every authorization is
 * read out of the PSBT itself or out of the caller's own submitted intent, never
 * guessed from the encoder's answer.
 *
 * Fail-closed: throws SDKActionError on the first output or fee it cannot account
 * for. Returns { fee, totalIn, totalOut } only after every value needed for fee
 * accounting has been verified.
 */

const bitcoin = require('bitcoinjs-lib');
const { SDKActionError } = require('../utils/errors.js');
const {
    toU64,
    exactU64,
    inputScript,
    inputValue,
    inputPresigned,
    singleKeyInput,
    isOpReturn,
    matchesPhaseShape,
    psbtPrevouts,
    takeMatch,
    scriptForAddress,
    callerScripts,
    callerNestedScripts,
} = require('./reconcile_encoded/script_matching.js');
const { findVerifiedPrevout } = require('../utils/wallet/psbt_prevout.js');
const { bytesEqual, toHex } = require('../utils/bytes');

// Bind refusal details once so every check throws the same SDK error shape.
function createDeny(psbtHex, label) {
    return (code, detail) => {
        throw new SDKActionError(code,
            'encoder-authored ' + label + ' does not reconcile against the submitted intent: '
            + (typeof detail === 'string' ? detail : JSON.stringify(detail)),
            { psbtHex, detail });
    };
}

function trustedPrevTxMap(intent, deny) {
    const map = new Map();
    for (const raw of (Array.isArray(intent.trustedPrevTxs) ? intent.trustedPrevTxs : [])) {
        try {
            const bytes = Buffer.isBuffer(raw) ? raw
                : (typeof raw === 'string' && /^(?:[0-9a-fA-F]{2})+$/.test(raw)
                    ? Buffer.from(raw, 'hex') : null);
            if (!bytes) return deny('UNRECONCILABLE_PSBT', 'trustedPrevTxs contains a non-transaction value');
            const tx = bitcoin.Transaction.fromBuffer(bytes);
            map.set(tx.getHash().toString('hex'), tx);
        } catch (e) {
            return deny('UNRECONCILABLE_PSBT', 'trustedPrevTxs contains an invalid transaction: ' + e.message);
        }
    }
    return map;
}

function isTaprootScript(script) {
    const b = Buffer.from(script);
    return b.length === 34 && b[0] === bitcoin.opcodes.OP_1 && b[1] === 32;
}

function witnessAmountIsBound(psbt, i, trusted, deny) {
    const data = psbt.data.inputs[i];
    if (data.nonWitnessUtxo) return 'prevtx';
    const tx = trusted.get(psbt.txInputs[i].hash.toString('hex'));
    if (!data.witnessUtxo || !tx) return false;
    const out = tx.outs[psbt.txInputs[i].index];
    let sameValue = false;
    try { sameValue = !!out && BigInt(out.value) === BigInt(data.witnessUtxo.value); } catch (e) { /* false */ }
    if (!out || !bytesEqual(out.script, data.witnessUtxo.script) || !sameValue)
        return deny('INCONSISTENT_PREVOUT', 'input ' + i + ' witnessUtxo disagrees with trustedPrevTxs');
    return 'trusted';
}

// Read signer-owned funding state once so output authorization uses proven scripts.
// A P2SH input paying the caller key's P2SH-P2WPKH script is single-key as well.
function readInputs(psbt, deny, intent) {
    const trusted = trustedPrevTxMap(intent, deny);
    // Scoped signing can release one caller signature while leaving another unsigned
    // input for a foreign key. Only a sole unsigned single-key input proves that
    // input-derived change cannot be completed by combining partial signatures.
    const singleKeyScripts = [];
    let unsignedInputs = 0;
    const spent = [];
    let totalIn = 0n;
    let feeComputable = true;
    const unverified = [];
    let encoderDependent = 0;
    for (let i = 0; i < psbt.txInputs.length; i++) {
        // Refuse UTXO fields that disagree: the key signs the nonWitnessUtxo prevout, so judging a forged witnessUtxo approves a drain
        try { findVerifiedPrevout(psbt, i); }
        catch (e) { return deny('INCONSISTENT_PREVOUT', e.message); }
        const script = inputScript(psbt, i);
        if (!script) return deny('UNRECONCILABLE_PSBT', 'input ' + i + ' carries no witnessUtxo or nonWitnessUtxo, so its funding script cannot be established');
        const data = psbt.data.inputs[i];
        const finalized = !!(data.finalScriptSig || data.finalScriptWitness);
        if (!finalized && !isTaprootScript(script)) {
            const binding = witnessAmountIsBound(psbt, i, trusted, deny);
            if (binding !== 'trusted') encoderDependent++;
            if (!binding) unverified.push(i);
        }
        if (!inputPresigned(psbt, i)) {
            unsignedInputs++;
            if (singleKeyInput(psbt, i, script)) singleKeyScripts.push(script);
        }
        const value = inputValue(psbt, i);
        if (value === null) feeComputable = false; else totalIn += value;
        spent.push({ script, value });
    }
    // Counted on the PSBT, not on unsignedInputs: an all-pre-signed transaction has
    // inputs but no signer-owned one, and it is denied below with its own reason
    // rather than mislabelled as input-less.
    if (!psbt.txInputs.length) return deny('UNRECONCILABLE_PSBT', 'the encoder returned a transaction with no inputs');
    // A previous transaction supplied by the encoder can move between otherwise
    // identical signing responses. Refuse a witness-only v0 input when another
    // v0 input also depends on the encoder, so signatures cannot be combined
    // across role-swapped responses with different claimed amounts.
    if (unverified.length >= 1 && encoderDependent >= 2)
        return deny('UNVERIFIED_INPUT_VALUE', { inputs: unverified,
            detail: 'a segwit-v0 input amount is unbound while another input amount depends on the encoder; request attachPrevTx' });
    if (!unsignedInputs) return deny('NO_SIGNER_OWNED_INPUT',
        'every input in the encoder response already carries a signature, so none of them is the local signer\'s');

    const fundingScripts = unsignedInputs === 1 ? singleKeyScripts : [];
    return { fundingScripts, spent, totalIn, feeComputable };
}

// Consume every required leg so later phases cannot leave authorized value parked.
function checkRequiredSpends(intent, spent, deny) {
    // Recovery pin. An earlier phase paid funding legs this gate could only
    // authorize by shape; this phase is the transaction that is supposed to spend them
    // back. A leg missing from these inputs is value the encoder kept, so refuse here
    // rather than sign a reveal that abandons it. False-positive-free: every chunk
    // output has to be revealed for the payload to decode at all, so a legitimate
    // reveal always consumes the full set.
    for (const leg of (Array.isArray(intent.requiredSpends) ? intent.requiredSpends : [])) {
        if (!takeMatch(spent, leg.script, leg.value))
            return deny('PHASE_FUNDING_UNSPENT',
                { script: toHex(leg.script), value: String(leg.value),
                  detail: 'an earlier phase funded this shaped output and this transaction does not spend it back' });
    }
}

// Aggregate submitted destinations so repeated outputs share one exact cap.
function readAuthorizedOutputs(intent) {
    // Submitted customOutputs, summed per address: N outputs to the same authorized
    // address are capped on their total, or a repeated output multiplies the cap.
    const authorized = [];
    for (const out of (Array.isArray(intent.customOutputs) ? intent.customOutputs : [])) {
        if (!out || out.address == null) continue;
        const script = scriptForAddress(out.address, intent.network);
        if (!script) continue;
        const value = exactU64(out.value);
        const existing = authorized.find((a) => bytesEqual(a.script, script));
        if (existing) existing.maxValue += (value === null ? 0n : value);
        else authorized.push({ script, maxValue: (value === null ? 0n : value), spent: 0n });
    }
    return authorized;
}

// Resolve explicit change destinations so only caller-controlled scripts are admitted.
function readChangeScripts(intent) {
    const changeScripts = [];
    for (const addr of (Array.isArray(intent.changeAddresses) ? intent.changeAddresses : [intent.changeAddresses])) {
        if (addr == null) continue;
        const script = scriptForAddress(addr, intent.network);
        if (script) changeScripts.push(script);
    }
    for (const id of (Array.isArray(intent.callerIdentities) ? intent.callerIdentities : [intent.callerIdentities])) {
        for (const script of callerScripts(id, intent.network)) changeScripts.push(script);
    }
    for (const script of callerNestedScripts(intent.callerIdentities, intent.network)) {
        changeScripts.push(script);
    }
    return changeScripts;
}

// Grade one output at a time so transaction accounting preserves first-error order.
function reconcileOutput(out, i, inputs, outputs, deny) {
    const value = toU64(out.value);
    const script = Buffer.from(out.script);
    if (value === null) return deny('UNRECONCILABLE_PSBT', 'output ' + i + ' has a non-integer value');
    outputs.totalOut += value;

    // (a) The OP_RETURN data carrier holds the action, not value. It is provably
    //     unspendable, so any satoshis on it are burned - a drain by destruction
    //     rather than diversion, which the value guard closes.
    if (isOpReturn(script)) {
        if (value > 0n) return deny('OP_RETURN_CARRIES_VALUE', { index: i, value: String(value) });
        return;
    }
    // (b) Change to the sole unsigned single-key funding script, or to a destination
    //     the caller submitted. Multiple unsigned inputs authorize no input-derived
    //     change because scoped partial signatures can be combined by another key.
    if (inputs.fundingScripts.some((s) => bytesEqual(script, s))) return;
    if (inputs.changeScripts.some((s) => bytesEqual(script, s))) return;
    // (c) An output the caller itself asked for, capped at what it asked for.
    const match = inputs.authorized.find((a) => bytesEqual(a.script, script));
    if (match) {
        match.spent += value;
        if (match.spent > match.maxValue)
            return deny('OUTPUT_OVER_REQUESTED_VALUE',
                { index: i, value: String(value), total: String(match.spent), requested: String(match.maxValue) });
        return;
    }
    // (d) An encoder-derived funding leg for this phase. Shape gets it this far
    //     only: the script is the encoder's to derive and a chunked payload emits
    //     as many of them as it needs, so neither address nor count can pin it.
    //     Bind chunk legs to verified carrier scripts after this pass; companion
    //     spends and optional ceilings additionally pin their value.
    if (matchesPhaseShape(script, outputs.phaseShapes)) {
        // Where a companion PSBT already exists (the envelope pair comes back
        // from one createTx call), the leg must be exactly what that companion
        // spends. Value parked in a shaped script the reveal never touches fails
        // here, before the commit is signed.
        if (outputs.phaseSpends && !takeMatch(outputs.phaseSpends, script, value))
            return deny('PHASE_FUNDING_UNSPENT',
                { index: i, value: String(value), script: toHex(script),
                  detail: 'the companion transaction for this phase does not spend this funding leg' });
        outputs.phaseFunding.push({ script, value });
        outputs.phaseFundingTotal += value;
        return;
    }
    // Anything else is value leaving for a destination nobody asked for.
    return deny('UNRECONCILED_OUTPUT', { index: i, value: String(value), script: toHex(script) });
}

// Scan outputs in transaction order so accounting and refusal order remain stable.
function reconcileOutputs(psbt, intent, inputs, deny) {
    const outputs = {
        totalOut: 0n,
        phaseShapes: Array.isArray(intent.phaseShapes) ? intent.phaseShapes : [],
        // Companion pin: the prevouts of the PSBT that consumes this phase's legs, if one
        // exists yet. `null` (absent) and `[]` (a companion with no readable prevouts) are
        // different answers, and the second one must authorize nothing.
        phaseSpends: Array.isArray(intent.phaseSpends)
            ? intent.phaseSpends.map((p) => ({ script: p.script, value: p.value }))
            : null,
        phaseFunding: [],
        phaseFundingTotal: 0n,
    };
    for (let i = 0; i < psbt.txOutputs.length; i++) {
        reconcileOutput(psbt.txOutputs[i], i, inputs, outputs, deny);
    }
    return outputs;
}

// Enforce the funding ceiling after all shaped legs have been totaled.
function checkPhaseFundingCap(intent, outputs, deny) {
    // Phase 1 of a chunked action is reconciled before its reveal exists (the reveal
    // is built from the signed phase 1), so no companion PSBT pins its legs here; the
    // submit path checks the reveal spends them back before broadcasting phase 1. This
    // opt-in ceiling bounds them for a caller that signs phase 1 on its own. It is
    // separate from maxFeeSats because a parked output is not fee: the legs prefund
    // the next phase and are dust-scale, so a cap here is a small number.
    const maxPhaseFunding = exactU64(intent.maxPhaseFundingSats);
    // A cap that will not parse is a cap that cannot be enforced, and skipping the
    // comparison would silently remove the bound the caller believes it set - worse
    // than passing no cap at all, because the caller thinks it is protected. Fail
    // closed here, like every sibling exactU64 caller (co_signer.js, recovery.js).
    if (intent.maxPhaseFundingSats != null && maxPhaseFunding === null)
        return deny('MALFORMED_PHASE_FUNDING_CAP',
            { maxPhaseFundingSats: String(intent.maxPhaseFundingSats),
              detail: 'maxPhaseFundingSats must be a non-negative integer (number, bigint, or digit string); the cap cannot be enforced as given' });
    if (intent.maxPhaseFundingSats != null && outputs.phaseFundingTotal > maxPhaseFunding)
        return deny('PHASE_FUNDING_OVER_CAP',
            { total: String(outputs.phaseFundingTotal), legs: outputs.phaseFunding.length, maxPhaseFundingSats: String(maxPhaseFunding) });
}

// A fee gate that cannot read every input value must fail closed.
function reconcileFee(intent, inputs, outputs, deny) {
    // Parse the caller's cap before any fee-dependent branch. An unreadable fee
    // must not turn a malformed or unenforceable cap into an uncapped approval.
    const maxFee = exactU64(intent.maxFeeSats);
    if (intent.maxFeeSats != null && maxFee === null)
        return deny('MALFORMED_FEE_CAP',
            { maxFeeSats: String(intent.maxFeeSats),
              detail: 'maxFeeSats must be a non-negative integer (number, bigint, or digit string); the cap cannot be enforced as given' });
    if (!inputs.feeComputable)
        return deny('UNCOMPUTABLE_FEE',
            { totalOut: String(outputs.totalOut),
              detail: 'an input value could not be read, so the fee guards and any maxFeeSats cap cannot be enforced' });
    // (e) Fee. The action string never constrains the miner fee, so an encoder can
    //     drain the balance by omitting or undersizing change and leaving the
    //     remainder to miners. Two always-on guards that cannot false-positive: a
    //     value-negative (unrelayable) transaction, and the canonical full burn
    //     where nothing comes back at all. A tighter bound needs the caller's cap,
    //     because an undersized change output is indistinguishable from a
    //     legitimately high fee without chain knowledge.
    if (outputs.totalOut > inputs.totalIn)
        return deny('NEGATIVE_FEE', { totalIn: String(inputs.totalIn), totalOut: String(outputs.totalOut) });
    if (inputs.totalIn > 0n && outputs.totalOut === 0n)
        return deny('FULL_BURN_FEE', { totalIn: String(inputs.totalIn), detail: 'every satoshi would go to miners' });
    const fee = inputs.totalIn - outputs.totalOut;
    // maxFee was parsed exactly above. Routing it through Number would round a
    // value above 2^53 and could weaken or falsely trigger the comparison.
    if (intent.maxFeeSats != null && fee > maxFee)
        return deny('FEE_OVER_CAP', { fee: String(fee), maxFeeSats: String(maxFee) });

    return { fee, totalIn: inputs.totalIn, totalOut: outputs.totalOut, phaseFunding: outputs.phaseFunding };
}

/*
 * @param {string} psbtHex          the encoder's answer, unsigned
 * @param {object} intent
 *   network        {object}   bitcoinjs network, for parsing submitted addresses
 *   customOutputs  {Array}    [{ address, value }] exactly as submitted, or null
 *   changeAddresses {Array}   change destinations the caller itself submitted. Same
 *                             standing as change back to a single-key input script,
 *                             and it has to be stated: a submitted P2SH change
 *                             address is shape-identical to a chunk leg, so without
 *                             this it would be mistaken for one
 *   callerIdentities {Array}  the caller's own `pubkey` identity (address or raw
 *                             pubkey hex), whose default-type scripts a reveal with
 *                             no wallet input of its own returns change to
 *   maxFeeSats     {number}   absolute fee ceiling for this PSBT, or null. Callers
 *                             reconciling several PSBTs apply it to each, not their sum
 *   phaseShapes    {string[]} script shapes this phase's encoder-derived funding
 *                             legs may take ('p2sh' / 'p2wsh' / 'p2tr'), empty or
 *                             absent for a plain single-phase action
 *   phaseSpends    {Array}    prevouts of the companion PSBT that consumes this
 *                             phase's funding legs (psbtPrevouts of the envelope
 *                             reveal). When set, a shaped output is authorized only
 *                             if that companion provably spends it
 *   requiredSpends {Array}    funding legs an EARLIER phase paid out that this PSBT
 *                             must consume as inputs, so value the SDK authorized by
 *                             shape is proven to come back rather than stay parked
 *   trustedPrevTxs {Array}    raw transactions the SDK built and signed, which
 *                             bind witness-only phase inputs to their real outputs
 *   maxPhaseFundingSats       absolute ceiling on the TOTAL value across this PSBT's
 *                  {number}   shaped funding legs, or null. maxFeeSats does not
 *                             bound them, so this is the caller's only value cap on
 *                             a phase-1 leg no companion PSBT can pin yet
 *   label          {string}   which PSBT this is, for the error message
 *
 * Returns { fee, totalIn, totalOut, phaseFunding }, where phaseFunding is the list of
 * shaped legs this PSBT paid, ready to hand to the next phase as requiredSpends.
 */
function reconcileEncoded(psbtHex, intent) {
    intent = intent || {};
    const label = intent.label || 'transaction';
    const deny = createDeny(psbtHex, label);

    let psbt;
    try { psbt = bitcoin.Psbt.fromHex(psbtHex); }
    catch (e) { return deny('UNRECONCILABLE_PSBT', 'the encoder response is not a decodable PSBT: ' + (e && e.message)); }

    const inputs = readInputs(psbt, deny, intent);
    checkRequiredSpends(intent, inputs.spent, deny);
    inputs.authorized = readAuthorizedOutputs(intent);
    inputs.changeScripts = readChangeScripts(intent);
    const outputs = reconcileOutputs(psbt, intent, inputs, deny);
    checkPhaseFundingCap(intent, outputs, deny);
    return reconcileFee(intent, inputs, outputs, deny);
}

// The protocol-fee output a hub feeQuote { address, amount } asks the encoder to add.
// The caller submitted the quote itself, so its output is part of the caller's own
// intent, capped at the quoted amount like any customOutput. Returns null for an
// absent or malformed quote, which then authorizes nothing (fail-closed).
function feeQuoteAuthorizedOutput(feeQuote) {
    if (!feeQuote || typeof feeQuote !== 'object' || feeQuote.address == null) return null;
    const value = exactU64(feeQuote.amount);
    if (value === null) return null;
    return { address: feeQuote.address, value };
}

module.exports = { reconcileEncoded, reconcileFee, psbtPrevouts, feeQuoteAuthorizedOutput };
