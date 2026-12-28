'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { Coalescer } = require('../../../src/preflight/lifecycle.js');
const { mockSdk } = require('./helpers/mock.js');

const A = 'SEND|0|JDOG|1|1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2';
const SRC = '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2';
const base = { chainId: 'btc', actionString: 'S', source: 's' };

function countingSdk() {
    const calls = [];
    const sdk = mockSdk({ preflight: 'report', explorerSpec: { getPreflight: async (args) => {
        calls.push(args);
        await new Promise(r => setTimeout(r, 10));
        return { supported: true, valid: true, status: 'valid', blockIndex: 7,
            quote: { feeMode: args.feeMode || 'default' } };
    } } });
    return { sdk, calls };
}

// A mock SDK whose explorer reports dispenser 5 open and every other index
// closed, after a short delay so concurrent pre-flights overlap.
function dispenseSdk() {
    const seen = [];
    const sdk = mockSdk({ explorerSpec: { getAction: async (idx) => {
        seen.push(String(idx));
        await new Promise(resolve => setTimeout(resolve, 10));
        return { action: 'DISPENSER', action_index: String(idx), give_amount: '1', get_amount: '1',
            state: { status: String(idx) === '5' ? 'open' : 'closed', give_remaining: '10' } };
    } } });
    return { sdk, seen };
}

function hasNotOpen(report) {
    return report.findings.some(f => f.code === 'DISPENSER_NOT_OPEN' && f.severity === 'error');
}

describe('pre-flight lifecycle', function () {
    describe('coalescing across caller options', function () {
        it('Coalescer.key differs when only mode, feeMode, feeOutputSats or encoding differs', function () {
            const c = new Coalescer();
            const k = (v) => c.key('btc', 'S', 's', [], v);
            const same = k({ mode: 'report', feeMode: 'native', encoding: 'OP_RETURN' });
            expect(k({ mode: 'report', feeMode: 'native', encoding: 'OP_RETURN' })).to.equal(same);
            expect(k({ mode: 'local', feeMode: 'native', encoding: 'OP_RETURN' })).to.not.equal(same);
            expect(k({ mode: 'report', feeMode: 'xchain', encoding: 'OP_RETURN' })).to.not.equal(same);
            expect(k({ mode: 'report', feeMode: 'native', feeOutputSats: 99,
                encoding: 'OP_RETURN' })).to.not.equal(same);
            expect(k({ mode: 'report', feeMode: 'native', encoding: 'P2SH' })).to.not.equal(same);
            expect(k({ mode: 'report', encoding: 'OP_RETURN' })).to.not.equal(same);
        });

        it('Coalescer.run keeps callers that differ in mode, feeMode, feeOutputSats or encoding apart', async function () {
            for (const diff of [{ mode: 'local' }, { feeMode: 'xchain' },
                { feeOutputSats: 99 }, { encoding: 'P2SH' }]) {
                const c = new Coalescer();
                let runs = 0;
                const producer = () => { runs++; return Promise.resolve({}); };
                const opts = { mode: 'report', feeMode: 'native', encoding: 'OP_RETURN' };
                const [a, b] = await Promise.all([
                    c.run(Object.assign({}, base, opts), producer),
                    c.run(Object.assign({}, base, opts, diff), producer),
                ]);
                expect(runs, JSON.stringify(diff)).to.equal(2);
                expect(a).to.not.equal(b);
            }
        });
    });
});

describe('pre-flight lifecycle', function () {
    describe('coalescing across caller options', function () {
        it('a local caller and a report caller get separate reports; only the report caller reaches Tier 1', async function () {
            for (const order of [['local', 'report'], ['report', 'local']]) {
                const { sdk, calls } = countingSdk();
                const [x, y] = await Promise.all(order.map(m => sdk.preflight(A, { source: SRC, preflight: m })));
                expect(x).to.not.equal(y);
                expect(calls).to.have.length(1);
                const rep = order[0] === 'report' ? x : y;
                const loc = order[0] === 'report' ? y : x;
                expect(rep.quote, order.join()).to.not.equal(null);
                expect(loc.quote).to.equal(null);
            }
        });

        it('feeMode native and xchain callers each get their own verdict', async function () {
            const { sdk, calls } = countingSdk();
            const [n, x] = await Promise.all([
                sdk.preflight(A, { source: SRC, feeMode: 'native' }),
                sdk.preflight(A, { source: SRC, feeMode: 'xchain' }),
            ]);
            expect(n).to.not.equal(x);
            expect(calls).to.have.length(2);
            expect(calls.map(c => c.feeMode).sort()).to.deep.equal(['native', 'xchain']);
        });

        it('encoding OP_RETURN and P2SH callers do not share a report', async function () {
            const { sdk, calls } = countingSdk();
            const [o, p] = await Promise.all([
                sdk.preflight(A, { source: SRC, encoding: 'OP_RETURN' }),
                sdk.preflight(A, { source: SRC, encoding: 'P2SH' }),
            ]);
            expect(o).to.not.equal(p);
            expect(calls).to.have.length(2);
        });

        it('identical options still coalesce onto one producer run', async function () {
            const { sdk, calls } = countingSdk();
            const o = { source: SRC, preflight: 'report', feeMode: 'native', encoding: 'P2SH' };
            const [a, b] = await Promise.all([sdk.preflight(A, o), sdk.preflight(A, Object.assign({}, o))]);
            expect(a).to.equal(b);
            expect(calls).to.have.length(1);
        });
    });
});

describe('pre-flight lifecycle', function () {
    describe('coalescing across caller options', function () {
        it('object-form DISPENSE calls for different indexes run separate producers', async function () {
            const { sdk, seen } = dispenseSdk();
            const opts = { source: 's', preflight: 'report' };
            const [open, closed] = await Promise.all([
                sdk.preflight({ action: 'DISPENSE', params: { actionIndex: 5 } }, opts),
                sdk.preflight({ action: 'DISPENSE', params: { actionIndex: 9 } }, opts),
            ]);
            expect(seen.sort()).to.deep.equal(['5', '9']);
            expect(hasNotOpen(open)).to.equal(false);
            expect(hasNotOpen(closed)).to.equal(true);
        });

        it('ParsedAction DISPENSE calls with a summary-only actionString run separate producers', async function () {
            const { sdk, seen } = dispenseSdk();
            const parsedFor = (idx) => ({ ok: true, action: 'DISPENSE', version: 0,
                params: { ACTION_INDEX: idx }, actionString: 'DISPENSE|0|',
                validation: { ok: true, findings: [] } });
            const opts = { source: 's', preflight: 'report' };
            const [open, closed] = await Promise.all([
                sdk.preflight(parsedFor(5), opts),
                sdk.preflight(parsedFor(9), opts),
            ]);
            expect(seen.sort()).to.deep.equal(['5', '9']);
            expect(hasNotOpen(open)).to.equal(false);
            expect(hasNotOpen(closed)).to.equal(true);
        });

        it('object-form DISPENSE units are not treated as carrier payload', async function () {
            const sdk = mockSdk();
            const report = await sdk.preflight({ action: 'DISPENSE', params: {
                actionIndex: 5, units: '9'.repeat(100),
            } }, { source: 's', preflight: 'local', encoding: 'OP_RETURN' });
            expect(report.findings.some(f => f.code === 'ENCODING_TOO_LARGE')).to.equal(false);
        });
    });
});

describe('pre-flight lifecycle bypass abort', function () {
    it('a pre-aborted bypass preflight performs no Tier-1 request', async function () {
        const { sdk, calls } = countingSdk();
        const ac = new AbortController();
        ac.abort();
        let err;
        try {
            await sdk.preflight(A, { source: SRC, bypassCache: true, signal: ac.signal });
        } catch (e) { err = e; }
        expect(err && err.message).to.equal('aborted');
        expect(calls).to.have.length(0);
    });
});

describe('pre-flight lifecycle', function () {
    describe('coalescing across the run budget', function () {
        it('Coalescer.key differs when only timeoutMs differs', function () {
            const c = new Coalescer();
            const k = (v) => c.key('btc', 'S', 's', [], v);
            const same = k({ mode: 'report', timeoutMs: 4000 });
            expect(k({ mode: 'report', timeoutMs: 4000 })).to.equal(same);
            expect(k({ mode: 'report', timeoutMs: 2000 })).to.not.equal(same);
            expect(k({ mode: 'report' })).to.not.equal(same);
        });

        it('Coalescer.run keeps callers that differ only in timeoutMs apart', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return Promise.resolve({}); };
            const [a, b] = await Promise.all([
                c.run(Object.assign({}, base, { timeoutMs: 4000 }), producer),
                c.run(Object.assign({}, base, { timeoutMs: 2000 }), producer),
            ]);
            expect(runs).to.equal(2);
            expect(a).to.not.equal(b);
        });

        it('sdk.preflight callers with different timeoutMs each run their own producer', async function () {
            const { sdk, calls } = countingSdk();
            const [a, b] = await Promise.all([
                sdk.preflight(A, { source: SRC, timeoutMs: 3000 }),
                sdk.preflight(A, { source: SRC, timeoutMs: 1500 }),
            ]);
            expect(a).to.not.equal(b);
            expect(calls).to.have.length(2);
        });

        it('sdk.preflight callers with the same explicit timeoutMs still coalesce', async function () {
            const { sdk, calls } = countingSdk();
            const [a, b] = await Promise.all([
                sdk.preflight(A, { source: SRC, timeoutMs: 3000 }),
                sdk.preflight(A, { source: SRC, timeoutMs: 3000 }),
            ]);
            expect(a).to.equal(b);
            expect(calls).to.have.length(1);
        });
    });
});

describe('pre-flight lifecycle', function () {
    describe('coalescing across the run budget', function () {
        it('numeric and string timeoutMs callers coalesce after normalization', async function () {
            const { sdk, calls } = countingSdk();
            const [a, b] = await Promise.all([
                sdk.preflight(A, { source: SRC, timeoutMs: '3000' }),
                sdk.preflight(A, { source: SRC, timeoutMs: 3000 }),
            ]);
            expect(a).to.equal(b);
            expect(calls).to.have.length(1);
        });

        it('an invalid timeoutMs coalesces with the default', async function () {
            const { sdk, calls } = countingSdk();
            const [a, b] = await Promise.all([
                sdk.preflight(A, { source: SRC, timeoutMs: -5 }),
                sdk.preflight(A, { source: SRC }),
            ]);
            expect(a).to.equal(b);
            expect(calls).to.have.length(1);
        });
    });
});
