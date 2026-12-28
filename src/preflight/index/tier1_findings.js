/* Copyright © 2025–2026 Dankest, LLC. Based on XChain Platform by Dankest, LLC.
 * SPDX-License-Identifier: AGPL-3.0-or-later */

'use strict';

const { FINDING_CODES } = require('../constants.js');

const TIME_INVARIANT_INDEXER_VERDICTS = Object.freeze([
    'invalid: TICK (null)',       /* xchain-indexer/src/actions/issue/tick_rules.js:66 */
    'invalid: TICK (period)',     /* xchain-indexer/src/actions/issue/tick_rules.js:71 */
    'invalid: TICK (character)',  /* xchain-indexer/src/actions/issue/tick_rules.js:106 */
    'invalid: TICK (id)',         /* xchain-indexer/src/actions/issue/tick_rules.js:124 */
    'invalid: TICK (caret dot)',  /* xchain-indexer/src/actions/issue/tick_rules.js:137 */
    'invalid: TICK (length)',     /* tick_rules.js:144; issuance_limits.js:87 */
    'invalid: TICK (pipe)',       /* xchain-indexer/src/actions/issue/tick_rules.js:148 */
    'invalid: TICK (semicolon)',  /* xchain-indexer/src/actions/issue/tick_rules.js:152 */
    'invalid: TICK (reserved)',   /* tick_rules.js:188; issuance_limits.js:87 */
    'invalid: TICK (BTC-only)',   /* xchain-indexer/src/actions/issue/tick_rules.js:225 */
]);

function destinationsAreWrittenOut(parsed) {
    const destination = parsed && parsed.params && parsed.params.DESTINATION;
    const destinations = Array.isArray(destination) ? destination : [destination];
    return destinations.length > 0 && destinations.every((value) =>
        typeof value === 'string' && value.length > 0 && value.charAt(0) !== '^');
}

function isTimeInvariantIndexerVerdict(status, parsed) {
    return TIME_INVARIANT_INDEXER_VERDICTS.includes(status) ||
        (status === 'invalid: DESTINATION (format)' && destinationsAreWrittenOut(parsed));
}

/* Only `valid` accepts; other nonempty statuses reject; null or empty is unjudged.
 * Public probes cannot safely accept caller-shaped settlement outputs, so COINPAY may be unjudged.
 * Never fold unjudged into valid or invalid because either corrupts per-command precedence. */
function classifySubCommands(subs) {
    const valid = new Set();
    const invalid = [];
    const unjudged = [];
    for (const s of subs) {
        if (s.status === 'valid') valid.add(s.position);
        else if (typeof s.status === 'string' && s.status !== '') invalid.push(s);
        else unjudged.push(s);
    }
    return { valid, invalid, unjudged, allValid: invalid.length === 0 && unjudged.length === 0 };
}

// Invalid sub-commands are network errors; only time-invariant refusals hard-block.
// Unjudged ones are disclosures, so network silence cannot make a batch pass or fail.
function pushSubCommandFindings(findings, subs, parsed) {
    const cls = classifySubCommands(subs);
    for (const s of cls.invalid) {
        const command = parsed && Array.isArray(parsed.commands) ? parsed.commands[s.position] : null;
        const permanent = isTimeInvariantIndexerVerdict(s.status, command);
        findings.push({ code: FINDING_CODES.DRYRUN_SUBCOMMAND_INVALID, severity: 'error',
            source: 'dryrun', overridable: !permanent,
            message: `The network reports batch command ${s.position + 1}`
                + (s.action ? ` (${s.action})` : '') + ` will fail: ${s.status}.`
                + ' A batch is not atomic, so the other commands still apply.',
            data: { commandIndex: s.position, action: s.action, status: s.status,
                ...(permanent ? { permanent: true } : {}) } });
    }
    for (const s of cls.unjudged)
        findings.push({ code: FINDING_CODES.DRYRUN_SUBCOMMAND_UNJUDGED, severity: 'info',
            source: 'dryrun',
            message: `The network did not judge batch command ${s.position + 1}`
                + (s.action ? ` (${s.action})` : '') + ' ('
                + (s.refused || 'the read-only pre-flight cannot evaluate this command')
                + '); relying on client checks for it.',
            data: { commandIndex: s.position, action: s.action, refused: s.refused } });
    return cls;
}

// A shortfall tagged staleMirror was computed from an explorer read the mirror served
// behind the chain tip, so the funding it misses may postdate that tip. With no network
// verdict to certify it, it stays visible as a warning rather than a certified error.
function capStaleMirrorShortfalls(findings) {
    for (const f of findings) {
        if (f.severity === 'error' && f.source === 'client' && f.data && f.data.staleMirror === true) {
            f.severity = 'warning';
            delete f.overridable;   // warnings carry no override flag (§4.2)
        }
    }
}

/* Tier 1 valid demotes conflicting Tier 2 errors; invalid adds an authoritative error.
 * No verdict leaves Tier 2 standing and is disclosed so silence never appears as approval.
 * Valid only demotes `localDeltas` to warning because dry-run cannot see reserved funds. */
function applyTier1(findings, tier1, parsed) {
    if (!tier1 || tier1.kind !== 'verdict') capStaleMirrorShortfalls(findings);
    if (!tier1) return findings;
    if (tier1.kind === 'verdict' && tier1.valid === true) {
        applyValidVerdict(findings, tier1, parsed);
    } else if (tier1.kind === 'verdict' && tier1.valid === false) {
        applyInvalidVerdict(findings, tier1, parsed);
    } else if (tier1.kind === 'unavailable') {
        findings.push({ code: FINDING_CODES.DRYRUN_UNAVAILABLE, severity: 'info', source: 'dryrun',
            message: 'The network dry-run was unavailable (' + tier1.reason + '); relying on client checks.', data: {} });
    } else if (tier1.kind === 'no-verdict') {
        pushNoVerdictFinding(findings, tier1);
    }
    return findings;
}

// Whether the dry run accepted commands on the strength of outputs it never saw.
function owesOutputs(tier1) {
    return !!(tier1.nativeFeeOwed || tier1.coinPaymentsOwed || tier1.oracleFeesOwed);
}

// Name the native fee and COINPAY outputs the dry run assumed. Info only: they
// state what the transaction must carry and never move the verdict.
function pushOwedOutputFindings(findings, tier1) {
    if (tier1.nativeFeeOwed)
        findings.push({ code: FINDING_CODES.DRYRUN_NATIVE_FEE_OWED, severity: 'info',
            source: 'dryrun',
            message: `The batch's commands together owe ${tier1.nativeFeeOwed} in native-coin fees;`
                + ' the fee output must cover the total.',
            data: { nativeFeeOwed: tier1.nativeFeeOwed } });
    if (tier1.coinPaymentsOwed)
        findings.push({ code: FINDING_CODES.DRYRUN_COIN_PAYMENTS_OWED, severity: 'info',
            source: 'dryrun',
            message: 'COINPAY commands were judged as if paid in full; the transaction must carry '
                + Object.entries(tier1.coinPaymentsOwed).map(([a, v]) => `${v} to ${a}`).join(', ') + '.',
            data: { coinPaymentsOwed: tier1.coinPaymentsOwed } });
}

// The valid-verdict branch of applyTier1: disclose the approval, then demote
// the Tier-2 client errors it outranks.
function applyValidVerdict(findings, tier1, parsed) {
    // A batch answers at two levels and the outer one is not a verdict on the
    // inner ones (indexer actions/batch/index.js restores the BATCH's own status
    // after the dispatch loop). Report both, and say which is which.
    const cls = tier1.subCommands ? pushSubCommandFindings(findings, tier1.subCommands, parsed) : null;
    findings.push({ code: FINDING_CODES.DRYRUN_VALID, severity: 'info', source: 'dryrun',
        message: cls
            ? (cls.allValid
                ? (owesOutputs(tier1)
                    ? `The network dry-run accepted this batch and all ${tier1.subCommands.length} commands,`
                      + ' assuming the transaction carries the fee and payment outputs disclosed below.'
                    : `The network dry-run accepted this batch and all ${tier1.subCommands.length} of its commands.`)
                : 'The network dry-run accepted this batch transaction, but NOT every command in it'
                  + ` (${cls.valid.size} of ${tier1.subCommands.length} accepted); see the per-command findings.`)
            : 'The network dry-run accepted this action.',
        data: cls ? { subCommandCount: tier1.subCommands.length, accepted: cls.valid.size } : {} });
    if (tier1.oracleFeesOwed)
        findings.push({ code: FINDING_CODES.DRYRUN_ORACLE_FEES_OWED, severity: 'info',
            source: 'dryrun',
            message: 'This batch owes oracle usage fees the pre-flight discloses rather than checks: '
                + Object.entries(tier1.oracleFeesOwed).map(([a, v]) => `${v} to ${a}`).join(', ')
                + '. Size those outputs yourself; the dry-run has no outputs to check them against.',
            data: { oracleFeesOwed: tier1.oracleFeesOwed } });
    pushOwedOutputFindings(findings, tier1);
    for (const f of findings) {
        if (f.severity === 'error' && f.source === 'client') {
            // Older indexers may lack halt-class rules, so a valid dry-run cannot vouch for
            // them and Tier 1 never demotes them.
            if (f.data && f.data.haltClass) continue;
            // Tier 1 only outranks the scope it judged: an indexed finding requires that
            // command's acceptance, while a batch-level finding requires every command.
            if (cls) {
                const ci = f.data ? f.data.commandIndex : undefined;
                const outranked = Number.isInteger(ci) ? cls.valid.has(ci) : cls.allValid;
                if (!outranked) continue;
            }
            const localOnly = !!(f.data && f.data.localDeltaApplied);
            f.severity = localOnly ? 'warning' : 'info';
            f._downgradedBy = localOnly ? 'dryrun-valid-local-delta' : 'dryrun-valid';
            if (localOnly) delete f.overridable;   // warnings carry no override flag (§4.2)
        }
    }
}

// The invalid-verdict branch of applyTier1.
function applyInvalidVerdict(findings, tier1, parsed) {
    // Invalid batch headers normally run no commands, but preserve any reported
    // sub-command findings before the outer error.
    if (tier1.subCommands) pushSubCommandFindings(findings, tier1.subCommands, parsed);
    const permanent = isTimeInvariantIndexerVerdict(tier1.status, parsed);
    findings.push({ code: FINDING_CODES.DRYRUN_INVALID, severity: 'error', source: 'dryrun',
        overridable: !permanent,
        message: 'The network reports this will fail: ' + (tier1.status || tier1.error || 'rejected'),
        data: { status: tier1.status, error: tier1.error,
            ...(permanent ? { permanent: true } : {}) } });
}

// The no-verdict branch of applyTier1, which also carries local-only mode.
function pushNoVerdictFinding(findings, tier1) {
    // Disclose refusals with the existing unavailable code so they cannot look like approval.
    // Local-only is an opt-out, not a refusal, and therefore requires distinct wording.
    const declined = tier1.reason !== 'local-only mode';
    findings.push({ code: FINDING_CODES.DRYRUN_UNAVAILABLE, severity: 'info', source: 'dryrun',
        message: (declined
            ? 'The network declined to judge this action ('
            : 'The network was not consulted (')
            + tier1.reason + '); relying on client checks.',
        // Preserve the denied sub-action as data so clients can identify the command.
        data: tier1.deniedSubAction ? { deniedSubAction: tier1.deniedSubAction } : {} });
}

module.exports = {
    TIME_INVARIANT_INDEXER_VERDICTS,
    classifySubCommands,
    pushSubCommandFindings,
    applyTier1,
};
