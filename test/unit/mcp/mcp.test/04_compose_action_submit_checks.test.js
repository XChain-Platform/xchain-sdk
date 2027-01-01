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
 * compose_action runs the steps submit_action runs before the encoder is
 * contacted: the launch and halt-class gates, then any native-fee output.
 *
 ********************************************************************/

'use strict';

const { expect } = require('chai');
const sinon = require('sinon');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { buildServer } = require('../../../../mcp/server.js');
const XChainSDK = require('../../../../src/XChainSDK/index.js');
const coins = require('../../../../src/coins');
const { MAINNET_LAUNCH_TIME } = require('../../../../src/protocol/mainnet_launch.js');

const COMPRESSED_PUBKEY = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798';

function composeStub(network, overrides) {
    const calls = [];
    return Object.assign({
        network, calls,
        createAction: async (...args) => { calls.push(['createAction', ...args]); return { actionString: 'SEND|0|TOK|5|dest' }; },
        encodeTx: async (params) => { calls.push(['encodeTx', params]); return { psbt: 'beef', encoding: 'OP_RETURN' }; },
    }, overrides || {});
}

async function connectWith(sdkFactory) {
    const server = buildServer({ sdkFactory });
    const client = new Client({ name: 'compose', version: '0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);
    return client;
}

const compose = (client, args) => client.callTool({
    name: 'compose_action',
    arguments: Object.assign({ coin: 'RLTC', action: 'send', params: { tick: 'TOK', amount: '5' }, pubkey: 'senderaddr' }, args || {}),
});

function registerNativeFeeTests() {
    it('sizes the native fee output for the sender and hands it to the encoder', async () => {
        const FEE = [{ address: 'feeaddr', value: 1234 }];
        const report = { verdict: 'warn', findings: [{ code: 'PROTOCOL_FEE_DISCLOSURE', message: 'The first fee output is 0.00001234 LTC.' }] };
        const made = [];
        const client = await connectWith((network) => {
            const s = composeStub(network, {
                nativeFeeOutputs: async (actionString, opts) => { s.calls.push(['nativeFeeOutputs', actionString, opts]); return FEE; },
                encodeTx: async params => { s.calls.push(['encodeTx', params]); return { psbt: 'beef', encoding: 'OP_RETURN', preflight: report }; },
            });
            made.push(s);
            return s;
        });
        const res = await compose(client);
        expect(res.isError, JSON.stringify(res.content)).to.not.equal(true);
        const calls = made[0].calls;
        expect(calls.find((c) => c[0] === 'nativeFeeOutputs').slice(1))
            .to.deep.equal(['SEND|0|TOK|5|dest', { source: 'senderaddr' }]);
        expect(calls.find((c) => c[0] === 'encodeTx')[1])
            .to.deep.equal({ pubkey: 'senderaddr', data: 'SEND|0|TOK|5|dest', customOutputs: FEE });
        expect(JSON.parse(res.content[0].text).preflight).to.deep.equal(report);
    });

    it('sends the quoted FEE_DESTINATION output to create_tx on a native-fee chain (real SDK)', async () => {
        const destination = coins.getCoinConfig('LTC', 'mainnet').addresses.FEE_DESTINATION;
        let sdk;
        const client = await connectWith((network) => {
            sdk = new XChainSDK({ network, explorerUrl: 'explorer.test', explorerPort: 8080,
                encoderUrl: 'http://encoder.test:3000', retry: false });
            sinon.stub(sdk, 'quoteNativeFee').resolves({ supported: true, valid: true, requiredFeeSats: 4321,
                requiredFeeSatsExact: '4321', feeDestination: destination });
            sinon.stub(sdk.encoder, 'createTx').resolves({ psbt: 'beef', encoding: 'OP_RETURN' });
            return sdk;
        });
        try {
            sinon.stub(Date, 'now').returns(MAINNET_LAUNCH_TIME * 1000);
            const res = await compose(client, { coin: 'LTC', params: { tick: 'TOK', amount: '5', destination } });
            const sent = sdk.encoder.createTx.firstCall && sdk.encoder.createTx.firstCall.args[0];
            expect(res.isError, JSON.stringify(res.content)).to.not.equal(true);
            expect(sent.customOutputs).to.deep.equal([{ address: destination, value: 4321 }]);
            expect(sdk.quoteNativeFee.firstCall.args[1].source).to.equal('senderaddr');
        } finally { sinon.restore(); }
    });

    it('reserves nothing when the native fee quote is refused', async () => {
        const made = [];
        const client = await connectWith((network) => {
            const s = composeStub(network, { nativeFeeOutputs: async () => { throw new Error('quote refused'); } });
            made.push(s);
            return s;
        });
        const res = await compose(client);
        expect(res.isError).to.equal(true);
        expect(made[0].calls.some((c) => c[0] === 'encodeTx')).to.equal(false);
    });
}

function registerRawCompressedKeyTests() {
    it('sends a raw compressed key through the real SDK encoder path', async () => {
        let sdk;
        let dispatched;
        const destination = coins.getCoinConfig('LTC', 'regtest').addresses.FEE_DESTINATION;
        const client = await connectWith((network) => {
            sdk = new XChainSDK({ network, explorerUrl: 'explorer.test', explorerPort: 8080,
                encoderUrl: 'http://encoder.test:3000', retry: false });
            sinon.stub(sdk, 'nativeFeeOutputs').resolves([]);
            sinon.stub(sdk.encoder, 'rpc').callsFake(async (method, params) => {
                dispatched = { method, params };
                return { psbt: 'beef', encoding: 'OP_RETURN' };
            });
            sinon.spy(sdk, 'encodeTx');
            return sdk;
        });
        const res = await compose(client, { pubkey: COMPRESSED_PUBKEY,
            params: { tick: 'TOK', amount: '5', destination } });
        expect(res.isError, JSON.stringify(res.content)).to.not.equal(true);
        expect(sdk.encodeTx.firstCall.args[0]).to.deep.equal({
            pubkey: COMPRESSED_PUBKEY, data: 'SEND|0|TOK|5|' + destination
        });
        expect(dispatched.method).to.equal('create_tx');
        expect(dispatched.params.pubkey).to.equal(COMPRESSED_PUBKEY);
        expect(dispatched.params).to.not.have.property('utxos');
    });
}

function registerLaunchGateTests() {
    afterEach(() => sinon.restore());

    it('refuses a mainnet compose before launch and before creating or encoding', async () => {
        sinon.stub(Date, 'now').returns((MAINNET_LAUNCH_TIME - 100) * 1000);
        const made = [];
        const client = await connectWith((network) => { const sdk = composeStub(network); made.push(sdk); return sdk; });
        const res = await compose(client, { coin: 'BTC' });
        expect(res.isError).to.equal(true);
        expect(JSON.parse(res.content[0].text).code).to.equal('MAINNET_NOT_LAUNCHED');
        expect(made[0].calls).to.deep.equal([]);
    });

    it('refuses a native-fee mainnet compose before quoting or encoding', async () => {
        sinon.stub(Date, 'now').returns((MAINNET_LAUNCH_TIME - 100) * 1000);
        const made = [];
        const client = await connectWith((network) => {
            const sdk = composeStub(network, {
                nativeFeeOutputs: async () => { sdk.calls.push(['nativeFeeOutputs']); return []; },
            });
            made.push(sdk);
            return sdk;
        });
        const res = await compose(client, { coin: 'LTC' });
        expect(JSON.parse(res.content[0].text).code).to.equal('MAINNET_NOT_LAUNCHED');
        expect(made[0].calls).to.deep.equal([]);
    });

    it('allows testnet compose before launch', async () => {
        sinon.stub(Date, 'now').returns((MAINNET_LAUNCH_TIME - 100) * 1000);
        const made = [];
        const client = await connectWith((network) => { const sdk = composeStub(network); made.push(sdk); return sdk; });
        const res = await compose(client, { coin: 'TBTC' });
        expect(res.isError, JSON.stringify(res.content)).to.not.equal(true);
        expect(made[0].calls.map((call) => call[0])).to.deep.equal(['createAction', 'encodeTx']);
    });

    it('allows mainnet compose at the launch time', async () => {
        sinon.stub(Date, 'now').returns(MAINNET_LAUNCH_TIME * 1000);
        const made = [];
        const client = await connectWith((network) => { const sdk = composeStub(network); made.push(sdk); return sdk; });
        const res = await compose(client, { coin: 'BTC' });
        expect(res.isError, JSON.stringify(res.content)).to.not.equal(true);
        expect(made[0].calls.some((call) => call[0] === 'encodeTx')).to.equal(true);
    });
}

function registerHaltGateTests() {
    it('refuses a halt-class action before the encoder is contacted', async () => {
        const HALT = 'DISPENSER|0||JDOG|1|||RBTC||1|||||0x10|||';
        const made = [];
        const client = await connectWith((network) => {
            const s = composeStub(network, { createAction: async () => ({ actionString: HALT }) });
            made.push(s);
            return s;
        });
        const res = await compose(client, { coin: 'RBTC', action: 'dispenser', params: {} });
        expect(res.isError).to.equal(true);
        expect(JSON.stringify(res.content)).to.contain('EXPIRATION');
        expect(made[0].calls.some((c) => c[0] === 'encodeTx')).to.equal(false);
    });

    it('composes unchanged when the SDK carries no halt gate static', async () => {
        const LifecycleManager = require('../../../../src/carrier/lifecycle_manager.js');
        const HALT = 'DISPENSER|0||JDOG|1|||RBTC||1|||||0x10|||';
        const gate = LifecycleManager.assertNoHaltClassFields;
        delete LifecycleManager.assertNoHaltClassFields;
        try {
            const made = [];
            const client = await connectWith((network) => {
                const s = composeStub(network, { createAction: async () => ({ actionString: HALT }) });
                made.push(s);
                return s;
            });
            const res = await compose(client, { coin: 'RBTC', action: 'dispenser', params: {} });
            expect(res.isError, JSON.stringify(res.content)).to.not.equal(true);
            expect(made[0].calls.some((c) => c[0] === 'encodeTx')).to.equal(true);
        } finally { LifecycleManager.assertNoHaltClassFields = gate; }
    });
}

function registerUnsupportedCarrierTests() {
    it('refuses a P2SH funding PSBT and releases its reservation', async () => {
        const id = 'a'.repeat(32);
        const released = [];
        const client = await connectWith((network) => composeStub(network, {
            encodeTx: async () => ({ psbt: 'beef', encoding: 'P2SH', carrierScripts: ['51'], reservation: { id } }),
            requireEncoder: () => ({ releaseInputs: async (value) => { released.push(value); return { found: true }; } }),
        }));
        const res = await compose(client);
        const body = JSON.parse(res.content[0].text);
        expect(res.isError).to.equal(true);
        expect(body.code).to.equal('ENCODING_TWO_PHASE_UNSUPPORTED');
        expect(body).to.not.have.property('psbt');
        expect(released).to.deep.equal([id]);
    });

    it('refuses every result that one external signature cannot finish', async () => {
        const variants = [
            { psbt: 'beef', encoding: 'P2WSH' },
            { psbt: 'beef', encoding: 'OP_RETURN', revealPsbt: 'cafe' },
            { psbt: 'beef', encoding: 'OP_RETURN', compression: { compressed: true, data: 'x', rawData: 'y' } },
            { psbt: 'beef', encoding: 'P2SH' },
        ];
        for (const tx of variants) {
            const client = await connectWith((network) => composeStub(network, { encodeTx: async () => tx }));
            const res = await compose(client);
            expect(res.isError, JSON.stringify(tx)).to.equal(true);
            expect(JSON.parse(res.content[0].text).code).to.equal('ENCODING_TWO_PHASE_UNSUPPORTED');
        }
    });

    it('keeps the refusal when reservation release fails', async () => {
        const id = 'b'.repeat(32);
        const client = await connectWith((network) => composeStub(network, {
            encodeTx: async () => ({ psbt: 'beef', encoding: 'P2SH', reservation: { id } }),
            requireEncoder: () => ({ releaseInputs: async () => { throw new Error('release failed'); } }),
        }));
        const res = await compose(client);
        const body = JSON.parse(res.content[0].text);
        expect(body.code).to.equal('ENCODING_TWO_PHASE_UNSUPPORTED');
        expect(body.error).to.contain(id);
    });
}

describe('MCP compose_action runs the submit-path checks before the encoder', () => {
    registerNativeFeeTests();
    registerRawCompressedKeyTests();
    registerHaltGateTests();
    registerLaunchGateTests();
    registerUnsupportedCarrierTests();
});
