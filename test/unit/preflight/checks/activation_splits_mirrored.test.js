'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Activation splits worded into batch and dispenser disclosures come from the pinned
// mirrors, and the pins match the indexer's own rows.

const { expect } = require('chai');
const fs = require('fs');
const path = require('path');
const { ACTIVATION_MIRRORS, DISCLOSURE_MIRRORS, AMOUNT_MAX_INTEGER_DIGITS, AIRDROP_MAX_LEGS,
    MAX_TOUCHED_KEYS_PER_TX,
    describeActivation }
    = require('../../../../src/preflight/activation.js');
const { checkCommandCap } = require('../../../../src/preflight/checks/batch.js');
const { siblingCheckout, skipOrFail } = require('../../../helpers/sibling_checkout.js');
const { FINDING_CODES } = require('../../../../src/preflight/constants.js');
const { declareAmountRepresentability } = require('../../../../src/preflight/checks/dispenser/amount_rules.js');

// The checkout the run was pointed at wins, exactly as the other indexer readers resolve it.
const SIBLING_ROOT = process.env.XCHAIN_SIBLING_ROOT || path.join(__dirname, '..', '..', '..', '..', '..');
const INDEXER = path.resolve(process.env.XCHAIN_INDEXER_PATH || process.env.XCHAIN_INDEXER_DIR
    || path.join(SIBLING_ROOT, 'xchain-indexer'), 'src', 'protocol_changes');
let indexerDir = null;
const read = (f) => fs.readFileSync(path.join(indexerDir, f), 'utf8');

// Resolve one time-table row of changes_4.js to its six columns, an identifier column through its
// literal in flag_times_batch_fees.js; a column that cannot be resolved fails rather than matching.
function batchRowColumns(name) {
    const rows = read('changes_4.js').split('\n').filter((l) => l.trim().startsWith(`['${name}',`));
    expect(rows, `the ${name} row appears exactly once in changes_4.js`).to.have.length(1);
    const cols = rows[0].trim().replace(/^\[|\],?$/g, '').split(',').map((c) => c.trim()).slice(2);
    expect(cols, `${name} carries mainnet/testnet/regtest time and block columns`).to.have.length(6);
    const flags = read('flag_times_batch_fees.js');
    return cols.map((c) => {
        if (/^\d+$/.test(c)) return Number(c);
        const literal = new RegExp(`const ${c} = (\\d+);`).exec(flags);
        expect(literal, `${name} column ${c} resolves to a literal in flag_times_batch_fees.js`).to.not.equal(null);
        return Number(literal[1]);
    });
}

// Resolve one time-table row of `file`, which may span lines, to its six columns; an identifier
// column resolves through its literal in flag_times.js, where UNARMED stays 'UNARMED'.
function changeRowColumns(file, name) {
    const src = read(file);
    const parts = src.split(`['${name}',`);
    expect(parts, `the ${name} row appears exactly once in ${file}`).to.have.length(2);
    const cols = parts[1].split('],')[0].split(',').map((c) => c.trim()).filter(Boolean).slice(1);
    expect(cols, `${name} carries mainnet/testnet/regtest time and block columns`).to.have.length(6);
    const flags = read('flag_times.js');
    return cols.map((c) => {
        if (/^\d+$/.test(c)) return Number(c);
        if (c === 'UNARMED') return 'UNARMED';
        const literal = new RegExp(`const ${c} = (\\d+|UNARMED);`).exec(flags);
        expect(literal, `${name} column ${c} resolves to a literal in flag_times.js`).to.not.equal(null);
        return literal[1] === 'UNARMED' ? 'UNARMED' : Number(literal[1]);
    });
}

function registerIndexerConstantRowsTests() {
    it('amount representability table matches the addGate row', function () {
        const src = read('gates_1.js');
        const marker = "AMOUNT_REPRESENTABILITY_ACTIVATION', 'time', {";
        expect(src.split(marker), 'the addGate row appears exactly once in gates_1.js').to.have.length(2);
        const body = src.split(marker)[1].split('});')[0];
        const got = {};
        for (const m of body.matchAll(/'?([A-Za-z:]+)'?:\s*(\d+|UNARMED)\b/g))
            got[m[1]] = m[2] === 'UNARMED' || Number(m[2]) === 9999999999 ? 'UNARMED' : Number(m[2]);
        expect(got).to.deep.equal(ACTIVATION_MIRRORS.AMOUNT_REPRESENTABILITY.table);
    });

    it('the representability integer-digit cap matches its constant row', function () {
        const hit = /AMOUNT_MAX_INTEGER_DIGITS', 'constant', (\d+)\)/.exec(read('gates_1.js'));
        expect(hit, 'AMOUNT_MAX_INTEGER_DIGITS constant row in gates_1.js').to.not.equal(null);
        expect(Number(hit[1])).to.equal(AMOUNT_MAX_INTEGER_DIGITS);
    });

    it('the AIRDROP leg cap matches its constant row', function () {
        const src = read('gates_6.js');
        const marker = "AIRDROP_MAX_LEGS', 'constant'";
        expect(src.split(marker), 'AIRDROP_MAX_LEGS constant row appears exactly once in gates_6.js')
            .to.have.length(2);
        const hit = /AIRDROP_MAX_LEGS', 'constant', (\d+)\)/.exec(src);
        expect(hit, 'AIRDROP_MAX_LEGS constant row in gates_6.js').to.not.equal(null);
        expect(Number(hit[1])).to.equal(AIRDROP_MAX_LEGS);
    });

    it('the touched-key cap matches its retained constant row', function () {
        const hit = /MAX_TOUCHED_KEYS_PER_TX', 'constant', (\d+)\)/.exec(read('gates_7.js'));
        expect(hit, 'MAX_TOUCHED_KEYS_PER_TX constant row in gates_7.js').to.not.equal(null);
        expect(Number(hit[1])).to.equal(MAX_TOUCHED_KEYS_PER_TX);
    });

}

// Fail under XCHAIN_REQUIRE_SIBLINGS=1 and refuse a symlink into a live main checkout, like every sibling guard.
function indexerRowsSuite() {
    before(function () {
        const verdict = siblingCheckout(__dirname, INDEXER);
        if (!skipOrFail(this, verdict, 'the disclosure-mirror value guard against xchain-indexer protocol_changes')) return;
        indexerDir = verdict.path;
    });

    registerIndexerConstantRowsTests();

    it('the cumulative MINT_SUPPLY cap time row matches the pinned table, with no block gate', function () {
        const rows = read('changes_3.js').split('\n').filter((l) => l.trim().startsWith("['ISSUE_MINT_SUPPLY_CUMULATIVE_CAP',"));
        expect(rows, 'the row appears exactly once in changes_3.js').to.have.length(1);
        const cols = rows[0].trim().replace(/^\[|\],?$/g, '').split(',').map((c) => Number(c.trim())).slice(2);
        const [mainnet, testnet, regtest, ...blocks] = cols;
        expect({ mainnet, testnet, regtest }).to.deep.equal(DISCLOSURE_MIRRORS.ISSUE_MINT_SUPPLY_CUMULATIVE_CAP.table);
        expect(blocks).to.deep.equal([0, 0, 0]);
    });

    it('batch mainnet constants match the flag-time file', function () {
        const src = read('flag_times_batch_fees.js');
        const issuance = /BATCH_ISSUANCE_LIMITS_MAINNET_TIME = (\d+);/.exec(src);
        const weighting = /BATCH_COST_WEIGHTING_MAINNET_TIME = (\d+);/.exec(src);
        expect(issuance, 'BATCH_ISSUANCE_LIMITS_MAINNET_TIME literal in flag_times_batch_fees.js').to.not.equal(null);
        expect(weighting, 'BATCH_COST_WEIGHTING_MAINNET_TIME literal in flag_times_batch_fees.js').to.not.equal(null);
        expect(Number(issuance[1])).to.equal(DISCLOSURE_MIRRORS.BATCH_ISSUANCE_LIMITS.table.mainnet);
        expect(Number(weighting[1])).to.equal(DISCLOSURE_MIRRORS.BATCH_COST_WEIGHTING.table.mainnet);
    });

    it('batch time-table rows match the pinned tables on every network, with no block gate', function () {
        for (const name of ['BATCH_ISSUANCE_LIMITS', 'BATCH_COST_WEIGHTING']) {
            const [mainnet, testnet, regtest, ...blocks] = batchRowColumns(name);
            expect({ mainnet, testnet, regtest }, `${name} time columns`).to.deep.equal(DISCLOSURE_MIRRORS[name].table);
            expect(blocks, `${name} block columns (the mirror is time-only and cannot word a block gate)`)
                .to.deep.equal([0, 0, 0]);
        }
    });

    it('the ORDER GET_ADDRESS coin time row matches the pinned table, with no block gate', function () {
        const [mainnet, testnet, regtest, ...blocks] = changeRowColumns('changes_5.js', 'ORDER_GET_ADDRESS_COIN');
        expect({ mainnet, testnet, regtest }).to.deep.equal(DISCLOSURE_MIRRORS.ORDER_GET_ADDRESS_COIN.table);
        expect(blocks).to.deep.equal([0, 0, 0]);
    });
}

describe('pre-flight activation splits are mirrored, not hard-coded', function () {
    it('pins the cumulative-cap and batch time rows; representability is a drift-gated activation row', function () {
        expect(Object.keys(DISCLOSURE_MIRRORS)).to.have.members(
            ['ISSUE_MINT_SUPPLY_CUMULATIVE_CAP', 'BATCH_ISSUANCE_LIMITS', 'BATCH_COST_WEIGHTING', 'ORDER_GET_ADDRESS_COIN']);
        expect(ACTIVATION_MIRRORS).to.have.property('AMOUNT_REPRESENTABILITY');
    });

    it('the dispenser representability disclosure states that an unknown plane cannot be resolved', function () {
        const seen = [];
        declareAmountRepresentability({ addUnverified: (check, text) => seen.push({ check, text }) });
        expect(seen).to.have.length(1);
        expect(seen[0].check).to.equal('AMOUNT_REPRESENTABILITY');
        expect(seen[0].text).to.contain('the activation for this chain is unknown');
        expect(seen[0].text).to.not.contain('neither mainnet nor testnet is armed');
    });

    it('the batch weight finding is worded from the pinned issuance-limits table', function () {
        const findings = [];
        const ctx = {
            parsed: { params: { COMMAND: Array(11).fill('DROP|TICK|1').join(';') } },
            findings,
            markRun: () => {},
            addFinding: (code, level, text, data) => findings.push({ code, level, text, data }),
        };
        checkCommandCap(ctx, []);
        expect(findings).to.have.length(1);
        expect(findings[0].code).to.equal(FINDING_CODES.BATCH_LIMIT_EXCEEDED);
        expect(findings[0].data.weight).to.be.greaterThan(findings[0].data.limit);
        expect(findings[0].text).to.contain(describeActivation('BATCH_ISSUANCE_LIMITS'));
        expect(findings[0].text).to.not.contain('2026-08-16');
    });

    it('describes each pinned table by value', function () {
        expect(describeActivation('BATCH_ISSUANCE_LIMITS')).to.contain('armed at time 1786838400 on mainnet');
        expect(describeActivation('BATCH_COST_WEIGHTING')).to.contain('active from genesis on mainnet');
        expect(describeActivation('AMOUNT_REPRESENTABILITY')).to.contain('armed at time 1791061097 on BTC:testnet');
    });

    describe('against the indexer rows', indexerRowsSuite);
});
