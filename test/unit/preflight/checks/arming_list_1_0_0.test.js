'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('../helpers/mock.js');

const TESTNET_HEIGHTS = Object.freeze({ BTC: 165210, LTC: 5133800, DOGE: 68146200 });
const NETWORK_NAMES = Object.freeze({ BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin' });

function chainCode(coin, network) {
    if (network === 'testnet') return 'T' + coin;
    if (network === 'regtest') return 'R' + coin;
    return coin;
}

async function reportFor(wire, explorerSpec, { coin = 'BTC', network = 'mainnet', height = 0 } = {}) {
    const sdk = mockSdk({
        network: NETWORK_NAMES[coin] + '-' + network,
        explorerSpec: {
            getFeeQuote: () => ({ feeExempt: true, blockIndex: height }),
            ...explorerSpec,
        },
    });
    sdk.explorer.coin = chainCode(coin, network);
    return sdk.preflight(wire, { source: 'me', preflight: 'report', bypassCache: true });
}

function refusal(report, verdict) {
    return report.findings.find((finding) => finding.severity === 'error'
        && finding.data && finding.data.verdict === verdict);
}

async function expectActivationBoundary(wire, explorerSpec, verdict) {
    expect(refusal(await reportFor(wire, explorerSpec), verdict), 'mainnet').to.not.equal(undefined);
    expect(refusal(await reportFor(wire, explorerSpec, { network: 'regtest' }), verdict), 'regtest')
        .to.not.equal(undefined);

    for (const [coin, height] of Object.entries(TESTNET_HEIGHTS)) {
        const below = await reportFor(wire, explorerSpec, { coin, network: 'testnet', height: height - 1 });
        expect(refusal(below, verdict), coin + ' below').to.equal(undefined);
        const at = await reportFor(wire, explorerSpec, { coin, network: 'testnet', height });
        expect(refusal(at, verdict), coin + ' at').to.not.equal(undefined);
    }
}

async function refusesAirdropAboveLegCap() {
    const leg = 'JDOG|1|55|memo';
    const wire = 'AIRDROP|3|' + Array.from({ length: 11 }, () => leg).join('|');
    const explorer = {
        getToken: () => ({ tick: 'JDOG', decimals: 8 }),
        getAction: () => ({ action: 'LIST', action_index: '55', type: 2,
            status: 'valid', state: { current_list: ['address'] } }),
    };
    await expectActivationBoundary(wire, explorer, 'invalid: AIRDROP (too many legs)');
}

async function refusesTickListAboveBudget() {
    const members = Array.from({ length: 11 }, (_, i) => 'TOKEN' + i);
    const explorer = {
        getToken: () => ({ tick: 'JDOG', decimals: 8 }),
        getAction: () => ({ action: 'LIST', action_index: '55', type: 1,
            status: 'valid', state: { current_list: members } }),
    };
    await expectActivationBoundary('AIRDROP|0|JDOG|1|55', explorer,
        'invalid: LIST (too many ticks)');
}

async function refusesNonCanonicalDispenserVersion() {
    const explorer = {
        getAction: () => ({ action: 'DISPENSER', action_index: '42', source: 'me', get_address: 'me',
            status: 'valid', state: { status: 'open' } }),
    };
    await expectActivationBoundary('DISPENSER|01|42', explorer,
        'invalid: VERSION (non-canonical)');
}

async function refusesBridgeableTokenAboveRootedLimit() {
    const tick = 'A'.repeat(247);
    const explorer = {
        getToken: () => ({ tick, owner: 'me', bridge_chains: 'DOGE' }),
    };
    await expectActivationBoundary(`ISSUE|7|${tick}`, explorer,
        'invalid: TICK (too long to bridge)');
}

async function keepsExactLimitsClear() {
    const leg = 'JDOG|1|55|memo';
    const tenLegs = 'AIRDROP|3|' + Array.from({ length: 10 }, () => leg).join('|');
    const tenMembers = Array.from({ length: 10 }, (_, i) => 'TOKEN' + i);
    const airdrop = {
        getToken: () => ({ tick: 'JDOG', decimals: 8 }),
        getAction: () => ({ action: 'LIST', action_index: '55', type: 2,
            status: 'valid', state: { current_list: ['address'] } }),
    };
    expect(refusal(await reportFor(tenLegs, airdrop), 'invalid: AIRDROP (too many legs)')).to.equal(undefined);

    airdrop.getAction = () => ({ action: 'LIST', action_index: '55', type: 1,
        status: 'valid', state: { current_list: tenMembers } });
    expect(refusal(await reportFor('AIRDROP|0|JDOG|1|55', airdrop),
        'invalid: LIST (too many ticks)')).to.equal(undefined);

    const dispenser = {
        getAction: () => ({ action: 'DISPENSER', action_index: '42', source: 'me', get_address: 'me',
            status: 'valid', state: { status: 'open' } }),
    };
    expect(refusal(await reportFor('DISPENSER|1|42', dispenser),
        'invalid: VERSION (non-canonical)')).to.equal(undefined);

    const tick = 'A'.repeat(246);
    expect(refusal(await reportFor(`ISSUE|7|${tick}`, {
        getToken: () => ({ tick, owner: 'me', bridge_chains: 'DOGE' }),
    }), 'invalid: TICK (too long to bridge)')).to.equal(undefined);
}

describe('pre-flight 1.0.0 arming-list refusals', function () {
    it('refuses an AIRDROP above the ten-leg cap on each armed plane', refusesAirdropAboveLegCap);
    it('refuses a TICK LIST wider than the shared ten-lookup budget on each armed plane', refusesTickListAboveBudget);
    it('refuses a non-canonical DISPENSER VERSION on each armed plane', refusesNonCanonicalDispenserVersion);
    it('refuses an existing bridgeable token whose rooted copy is too long on each armed plane',
        refusesBridgeableTokenAboveRootedLimit);
    it('keeps every exact limit and canonical spelling clear on armed mainnet', keepsExactLimitsClear);
});
