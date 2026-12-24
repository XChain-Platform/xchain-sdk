'use strict';

const assert = require('assert');
const Workflows = require('../../../../src/actions/workflows.js');
const Actions = require('../../../../src/actions/index.js');
const Utility = require('../../../../src/utils/utility.js');
const config = require('../../../../src/config.js');

const FAKE_WIF = 'L1rkA9mYRjVPVdvMuVbHRMX6SPHM7fNwCEfT3AV2qCGAmJ8wNfp';

function makeSdk(verdict, calls, readError) {
    const session = {
        address: 'source-address',
        deployChunk: async () => { calls.chunks++; return { txid: 'chunk' }; },
        deploy: async () => { calls.deploys++; return { indexed: { action_index: 99 } }; },
    };
    return {
        actions: new Actions({ config: config.getConfig(), util: new Utility() }),
        session: () => session,
        preflightContractLint: () => {},
        getDeployChunkGroup: async () => {
            calls.reads++;
            if (readError) throw readError;
            return { data: verdict };
        },
        getAction: async () => ({ data: [{ deployed_contract_index: 99, assembly_status: 'valid' }] }),
    };
}

describe('deployContract chunk-group consumption check', function () {
    it('blocks a consumed group before sending a carrier', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        const verdict = { consumed: true, consuming_action_index: 88 };
        const workflow = new Workflows(makeSdk(verdict, calls));
        await assert.rejects(
            workflow.deployContract(FAKE_WIF, { code: 'x'.repeat(20000), gasLimit: 100000 }),
            (error) => error.code === 'CHUNK_GROUP_CONSUMED' && error.consumingActionIndex === 88
        );
        assert.deepStrictEqual(calls, { reads: 1, chunks: 0, deploys: 0 });
    });

    it('preserves the send sequence for an unconsumed group', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        await new Workflows(makeSdk({ consumed: false }, calls)).deployContract(
            FAKE_WIF, { code: 'x'.repeat(20000), gasLimit: 100000 });
        assert.strictEqual(calls.reads, 1);
        assert.ok(calls.chunks > 0);
        assert.strictEqual(calls.deploys, 1);
    });

    it('does not look up an inline deploy', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        await new Workflows(makeSdk({ consumed: true }, calls)).deployContract(
            FAKE_WIF, { code: 'x', gasLimit: 1 });
        assert.strictEqual(calls.reads, 0);
        assert.strictEqual(calls.deploys, 1);
    });

    it('fails closed on a transient read error in block mode', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        const workflow = new Workflows(makeSdk(null, calls, new Error('offline')));
        await assert.rejects(
            workflow.deployContract(FAKE_WIF, { code: 'x'.repeat(20000), gasLimit: 100000 }),
            (error) => error.code === 'CHUNK_GROUP_UNVERIFIED'
        );
        assert.deepStrictEqual(calls, { reads: 1, chunks: 0, deploys: 0 });
    });
});

describe('deployContract chunk-group compatibility policy', function () {
    it('continues with a warning when an older explorer has no route', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        const missing = Object.assign(new Error('missing'), {
            code: 'EXPLORER_HTTP_404', details: { status: 404 }
        });
        const warnings = [];
        await new Workflows(makeSdk(null, calls, missing)).deployContract(
            FAKE_WIF, { code: 'x'.repeat(20000), gasLimit: 100000 }, [],
            { onWarning: warning => warnings.push(warning) });
        assert.strictEqual(calls.deploys, 1);
        assert.strictEqual(warnings[0].code, 'CHUNK_GROUP_CHECK_UNAVAILABLE');
    });

    it('continues on a read error only in warn mode', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        const warnings = [];
        await new Workflows(makeSdk(null, calls, new Error('offline'))).deployContract(
            FAKE_WIF, { code: 'x'.repeat(20000), gasLimit: 100000 }, [],
            { chunkGroupCheck: 'warn', onWarning: warning => warnings.push(warning) });
        assert.strictEqual(calls.deploys, 1);
        assert.strictEqual(warnings[0].code, 'CHUNK_GROUP_UNVERIFIED');
    });

    it('skips the lookup in off mode', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        await new Workflows(makeSdk({ consumed: true }, calls)).deployContract(
            FAKE_WIF, { code: 'x'.repeat(20000), gasLimit: 100000 }, [],
            { chunkGroupCheck: 'off' });
        assert.strictEqual(calls.reads, 0);
        assert.strictEqual(calls.deploys, 1);
    });

    it('does not block when the server says the rule is inactive', async function () {
        const calls = { reads: 0, chunks: 0, deploys: 0 };
        await new Workflows(makeSdk({ consumed: true, rule_active: false }, calls)).deployContract(
            FAKE_WIF, { code: 'x'.repeat(20000), gasLimit: 100000 });
        assert.strictEqual(calls.deploys, 1);
    });
});
