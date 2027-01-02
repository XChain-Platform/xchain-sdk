'use strict';

const assert = require('assert');
const { mockSdk } = require('./helpers/mock.js');
const coins = require('../../../src/coins');
const ExplorerClient = require('../../../src/clients/explorer.js');
const feeMethods = require('../../../src/XChainSDK/fees_and_services.js');
const { runTier1 } = require('../../../src/preflight/tier1.js');
const { parse } = require('../../../src/decoder/parse.js');

const WIRES = [
    'DEPLOY|0|Zm9v|100000',
    'DEPLOY|4|' + 'a'.repeat(64) + '|0|1|Zm9v',
    'EXECUTE|0|9|call|arg',
    'BATCH|0|DEPLOY|0|Zm9v|100000',
];

describe('protocol fee payment lane', function () {
    for (const network of ['bitcoin-regtest', 'litecoin-regtest', 'dogecoin-regtest']) {
        for (const wire of WIRES) {
            it(network + ' asks about ' + wire.split('|').slice(0, 2).join(' ') + ' and discloses its fee', async function () {
                const seen = [];
                const quote = { supported: false, denied: true, valid: null,
                    feeMode: 'xchain', xchainFee: '2.00000000', feeTick: 'XCHAIN' };
                const sdk = mockSdk({ network, explorerSpec: { getPreflight: args => { seen.push(args); return quote; } } });
                const report = await sdk.preflight(wire, { feeOutputs: [], source: 'payer' });
                assert.strictEqual(seen.length, 1);
                assert.strictEqual(seen[0].feeMode, 'xchain');
                assert.deepStrictEqual(seen[0].feeOutputs, []);
                assert.notStrictEqual(report.verdict, 'pass');
                assert.deepStrictEqual(report.quote, quote);
                assert(report.findings.some(f => /2.00000000 XCHAIN/.test(f.message)));
            });
        }
    }

    it('shows constructor bounds and an unknown EXECUTE amount', async function () {
        const sdk = mockSdk({ network: 'litecoin-regtest', explorerSpec: {
            getPreflight: args => ({ denied: true, valid: null, feeMode: args.feeMode,
                xchainFee: null, feeTick: 'XCHAIN', ...(args.action === 'DEPLOY'
                    ? { leastXchainFee: '1', constructorLimitXchainFee: '9' } : {}) }),
        } });
        const deploy = await sdk.preflight(WIRES[0], { feeMode: 'xchain' });
        assert(deploy.findings.some(f => /1 to 9 XCHAIN/.test(f.message)));
        const execute = await sdk.preflight(WIRES[2], { feeMode: 'xchain' });
        assert(execute.findings.some(f => /amount is not known/.test(f.message)));
    });

    it('shows coin amounts and treats old VM denials as unjudged', async function () {
        const sdk = mockSdk({ network: 'litecoin-regtest', explorerSpec: {
            getPreflight: { denied: true, valid: null, feeMode: 'native', requiredFeeNative: '0.25' },
        } });
        const report = await sdk.preflight(WIRES[0], { feeMode: 'native' });
        assert(report.findings.some(f => /0.25 LTC/.test(f.message)));
        sdk.explorer.getPreflight = async () => ({ denied: true, valid: null });
        const old = await sdk.preflight(WIRES[0]);
        assert.strictEqual(old.verdict, 'warn');
        assert(!old.findings.some(f => f.code === 'DRYRUN_VALID'));
    });
});

describe('protocol fee payment lane: separate reports', function () {
    it('keeps reports with different outputs separate and lets outputs choose the mode', async function () {
        const destination = coins.getCoinConfig('LTC', 'mainnet').addresses.FEE_DESTINATION;
        const seen = [];
        const sdk = mockSdk({ network: 'litecoin-mainnet', explorerSpec: {
            getPreflight: args => { seen.push(args); return { denied: true, feeMode: args.feeMode, xchainFee: null }; },
        } });
        const outputs = [{ address: destination, value: '0.1' }];
        const reports = await Promise.all([
            sdk.preflight(WIRES[0], { feeMode: 'xchain', feeOutputs: outputs }),
            sdk.preflight(WIRES[0], { feeMode: 'native', feeOutputs: [] }),
        ]);
        assert.strictEqual(seen.length, 2);
        assert.deepStrictEqual(seen.map(a => a.feeMode), ['native', 'xchain']);
        assert.notStrictEqual(reports[0], reports[1]);
    });

    it('does not trust a legacy native feequote for outputs that pay XCHAIN', async function () {
        const sdk = { network: 'litecoin-mainnet', explorer: {
            getFeeQuote: async () => ({ supported: true, valid: true }),
        } };
        const result = await runTier1({ sdk, parsed: parse('ISSUE|0|NEWTICK'), feeOutputs: [], timeoutMs: 100 });
        assert.strictEqual(result.kind, 'no-verdict');
    });

    it('does not share two native reports whose fee output amounts differ', async function () {
        const destination = coins.getCoinConfig('LTC', 'mainnet').addresses.FEE_DESTINATION;
        const seen = [];
        const sdk = mockSdk({ network: 'litecoin-mainnet', explorerSpec: {
            getPreflight: args => { seen.push(args); return { denied: true, feeMode: 'native',
                requiredFeeNative: args.feeOutputs[0].value }; },
        } });
        const reports = await Promise.all(['0.1', '0.2'].map(value => sdk.preflight(WIRES[0], {
            feeMode: 'native', feeOutputs: [{ address: destination, value }],
        })));
        assert.strictEqual(seen.length, 2);
        assert.deepStrictEqual(reports.map(report => report.quote.requiredFeeNative), ['0.1', '0.2']);
    });
});

describe('protocol fee payment lane: transport and refusal', function () {
    it('transports outputs as JSON on GET and as an array on POST, including empty', async function () {
        const client = Object.create(ExplorerClient.prototype);
        let request;
        client.get = async path => { request = path; return {}; };
        client.post = async (path, body) => { request = { path, body }; return {}; };
        const outputs = [{ address: 'fee', value: '0.01' }];
        await client.getPreflight({ action: 'DEPLOY', feeOutputs: outputs });
        assert.deepStrictEqual(JSON.parse(new URL(request, 'http://local').searchParams.get('feeOutputs')), outputs);
        await client.getPreflight({ action: 'BATCH', params: 'x'.repeat(18000), feeOutputs: [] });
        assert.deepStrictEqual(request.body.feeOutputs, []);
        await client.getPreflight({ action: 'SEND' });
        assert(!request.includes('feeOutputs'));
    });

    for (const coin of ['BTC', 'LTC', 'DOGE']) {
        it('refuses explicit XCHAIN with a proven fee when closed on ' + coin, async function () {
            let quoted = false;
            const sdk = { explorer: { coin }, nativeFeeRequired: feeMethods.nativeFeeRequired,
                getFeeSchedule: async () => ({ xchainFeeAccepted: false }),
                quoteNativeFee: async () => { quoted = true; return { supported: true, valid: null, requiredFeeSatsExact: '1000' }; } };
            await assert.rejects(feeMethods.nativeFeeOutputs.call(sdk, WIRES[0], { payFeeInNativeCoin: false }),
                error => error.code === 'XCHAIN_FEE_NOT_ACCEPTED' && /native/.test(error.message));
            assert.strictEqual(quoted, true);
        });
    }

    it('preserves opt-outs when the schedule is old, missing, or open', async function () {
        for (const schedule of [{}, { xchainFeeAccepted: true }, null]) {
            const sdk = { explorer: { coin: 'LTC' }, nativeFeeRequired: feeMethods.nativeFeeRequired,
                getFeeSchedule: async () => { if (schedule === null) throw new Error('offline'); return schedule; } };
            assert.deepStrictEqual(await feeMethods.nativeFeeOutputs.call(sdk, WIRES[0], { payFeeInNativeCoin: false }), []);
        }
    });
});
