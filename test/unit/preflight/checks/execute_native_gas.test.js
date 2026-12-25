'use strict';

const { expect } = require('chai');
const coins = require('../../../../src/coins');
const { activationThreshold } = require('../../../../src/preflight/activation.js');
const {
    batchGasBudget,
    checkExecuteNativeGas,
    safetyPlane,
} = require('../../../../src/preflight/checks/execute_native_gas.js');

const LTC_TESTNET = activationThreshold('EXECUTE_NATIVE_METERED_GAS',
    { network: 'litecoin-testnet', explorer: { coin: 'TLTC' } });

function context(overrides = {}) {
    const findings = [];
    const sdk = {
        network: 'litecoin-testnet',
        explorer: { coin: 'TLTC' },
        nativeFeeRequired: () => true,
        quoteNativeFee: async () => ({ supported: true, valid: true, requiredFeeSatsExact: '500',
            subCommands: [{ position: 0, action: 'EXECUTE', status: 'valid' }] }),
    };
    return Object.assign({
        sdk,
        parsed: { action: 'EXECUTE', actionString: 'EXECUTE|0|9|run' },
        targetHeight: Promise.resolve(LTC_TESTNET),
        feeMode: undefined,
        feeOutputSats: undefined,
        commandIndex: null,
        source: 'caller',
        findings,
        markRun() {},
        addFinding(code, severity, message, data, source) {
            findings.push({ code, severity, message, data, source });
        },
        async fetch(check, key, fn) {
            try { return { ok: true, value: await fn() }; }
            catch (error) { return { ok: false, error }; }
        },
    }, overrides);
}

describe('native-metered EXECUTE pre-flight', function () {
    it('derives the BATCH ceiling from the registry fee schedule', function () {
        const chain = coins.getCoinConfig('LTC', 'testnet');
        expect(chain.GAS_SCHEDULE.VM_EXECUTE_BASE).to.equal(1000);
        expect(chain.FEE_TOLERANCE_MIN).to.equal('0.95');
        expect(batchGasBudget(chain)).to.equal(1052);
    });

    it('covers native-default LTC at activation but not BTC paid in XCHAIN', function () {
        const ltc = context();
        expect(safetyPlane(ltc, LTC_TESTNET)).to.not.equal(null);

        const btc = context({
            sdk: Object.assign({}, ltc.sdk, { network: 'bitcoin-mainnet', explorer: { coin: 'BTC' } }),
        });
        expect(safetyPlane(btc, 1000000)).to.equal(null);
        btc.feeMode = 'native';
        expect(safetyPlane(btc, 1000000)).to.not.equal(null);
    });

    it('pins every mainnet and per-coin testnet activation from the indexer registry', function () {
        const threshold = (network, coin) => activationThreshold('EXECUTE_NATIVE_METERED_GAS', {
            network, explorer: { coin },
        });
        expect(threshold('bitcoin-mainnet', 'BTC')).to.equal(0);
        expect(threshold('litecoin-mainnet', 'LTC')).to.equal(0);
        expect(threshold('dogecoin-mainnet', 'DOGE')).to.equal(0);
        expect(threshold('bitcoin-testnet', 'TBTC')).to.equal(168980);
        expect(threshold('litecoin-testnet', 'TLTC')).to.equal(5176000);
        expect(threshold('dogecoin-testnet', 'TDOGE')).to.equal(68218100);
    });

    it('reads regtest activation from the registry arming variable', function () {
        const name = 'XC_EXECUTE_NATIVE_METERED_GAS_REGTEST_ACTIVATION';
        const previous = process.env[name];
        try {
            process.env[name] = '7';
            expect(activationThreshold('EXECUTE_NATIVE_METERED_GAS', {
                network: 'dogecoin-regtest', explorer: { coin: 'RDOGE' },
            })).to.equal(7);
        } finally {
            if (previous === undefined) delete process.env[name];
            else process.env[name] = previous;
        }
    });
});

describe('native-metered EXECUTE pre-flight', function () {
    it('fails the exact BATCH command that needs more than its gas share', async function () {
        const ctx = context({
            commandIndex: 1,
            batchActionString: 'BATCH|0|SEND|0|X|1|a;EXECUTE|0|9|run',
        });
        ctx.sdk.quoteNativeFee = async () => ({ supported: true, valid: true,
            subCommands: [{ position: 0, action: 'SEND', status: 'valid' },
                { position: 1, action: 'EXECUTE', status: 'out_of_resource' }] });

        await checkExecuteNativeGas(ctx);

        expect(ctx.findings).to.have.length(1);
        expect(ctx.findings[0].message).to.include('command index 1');
        expect(ctx.findings[0].message).to.include('1052 gas');
        expect(ctx.findings[0].data.commandIndex).to.equal(1);
    });

    it('fails closed when a BATCH command gas need cannot be found', async function () {
        const ctx = context({ commandIndex: 0, batchActionString: 'BATCH|0|EXECUTE|0|9|run' });
        ctx.sdk.quoteNativeFee = async () => { throw new Error('exact route unavailable'); };

        await checkExecuteNativeGas(ctx);

        expect(ctx.findings).to.have.length(1);
        expect(ctx.findings[0].message).to.include('could not be determined');
        expect(ctx.findings[0].message).to.include('send this call on its own');
    });

    it('keeps an exact BATCH command that fits as the positive control', async function () {
        const ctx = context({ commandIndex: 0, batchActionString: 'BATCH|0|EXECUTE|0|9|run' });
        await checkExecuteNativeGas(ctx);
        expect(ctx.findings).to.deep.equal([]);
    });
});

describe('native-metered EXECUTE pre-flight', function () {
    it('fails a standalone EXECUTE whose existing output is too small', async function () {
        const ctx = context({ feeOutputSats: 100 });
        ctx.sdk.quoteNativeFee = async () => ({ supported: true, valid: false,
            requiredFeeSatsExact: '500', error: 'native fee output too small' });

        await checkExecuteNativeGas(ctx);

        expect(ctx.findings).to.have.length(1);
        expect(ctx.findings[0].message).to.include('buys less gas');
    });

    it('says to check exactQuoteUrl when a standalone quote cannot be had', async function () {
        const ctx = context({ feeOutputSats: 500 });
        ctx.sdk.quoteNativeFee = async () => { throw new Error('exact route unavailable'); };

        await checkExecuteNativeGas(ctx);

        expect(ctx.findings).to.have.length(1);
        expect(ctx.findings[0].message).to.include('exactQuoteUrl');
    });

    it('keeps a funded standalone EXECUTE as the positive control', async function () {
        const ctx = context({ feeOutputSats: 500 });
        await checkExecuteNativeGas(ctx);
        expect(ctx.findings).to.deep.equal([]);
    });
});
