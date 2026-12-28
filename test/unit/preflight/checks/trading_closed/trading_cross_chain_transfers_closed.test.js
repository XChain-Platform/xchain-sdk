'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../../helpers/mock.js');
const { ACTIVATION_MIRRORS } = require('../../../../../src/preflight/activation.js');
const Actions = require('../../../../../src/actions/index.js');
const Workflows = require('../../../../../src/actions/workflows.js');
const Utility = require('../../../../../src/utils/utility.js');
const config = require('../../../../../src/config.js');

const PLANES = Object.freeze([
    Object.freeze({ network: 'bitcoin-mainnet', coin: 'BTC', height: 982272 }),
    Object.freeze({ network: 'litecoin-mainnet', coin: 'LTC', height: 3238988 }),
    Object.freeze({ network: 'dogecoin-mainnet', coin: 'DOGE', height: 6520420 }),
    Object.freeze({ network: 'bitcoin-testnet', coin: 'BTC', height: 169121 }),
    Object.freeze({ network: 'litecoin-testnet', coin: 'LTC', height: 5206175 }),
    Object.freeze({ network: 'dogecoin-testnet', coin: 'DOGE', height: 68219171 }),
]);
const CLOSED = 'invalid: XBRIDGE (new cross-chain transfers closed)';
const MESSAGE = 'XBRIDGE v0 starts a new cross-chain transfer after this chain closed new '
    + 'cross-chain transfers; the indexer rejects this action as ' + CLOSED + '.';
const BTC_ADDRESS = '16Jswqk47s9PUcyCc88MMVwzgvHPvtEpf';
const DOGE_ADDRESS = 'D5EQRCnPMXmRvUoZwC7gu7fYspean3PQ9a';

function xbridge(version) {
    if (version === 0) return `XBRIDGE|0|DOGE|${DOGE_ADDRESS}|1|m`;
    if (version === 1) return `XBRIDGE|1|${BTC_ADDRESS}|1|m`;
    if (version === 3) return `XBRIDGE|3|FUFU|DOGE|${DOGE_ADDRESS}|1|m`;
    return `XBRIDGE|4|DOGE.FUFU|${DOGE_ADDRESS}|1|m`;
}

async function report(wire, plane, height, calls) {
    const answer = () => ({ feeExempt: true, ...(height === null ? {} : { blockIndex: height }) });
    const explorerSpec = {
        getFeeQuote: () => {
            if (calls) calls.push('getFeeQuote');
            return answer();
        },
    };
    if (wire.startsWith('BATCH|')) explorerSpec.getPreflight = () => answer();
    const sdk = mockSdk({
        network: plane.network,
        explorerSpec,
    });
    sdk.explorer.coin = plane.coin;
    return sdk.preflight(wire, { source: 'me', preflight: 'report', bypassCache: true });
}

const refusals = (result) => result.findings.filter((finding) =>
    finding.code === 'VALIDATOR_SEMANTICS' && finding.message.includes(CLOSED));

async function workflowWires() {
    const calls = [];
    const sdk = {
        options: { network: 'mainnet' },
        util: new Utility(),
        session: () => ({
            submit: async (actionData) => {
                calls.push(actionData);
                return { submitted: true };
            },
        }),
    };
    const flows = new Workflows(sdk);
    await flows.bridgeLock('wif', { destCoin: 'DOGE', destAddress: DOGE_ADDRESS, amount: '1' });
    await flows.bridgeBurn('wif', { btcAddress: BTC_ADDRESS, amount: '1' });
    await flows.bridgeTokenLock('wif', { tick: 'FUFU', destCoin: 'DOGE', destAddress: DOGE_ADDRESS, amount: '1' });
    await flows.bridgeTokenBurn('wif', { tick: 'DOGE.FUFU', originAddress: DOGE_ADDRESS, amount: '1' });
    const actions = new Actions({ config, util: new Utility(), options: { network: 'mainnet' } });
    return calls.map((actionData) => actions.createAction(actionData).actionString);
}

describe('pre-flight cross-chain transfer closure', function () {
    it('pins the public-network row and refuses only new lock formats at each boundary', async function () {
        expect(ACTIVATION_MIRRORS.CROSS_CHAIN_TRANSFERS_CLOSED.table).to.deep.equal({
            mainnet: 'UNARMED', 'BTC:mainnet': 982272, 'LTC:mainnet': 3238988,
            'DOGE:mainnet': 6520420, testnet: 'UNARMED',
            'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
            regtest: 'UNARMED',
        });
        for (const plane of PLANES) {
            for (const version of [0, 3]) {
                expect(refusals(await report(xbridge(version), plane, plane.height - 1)), `${plane.network} v${version} below`).to.deep.equal([]);
                const at = refusals(await report(xbridge(version), plane, plane.height));
                expect(at, `${plane.network} v${version} at`).to.have.length(1);
                expect(at[0]).to.include({ code: 'VALIDATOR_SEMANTICS', severity: 'error', overridable: false });
                expect(at[0].message, `${plane.network} v${version}`).to.include(CLOSED);
            }
            for (const version of [1, 4])
                expect(refusals(await report(xbridge(version), plane, plane.height)), `${plane.network} v${version} home`).to.deep.equal([]);
        }
        const exact = refusals(await report(xbridge(0), PLANES[0], PLANES[0].height));
        expect(exact[0].message).to.equal(MESSAGE);
    });

    it('applies the same finding to XBRIDGE lock members of a BATCH and keeps home members open', async function () {
        const wire = 'BATCH|0|' + [0, 1, 3, 4].map(xbridge).join(';');
        const found = refusals(await report(wire, PLANES[0], PLANES[0].height));
        expect(found).to.have.length(2);
        expect(found.map((finding) => finding.data.commandIndex)).to.deep.equal([0, 2]);
        expect(found.every((finding) => finding.overridable === false)).to.equal(true);
    });

    it('judges all four bridge workflow outputs with locks closed and both ways home open', async function () {
        const wires = await workflowWires();
        expect(wires.map((wire) => wire.split('|')[1])).to.deep.equal(['0', '1', '3', '4']);
        const results = [];
        for (const wire of wires) results.push(refusals(await report(wire, PLANES[0], PLANES[0].height)));
        expect(results.map((found) => found.length)).to.deep.equal([1, 0, 1, 0]);
    });

    it('uses the existing height request, discloses an unknown height, and leaves regtest open', async function () {
        const calls = [];
        const active = await report(xbridge(0), PLANES[0], PLANES[0].height, calls);
        expect(refusals(active)).to.have.length(1);
        expect(calls).to.deep.equal(['getFeeQuote']);

        const unknown = await report(xbridge(0), PLANES[0], null);
        expect(refusals(unknown)).to.deep.equal([]);
        expect(unknown.unverified.some((item) => item.check === 'VALIDATOR_SEMANTICS'
            && item.reason.includes('new cross-chain transfer closure needs the indexer target height'))).to.equal(true);

        const regtest = { network: 'bitcoin-regtest', coin: 'BTC' };
        expect(refusals(await report(xbridge(0), regtest, Number.MAX_SAFE_INTEGER))).to.deep.equal([]);
    });
});
