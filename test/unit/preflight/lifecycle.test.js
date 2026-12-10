'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Lifecycle suite (spec §4.6): coalescing (same key merges, different
// chainId does not), abort semantics (per-caller signal, shared work
// survives), bypassCache, and staleness primitives.

const { expect } = require('chai');
const { Coalescer, isStale, degraded } = require('../../../src/preflight/lifecycle.js');
const { STALENESS_MS } = require('../../../src/preflight/constants.js');

describe('pre-flight lifecycle', function () {

    describe('coalescing', function () {
        it('identical (chainId, actionString, source) share one producer', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return new Promise(r => setTimeout(() => r('v'), 10)); };
            const key = { chainId: 'btc', actionString: 'SEND|0|A|1|x', source: 's' };
            const [a, b] = await Promise.all([c.run(key, producer), c.run(key, producer)]);
            expect(runs).to.equal(1);
            expect(a).to.equal('v');
            expect(b).to.equal('v');
        });

        it('different chainId does not collide', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return Promise.resolve('v'); };
            await Promise.all([
                c.run({ chainId: 'btc', actionString: 'S', source: 's' }, producer),
                c.run({ chainId: 'ltc', actionString: 'S', source: 's' }, producer),
            ]);
            expect(runs).to.equal(2);
        });

        // §4.7: two approval windows can share (chainId, actionString,
        // source) yet carry DIFFERENT reservation deltas - the second window
        // nets the first's approved-but-unbroadcast amount. If localDeltas were
        // omitted from the key, the delta-carrying pre-flight would coalesce
        // onto the un-netted producer and show a stale "Looks good".
        it('different localDeltas do NOT collide (reservation netting)', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return Promise.resolve('v'); };
            await Promise.all([
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [] }, producer),
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'XCHAIN', amount: '600' }] }, producer),
            ]);
            expect(runs).to.equal(2);
        });
    });
});

describe('pre-flight lifecycle', function () {
    describe('coalescing', function () {

        it('identical localDeltas still share one producer', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return Promise.resolve('v'); };
            await Promise.all([
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'XCHAIN', amount: '600' }] }, producer),
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'XCHAIN', amount: '600' }] }, producer),
            ]);
            expect(runs).to.equal(1);
        });

        it('non-string ticks do not share with string ticks that net differently', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return new Promise(r => setTimeout(() => r('v'), 10)); };
            await Promise.all([
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: ['JDOG'], amount: '600' }] }, producer),
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'JDOG', amount: '600' }] }, producer),
            ]);
            expect(runs).to.equal(2);
        });

        it('delimiter-bearing ticks do not collide with multiple delta entries', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return new Promise(r => setTimeout(() => r('v'), 10)); };
            await Promise.all([
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'X:1,Y', amount: '2' }] }, producer),
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'X', amount: '1' }, { tick: 'Y', amount: '2' }] }, producer),
            ]);
            expect(runs).to.equal(2);
        });

        it('the same deltas in a different order still share one producer', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return new Promise(r => setTimeout(() => r('v'), 10)); };
            await Promise.all([
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'X', amount: '1' }, { tick: 'Y', amount: '2' }] }, producer),
                c.run({ chainId: 'btc', actionString: 'S', source: 's', localDeltas: [{ tick: 'Y', amount: '2' }, { tick: 'X', amount: '1' }] }, producer),
            ]);
            expect(runs).to.equal(1);
        });

        it('bypassCache always runs a fresh producer', async function () {
            const c = new Coalescer();
            let runs = 0;
            const producer = () => { runs++; return Promise.resolve('v'); };
            const key = { chainId: 'btc', actionString: 'S', source: 's' };
            await c.run(key, producer);
            await c.run({ ...key, bypass: true }, producer);
            expect(runs).to.equal(2);
        });

    });
});

describe('pre-flight lifecycle', function () {
    describe('coalescing', function () {

        it('bypass with a pre-aborted signal never starts the producer', async function () {
            const c = new Coalescer();
            const ac = new AbortController();
            let runs = 0;
            ac.abort();
            let err;
            try {
                await c.run({ chainId: 'btc', actionString: 'S', source: 's', bypass: true,
                    signal: ac.signal }, () => { runs++; return Promise.resolve('v'); });
            } catch (e) { err = e; }
            expect(err && err.message).to.equal('aborted');
            expect(runs).to.equal(0);
        });

        it('withSignal observes a later rejection for a pre-aborted signal', async function () {
            const c = new Coalescer();
            const ac = new AbortController();
            const unhandled = [];
            const onUnhandled = (e) => unhandled.push(e);
            ac.abort();
            process.on('unhandledRejection', onUnhandled);
            try {
                const late = new Promise((resolve, reject) => setTimeout(() => reject(new Error('boom')), 5));
                await c.withSignal(late, ac.signal).catch(() => {});
                await new Promise(resolve => setTimeout(resolve, 30));
                expect(unhandled).to.deep.equal([]);
            } finally {
                process.removeListener('unhandledRejection', onUnhandled);
            }
        });

        it('a caller-supplied signal aborts only that view; shared work survives', async function () {
            const c = new Coalescer();
            let resolved = 0;
            const producer = () => new Promise(r => setTimeout(() => { resolved++; r('done'); }, 20));
            const key = { chainId: 'btc', actionString: 'S', source: 's' };
            const controllerA = new AbortController();
            const pA = c.run({ ...key, signal: controllerA.signal }, producer).catch(e => 'aborted:' + e.message);
            const pB = c.run(key, producer);
            controllerA.abort();
            const [a, b] = await Promise.all([pA, pB]);
            expect(a).to.match(/aborted/);
            expect(b).to.equal('done');
            expect(resolved).to.equal(1); // shared producer ran once and completed
        });
    });
});

describe('pre-flight lifecycle', function () {
    describe('staleness', function () {
        it('a report older than the window is stale', function () {
            const now = 1000000;
            const report = { _stampedAt: now - STALENESS_MS - 1 };
            expect(isStale(report, { now }).stale).to.equal(true);
        });

        it('a fresh report is not stale', function () {
            const now = 1000000;
            const report = { _stampedAt: now - 1000 };
            expect(isStale(report, { now }).stale).to.equal(false);
        });

        it('stateHeight behind the known tip is stale', function () {
            const report = { _stampedAt: Date.now(), stateHeight: 100 };
            expect(isStale(report, { now: Date.now(), knownTip: 101 }).stale).to.equal(true);
        });

        it('degraded detects verdict worsening only', function () {
            expect(degraded('pass', 'warn')).to.equal(true);
            expect(degraded('warn', 'fail')).to.equal(true);
            expect(degraded('fail', 'pass')).to.equal(false);
            expect(degraded('pass', 'pass')).to.equal(false);
        });
    });
});
