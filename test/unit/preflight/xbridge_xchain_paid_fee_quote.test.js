'use strict';

const { expect } = require('chai');
const sinon = require('sinon');
const bitcoin = require('bitcoinjs-lib');
const XChainSDK = require('../../../src/XChainSDK/index.js');
const coins = require('../../../src/coins');

const NET = bitcoin.networks.testnet;
const OWN = bitcoin.payments.p2wpkh({ hash: Buffer.alloc(20, 0xab), network: NET }).output;
const ORACLE_REFUSAL = {
    supported: true,
    valid: false,
    error: 'no current oracle price for BTC/USD (missing or stale beyond 4500s)',
};
const DOGE_ORACLE_REFUSAL = {
    supported: true,
    valid: false,
    error: 'no current oracle price for DOGE/USD (missing or stale beyond 4500s)',
};
const LOCK = {
    action: 'XBRIDGE',
    params: {
        version: 0,
        destCoin: 'DOGE',
        destAddress: 'D8bFJYQ6JZ4tSjzZbXqXYh2vN3xKzQpump',
        amount: '500',
        memo: '',
    },
};

function estimatePsbt() {
    const psbt = new bitcoin.Psbt({ network: NET });
    psbt.addInput({ hash: Buffer.alloc(32, 0xaa), index: 0, witnessUtxo: { script: OWN, value: 100000 } });
    psbt.addOutput({ script: bitcoin.script.compile([
        bitcoin.opcodes.OP_RETURN, Buffer.from('58434841494e', 'hex'),
    ]), value: 0 });
    psbt.addOutput({ script: OWN, value: 99000 });
    return psbt.toHex();
}

function makeSdk(quote = ORACLE_REFUSAL, network = 'bitcoin-testnet', coin = 'TBTC') {
    const sdk = new XChainSDK({ network });
    const explorer = {
        coin,
        calls: 0,
        async getFeeQuote() {
            this.calls += 1;
            return quote;
        },
    };
    const encoder = {
        requests: [],
        async estimateFee(request) {
            this.requests.push(request);
            return { fee: 1000, encoding: 'OP_RETURN', psbt: estimatePsbt() };
        },
    };
    sdk.explorer = explorer;
    sdk.encoder = encoder;
    return { sdk, explorer, encoder };
}

async function refusal(promise) {
    try { await promise; } catch (error) { return error; }
    return null;
}

describe('XBRIDGE XCHAIN-paid fee quote', function () {
    beforeEach(function () {
        const getCoinConfig = coins.getCoinConfig;
        sinon.stub(coins, 'getCoinConfig').callsFake((tick, network) => {
            const config = getCoinConfig(tick, network);
            if (tick === 'BTC' && network === 'testnet') config.FEE_PAYMENT_MODE = 'native';
            return config;
        });
    });

    afterEach(function () { sinon.restore(); });

    it('falls back to XCHAIN payment for a chain-default oracle refusal', async function () {
        const { sdk, explorer, encoder } = makeSdk();
        const result = await sdk.estimateFees(LOCK, { pubkey: 'pk' });

        expect(explorer.calls).to.equal(1);
        expect(encoder.requests).to.have.length(1);
        expect(encoder.requests[0].customOutputs).to.deep.equal([]);
        expect(result.nativeFeeQuote).to.include(ORACLE_REFUSAL);
    });

    it('still refuses an oracle failure for an explicit native payment', async function () {
        const { sdk, explorer, encoder } = makeSdk();
        const error = await refusal(sdk.estimateFees(LOCK, { payFeeInNativeCoin: true, pubkey: 'pk' }));

        expect(error).to.have.property('code', 'NATIVE_FEE_INVALID');
        expect(error.message).to.include(ORACLE_REFUSAL.error);
        expect(explorer.calls).to.equal(1);
        expect(encoder.requests).to.deep.equal([]);
    });

    it('refuses a chain-default oracle failure on DOGE', async function () {
        const { sdk, explorer, encoder } = makeSdk(DOGE_ORACLE_REFUSAL, 'dogecoin-testnet', 'TDOGE');
        const error = await refusal(sdk.nativeFeeOutputs('XBRIDGE'));

        expect(error).to.have.property('code', 'NATIVE_FEE_INVALID');
        expect(error.message).to.include(DOGE_ORACLE_REFUSAL.error);
        expect(explorer.calls).to.equal(1);
        expect(encoder.requests).to.deep.equal([]);
    });

    it('still tolerates disabled native fees under the DOGE chain default', async function () {
        const quote = { supported: false, feeDestination: null };
        const { sdk, explorer } = makeSdk(quote, 'dogecoin-testnet', 'TDOGE');

        expect(await sdk.nativeFeeOutputs('XBRIDGE')).to.deep.equal([]);
        expect(explorer.calls).to.equal(1);
    });

    it('still refuses a different failure under the chain default', async function () {
        const quote = { supported: true, valid: false, error: 'bridge escrow is unavailable' };
        const { sdk, encoder } = makeSdk(quote);
        const error = await refusal(sdk.estimateFees(LOCK, { pubkey: 'pk' }));

        expect(error).to.have.property('code', 'NATIVE_FEE_INVALID');
        expect(error.message).to.include(quote.error);
        expect(encoder.requests).to.deep.equal([]);
    });
});
