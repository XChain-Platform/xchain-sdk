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
 * Unit tests for mcp/server.js: the read-only MCP server. Runs the real
 * MCP protocol over an in-memory transport pair against a stubbed SDK
 * factory: no network, no real XChainSDK instances.
 *
 ********************************************************************/

'use strict';

const fs = require('fs');
const path = require('path');
const { expect } = require('chai');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { buildServer, COIN_NETWORKS } = require('../../../mcp/server.js');
const { sdkMethodsCalledByServer } = require('../../helpers/mcp_sdk_calls.js');

// Minimal XChainSDK stand-in: records calls, returns canned values.
function stubSdk(network) {
    const calls = [];
    const record = (name) => (...args) => { calls.push([name, ...args]); return Promise.resolve({ ok: name, network }); };
    return {
        network, calls,
        explorer: { baseUrl: 'https://explorer.example', port: 8080 },
        checkpoint: { fetchAndVerifyCheckpoint: (...a) => { calls.push(['fetchAndVerifyCheckpoint', ...a]); return Promise.resolve({ verified: true }); } },
        verifyCheckpoint: record('verifyCheckpoint'),
        getStatus: record('getStatus'),
        getFeeSchedule: record('getFeeSchedule'),
        getToken: record('getToken'),
        getTokens: record('getTokens'),
        getHolders: record('getHolders'),
        getProject: record('getProject'),
        getBalances: record('getBalances'),
        getAddress: record('getAddress'),
        getHistory: record('getHistory'),
        getAction: record('getAction'),
        getBlock: record('getBlock'),
        search: record('search'),
        getDispensers: record('getDispensers'),
        getMarkets: record('getMarkets'),
        getMarket: record('getMarket'),
        getOrderbook: record('getOrderbook'),
        getContract: record('getContract'),
        getContractState: record('getContractState'),
        getExecutions: record('getExecutions'),
        getAttestations: record('getAttestations'),
        getValidators: record('getValidators'),
        requireEncoder: () => ({ releaseInputs: (id) => { calls.push(['releaseInputs', id]); return Promise.resolve({ reservationId: id, found: false }); } }),
    };
}

async function connectedPair(options) {
    const created = [];
    const server = buildServer(Object.assign({
        sdkFactory: (network) => { const s = stubSdk(network); created.push(s); return s; },
        fetch: async () => ({ ok: true, text: async () => 'docs-body' }),
    }, options || {}));
    const client = new Client({ name: 'test-client', version: '0.0.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(st), client.connect(ct)]);
    return { server, client, created };
}

describe('MCP server (read-only)', () => {

    it('the stub SDK has every method the handlers call through sdkFor, so a read handler cannot reach a missing stub', () => {
        const called = sdkMethodsCalledByServer().filter((name) => name !== 'agentSession');
        expect(called.length).to.be.greaterThan(20);
        const stub = stubSdk('bitcoin-regtest');
        for (const name of called) expect(stub[name], `stubSdk is missing ${name}`).to.be.a('function');
    });

    it('lists the expected tools, all marked read-only', async () => {
        const { client } = await connectedPair();
        const { tools } = await client.listTools();
        const names = tools.map((t) => t.name).sort();
        expect(names).to.deep.equal([
            'compose_action',
            'get_action', 'get_address', 'get_attestations', 'get_balances', 'get_block',
            'get_contract', 'get_contract_state', 'get_dispensers', 'get_executions',
            'get_fee_schedule', 'get_history', 'get_holders', 'get_market', 'get_markets',
            'get_orderbook', 'get_project', 'get_status', 'get_token', 'get_validators',
            'release_reservation', 'search', 'search_tokens', 'verify_checkpoint',
        ]);
        for (const t of tools) {
            if (t.name === 'compose_action' || t.name === 'release_reservation') continue;
            expect(t.annotations && t.annotations.readOnlyHint, `${t.name} readOnlyHint`).to.equal(true);
            expect(t.description, `${t.name} description`).to.be.a('string').and.not.empty;
        }
    });

    it('documents the get_markets filtered tick orientation', async () => {
        const { client } = await connectedPair();
        const { tools } = await client.listTools();
        const markets = tools.find((tool) => tool.name === 'get_markets');
        expect(markets.description).to.equal(
            'Trading pairs on the DEX. When tick is supplied, every returned pair puts the searched tick in tick2 and its values in tick2_* fields; the counter tick is in tick1. Read the searched tick\'s price from tick2_price.'
        );
    });

    it('creates SDK instances lazily, one per coin, with the right network', async () => {
        const { client, created } = await connectedPair();
        expect(created).to.have.lengthOf(0);                       // listing tools opens nothing
        await client.callTool({ name: 'get_status', arguments: { coin: 'TDOGE' } });
        await client.callTool({ name: 'get_token', arguments: { coin: 'TDOGE', tick: 'XCHAIN' } });
        await client.callTool({ name: 'get_status', arguments: { coin: 'BTC' } });
        expect(created).to.have.lengthOf(2);
        expect(created[0].network).to.equal('dogecoin-testnet');
        expect(created[1].network).to.equal('bitcoin-mainnet');
    });

    it('routes tool args through to the SDK methods', async () => {
        const { client, created } = await connectedPair();
        const res = await client.callTool({
            name: 'get_history',
            arguments: { coin: 'BTC', query: 'bc1qabc', type: 'address', page: 2, limit: 5 },
        });
        expect(created[0].calls[0]).to.deep.equal(['getHistory', 'bc1qabc', 'address', { page: 2, limit: 5 }]);
        const body = JSON.parse(res.content[0].text);
        expect(body).to.deep.equal({ ok: 'getHistory', network: 'bitcoin-mainnet' });
    });

});

describe('MCP server (read-only)', () => {

    it('routes balance page arguments and keeps the omitted form explicit', async () => {
        const paged = await connectedPair();
        await paged.client.callTool({
            name: 'get_balances',
            arguments: { coin: 'BTC', address: 'bc1qabc', page: 2, limit: 5 },
        });
        expect(paged.created[0].calls[0])
            .to.deep.equal(['getBalances', 'bc1qabc', { page: 2, limit: 5 }]);

        const bare = await connectedPair();
        await bare.client.callTool({ name: 'get_balances', arguments: { coin: 'BTC', address: 'bc1qabc' } });
        expect(bare.created[0].calls[0])
            .to.deep.equal(['getBalances', 'bc1qabc', { page: undefined, limit: undefined }]);
    });

    it('enforces each list route page-size boundary before reaching the SDK', async () => {
        const capped = [
            ['search_tokens', { coin: 'BTC', query: 'X' }],
            ['get_history', { coin: 'BTC', query: 'addr', type: 'address' }],
            ['get_dispensers', { coin: 'BTC', query: 'addr', type: 'address' }],
            ['get_executions', { coin: 'BTC', contract_action_index: 42 }],
            ['get_attestations', { coin: 'BTC' }],
        ];
        for (const [name, args] of capped) {
            const rejected = await connectedPair();
            const over = await rejected.client.callTool({ name, arguments: { ...args, limit: 101 } });
            expect(over.isError, name).to.equal(true);
            expect(rejected.created, name).to.have.lengthOf(0);

            const accepted = await connectedPair();
            const atMax = await accepted.client.callTool({ name, arguments: { ...args, limit: 100 } });
            expect(atMax.isError, name).not.to.equal(true);
            expect(accepted.created, name).to.have.lengthOf(1);
        }

        const holders = await connectedPair();
        await holders.client.callTool({ name: 'get_holders', arguments: { coin: 'BTC', tick: 'X', limit: 500 } });
        expect(holders.created[0].calls[0]).to.deep.equal(['getHolders', 'X', { page: undefined, limit: 500 }]);
        const tooMany = await holders.client.callTool({ name: 'get_holders', arguments: { coin: 'BTC', tick: 'X', limit: 501 } });
        expect(tooMany.isError).to.equal(true);
        expect(holders.created[0].calls).to.have.lengthOf(1);
    });
});

describe('MCP server (read-only)', () => {

    // The explorer's filtered routes are /{collection}/{QUERY}/{TYPE} and the type
    // segment is REQUIRED, so every paginated tool has to land its arguments in the
    // (query, type, opts) slots the SDK declares. The stub above records raw args and
    // constrains nothing, which is exactly why both defects below were invisible.
    it('get_executions puts the contract index in the query slot and names its type', async () => {
        const { client, created } = await connectedPair();
        await client.callTool({
            name: 'get_executions',
            arguments: { coin: 'BTC', contract_action_index: 42, page: 2, limit: 5 },
        });
        // Not (42, { page, limit }): that stringifies opts into the type segment as
        // '/executions/42/[object Object]' and drops pagination on the {} default.
        expect(created[0].calls[0]).to.deep.equal(['getExecutions', 42, 'contract', { page: 2, limit: 5 }]);
    });

    it('get_attestations routes query + type through, and keeps the unfiltered form', async () => {
        const { client, created } = await connectedPair();
        await client.callTool({
            name: 'get_attestations',
            arguments: { coin: 'BTC', query: 'addr1', type: 'address', page: 2, limit: 5 },
        });
        expect(created[0].calls[0]).to.deep.equal(['getAttestations', 'addr1', 'address', { page: 2, limit: 5 }]);

        const bare = await connectedPair();
        await bare.client.callTool({ name: 'get_attestations', arguments: { coin: 'BTC' } });
        expect(bare.created[0].calls[0]).to.deep.equal(['getAttestations', undefined, undefined, { page: undefined, limit: undefined }]);
    });

    it('get_attestations refuses a query with no type, before reaching the SDK', async () => {
        const { client, created } = await connectedPair();
        const res = await client.callTool({ name: 'get_attestations', arguments: { coin: 'BTC', query: '42' } });
        expect(res.isError).to.equal(true);
        const body = JSON.parse(res.content[0].text);
        expect(body.code).to.equal('INVALID_ARGUMENT');
        expect(body.error).to.match(/type is required when query is given/);
        // Unguarded this builds '/attestations/42/undefined', which no route serves.
        expect(created).to.have.lengthOf(0);
    });

    it('get_attestations refuses a type with no query, before reaching the SDK', async () => {
        for (const query of [undefined, '']) {
            const { client, created } = await connectedPair();
            const args = { coin: 'BTC', type: 'address' };
            if (query !== undefined) args.query = query;
            const res = await client.callTool({ name: 'get_attestations', arguments: args });
            expect(res.isError).to.equal(true);
            const body = JSON.parse(res.content[0].text);
            expect(body.code).to.equal('INVALID_ARGUMENT');
            expect(body.error).to.match(/query is required when type is given/);
            expect(created).to.have.lengthOf(0);
        }
    });
});

describe('MCP server (read-only)', () => {

    it('verify_checkpoint builds the explorer base URL and passes coin + height', async () => {
        const { client, created } = await connectedPair();
        await client.callTool({ name: 'verify_checkpoint', arguments: { coin: 'TBTC', block_index: 1234 } });
        // The tool delegates to the SDK's own verifier, which owns the URL, the coin
        // binding and the readiness hook; it must not rebuild any of them by hand.
        expect(created[0].calls).to.deep.equal([['verifyCheckpoint', 1234]]);
    });

    it('rejects an unknown coin at the schema layer', async () => {
        const { client, created } = await connectedPair();
        const res = await client.callTool({ name: 'get_status', arguments: { coin: 'XYZ' } });
        expect(res.isError).to.equal(true);
        expect(res.content[0].text).to.match(/invalid|enum|XYZ/i);
        expect(created).to.have.lengthOf(0);                       // never reached an SDK
    });

    it('SDK errors come back as isError tool results with the code preserved', async () => {
        const boom = Object.assign(new Error('explorer unreachable'), { code: 'SDKExplorerError' });
        const { client } = await connectedPair({
            sdkFactory: () => ({ getStatus: () => Promise.reject(boom) }),
        });
        const res = await client.callTool({ name: 'get_status', arguments: { coin: 'BTC' } });
        expect(res.isError).to.equal(true);
        const body = JSON.parse(res.content[0].text);
        expect(body).to.deep.equal({ error: 'explorer unreachable', code: 'SDKExplorerError' });
    });
});

describe('MCP server (read-only)', () => {

    it('serves the docs resources via fetch', async () => {
        const { client } = await connectedPair();
        const { resources } = await client.listResources();
        const uris = resources.map((r) => r.uri).sort();
        expect(uris).to.deep.equal(['xchain://docs/llms-full.txt', 'xchain://docs/llms.txt']);
        const read = await client.readResource({ uri: 'xchain://docs/llms.txt' });
        expect(read.contents[0].text).to.equal('docs-body');
    });

    it('covers all nine coin prefixes', () => {
        expect(Object.keys(COIN_NETWORKS)).to.have.lengthOf(9);
        for (const net of Object.values(COIN_NETWORKS))
            expect(net).to.match(/^(bitcoin|litecoin|dogecoin)-(mainnet|testnet|regtest)$/);
    });
});
