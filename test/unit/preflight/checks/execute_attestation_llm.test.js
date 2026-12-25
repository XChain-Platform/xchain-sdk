'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');

const EXECUTE = 'EXECUTE|0|9|ask|weather';

function preview(providerId) {
    return {
        success: true,
        simulation: { emittedActions: [{ action: 'ATTEST', params: { providerId, requestPayload: 'q' } }] },
    };
}

async function run(network, providerId, mode = 'report') {
    const calls = [];
    const sdk = mockSdk({
        network,
        preflight: mode,
        explorerSpec: {
            simulateContractCall: (...args) => { calls.push(args); return preview(providerId); },
            getPreflight: () => ({ supported: false, denied: true, valid: null }),
        },
    });
    const report = await sdk.preflight(EXECUTE, { source: 'caller' });
    const warnings = report.findings.filter((entry) => entry.code === 'ATTESTATION_UNANSWERED');
    return { report, warnings, calls };
}

describe('EXECUTE pre-flight: attestation providers nobody answers yet', function () {
    it('warns about an llm request on Bitcoin mainnet without refusing the call', async function () {
        const { report, warnings, calls } = await run('bitcoin-mainnet', 'llm', 'enforce');

        expect(report.verdict).to.equal('warn');
        expect(warnings).to.have.length(1);
        expect(warnings[0].severity).to.equal('warning');
        expect(warnings[0].message).to.include('do not answer llm requests on mainnet yet');
        expect(warnings[0].message).to.include('request fee is returned, the gas is not');
        expect(calls).to.have.length(1);
    });

    it('says nothing about an http_get request on Bitcoin mainnet', async function () {
        const { warnings } = await run('bitcoin-mainnet', 'http_get');

        expect(warnings).to.deep.equal([]);
    });

    it('says nothing about an llm request on Bitcoin testnet and does not dry-run for it', async function () {
        const { warnings, calls } = await run('bitcoin-testnet', 'llm');

        expect(warnings).to.deep.equal([]);
        expect(calls).to.deep.equal([]);
    });
});
