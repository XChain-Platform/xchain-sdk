// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC – https://dankest.llc
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md. A commercial
// license (without AGPL source-disclosure terms) is available -
// contact legal@dankest.llc.

const { expect } = require('chai');
const TickResolver = require('../../../src/utils/tick_resolver.js');
const Utility = require('../../../src/utils/utility.js');

// Minimal fake SDK exposing only what TickResolver touches: options, util,
// and an explorer stub whose getToken returns a token doc (or throws).
function makeSdk(opts = {}, getToken = null) {
    const explorer = getToken ? { getToken, coin: opts.coin }
        : (opts.noExplorer ? null : { getToken: async () => { throw new Error('not stubbed'); }, coin: opts.coin });
    return {
        options: opts.options || { tickIds: (getToken && getToken.pins) || {} },
        util: new Utility(),
        explorer
    };
}

// Build a getToken stub that maps name -> tick_id, throwing for unknown names
// (mirrors the explorer 404ing on a non-existent token).
function tokenStub(map) {
    const stub = async (tick) => {
        let key = String(tick).toLowerCase();
        if (!(key in map)) throw new Error('404 token not found');
        return { info: { tick: tick, tick_id: map[key] } };
    };
    stub.pins = Object.fromEntries(Object.entries(map)
        .filter(([, id]) => /^[1-9][0-9]*$/.test(String(id)))
        .map(([tick, id]) => [tick, id]));
    return stub;
}

describe('TickResolver', function () {

    describe('resolve()', function () {

        it('does not let an unpinned explorer response choose the ticker id', async function () {
            const r = new TickResolver(makeSdk({ options: {} }, async () => ({
                info: { tick: 'JDOG', tick_id: 999 },
            })));
            expect(await r.resolve('JDOG')).to.equal('JDOG');
        });

        it('requires the explorer name and id to match the local pin', async function () {
            for (const info of [
                { tick: 'JDOG', tick_id: 999 },
                { tick: 'GAS', tick_id: 77 },
            ]) {
                const r = new TickResolver(makeSdk({ options: { tickIds: { JDOG: 77 } } },
                    async () => ({ info })));
                expect(await r.resolve('JDOG')).to.equal('JDOG');
            }
        });

        it('rewrites a known ticker name to its ^<id> form', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            expect(await r.resolve('JDOG')).to.equal('^1234');
        });

        it('passes an already-^id reference through untouched (no lookup)', async function () {
            let called = false;
            const r = new TickResolver(makeSdk({}, async () => { called = true; return {}; }));
            expect(await r.resolve('^1234')).to.equal('^1234');
            expect(called).to.equal(false);
        });
    });
});

describe('TickResolver', function () {
    describe('resolve()', function () {

        it('falls back to the name when the token is not indexed (lookup throws)', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            expect(await r.resolve('NEWCOIN')).to.equal('NEWCOIN');
        });

        it('falls back to the name when no explorer is wired', async function () {
            const r = new TickResolver(makeSdk({ noExplorer: true }));
            expect(await r.resolve('JDOG')).to.equal('JDOG');
        });

        it('returns the name unchanged when compaction is disabled', async function () {
            const r = new TickResolver(makeSdk({ options: { compactTickers: false } }, tokenStub({ jdog: 1234 })));
            expect(await r.resolve('JDOG')).to.equal('JDOG');
        });

        it('caches the id so a second resolve does not hit the explorer', async function () {
            let calls = 0;
            const r = new TickResolver(makeSdk({ options: { tickIds: { FOO: 7 } } },
                async (tick) => { calls++; return { info: { tick, tick_id: 7 } }; }));
            expect(await r.resolve('FOO')).to.equal('^7');
            expect(await r.resolve('foo')).to.equal('^7');
            expect(calls).to.equal(2);
        });

        it('uses a reassigned ticker id on the next action after a reorg', async function () {
            let id = 7;
            const options = { tickIds: { FOO: 7 } };
            const r = new TickResolver(makeSdk({ options }, async (tick) => ({ info: { tick, tick_id: id++ } })));
            expect(await r.resolve('FOO')).to.equal('^7');
            options.tickIds.FOO = 8;
            expect(await r.resolve('foo')).to.equal('^8');
        });

        it('passes empty / null / undefined through untouched', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({})));
            expect(await r.resolve('')).to.equal('');
            expect(await r.resolve(null)).to.equal(null);
            expect(await r.resolve(undefined)).to.equal(undefined);
        });
    });
});

describe('TickResolver', function () {

    describe('resolveActionParams()', function () {

        it('compacts the TICK field of a SEND', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            const out = await r.resolveActionParams('SEND', { TICK: 'JDOG', AMOUNT: '1', DESTINATION: 'addr' });
            expect(out.TICK).to.equal('^1234');
            expect(out.AMOUNT).to.equal('1');
        });

        it('accepts camelCase keys and preserves their casing while compacting the value', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            const out = await r.resolveActionParams('SEND', { tick: 'JDOG', amount: '1' });
            expect(out.tick).to.equal('^1234');   // original key casing preserved
            expect(out.TICK).to.equal(undefined); // normalization stays the builder's job
            expect(out.amount).to.equal('1');
        });

        it('leaves non-ticker params byte-for-byte untouched', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            const out = await r.resolveActionParams('SEND', { k: 'v', other: 5 });
            expect(out).to.deep.equal({ k: 'v', other: 5 });
        });

        it('keeps a cross-chain ORDER GET_TICK in full while compacting GIVE_TICK', async function () {
            const r = new TickResolver(makeSdk({ coin: 'TBTC' }, tokenStub({ jdog: 42 })));
            const out = await r.resolveActionParams('ORDER', { giveTick: 'JDOG', getCoin: 'LTC', getTick: 'JDOG' });
            expect(out.giveTick).to.equal('^42');
            expect(out.getTick).to.equal('JDOG');
        });

        it('keeps upper-snake cross-chain SWAP GET_TICK in full', async function () {
            const r = new TickResolver(makeSdk({ coin: 'RBTC' }, tokenStub({ jdog: 42 })));
            const out = await r.resolveActionParams('SWAP', { GIVE_TICK: 'JDOG', GET_COIN: 'DOGE', GET_TICK: 'JDOG' });
            expect(out.GIVE_TICK).to.equal('^42');
            expect(out.GET_TICK).to.equal('JDOG');
        });

        it('still compacts same-chain and unqualified GET_TICK values', async function () {
            const r = new TickResolver(makeSdk({ coin: 'TBTC' }, tokenStub({ jdog: 42 })));
            const same = await r.resolveActionParams('ORDER', { GET_COIN: 'BTC', GET_TICK: 'JDOG' });
            const unqualified = await r.resolveActionParams('ORDER', { GET_TICK: 'JDOG' });
            expect(same.GET_TICK).to.equal('^42');
            expect(unqualified.GET_TICK).to.equal('^42');
        });
    });
});

describe('TickResolver', function () {
    describe('resolveActionParams()', function () {
        it('does NOT compact the defining TICK of an ISSUE with no VERSION given', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            const out = await r.resolveActionParams('ISSUE', { TICK: 'JDOG' });
            expect(out.TICK).to.equal('JDOG');
        });

        // P20: only the formats that EDIT an existing token (xchain-indexer
        // src/actions/issue.js: format 6 requires tokenInfo at issue.js:780, format 7
        // at issue.js:828) may compact TICK. Every create-or-edit format (0-5) must
        // stay uncompacted: a brand-new token has no id yet, and an unresolvable
        // caret on a create format registers a junk row server-side instead of
        // refusing.
        for (const version of ['0', '1', '2', '3', '4', '5']) {
            it(`does NOT compact ISSUE.TICK on format ${version} (create-or-edit)`, async function () {
                const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
                const out = await r.resolveActionParams('ISSUE', { VERSION: version, TICK: 'JDOG' });
                expect(out.TICK).to.equal('JDOG');
            });
        }
    });
});

describe('TickResolver', function () {

    describe('resolveActionParams()', function () {

        for (const version of ['6', '7']) {
            it(`compacts ISSUE.TICK on format ${version} (edit-only)`, async function () {
                const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
                const out = await r.resolveActionParams('ISSUE', { VERSION: version, TICK: 'JDOG' });
                expect(out.TICK).to.equal('^1234');
            });
        }

        it('compacts ISSUE.TICK on format 7 given a camelCase version key', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            const out = await r.resolveActionParams('ISSUE', { version: '7', TICK: 'JDOG' });
            expect(out.TICK).to.equal('^1234');
        });

        it('falls back to the name on format 7 when the id cannot be resolved (unindexed/unknown tick)', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234 })));
            const out = await r.resolveActionParams('ISSUE', { VERSION: '7', TICK: 'UNKNOWNTOK' });
            expect(out.TICK).to.equal('UNKNOWNTOK'); // lookup throws (404) -> resolve() falls back
        });

        it('compacts CALLBACK_TICK on an ISSUE (references an existing token)', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234, usd: 55 })));
            const out = await r.resolveActionParams('ISSUE', { TICK: 'JDOG', CALLBACK_TICK: 'USD' });
            expect(out.TICK).to.equal('JDOG');           // defining ticker untouched
            expect(out.CALLBACK_TICK).to.equal('^55');   // referenced token compacted
        });

        it('compacts both TICK and DIVIDEND_TICK on a DIVIDEND', async function () {
            const r = new TickResolver(makeSdk({}, tokenStub({ jdog: 1234, usd: 55 })));
            const out = await r.resolveActionParams('DIVIDEND', { TICK: 'JDOG', DIVIDEND_TICK: 'USD', AMOUNT: '1' });
            expect(out.TICK).to.equal('^1234');
            expect(out.DIVIDEND_TICK).to.equal('^55');
        });

        it('passes params straight through when disabled', async function () {
            const r = new TickResolver(makeSdk({ options: { compactTickers: false } }, tokenStub({ jdog: 1234 })));
            const input = { TICK: 'JDOG', AMOUNT: '1' };
            const out = await r.resolveActionParams('SEND', input);
            expect(out).to.equal(input); // same reference, untouched
        });
    });
});
