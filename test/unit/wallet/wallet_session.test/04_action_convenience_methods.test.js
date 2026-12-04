// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

const assert = require('assert');
const sinon = require('sinon');

const LifecycleManager = require('../../../../src/carrier/lifecycle_manager.js');
const WalletSession = require('../../../../src/utils/wallet_session.js');
const { XChainSDK, buildKeyProof } = require('../../../../index.js');

const WIF_MAINNET = 'KwDiBf89QgGbjEhKnhXJuH7LrciVrZi3qYjgd9M7rFU73NUBBy7N';

const fakeKeyInfo = {
    publicKeyHex: '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798',
    publicKey: Buffer.from('0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798', 'hex'),
    compressed: true
};
const KEY_PROOF_SEED = Buffer.alloc(32, 1);
const KEY_PROOF_PUB = '8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c';

function signingSession() {
    const sdk = new XChainSDK({ network: 'bitcoin-mainnet', compactTickers: false, preflight: false });
    const session = sdk.session(sdk.wallet.generateKeyPair().wif);
    sinon.stub(session, 'submit').callsFake(async actionData => actionData);
    return session;
}

function expectedProof(session, action, version, targetContractIndex, tick) {
    return buildKeyProof(KEY_PROOF_SEED, {
        network: 'mainnet', coin: 'BTC', source: session.address, action, version,
        targetContractIndex, tick,
    }).keyProof;
}

function makeSdk(overrides = {}) {
    let encoder = {
        getUTXOs: async (address) => ({ utxos: [{ txid: 'utxo1', vout: 0, value: 100000 }] })
    };
    return {
        wallet: {
            importWIF:     () => fakeKeyInfo,
            deriveAddress: () => 'mTestAddr123'
        },
        requireEncoder: () => encoder,
        getBalances:    async (addr, opts) => [{ tick: 'TOK', quantity: '100' }],
        getHistory:     async (addr, type, opts) => [{ action: 'SEND' }],
        getCredits:     async (addr, type, opts) => [{ credit: 1 }],
        getDebits:      async (addr, type, opts) => [{ debit: 1 }],
        getSends:       async (addr, type, opts) => [{ send: 1 }],
        getOrders:      async (addr, type, opts) => [{ order: 1 }],
        getSwaps:       async (addr, type, opts) => [{ swap: 1 }],
        getDispensers:  async (addr, type, opts) => [{ dispenser: 1 }],
        estimateFees:   async (actionData, enc) => ({ fee: 1000 }),
        ...overrides
    };
}

/*
 *  Action convenience methods
 */

describe('WalletSession', function () {
    let submitStub;
    beforeEach(function () {
        submitStub = sinon.stub(LifecycleManager.prototype, 'submitAction');
        submitStub.resolves({ txid: 'faketx1', status: 'broadcast', spentInputs: [{ txid: 'utxo1', vout: 0 }] });
    });
    afterEach(function () { sinon.restore(); });

    describe('action convenience methods', function () {
        let session;
        beforeEach(function () {
            session = new WalletSession(makeSdk(), WIF_MAINNET);
        });

        const actions = [
            ['send',     'SEND'],
            ['issue',    'ISSUE'],
            ['mint',     'MINT'],
            ['destroy',  'DESTROY'],
            ['transfer', 'SEND'],    // transfer maps to SEND
            ['order',    'ORDER'],
            ['swap',     'SWAP'],
            ['coinpay',  'COINPAY'],
            ['dispenser','DISPENSER'],
            ['dividend', 'DIVIDEND'],
            ['airdrop',  'AIRDROP'],
            ['sweep',    'SWEEP'],
            ['broadcast','BROADCAST'],
            ['message',  'MESSAGE'],
            ['file',     'FILE'],
            ['list',     'LIST'],
            ['link',     'LINK'],
            ['callback', 'CALLBACK'],
            ['sleep',    'SLEEP'],
            // 'address' method is shadowed by the this.address property set in constructor
            ['stake',    'STAKE'],
            ['unstake',  'UNSTAKE'],
            ['delegate', 'DELEGATE'],
            ['collect',  'COLLECT'],
            ['deploy',   'DEPLOY'],
            ['execute',  'EXECUTE'],
            ['deposit',  'DEPOSIT'],
            ['withdraw', 'WITHDRAW'],
        ];

        for (let [method, expectedAction] of actions) {
            it(method + '() calls submit with action=' + expectedAction, async function () {
                await session[method]({ tick: 'T' });
                let [actionData] = submitStub.lastCall.args;
                assert.strictEqual(actionData.action, expectedAction);
            });
        }
    });
});

describe('WalletSession key-claim proofs', function () {
    afterEach(function () { sinon.restore(); });

    it('stake() appends a source-bound STAKE v1 proof', async function () {
        const session = signingSession();
        const action = await session.stake(
            { version: 1, amount: '1', signingPubkey: KEY_PROOF_PUB }, {}, {}, KEY_PROOF_SEED);
        assert.strictEqual(action.params.keyProof, expectedProof(session, 'STAKE', 1));
    });

    it('stakeToContract() appends a source-bound STAKE v3 proof', async function () {
        const session = signingSession();
        const action = await session.stakeToContract({
            amount: '1', signingPubkey: KEY_PROOF_PUB, targetContractIndex: 7, tick: 'TOK',
        }, {}, {}, KEY_PROOF_SEED);
        assert.strictEqual(action.params.keyProof, expectedProof(session, 'STAKE', 3, '7', 'TOK'));
    });

    it('delegate() appends a source-bound DELEGATE v0 proof', async function () {
        const session = signingSession();
        const action = await session.delegate(
            { version: 0, newSigningPubkey: KEY_PROOF_PUB }, {}, {}, KEY_PROOF_SEED);
        assert.strictEqual(action.params.keyProof, expectedProof(session, 'DELEGATE', 0));
    });

    it('delegateForContract() appends a source-bound DELEGATE v1 proof', async function () {
        const session = signingSession();
        const action = await session.delegateForContract({
            newSigningPubkey: KEY_PROOF_PUB, targetContractIndex: 7, tick: 'TOK',
        }, {}, {}, KEY_PROOF_SEED);
        assert.strictEqual(action.params.keyProof, expectedProof(session, 'DELEGATE', 1, '7', 'TOK'));
    });

    it('refuses a seed that does not match the session key claim', async function () {
        const session = signingSession();
        await assert.rejects(
            session.stake({ version: 1, amount: '1', signingPubkey: 'a'.repeat(64) }, {}, {}, KEY_PROOF_SEED),
            error => error && error.code === 'SIGNING_KEY_MISMATCH');
    });

    it('refuses an encoder source that differs from the session address', async function () {
        const session = signingSession();
        await assert.rejects(
            session.delegate({ version: 0, newSigningPubkey: KEY_PROOF_PUB },
                { pubkey: '02' + '11'.repeat(32) }, {}, KEY_PROOF_SEED),
            error => error && error.code === 'KEY_PROOF_SOURCE_MISMATCH');
    });
});

describe('WalletSession', function () {
    let submitStub;
    beforeEach(function () {
        submitStub = sinon.stub(LifecycleManager.prototype, 'submitAction');
        submitStub.resolves({ txid: 'faketx1', status: 'broadcast', spentInputs: [{ txid: 'utxo1', vout: 0 }] });
    });
    afterEach(function () { sinon.restore(); });

    describe('action convenience methods', function () {
        let session;
        beforeEach(function () {
            session = new WalletSession(makeSdk(), WIF_MAINNET);
        });

        it('stakeToContract() forces VERSION=3', async function () {
            await session.stakeToContract({ AMOUNT: '100', TICK: 'TOK' });
            let [actionData] = submitStub.lastCall.args;
            assert.strictEqual(actionData.action, 'STAKE');
            assert.strictEqual(actionData.params.VERSION, '3');
            assert.strictEqual(actionData.params.TICK, 'TOK');
        });

        it('unstakeFromContract() forces VERSION=1', async function () {
            await session.unstakeFromContract({ TICK: 'TOK' });
            let [actionData] = submitStub.lastCall.args;
            assert.strictEqual(actionData.action, 'UNSTAKE');
            assert.strictEqual(actionData.params.VERSION, '1');
        });

        it('delegateForContract() forces VERSION=1', async function () {
            await session.delegateForContract({ TICK: 'TOK' });
            let [actionData] = submitStub.lastCall.args;
            assert.strictEqual(actionData.action, 'DELEGATE');
            assert.strictEqual(actionData.params.VERSION, '1');
        });

        it('price() submits a PRICE action (v1 user oracle, only SDK-encodable version)', async function () {
            await session.price({ coin: 'BTC', tick: 'PEPECASH', fiat: 'USD', value: '1.50000000', fee: '0' });
            let [actionData] = submitStub.lastCall.args;
            assert.strictEqual(actionData.action, 'PRICE');
            assert.strictEqual(actionData.params.tick, 'PEPECASH');
        });
    });
});
