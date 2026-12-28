'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');
const { SDKPreflightError } = require('../../../../src/utils/errors.js');
const {
    REFUSAL,
    methodMayRequestAttestation,
} = require('../../../../src/preflight/checks/execute_attestation.js');
const { simulateContractCall } = require('../../../../src/clients/explorer/activity_reads.js');

const EXECUTE = 'EXECUTE|0|9|ask|weather';
const BATCH = 'BATCH|0|' + EXECUTE + ';MESSAGE|0|still runs';

const ATTESTATION_PREVIEW = {
    success: true,
    simulation: {
        emittedActions: [{
            action: 'ATTEST',
            params: { providerId: 'http_get', requestPayload: 'weather' },
        }],
    },
};

const PLAIN_PREVIEW = {
    success: true,
    simulation: { emittedActions: [{ action: 'MESSAGE', params: { message: 'hello' } }] },
};

const ATTESTATION_SOURCE = `
    function askProvider(xchain) {
        return xchain.attestation.request('http_get', 'weather', 'done', []);
    }
    module.exports = {
        ask: function(xchain) { return askProvider(xchain); },
        plain: function() { return 'ok'; }
    };
`;

function sdkFor(network, preview, extra = {}) {
    return mockSdk({
        network,
        preflight: extra.preflight || 'report',
        explorerSpec: {
            simulateContractCall: extra.simulateContractCall || (() => preview),
            getContract: extra.getContract || (() => ({ code: ATTESTATION_SOURCE })),
            getPreflight: () => ({ supported: false, denied: true, valid: null }),
        },
    });
}

function finding(report) {
    return report.findings.find((entry) => entry.code === 'ATTESTATION_BITCOIN_ONLY');
}

describe('EXECUTE pre-flight: attestations are answered only for Bitcoin contracts', function () {
    for (const network of [
        'dogecoin-mainnet',
        'dogecoin-testnet',
        'litecoin-mainnet',
        'litecoin-testnet',
    ]) {
        it('refuses a simulated attestation request on ' + network, async function () {
            const report = await sdkFor(network, ATTESTATION_PREVIEW).preflight(EXECUTE, {
                source: 'caller',
                preflight: 'report',
            });
            const safety = finding(report);
            expect(report.verdict).to.equal('fail');
            expect(safety).to.include({ severity: 'error', source: 'dryrun', message: REFUSAL });
            expect(safety.data).to.include({ coin: network.startsWith('dogecoin') ? 'DOGE' : 'LTC' });
            expect(safety.data.attestationRequests).to.equal(1);
        });
    }

    it('refuses the EXECUTE inside a BATCH and identifies its command position', async function () {
        const report = await sdkFor('dogecoin-mainnet', ATTESTATION_PREVIEW).preflight(BATCH, {
            source: 'caller',
            preflight: 'report',
        });
        const safety = finding(report);
        expect(report.verdict).to.equal('fail');
        expect(safety.data.commandIndex).to.equal(0);
        expect(safety.message).to.equal(REFUSAL);
    });

    it('warns when a standalone batch preview cannot reproduce earlier commands', async function () {
        const report = await sdkFor('litecoin-mainnet', PLAIN_PREVIEW).preflight(BATCH, {
            source: 'caller',
            preflight: 'report',
        });
        const safety = finding(report);
        expect(safety.severity).to.equal('warning');
        expect(safety.data).to.include({ commandIndex: 0, evidence: 'contract-source' });
        expect(safety.message).to.include('cannot apply earlier commands in this batch');
    });
});

describe('EXECUTE pre-flight: attestations are answered only for Bitcoin contracts', function () {
    it('throws SDKPreflightError in enforce mode before a caller can continue building', async function () {
        const sdk = sdkFor('litecoin-mainnet', ATTESTATION_PREVIEW, { preflight: 'enforce' });
        let error = null;
        try {
            await sdk.preflight(EXECUTE, { source: 'caller' });
        } catch (caught) {
            error = caught;
        }
        expect(error).to.be.instanceOf(SDKPreflightError);
        expect(error.code).to.equal('PREFLIGHT_FAIL');
        expect(error.report.verdict).to.equal('fail');
        expect(finding(error.report).message).to.equal(REFUSAL);
    });

    for (const network of ['bitcoin-mainnet', 'bitcoin-testnet']) {
        it('leaves Bitcoin calls unchanged on ' + network, async function () {
            let simulations = 0;
            const sdk = sdkFor(network, ATTESTATION_PREVIEW, {
                simulateContractCall: () => { simulations += 1; return ATTESTATION_PREVIEW; },
            });
            const report = await sdk.preflight(EXECUTE, { source: 'caller', preflight: 'report' });
            expect(report.verdict).to.not.equal('fail');
            expect(finding(report)).to.equal(undefined);
            // Mainnet dry-runs the call to look for providers nobody answers yet.
            expect(simulations).to.equal(network === 'bitcoin-mainnet' ? 1 : 0);
        });
    }
});

describe('EXECUTE pre-flight: attestations are answered only for Bitcoin contracts', function () {
    for (const network of ['bitcoin-mainnet', 'dogecoin-mainnet', 'litecoin-mainnet']) {
        it('passes a call with no attestation on ' + network, async function () {
            const report = await sdkFor(network, PLAIN_PREVIEW).preflight(EXECUTE, {
                source: 'caller',
                preflight: 'report',
            });
            expect(report.verdict).to.not.equal('fail');
            expect(finding(report)).to.equal(undefined);
        });
    }

    for (const network of ['dogecoin-regtest', 'litecoin-regtest']) {
        it('keeps the regtest venue open on ' + network, async function () {
            let simulations = 0;
            const report = await sdkFor(network, ATTESTATION_PREVIEW, {
                simulateContractCall: () => { simulations += 1; return ATTESTATION_PREVIEW; },
            }).preflight(EXECUTE, { source: 'caller', preflight: 'report' });
            expect(report.verdict).to.not.equal('fail');
            expect(finding(report)).to.equal(undefined);
            expect(simulations).to.equal(0);
        });
    }

    it('warns from the selected method source when contract simulation is unavailable', async function () {
        const sdk = sdkFor('dogecoin-mainnet', null, {
            simulateContractCall: () => { throw new Error('simulation disabled'); },
        });
        const report = await sdk.preflight(EXECUTE, { source: 'caller', preflight: 'report' });
        const safety = finding(report);
        expect(report.verdict).to.equal('warn');
        expect(safety.severity).to.equal('warning');
        expect(safety.data.evidence).to.equal('contract-source');
        expect(safety.message).to.include('public EXECUTE dry run declines VM actions');
        expect(safety.message).to.include('may use gas and get no answer');
    });

    it('does not warn when another exported method asks but this one does not', function () {
        expect(methodMayRequestAttestation(ATTESTATION_SOURCE, 'plain')).to.equal(false);
        expect(methodMayRequestAttestation(ATTESTATION_SOURCE, 'ask')).to.equal(true);
    });
});

describe('ExplorerClient attestation pre-flight transport', function () {
    it('posts method params and caller to the read-only contract call route', async function () {
        let request;
        const response = await simulateContractCall.call({
            post(path, body, opts) {
                request = { path, body, opts };
                return { success: true, simulation: { emittedActions: [] } };
            },
        }, 9, { method: 'ask', params: ['weather'], caller: 'caller' }, { noRetry: true });
        expect(request).to.deep.equal({
            path: '/contract/9/call',
            body: { method: 'ask', params: ['weather'], caller: 'caller' },
            opts: { noRetry: true },
        });
        expect(response.success).to.equal(true);
    });
});
