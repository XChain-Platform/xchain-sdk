// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

'use strict';

const assert = require('assert');
const sinon = require('sinon');
const Workflows = require('../../../../src/actions/workflows.js');
const Actions = require('../../../../src/actions/index.js');
const Utility = require('../../../../src/utils/utility.js');
const config = require('../../../../src/config.js');

const FAKE_WIF = 'L1rkA9mYRjVPVdvMuVbHRMX6SPHM7fNwCEfT3AV2qCGAmJ8wNfp';

// Tests

//  deployContract() - chunked assembler pre-flight
//
//  planDeploy sizes only the INLINE DEPLOY. Without a Phase-2 pre-flight an
//  oversized constructor param is only discovered AFTER every paid v4
//  carrier is on chain, so the fees are spent on a deploy that can never
//  assemble. These pin the pre-flight to the exact composed assembler.
// Fake SDK carrying a REAL Actions instance, because the pre-flight
// measures the canonical composed action string, not an estimate.
function makeChunkSdk(calls, wholeCodeQuote = {
    supported: true, valid: null, staticQuote: true, validated: false,
}) {
    const session = {
        deployChunk: async (p) => { calls.chunks.push(p); return { txid: 'chunk_tx' }; },
        deploy:      async (p) => { calls.deploys.push(p); return { txid: 'deploy_tx', indexed: { action_index: 99 } }; },
    };
    return {
        actions: new Actions({ config: config.getConfig(), util: new Utility() }),
        session: () => session,
        // The chunked path resolves the contract through the explorer, so the
        // fake has to answer an action detail: this one is the sequential case
        // (the group was complete at the assembler, contract index = A).
        getAction: async () => ({ data: [{ action_index: 99, deployed_contract_index: 99, assembly_status: 'valid' }] }),
        preflightContractLint: (...args) => {
            if (!calls.preflights) calls.preflights = [];
            calls.preflights.push(args);
        },
        quoteNativeFee: async (...args) => {
            if (!calls.quotes) calls.quotes = [];
            calls.quotes.push(args);
            return typeof wholeCodeQuote === 'function'
                ? await wholeCodeQuote(...args) : wholeCodeQuote;
        },
    };
}

describe('Workflows', function () {

    afterEach(() => sinon.restore());

    describe('deployContract() chunked assembler pre-flight', function () {
        it('rejects an over-cap assembler BEFORE broadcasting any carrier', async function () {
            const calls = { chunks: [], deploys: [] };
            const wf = new Workflows(makeChunkSdk(calls));
            let err;
            try {
                await wf.deployContract(FAKE_WIF, {
                    code: 'x'.repeat(7000),
                    gasLimit: 100000,
                    constructorParams: ['y'.repeat(8200)],
                });
            } catch (e) { err = e; }
            assert.ok(err, 'an assembler over MAX_ACTION_DATA_LENGTH must throw');
            assert.match(err.message, /exceeds MAX_ACTION_DATA_LENGTH/);
            assert.strictEqual(calls.chunks.length, 0, 'no carrier fee may be spent on an undeployable plan');
            assert.strictEqual(calls.deploys.length, 0);
        });
    });
});

function registerNormalChunkedDeployTest() {
    it('still runs a normal chunked deploy whose assembler fits', async function () {
        const calls = { chunks: [], deploys: [] };
        const wf = new Workflows(makeChunkSdk(calls));
        const out = await wf.deployContract(FAKE_WIF, {
            code: 'x'.repeat(20000),
            gasLimit: 100000,
            constructorParams: ['a'],
        });
        assert.ok(calls.chunks.length > 1, 'should carry the source in ordered slices');
        assert.strictEqual(calls.deploys.length, 1);
        assert.strictEqual(calls.deploys[0].version, '2');
        assert.strictEqual(calls.preflights[0][0].GAS_LIMIT, 100000);
        assert.strictEqual(calls.quotes.length, 1);
        assert.deepStrictEqual(calls.quotes[0][0], {
            action: 'DEPLOY',
            params: { code: 'x'.repeat(20000), gasLimit: 100000, constructorParams: ['a'] },
        });
        assert.strictEqual(out.deploy.txid, 'deploy_tx');
    });
}

function registerLoadRefusalTest() {
    it('passes through the indexer whole-source load refusal before publishing a carrier', async function () {
        const calls = { chunks: [], deploys: [] };
        const quote = {
            supported: true,
            valid: false,
            staticQuote: true,
            validated: false,
            xchainFee: null,
            error: 'invalid: CODE_ENCODING (contract needs more than 250000 gas to load)',
        };
        let error;
        try {
            await new Workflows(makeChunkSdk(calls, quote)).deployContract(FAKE_WIF, {
                code: 'x'.repeat(20000), gasLimit: 250000,
            });
        } catch (e) { error = e; }
        assert.ok(error);
        assert.match(error.message, /contract needs more than 250000 gas to load/);
        assert.strictEqual(error.quote, quote);
        assert.strictEqual(calls.quotes.length, 1);
        assert.deepStrictEqual(calls.chunks, []);
        assert.deepStrictEqual(calls.deploys, []);
    });
}

function registerBusyQuoteTest() {
    it('passes through the final busy answer and asks the caller to try again', async function () {
        const calls = { chunks: [], deploys: [] };
        const quote = {
            supported: true,
            valid: false,
            busy: true,
            retryable: true,
            retryAfterMs: 2500,
            error: 'fee quote busy (the isolated contract load check did not finish); retry shortly',
        };
        let error;
        try {
            await new Workflows(makeChunkSdk(calls, quote)).deployContract(FAKE_WIF, {
                code: 'x'.repeat(20000), gasLimit: 250000,
            });
        } catch (e) { error = e; }
        assert.ok(error);
        assert.strictEqual(error.code, 'DEPLOY_QUOTE_BUSY');
        assert.strictEqual(error.quote, quote);
        assert.strictEqual(error.retryAfterMs, 2500);
        assert.deepStrictEqual(calls.chunks, []);
    });
}

async function quoteOutcome(answer) {
    const calls = { chunks: [], deploys: [] };
    const warnings = [];
    let error = null;
    try {
        await new Workflows(makeChunkSdk(calls, answer)).deployContract(FAKE_WIF, {
            code: 'x'.repeat(20000), gasLimit: 250000,
        }, undefined, { onWarning: warning => warnings.push(warning) });
    } catch (caught) { error = caught; }
    return { calls, warnings, error };
}

function assertStopped(result, code = 'DEPLOY_QUOTE_REFUSED') {
    assert.ok(result.error);
    assert.strictEqual(result.error.code, code);
    assert.deepStrictEqual(result.calls.chunks, []);
    assert.deepStrictEqual(result.calls.deploys, []);
}

function registerFinalQuoteRefusalTests() {
    it('stops on the final denied unsupported DEPLOY answer', async function () {
        const result = await quoteOutcome({
            supported: false, denied: true, valid: false,
            error: 'native fee pre-flight not supported for DEPLOY',
        });
        assertStopped(result);
    });

    it('continues only for the exact native-fee-disabled XCHAIN fallback', async function () {
        const result = await quoteOutcome({
            supported: false, valid: false, feeDestination: null,
            error: 'native coin fee not enabled (no FEE_DESTINATION configured)',
        });
        assert.strictEqual(result.error, null);
        assert.ok(result.calls.chunks.length > 0);
        assert.strictEqual(result.calls.deploys.length, 1);
        assert.deepStrictEqual(result.warnings.map(w => w.code), ['DEPLOY_FEE_XCHAIN']);
    });

    it('stops when an unsupported answer merely resembles the XCHAIN fallback', async function () {
        const result = await quoteOutcome({
            supported: false, valid: false, feeDestination: null,
            error: 'native fee pre-flight not supported for DEPLOY',
        });
        assertStopped(result);
    });

    it('stops on the final pre-launch DEPLOY refusal', async function () {
        const result = await quoteOutcome({
            supported: true, valid: false,
            error: 'not admitted before network contract launch',
        });
        assertStopped(result);
    });

    it('stops on the final oracle-price refusal', async function () {
        const result = await quoteOutcome({
            supported: true, valid: false, staticQuote: true, validated: false,
            error: 'no current oracle price for XCHAIN/USD (missing or stale beyond 3600s)',
        });
        assertStopped(result);
    });

    it('reports admission-cap busy as retryable before publishing a carrier', async function () {
        const result = await quoteOutcome({
            supported: true, valid: false, busy: true, retryable: true,
            error: 'fee quote busy (8 quotes already pending); retry shortly',
        });
        assertStopped(result, 'DEPLOY_QUOTE_BUSY');
    });
}

function registerUnknownQuoteTests() {
    it('stops on the RPC indexer-not-ready envelope', async function () {
        const result = await quoteOutcome({
            error: 'indexer not ready', code: 'INDEXER_NOT_READY', retryable: true,
        });
        assertStopped(result, 'DEPLOY_QUOTE_UNKNOWN');
    });

    it('stops on the RPC internal-error envelope', async function () {
        const result = await quoteOutcome({
            error: 'failed to compute fee quote', code: 'INDEXER_INTERNAL',
        });
        assertStopped(result, 'DEPLOY_QUOTE_UNKNOWN');
    });

    it('stops on an unknown unverified answer', async function () {
        const result = await quoteOutcome({ supported: true, valid: null });
        assertStopped(result, 'DEPLOY_QUOTE_UNKNOWN');
    });

    it('stops on no quote object', async function () {
        const result = await quoteOutcome(null);
        assertStopped(result, 'DEPLOY_QUOTE_UNKNOWN');
    });
}

function registerMissingQuoteRouteTests() {
    it('continues on an explicit 404 proving an old explorer lacks the route', async function () {
        const missing = new Error('Explorer returned HTTP 404 for /feequote');
        missing.code = 'EXPLORER_HTTP_404';
        missing.details = { status: 404 };
        const result = await quoteOutcome(async () => { throw missing; });
        assert.strictEqual(result.error, null);
        assert.ok(result.calls.chunks.length > 0);
        assert.deepStrictEqual(result.warnings.map(w => w.code), ['DEPLOY_QUOTE_UNAVAILABLE']);
    });

    it('continues on an explicit 501 proving an old indexer lacks the method', async function () {
        const missing = new Error('Explorer returned HTTP 501 for /feequote');
        missing.code = 'EXPLORER_HTTP_501';
        missing.details = { status: 501 };
        const result = await quoteOutcome(async () => { throw missing; });
        assert.strictEqual(result.error, null);
        assert.ok(result.calls.chunks.length > 0);
        assert.deepStrictEqual(result.warnings.map(w => w.code), ['DEPLOY_QUOTE_UNAVAILABLE']);
    });
}

function registerQuoteFailureTests() {
    it('stops on a quote network failure', async function () {
        const unavailable = new Error('Explorer request failed');
        unavailable.code = 'EXPLORER_NETWORK';
        const result = await quoteOutcome(async () => { throw unavailable; });
        assert.strictEqual(result.error, unavailable);
        assert.deepStrictEqual(result.calls.chunks, []);
    });

    it('stops on a quote timeout', async function () {
        const timeout = new Error('Explorer request timed out');
        timeout.code = 'EXPLORER_TIMEOUT';
        const result = await quoteOutcome(async () => { throw timeout; });
        assert.strictEqual(result.error, timeout);
        assert.deepStrictEqual(result.calls.chunks, []);
    });
}

describe('Workflows', function () {

    afterEach(() => sinon.restore());

    describe('deployContract() chunked assembler pre-flight', function () {
        registerNormalChunkedDeployTest();
        registerLoadRefusalTest();
        registerBusyQuoteTest();
        registerFinalQuoteRefusalTests();
        registerUnknownQuoteTests();
        registerMissingQuoteRouteTests();
        registerQuoteFailureTests();
    });
});

describe('Workflows', function () {

    afterEach(() => sinon.restore());

    describe('deployContract() chunked assembler pre-flight', function () {
        it('pre-flights the v3 (staking) assembler on the same path', async function () {
            const calls = { chunks: [], deploys: [] };
            const wf = new Workflows(makeChunkSdk(calls));
            await wf.deployContract(FAKE_WIF, {
                code: 'x'.repeat(20000),
                gasLimit: 100000,
                constructorParams: ['a'],
                cooldownBlocks: 100,
                slashDestination: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
            });
            assert.strictEqual(calls.deploys[0].version, '3');
            assert.strictEqual(calls.deploys[0].cooldownBlocks, 100);
        });
    });
});

describe('Workflows', function () {

    afterEach(() => sinon.restore());

    describe('deployContract() chunked assembler pre-flight', function () {
        // A slashDestination with no cooldownBlocks is a config the INLINE deploy
        // refuses (validator: 'SLASH_DESTINATION requires COOLDOWN_BLOCKS', the same
        // rule the indexer applies). The chunked path must refuse it too: a staking
        // gate that reads cooldownBlocks alone drops the destination out of the
        // assembler params and deploys the contract as a non-stakeable v2, with no
        // refusal at all. Source size may not decide whether a staking config is
        // legal, and the refusal has to land before any carrier fee is spent.
        it('refuses a slashDestination with no cooldown, as the inline path does', async function () {
            const calls = { chunks: [], deploys: [] };
            const wf = new Workflows(makeChunkSdk(calls));
            let err;
            try {
                await wf.deployContract(FAKE_WIF, {
                    code: 'x'.repeat(20000),
                    gasLimit: 100000,
                    slashDestination: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh',
                });
            } catch (e) { err = e; }
            assert.ok(err, 'a chunked deploy must refuse the config the inline deploy refuses');
            assert.match(err.message, /SLASH_DESTINATION requires COOLDOWN_BLOCKS/);
            assert.strictEqual(calls.chunks.length, 0, 'no carrier fee may be spent on a config that cannot deploy');
            assert.strictEqual(calls.deploys.length, 0);
        });
    });
});
