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
 * XChain Platform SDK - Native-coin fee quote tests
 *
 * Covers the client side of the native-coin fee pre-validation flow:
 *   - ExplorerClient.getFeeQuote / getFeeSchedule URL + query encoding
 *   - XChainSDK.quoteNativeFee (action/params split)
 *   - XChainSDK.estimateFees({ payFeeInNativeCoin }) output sizing + hard refusal
 *
 ********************************************************************/

'use strict';

const { expect } = require('chai');
const nock = require('nock');
const ExplorerClient = require('../../../src/clients/explorer.js');
const { XChainSDK } = require('../../../index.js');
const coins = require('../../../src/coins');
const { parseCoinCode } = require('../../../src/utils/endpoints.js');

let makeSdk;

describe('Native-coin fee quote (client)', function () {

    const BASE = 'http://explorer.test:8080';

    afterEach(function () { nock.cleanAll(); });

    describe('ExplorerClient', function () {
        let client;
        beforeEach(function () {
            client = new ExplorerClient({ network: 'bitcoin-regtest', explorerUrl: 'explorer.test', explorerPort: 8080, retry: false });
        });

        it('getFeeQuote hits /{COIN}/api/feequote with encoded action/params/source', async function () {
            nock(BASE).get('/RBTC/api/feequote')
                .query({ action: 'ISSUE', params: '0|NEWTICK', source: 'src1' })
                .reply(200, { supported: true, valid: true, requiredFeeSats: 2000, requiredFeeSatsExact: "2000", feeDestination: 'feeDest' });
            let q = await client.getFeeQuote({ action: 'ISSUE', params: ['0', 'NEWTICK'], source: 'src1' });
            expect(q).to.include({ supported: true, valid: true, requiredFeeSats: 2000, requiredFeeSatsExact: "2000" });
        });

        it('getFeeQuote accepts a pre-joined pipe string + feeOutputSats', async function () {
            nock(BASE).get('/RBTC/api/feequote')
                .query({ action: 'ISSUE', params: '0|NEWTICK', feeOutputSats: '1899' })
                .reply(200, { supported: true, valid: false, error: 'too small' });
            let q = await client.getFeeQuote({ action: 'ISSUE', params: '0|NEWTICK', feeOutputSats: 1899 });
            expect(q.valid).to.equal(false);
        });

        it('getFeeSchedule hits /{COIN}/api/feeschedule', async function () {
            nock(BASE).get('/RBTC/api/feeschedule').reply(200, { nativeFeeEnabled: true, feeDestination: 'feeDest' });
            let s = await client.getFeeSchedule();
            expect(s.nativeFeeEnabled).to.equal(true);
        });
    });
});

describe('Native-coin fee quote (client)', function () {
    afterEach(function () { nock.cleanAll(); });

    describe('XChainSDK', function () {

        // A REAL encoder-shaped answer: one unsigned input, a zero-value carrier, and
        // change back to the funding script. estimateFees now runs the same fail-closed
        // reconcile gate submitAction does, so a placeholder string is no longer a
        // usable stand-in for what the encoder returns.
        function estimatePsbtHex() {
            const bitcoin = require('bitcoinjs-lib');
            const ecc = require('@bitcoinerlab/secp256k1');
            const { ECPairFactory } = require('ecpair');
            bitcoin.initEccLib(ecc);
            const net = bitcoin.networks.regtest;
            const kp = ECPairFactory(ecc).makeRandom({ network: net });
            const script = bitcoin.payments.p2wpkh({ pubkey: Buffer.from(kp.publicKey), network: net }).output;
            const psbt = new bitcoin.Psbt({ network: net });
            psbt.addInput({ hash: 'aa'.repeat(32), index: 0, witnessUtxo: { script, value: 100000 } });
            psbt.addOutput({ script: bitcoin.script.compile([bitcoin.opcodes.OP_RETURN, Buffer.from('58434841494e', 'hex')]), value: 0 });
            psbt.addOutput({ script, value: 99000 });
            return psbt.toHex();
        }

        makeSdk = function (quote) {
            let sdk = new XChainSDK({ network: 'bitcoin-regtest' });
            sdk.explorer = {
                coin: 'RBTC',
                _seen: null,
                getFeeQuote: async function (args) { this._seen = args; return Object.assign({ supported: true, valid: true, requiredFeeSats: 2000, requiredFeeSatsExact: "2000", feeDestination: 'feeDest' }, quote || {}); }
            };
            sdk.encoder = {
                _seen: null,
                estimateFee: async function (params) { this._seen = params; return { fee: 1000, encoding: 'OP_RETURN', psbt: estimatePsbtHex() }; }
            };
            return sdk;
        };

        it('quoteNativeFee splits ACTION off the wire params', async function () {
            let sdk = makeSdk();
            let q = await sdk.quoteNativeFee({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { source: 'src1' });
            expect(sdk.explorer._seen.action).to.equal('ISSUE');
            expect(sdk.explorer._seen.params).to.be.an('array');
            expect(sdk.explorer._seen.params[0]).to.match(/^\d+$/); // leading VERSION/FORMAT, not the action name
            expect(sdk.explorer._seen.source).to.equal('src1');
            expect(q).to.have.property('actionString');
        });
    });
});

describe('Native-coin fee quote (client)', function () {
    afterEach(function () { nock.cleanAll(); });

    describe('XChainSDK', function () {

        // A client re-quoting a fee it composed earlier holds the exact bytes it is
        // about to broadcast. Re-deriving them from the form params it started with would price
        // a second, independently built action, so the same call takes the string directly.
        it('quoteNativeFee accepts an already-formatted action string', async function () {
            let sdk = makeSdk();
            let composed = sdk.actions.createAction({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } });
            let q = await sdk.quoteNativeFee(composed.actionString, { source: 'src1' });
            expect(sdk.explorer._seen.action).to.equal('ISSUE');
            expect(sdk.explorer._seen.params).to.deep.equal(composed.actionString.split('|').slice(1));
            expect(sdk.explorer._seen.source).to.equal('src1');
            expect(q.actionString).to.equal(composed.actionString);
        });

        it('quoteNativeFee asks the same question either way (string or actionData)', async function () {
            let fromData = makeSdk();
            let actionData = { action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } };
            await fromData.quoteNativeFee(actionData);
            let fromString = makeSdk();
            await fromString.quoteNativeFee(fromData.actions.createAction(actionData).actionString);
            expect(fromString.explorer._seen).to.deep.equal(fromData.explorer._seen);
        });
    });
});

describe('Native-coin fee quote (client)', function () {
    afterEach(function () { nock.cleanAll(); });

    describe('XChainSDK', function () {
        it('estimateFees({ payFeeInNativeCoin }) adds a FEE_DESTINATION output sized to the quote', async function () {
            let sdk = makeSdk();
            let r = await sdk.estimateFees({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { payFeeInNativeCoin: true, pubkey: 'pk', change: 'src1' });
            let outs = sdk.encoder._seen.customOutputs;
            expect(outs).to.be.an('array').with.length(1);
            expect(outs[0]).to.deep.equal({ address: 'feeDest', value: 2000 });
            expect(r.nativeFeeQuote).to.include({ requiredFeeSats: 2000, requiredFeeSatsExact: "2000" });
        });

        it('estimateFees merges the native output with caller-supplied customOutputs', async function () {
            let sdk = makeSdk();
            await sdk.estimateFees({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } },
                { payFeeInNativeCoin: true, pubkey: 'pk', change: 'src1', customOutputs: [{ address: 'extra', value: 5 }] });
            let outs = sdk.encoder._seen.customOutputs;
            expect(outs).to.have.length(2);
            expect(outs.map(o => o.address)).to.have.members(['extra', 'feeDest']);
        });

        // DEPLOY/EXECUTE are priced from the indexer's gas schedule with no VM dry-run, so
        // their quote is payable but carries NO verdict (valid:null). That must size the output
        // like any other quote: refusing anything short of valid:true would re-block the actions
        // on LTC/DOGE, where a native output is the only way to pay a protocol fee at all.
        it('estimateFees sizes the output from a verdict-free (valid:null) static quote', async function () {
            let sdk = makeSdk({ supported: true, valid: null, staticQuote: true, validated: false, requiredFeeSats: 1000100, requiredFeeSatsExact: "1000100" });
            let r = await sdk.estimateFees({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } },
                { payFeeInNativeCoin: true, maxNativeFeeSats: '1000100', pubkey: 'pk', change: 'src1' });
            expect(sdk.encoder._seen.customOutputs).to.deep.equal([{ address: 'feeDest', value: 1000100 }]);
            expect(r.nativeFeeQuote.valid).to.equal(null);
            expect(r.nativeFeeQuote.staticQuote).to.equal(true);
        });

        // A metered EXECUTE whose dry run did not finish gets the indexer's no-verdict answer,
        // which carries no amount. The SDK must refuse it rather than size a base-only output.
        it('estimateFees refuses a no-verdict metered EXECUTE quote', async function () {
            let sdk = makeSdk({ supported: true, valid: null, noVerdict: true, retryable: true, validated: false,
                requiredFeeSats: undefined, requiredFeeSatsExact: undefined,
                error: 'fee quote produced no verdict (the dry-run did not finish: handler threw: x); retry shortly' });
            let err = null;
            try {
                await sdk.estimateFees({ action: 'EXECUTE', params: {
                    contractActionIndex: 6441, method: 'spin', params: ['10000000'] } },
                    { payFeeInNativeCoin: true, pubkey: 'pk', change: 'src1' });
            } catch (e) { err = e; }
            expect(err, 'a no-verdict EXECUTE quote must not be paid').to.not.equal(null);
            expect(sdk.encoder._seen).to.equal(null);
        });
    });
});

describe('Native-coin fee quote (client)', function () {
    afterEach(function () { nock.cleanAll(); });

    describe('XChainSDK', function () {
        it('estimateFees refuses (throws) when the quote is unsupported', async function () {
            let sdk = makeSdk({ supported: false, valid: false, error: 'not supported' });
            let threw = false;
            try { await sdk.estimateFees({ action: 'SEND', params: { tick: 'T', amount: '1', destination: 'mfcGAzvis9JQAb6avB6WBGiGrgWzLxuGaC' } }, { payFeeInNativeCoin: true, pubkey: 'pk', change: 'src1' }); }
            catch (e) { threw = true; expect(e.code).to.equal('NATIVE_FEE_UNSUPPORTED'); }
            expect(threw, 'expected estimateFees to throw').to.equal(true);
        });

        it('estimateFees refuses (throws) when the oracle price is stale/invalid', async function () {
            let sdk = makeSdk({ supported: true, valid: false, error: 'no current oracle price for BTC/USD (missing or stale beyond 1800s)' });
            let threw = false;
            try { await sdk.estimateFees({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { payFeeInNativeCoin: true, pubkey: 'pk', change: 'src1' }); }
            catch (e) { threw = true; expect(e.code).to.equal('NATIVE_FEE_INVALID'); }
            expect(threw, 'expected estimateFees to throw').to.equal(true);
        });

        // Regression: a shared explorer that doesn't serve this coin can answer 200 with an
        // HTML page or an error envelope; neither is a quote, and silently treating it as one
        // built a doomed tx with no fee output (forfeits the fee on-chain).
        it('quoteNativeFee hard-fails on a non-JSON (HTML) explorer response', async function () {
            let sdk = makeSdk();
            sdk.explorer.getFeeQuote = async () => '<!DOCTYPE html><html><body>404</body></html>';
            let threw = false;
            try { await sdk.quoteNativeFee({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { source: 'src1' }); }
            catch (e) { threw = true; expect(e.code).to.equal('EXPLORER_BAD_FEEQUOTE'); }
            expect(threw, 'expected quoteNativeFee to throw').to.equal(true);
        });

        it('quoteNativeFee hard-fails on an error envelope without a supported flag', async function () {
            let sdk = makeSdk();
            sdk.explorer.getFeeQuote = async () => ({ error: 'indexer not ready' });
            let threw = false;
            try { await sdk.quoteNativeFee({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { source: 'src1' }); }
            catch (e) { threw = true; expect(e.code).to.equal('EXPLORER_BAD_FEEQUOTE'); expect(e.message).to.include('indexer not ready'); }
            expect(threw, 'expected quoteNativeFee to throw').to.equal(true);
        });

        it('estimateFees({ payFeeInNativeCoin }) propagates the malformed-quote refusal', async function () {
            let sdk = makeSdk();
            sdk.explorer.getFeeQuote = async () => null;
            let threw = false;
            try { await sdk.estimateFees({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { payFeeInNativeCoin: true, pubkey: 'pk', change: 'src1' }); }
            catch (e) { threw = true; expect(e.code).to.equal('EXPLORER_BAD_FEEQUOTE'); }
            expect(threw, 'expected estimateFees to throw').to.equal(true);
        });
    });
});

describe('Native-coin fee quote (client)', function () {
    afterEach(function () { nock.cleanAll(); });

    describe('XChainSDK', function () {
        // The indexer admission cap answers busy:true, retryable:true under transient load;
        // quoteNativeFee retries once before callers surface a hard NATIVE_FEE_INVALID.
        it('quoteNativeFee retries once on a busy/retryable quote and returns the retry result', async function () {
            let sdk = makeSdk();
            let calls = 0;
            sdk.explorer.getFeeQuote = async () => (++calls === 1)
                ? { supported: true, valid: false, busy: true, retryable: true, error: 'fee quote busy' }
                : { supported: true, valid: true, requiredFeeSats: 2000, requiredFeeSatsExact: "2000", feeDestination: 'feeDest' };
            let q = await sdk.quoteNativeFee({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { source: 'src1', busyRetryDelayMs: 1 });
            expect(calls).to.equal(2);
            expect(q).to.include({ valid: true, requiredFeeSats: 2000, requiredFeeSatsExact: "2000" });
        });

        it('quoteNativeFee retries only once: a still-busy retry is returned as-is', async function () {
            let sdk = makeSdk();
            let calls = 0;
            sdk.explorer.getFeeQuote = async () => { calls++; return { supported: true, valid: false, busy: true, retryable: true, error: 'fee quote busy' }; };
            let q = await sdk.quoteNativeFee({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { source: 'src1', busyRetryDelayMs: 1 });
            expect(calls).to.equal(2);
            expect(q).to.include({ valid: false, busy: true, retryable: true });
        });

        it('quoteNativeFee does not retry a non-busy invalid quote', async function () {
            let sdk = makeSdk();
            let calls = 0;
            sdk.explorer.getFeeQuote = async () => { calls++; return { supported: true, valid: false, error: 'insufficient funds' }; };
            let q = await sdk.quoteNativeFee({ action: 'SEND', params: { tick: 'T', amount: '1', destination: 'mfcGAzvis9JQAb6avB6WBGiGrgWzLxuGaC' } }, { source: 'src1', busyRetryDelayMs: 1 });
            expect(calls).to.equal(1);
            expect(q.valid).to.equal(false);
        });

        it('quoteNativeFee validates the retry response shape too', async function () {
            let sdk = makeSdk();
            let calls = 0;
            sdk.explorer.getFeeQuote = async () => (++calls === 1)
                ? { supported: true, valid: false, busy: true, retryable: true, error: 'fee quote busy' }
                : '<!DOCTYPE html><html><body>502</body></html>';
            let threw = false;
            try { await sdk.quoteNativeFee({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { source: 'src1', busyRetryDelayMs: 1 }); }
            catch (e) { threw = true; expect(e.code).to.equal('EXPLORER_BAD_FEEQUOTE'); }
            expect(threw, 'expected quoteNativeFee to throw').to.equal(true);
        });

        it('estimateFees without payFeeInNativeCoin adds no native output', async function () {
            let sdk = makeSdk();
            await sdk.estimateFees({ action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } }, { pubkey: 'pk', change: 'src1' });
            expect(sdk.encoder._seen.customOutputs).to.deep.equal([]);
        });
    });
});

const ISSUE = { action: 'ISSUE', params: { tick: 'NEWTICK', description: 'x' } };
// The stub explorer carries the connected chain the way the real client sets explorer.coin
function onChain(coin, quote) {
    let sdk = makeSdk(Object.assign({ feeDestination: pinnedFeeDest(coin) }, quote || {}));
    sdk.explorer.coin = coin;
    return sdk;
}
// The consensus-pinned fee address an honest node quotes for a route coin
function pinnedFeeDest(coin) {
    const plane = parseCoinCode(coin);
    return coins.getCoinConfig(plane.coin, plane.network).addresses.FEE_DESTINATION;
}
async function refusal(p) {
    try { await p; } catch (e) { return e; }
    return null;
}

describe('Native-coin fee quote (client) on a native-fee chain', function () {
    afterEach(function () { nock.cleanAll(); });

    it('estimateFees adds the fee output on DOGE when the caller passes no flag', async function () {
        let sdk = onChain('RDOGE');
        let r = await sdk.estimateFees(ISSUE, { pubkey: 'pk', change: 'src1' });
        expect(sdk.explorer._seen, 'the quote must be requested').to.not.equal(null);
        expect(sdk.encoder._seen.customOutputs).to.deep.equal([{ address: pinnedFeeDest('RDOGE'), value: 2000 }]);
        expect(r.nativeFeeQuote).to.include({ requiredFeeSats: 2000, requiredFeeSatsExact: "2000" });
    });

    it('estimateFees adds the fee output on LTC when the caller passes no flag', async function () {
        let sdk = onChain('LTC');
        await sdk.estimateFees(ISSUE, { pubkey: 'pk', change: 'src1' });
        expect(sdk.encoder._seen.customOutputs).to.deep.equal([{ address: pinnedFeeDest('LTC'), value: 2000 }]);
    });

    it('estimateFees honours an explicit payFeeInNativeCoin:false on DOGE', async function () {
        let sdk = onChain('DOGE');
        await sdk.estimateFees(ISSUE, { payFeeInNativeCoin: false, pubkey: 'pk', change: 'src1' });
        expect(sdk.explorer._seen, 'no quote is requested on an explicit opt-out').to.equal(null);
        expect(sdk.encoder._seen.customOutputs).to.deep.equal([]);
    });

    it('estimateFees adds nothing and asks for no quote on BTC with no flag', async function () {
        let sdk = onChain('BTC');
        await sdk.estimateFees(ISSUE, { pubkey: 'pk', change: 'src1' });
        expect(sdk.explorer._seen).to.equal(null);
        expect(sdk.encoder._seen.customOutputs).to.deep.equal([]);
    });
});

describe('Native-coin fee quote (client) on a native-fee chain', function () {
    afterEach(function () { nock.cleanAll(); });

    it('estimateFees builds without an output on a DOGE node whose native fees are off', async function () {
        for (const feeDestination of [null, 'XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX']) {
            let sdk = onChain('RDOGE', { supported: false, valid: false, feeDestination,
                error: 'native coin fee not enabled (no FEE_DESTINATION configured)' });
            await sdk.estimateFees(ISSUE, { pubkey: 'pk', change: 'src1' });
            expect(sdk.encoder._seen.customOutputs, String(feeDestination)).to.deep.equal([]);
        }
    });

    it('estimateFees still refuses a denied action under the DOGE chain default, naming the opt-out', async function () {
        let sdk = onChain('RDOGE', { supported: false, valid: false, denied: true, feeDestination: 'feeDest',
            error: 'native fee pre-flight not supported for XEXEC' });
        let err = await refusal(sdk.estimateFees(ISSUE, { pubkey: 'pk', change: 'src1' }));
        expect(err, 'a denied quote must refuse').to.exist;
        expect(err.code).to.equal('NATIVE_FEE_UNSUPPORTED');
        expect(err.message).to.match(/payFeeInNativeCoin:false/);
        expect(sdk.encoder._seen, 'nothing reaches the encoder').to.equal(null);
    });

    it('estimateFees with an explicit opt-in still refuses a node whose native fees are off', async function () {
        let sdk = onChain('RDOGE', { supported: false, valid: false, feeDestination: null, error: 'not enabled' });
        let err = await refusal(sdk.estimateFees(ISSUE, { payFeeInNativeCoin: true, pubkey: 'pk', change: 'src1' }));
        expect(err).to.exist;
        expect(err.code).to.equal('NATIVE_FEE_UNSUPPORTED');
    });

    it('estimateFees and nativeFeeOutputs agree on the outputs for the same chain and flag', async function () {
        for (const [coin, opts] of [['RDOGE', {}], ['LTC', {}], ['BTC', {}], ['DOGE', { payFeeInNativeCoin: false }], ['BTC', { payFeeInNativeCoin: true }]]) {
            let a = onChain(coin);
            await a.estimateFees(ISSUE, Object.assign({ pubkey: 'pk', change: 'src1' }, opts));
            let b = onChain(coin);
            let outs = await b.nativeFeeOutputs(ISSUE, opts);
            expect(a.encoder._seen.customOutputs, coin + ' ' + JSON.stringify(opts)).to.deep.equal(outs);
        }
    });
});
