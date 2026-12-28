// Copyright © 2025-2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC - https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const sinon = require('sinon');
const { expect } = require('chai');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const { buildServer } = require('../../../../mcp/server.js');
const AgentSession = require('../../../../src/cosigner/agent_session.js');
const WalletSession = require('../../../../src/utils/wallet_session.js');

const POLICY = Object.freeze({
    allowedActions: ['SEND'],
    maxPerAction: { SEND: { '*': '10' } },
});
const KEY = {
    publicKeyHex: '02ab', publicKey: Buffer.from('02ab', 'hex'), compressed: true,
};

function sdkFactory(network) {
    const sdk = {
        network,
        wallet: { importWIF: () => KEY, deriveAddress: () => 'agentaddr' },
        getBalances: async () => ({ data: [], total: 0 }),
    };
    sdk.agentSession = (wif, policy) => new AgentSession(sdk, wif, policy);
    return sdk;
}

async function connected(policy) {
    const server = buildServer({
        sdkFactory,
        wallet: { wif: 'WIF', policy },
    });
    const client = new Client({ name: 'coin-usage-state', version: '0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    return client;
}

async function walletUsage(client, coin) {
    const result = await client.callTool({ name: 'get_agent_wallet', arguments: { coin } });
    return JSON.parse(result.content[0].text).window_usage;
}

async function submit(client, coin, key) {
    const result = await client.callTool({
        name: 'submit_action',
        arguments: {
            coin,
            action: 'SEND',
            params: { tick: 'TOK', amount: '1', destination: `dest-${key}` },
            idempotency_key: key,
        },
    });
    expect(result.isError, result.content[0].text).to.not.equal(true);
}

function entries(file) {
    return JSON.parse(fs.readFileSync(file, 'utf8')).entries;
}

async function assertSeparated(dir, coins) {
    const base = path.join(dir, 'usage.json');
    const policy = Object.assign({}, POLICY, { stateFile: base });
    const client = await connected(policy);
    await walletUsage(client, coins[0]);
    await walletUsage(client, coins[1]);
    await submit(client, coins[0], `${coins[0]}-1`);
    await submit(client, coins[1], `${coins[1]}-1`);
    await submit(client, coins[0], `${coins[0]}-2`);

    expect(entries(path.join(dir, `usage.${coins[0]}.json`))).to.have.length(2);
    expect(entries(path.join(dir, `usage.${coins[1]}.json`))).to.have.length(1);
    const restarted = await connected(policy);
    expect((await walletUsage(restarted, coins[0])).count).to.equal(2);
    expect((await walletUsage(restarted, coins[1])).count).to.equal(1);
}

describe('MCP per-coin usage state', () => {
    beforeEach(() => {
        sinon.stub(WalletSession.prototype, 'submitInner').resolves({
            txid: 'txid',
            indexed: { status: 'valid', statusKnown: true, statusSource: 'indexer' },
        });
    });
    afterEach(() => sinon.restore());

    it('separates testnet and regtest sessions sharing one address', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-coin-state-test-'));
        await assertSeparated(dir, ['TBTC', 'RBTC']);
    });

    it('separates mainnet sessions sharing an operator state file', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-coin-state-main-'));
        await assertSeparated(dir, ['BTC', 'LTC']);
    });

    it('seeds a per-coin file without changing the legacy file', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-coin-state-seed-'));
        const legacy = path.join(dir, 'usage.json');
        const initial = JSON.stringify({ entries: [{
            t: Date.now(), action: 'SEND', tick: 'TOK', amount: '1', txid: 'old', key: 'old',
        }] });
        fs.writeFileSync(legacy, initial);
        const client = await connected(Object.assign({}, POLICY, { stateFile: legacy }));
        await submit(client, 'TBTC', 'new');

        expect(entries(path.join(dir, 'usage.TBTC.json'))).to.have.length(2);
        expect(fs.readFileSync(legacy, 'utf8')).to.equal(initial);
    });

    it('uses a coin-qualified default path', async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-coin-state-home-'));
        sinon.stub(os, 'homedir').returns(dir);
        const client = await connected(POLICY);
        await submit(client, 'TBTC', 'default');

        const file = path.join(dir, '.xchain', 'agent-usage-TBTC-agentaddr.json');
        expect(entries(file)).to.have.length(1);
    });
});
