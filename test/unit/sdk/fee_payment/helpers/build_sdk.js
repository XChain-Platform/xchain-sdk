'use strict';
const XChainSDK = require('../../../../../src/XChainSDK/index.js');
const LifecycleManager = require('../../../../../src/carrier/lifecycle_manager.js');
const coins = require('../../../../../src/coins');
const { FAKE_WIF } = require('../../../carrier/lifecycle_manager.test/helpers/lifecycle_manager.js');
const STOP = new Error('encoder reached');
const WIRE = 'DEPLOY|0|Zm9v|100000';
function buildSdk(coin = 'LTC', amount = '50000') {
    const network = { BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin' }[coin];
    const sdk = new XChainSDK({ network: network + '-mainnet', compactTickers: false, retry: false,
        encoderUrl: 'http://localhost:9', explorerUrl: 'http://localhost:9' });
    const address = coins.getCoinConfig(coin, 'mainnet').addresses.FEE_DESTINATION;
    sdk.ensureReady = async () => {};
    sdk.tickResolver.resolveActionParams = async (action, params) => params;
    sdk.addressResolver.resolveActionParams = async (action, params) => params;
    sdk.explorer.getFeeSchedule = async () => ({ xchainFeeAccepted: false, feeDestination: address });
    sdk.quoteNativeFee = async () => ({ supported: true, valid: null, requiredFeeSatsExact: amount,
        feeDestination: address });
    sdk.explorer.getPreflight = async () => ({ denied: true, valid: null });
    sdk.realPreflight = sdk.preflight.bind(sdk);
    sdk.preflight = async (wire, opts) => { sdk.seen = { wire, opts }; return { verdict: 'warn' }; };
    sdk.encoder.createTx = async request => { sdk.request = request; throw STOP; };
    sdk.encoder.estimateFee = sdk.encoder.createTx;
    return { sdk, address };
}
function submit(sdk, wire, encoder = {}, opts = {}) {
    const action = wire.startsWith('SEND')
        ? { action: 'SEND', params: { TICK: 'XCHAIN', AMOUNT: '1', DESTINATION: wire.split('|')[4] } }
        : { action: 'DEPLOY', params: { CODE_ENCODING: 'Zm9v', GAS_LIMIT: '100000' } };
    return new LifecycleManager(sdk).submitAction(action, { pubkey: 'sender', change: 'payer', ...encoder },
        { wif: FAKE_WIF, waitForIndexer: false, ...opts });
}
module.exports = { buildSdk, submit, STOP, WIRE };
