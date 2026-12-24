'use strict';

const { expect } = require('chai');
const XChainSDK = require('../../../../src/XChainSDK/index.js');

const PASS = { supported: true, valid: true, status: 'valid', blockIndex: 42 };

describe('public pre-flight network fee mode', function () {
    for (const network of ['dogecoin-regtest', 'litecoin-regtest']) {
        it(`accepts a legacy native-fee verdict on a real ${network} SDK`, async function () {
            const sdk = new XChainSDK({ network, preflight: 'report' });
            sdk.explorer = { getFeeQuote: async () => PASS };

            const report = await sdk.preflight('SEND|0|MISSING|1|addr', {
                source: 's', preflight: 'report', bypassCache: true,
            });

            expect(report.findings.some((finding) => finding.code === 'DRYRUN_VALID')).to.equal(true);
            expect(report.findings.some((finding) => finding.code === 'DRYRUN_UNAVAILABLE')).to.equal(false);
        });
    }
});
