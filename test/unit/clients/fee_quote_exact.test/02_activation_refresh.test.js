'use strict';

const { expect } = require('chai');
const sinon = require('sinon');
const { XChainSDK } = require('../../../../index.js');

const { activationThreshold } = require('../../../../src/preflight/activation.js');

const ACTIVATION = activationThreshold('EXECUTE_NATIVE_METERED_GAS',
    { network: 'litecoin-testnet', explorer: { coin: 'TLTC' } });
const ACTION = 'EXECUTE|0|9|run|x';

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
        supported: true,
        valid: null,
        blockIndex: ACTIVATION - 1,
        gasCost: 1000,
        toleranceMin: '0.95000000',
        requiredFeeSats: 1000,
        requiredFeeSatsExact: '1000',
        feeDestination: 'fee-destination',
    }, overrides);
}

describe('contract fee quote activation refresh', function () {
    afterEach(function () { sinon.restore(); });

    it('uses feequoteexact six blocks before activation and sizes for both sides', async function () {
        const sdk = makeSdk();
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION - 6 } });
        const publicQuote = sinon.stub(sdk.explorer, 'getFeeQuote').resolves(quote());
        const exactQuote = sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(quote());
        sinon.stub(sdk.explorer, 'simulateContractCall').resolves({ success: true, gasUsed: 2000 });

        const result = await sdk.quoteNativeFee(ACTION, { source: 'caller', feeMode: 'native' });

        expect(publicQuote.called).to.equal(false);
        expect(exactQuote.calledOnce).to.equal(true);
        expect(result).to.include({ boundarySafe: true, estimatedGasCost: 2000, gasCost: 2400 });
        expect(result.requiredFeeSatsExact).to.equal('2400');
    });

    it('keeps the public quote outside the six-block window', async function () {
        const sdk = makeSdk();
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION - 8 } });
        const publicQuote = sinon.stub(sdk.explorer, 'getFeeQuote').resolves(quote({ blockIndex: ACTIVATION - 8 }));
        const exactQuote = sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(quote());

        await sdk.quoteNativeFee(ACTION, { source: 'caller', feeMode: 'native' });

        expect(publicQuote.calledOnce).to.equal(true);
        expect(exactQuote.called).to.equal(false);
    });

    it('always uses feequoteexact after activation', async function () {
        const sdk = makeSdk();
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION } });
        const publicQuote = sinon.stub(sdk.explorer, 'getFeeQuote').resolves(quote());
        const exactQuote = sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact')
            .resolves(quote({ valid: true, blockIndex: ACTIVATION, gasCost: 3000 }));

        const result = await sdk.quoteNativeFee(ACTION, { source: 'caller', feeMode: 'native' });

        expect(result.gasCost).to.equal(3000);
        expect(publicQuote.called).to.equal(false);
        expect(exactQuote.calledOnce).to.equal(true);
    });

    it('fails clearly instead of silently using a legacy quote when exact is unavailable', async function () {
        const sdk = makeSdk({ exact: false });
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION } });

        let error;
        try { await sdk.quoteNativeFee(ACTION, { source: 'caller', feeMode: 'native' }); }
        catch (caught) { error = caught; }

        expect(error).to.have.property('code', 'NATIVE_FEE_EXACT_REQUIRED');
        expect(error.message).to.include('feequoteexact');
    });
});

describe('contract fee quote activation refresh', function () {
    afterEach(function () { sinon.restore(); });

    it('does not force an exact quote for BTC paid in XCHAIN', async function () {
        const sdk = makeSdk({ network: 'bitcoin-mainnet' });
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { BTC: 1000000 } });
        const publicQuote = sinon.stub(sdk.explorer, 'getFeeQuote').resolves(quote({ blockIndex: 1000000 }));
        const exactQuote = sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(quote());

        await sdk.quoteNativeFee(ACTION, { source: 'caller', feeMode: 'xchain' });

        expect(publicQuote.calledOnce).to.equal(true);
        expect(exactQuote.called).to.equal(false);
    });

    it('refuses a BATCH EXECUTE that exhausted its derived gas share', async function () {
        const sdk = makeSdk();
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION } });
        sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(quote({
            valid: true,
            blockIndex: ACTIVATION,
            subCommands: [{ position: 0, action: 'SEND', status: 'valid' },
                { position: 1, action: 'EXECUTE', status: 'out_of_resource' }],
        }));

        let error;
        try {
            await sdk.quoteNativeFee('BATCH|0|SEND|0|X|1|a;EXECUTE|0|9|run|x',
                { source: 'caller', feeMode: 'native' });
        } catch (caught) { error = caught; }

        expect(error).to.have.property('code', 'BATCH_EXECUTE_GAS_UNSAFE');
        expect(error.message).to.include('command index 1');
        expect(error.message).to.include('1052 gas');
        expect(error.message).to.include('send this call on its own');
    });
});

describe('contract fee quote activation refresh', function () {
    afterEach(function () { sinon.restore(); });

    it('keeps a BATCH EXECUTE whose exact trace fits the derived share', async function () {
        const sdk = makeSdk();
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION } });
        sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(quote({
            valid: true,
            blockIndex: ACTIVATION,
            subCommands: [{ position: 0, action: 'EXECUTE', status: 'valid' }],
        }));

        const result = await sdk.quoteNativeFee('BATCH|0|EXECUTE|0|9|run|x',
            { source: 'caller', feeMode: 'native' });

        expect(result.valid).to.equal(true);
    });

    it('fails a BATCH EXECUTE when the exact trace cannot disclose its gas need', async function () {
        const sdk = makeSdk();
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: ACTIVATION } });
        sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(quote({
            valid: true,
            blockIndex: ACTIVATION,
            subCommands: [{ position: 0, action: 'EXECUTE', status: null,
                refused: 'VM action not dispatched' }],
        }));

        let error;
        try {
            await sdk.quoteNativeFee('BATCH|0|EXECUTE|0|9|run|x',
                { source: 'caller', feeMode: 'native' });
        } catch (caught) { error = caught; }

        expect(error).to.have.property('code', 'BATCH_EXECUTE_GAS_UNKNOWN');
        expect(error.message).to.include('command index 0');
        expect(error.message).to.include('send this call on its own');
    });

    it('fails composition when a standalone exact quote says the supplied output is too small', async function () {
        const sdk = makeSdk({ network: 'litecoin-mainnet' });
        sinon.stub(sdk.explorer, 'getStatus').resolves({ chain_tip: { LTC: 4000000 } });
        sinon.stub(sdk.exactQuoteExplorer, 'getFeeQuoteExact').resolves(quote({
            valid: false,
            blockIndex: 4000000,
            error: 'native fee output too small for simulated gas need',
        }));

        let error;
        try { await sdk.nativeFeeOutputs(ACTION, { source: 'caller' }); }
        catch (caught) { error = caught; }

        expect(error).to.have.property('code', 'NATIVE_FEE_INVALID');
        expect(error.message).to.include('too small for simulated gas need');
    });
});
