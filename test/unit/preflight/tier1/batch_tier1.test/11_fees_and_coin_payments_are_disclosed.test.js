'use strict';

// Copyright © 2025-2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { runTier1 } = require('../../../../../src/preflight/tier1.js');
const { applyTier1, computeVerdict } = require('../../../../../src/preflight/index.js');
const { parse } = require('../../../../../src/decoder/parse.js');
const { FINDING_CODES: FC } = require('../../../../../src/preflight/constants.js');

const WIRE = 'BATCH|0|SEND|0|JDOG|1|addr;SEND|0|JDOG|2|addr2';
const PLAIN = 'The network dry-run accepted this batch and all 2 of its commands.';
const QUALIFIED = 'The network dry-run accepted this batch and all 2 commands, assuming the transaction'
    + ' carries the fee and payment outputs disclosed below.';
const VALID = [{ position: 0, action: 'SEND', status: 'valid', refused: null },
    { position: 1, action: 'COINPAY', status: 'valid', refused: null }];

async function findingsFor(answer) {
    const sdk = { explorer: { getPreflight: async () => ({ supported: true, valid: true, status: 'valid',
        subCommands: VALID, ...answer }) } };
    const parsed = parse(WIRE, { validate: false });
    return applyTier1([], await runTier1({ sdk, parsed, source: 's', timeoutMs: 1000 }), parsed);
}

const byCode = (findings, code) => findings.filter((f) => f.code === code);
const headline = (findings) => byCode(findings, FC.DRYRUN_VALID)[0].message;

describe('BATCH pre-flight (Tier 1 fee and payment disclosures)', function () {

    it('names the summed native fee and qualifies the headline', async function () {
        const findings = await findingsFor({ nativeFeeOwed: '12.50000000' });
        expect(headline(findings)).to.equal(QUALIFIED);
        const [owed] = byCode(findings, 'DRYRUN_NATIVE_FEE_OWED');
        expect(owed).to.include({ severity: 'info', source: 'dryrun' });
        expect(owed.message).to.equal("The batch's commands together owe 12.50000000 in native-coin fees;"
            + ' the fee output must cover the total.');
        expect(owed.data).to.deep.equal({ nativeFeeOwed: '12.50000000' });
        expect(computeVerdict(findings)).to.equal('pass');
    });

    it('names each COINPAY payee and amount', async function () {
        const findings = await findingsFor({ coinPaymentsOwed: { payeeA: '3.00000000', payeeB: '0.50000000' } });
        expect(headline(findings)).to.equal(QUALIFIED);
        const [owed] = byCode(findings, 'DRYRUN_COIN_PAYMENTS_OWED');
        expect(owed.severity).to.equal('info');
        expect(owed.message).to.equal('COINPAY commands were judged as if paid in full;'
            + ' the transaction must carry 3.00000000 to payeeA, 0.50000000 to payeeB.');
        expect(owed.data).to.deep.equal({ coinPaymentsOwed: { payeeA: '3.00000000', payeeB: '0.50000000' } });
    });

    it('keeps the plain headline when nothing is owed or the amounts are unreadable', async function () {
        for (const answer of [{}, { nativeFeeOwed: '0' }, { nativeFeeOwed: '0.00000000' }, { nativeFeeOwed: '-1' },
            { nativeFeeOwed: 'lots' }, { nativeFeeOwed: {} }, { coinPaymentsOwed: {} }, { coinPaymentsOwed: ['1'] },
            { coinPaymentsOwed: { payeeA: '0', payeeB: 'x', payeeC: null } }]) {
            const findings = await findingsFor(answer);
            expect(headline(findings), JSON.stringify(answer)).to.equal(PLAIN);
            expect(findings, JSON.stringify(answer)).to.have.length(1);
        }
    });

    it('still discloses what is owed when a command is refused', async function () {
        const findings = await findingsFor({ nativeFeeOwed: '1.00000000',
            subCommands: [VALID[0], { position: 1, action: 'SEND', status: 'invalid: TICK (unknown)', refused: null }] });
        expect(headline(findings)).to.contain('NOT every command');
        expect(byCode(findings, 'DRYRUN_NATIVE_FEE_OWED')).to.have.length(1);
    });
});
