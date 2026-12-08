// Copyright © 2025-2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

'use strict';

const assert = require('assert');
const methods = require('../../../src/utils/x402/payment_verification.js');

describe('x402 complete SEND leg reads', () => {
    it('findConfirmedSend requests every matching leg', async () => {
        const calls = [];
        const invoice = { payTo: 'D', tick: 'GAS', amount: '1', nonce: 'n' };
        const ctx = Object.assign({}, methods, {
            explorer: {
                getSends: async (query, type, opts) => {
                    calls.push({ query, type, opts });
                    return { data: [] };
                },
            },
        });

        assert.strictEqual(await ctx.findConfirmedSend(invoice, 'P'), null);
        assert.deepStrictEqual(calls, [{
            query: 'D',
            type: 'destination',
            opts: { limit: 100, legs: 'all' },
        }]);
    });

    it('deposit requests every leg and sums 12 legs from one action', async () => {
        const calls = [];
        const rows = Array.from({ length: 12 }, () => ({
            action_index: 7,
            source: 'P',
            tick: 'GAS',
            amount: '1',
            status: 'valid',
        }));
        const ctx = Object.assign({}, methods, {
            requireSignature: false,
            _depositLocks: new Map(),
            deposit: { depositAddress: 'D', tick: 'GAS', pricePerCall: '13', ledgerDir: 'unused' },
            readLedger: () => ({ payer: 'P', spent: '0', entries: [] }),
            explorer: {
                getSends: async (query, type, opts) => {
                    calls.push({ query, type, opts });
                    return { data: rows, total: 1 };
                },
            },
        });

        const result = await ctx.verifyDeposit({ payer: 'P' });
        assert.deepStrictEqual(result, {
            ok: false,
            code: 'X402_DEPOSIT_EXHAUSTED',
            available: '12',
        });
        assert.deepStrictEqual(calls, [{
            query: 'D',
            type: 'destination',
            opts: { limit: 100, page: 1, legs: 'all' },
        }]);
    });
});
