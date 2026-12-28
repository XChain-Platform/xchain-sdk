'use strict';

const { expect } = require('chai');
const sinon = require('sinon');
const { XChainSDK } = require('../../../../index.js');
const coins = require('../../../../src/coins');
const { activationThreshold } = require('../../../../src/preflight/activation.js');
const { mergeNativeFeeOutputs } = require('../../../../src/carrier/native_fee_source.js');
const { SDKExplorerError } = require('../../../../src/utils/errors.js');

const ACTIVATION = activationThreshold('EXECUTE_NATIVE_METERED_GAS',
    { network: 'litecoin-testnet', explorer: { coin: 'TLTC' } });
const PINNED = coins.getCoinConfig('LTC', 'mainnet').addresses.FEE_DESTINATION;
const EXECUTE = 'EXECUTE|0|9|run|x';
const BATCH = 'BATCH|0|SEND|0|X|1|a;EXECUTE|0|9|run|x';
const SEND = 'SEND|0|X|1|a';

function makeSdk({ exact = true, network = 'litecoin-testnet' } = {}) {
    return new XChainSDK({
        network,
        explorerUrl: 'http://127.0.0.1:18080',
        ...(exact ? { exactQuoteUrl: 'http://127.0.0.1:18081' } : {}),
        retry: false,
    });
}

function quote(overrides = {}) {
    return Object.assign({
        supported: true, valid: null, blockIndex: ACTIVATION - 1, gasCost: 1000,
        toleranceMin: '0.95000000', requiredFeeSats: 1000, requiredFeeSatsExact: '1000',
        feeDestination: 'fee-destination',
    }, overrides);
}

async function failureOf(promise) {
    try { await promise; }
    catch (error) { return error; }
    throw new Error('expected a failure');
}

function lastBlockBeforeActivation(answer) {
    const sdk = makeSdk();
    sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION - 1 } });
    sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(answer);
    const simulate = sinon.stub(sdk.explorer, 'simulateContractCall').resolves({ success: true, gasUsed: 2000 });
    return { sdk, simulate };
}

describe('contract fee quote edges', function () {
    afterEach(function () { sinon.restore(); });

    it('raises a legacy-priced quote taken at the last block before activation', async function () {
        const { sdk } = lastBlockBeforeActivation(quote());

        const result = await sdk.quoteNativeFee(EXECUTE, { source: 'caller', feeMode: 'native' });

        expect(result.requiredFeeSatsExact).to.equal('2400');
        expect(result.boundarySafe).to.equal(true);
    });

    it('keeps the reason of a refusal that carries no amount at the boundary', async function () {
        const { sdk, simulate } = lastBlockBeforeActivation({
            supported: true, valid: false, blockIndex: ACTIVATION - 1, error: 'no current oracle price',
        });

        const result = await sdk.quoteNativeFee(EXECUTE, { source: 'caller', feeMode: 'native' });

        expect(result.error).to.equal('no current oracle price');
        expect(simulate.called).to.equal(false);
    });

    it('says to send the call alone when the exact route refuses a BATCH', async function () {
        const sdk = makeSdk({ network: 'litecoin-mainnet' });
        sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact')
            .rejects(new SDKExplorerError('EXPLORER_HTTP_400', 'Explorer returned HTTP 400'));

        const error = await failureOf(sdk.quoteNativeFee(BATCH, { source: 'caller', feeMode: 'native' }));

        expect(error).to.have.property('code', 'BATCH_EXECUTE_GAS_UNKNOWN');
        expect(error.message).to.include('command index 1').and.include('send this call on its own');
    });

    it('passes any other exact-route failure through unchanged', async function () {
        const sdk = makeSdk({ network: 'litecoin-mainnet' });
        sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact')
            .rejects(new SDKExplorerError('EXPLORER_HTTP_503', 'Explorer returned HTTP 503'));

        const error = await failureOf(sdk.quoteNativeFee(EXECUTE, { source: 'caller', feeMode: 'native' }));

        expect(error).to.have.property('code', 'EXPLORER_HTTP_503');
    });
});

describe('contract fee quote edges', function () {
    afterEach(function () { sinon.restore(); });

    it('names the exactQuoteUrl option when no exact route is configured', async function () {
        const sdk = makeSdk({ exact: false, network: 'litecoin-mainnet' });

        const single = await failureOf(sdk.quoteNativeFee(EXECUTE, { source: 'caller' }));
        const batch = await failureOf(sdk.quoteNativeFee(BATCH, { source: 'caller' }));

        expect(single.message).to.include('Set the SDK option exactQuoteUrl');
        expect(batch.message).to.include('Send the contract call on its own').and.include('exactQuoteUrl');
    });

    it('quotes a send and a BATCH without a contract call with no exact route', async function () {
        const sdk = makeSdk({ exact: false, network: 'litecoin-mainnet' });
        const status = sinon.stub(sdk.explorer, 'getStatus');
        sinon.stub(sdk.explorer, 'getFeeQuote').resolves(quote({ valid: true, feeDestination: PINNED }));

        for (const action of [SEND, 'BATCH|0|SEND|0|X|1|a;SEND|0|X|1|b'])
            expect(await sdk.nativeFeeOutputs(action, { source: 'caller' }))
                .to.deep.equal([{ address: PINNED, value: 1000 }]);
        expect(status.called).to.equal(false);
    });

    it('removes no caller output for a free action that is not a contract call', async function () {
        const sdk = makeSdk({ network: 'litecoin-mainnet' });
        sinon.stub(sdk.explorer, 'getFeeQuote')
            .resolves(quote({ valid: true, requiredFeeSatsExact: '0', feeDestination: 'somebody' }));
        const mine = [{ address: PINNED, value: 5 }, { address: 'somebody', value: 7 }];

        const outputs = await sdk.nativeFeeOutputs(SEND, { source: 'caller' });

        expect(mergeNativeFeeOutputs(mine, outputs)).to.deep.equal(mine);
    });

    it('drops only the pinned fee output for a free contract call, whatever the quote names', async function () {
        const sdk = makeSdk({ network: 'litecoin-mainnet' });
        sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact')
            .resolves(quote({ valid: true, requiredFeeSatsExact: '0', feeDestination: 'somebody' }));
        const other = { address: 'somebody', value: 7 };

        const outputs = await sdk.nativeFeeOutputs(EXECUTE, { source: 'caller' });

        expect(mergeNativeFeeOutputs([{ address: PINNED, value: 5 }, other], outputs)).to.deep.equal([other]);
    });
});
