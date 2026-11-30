'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { mockSdk } = require('./helpers/mock.js');

const DEST = 'mxNAZQtCRBG3dYu2ufVxSsc7V3c8jh9HDM';
const WIRE = `SEND|0|AAA|1|${DEST}`;
const OPTS = { source: 's', preflight: 'report' };

function tokenSdk(explorerSpec = {}) {
    return mockSdk({ explorerSpec: {
        getPreflight: () => ({ feeExempt: true }),
        getToken: tick => ({ info: { tick }, decimals: 8 }),
        getBalances: () => [],
        ...explorerSpec,
    } });
}

function expectFrozenPlainData(value) {
    const plain = value !== null && typeof value === 'object'
        && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
    if (!Array.isArray(value) && !plain) return;
    expect(Object.isFrozen(value)).to.equal(true);
    for (const child of Object.values(value)) expectFrozenPlainData(child);
}

describe('pre-flight report immutability', function () {
    it('returns a deeply frozen copy of every array and plain object', async function () {
        const quote = { feeExempt: true, nested: { values: [1, { ok: true }] } };
        const report = await tokenSdk({ getPreflight: () => quote }).preflight(WIRE, OPTS);

        expect(report.quote).to.not.equal(quote);
        expect(report.quote).to.deep.equal(quote);
        expectFrozenPlainData(report);

        quote.nested.values[1].ok = false;
        expect(report.quote.nested.values[1].ok).to.equal(true);
    });

    it('leaves non-plain values unfrozen and preserves them by reference', async function () {
        class Quote {
            constructor() {
                this.feeExempt = true;
                this.detail = { mutable: true };
            }
        }
        const quote = new Quote();
        const report = await tokenSdk({ getPreflight: () => quote }).preflight(WIRE, OPTS);

        expect(report.quote).to.equal(quote);
        expect(Object.isFrozen(quote)).to.equal(false);
        quote.detail.mutable = false;
        expect(report.quote.detail.mutable).to.equal(false);
    });

    it('prevents one coalesced joiner from mutating another joiner report', async function () {
        const sdk = tokenSdk();
        const [first, second] = await Promise.all([
            sdk.preflight(WIRE, OPTS),
            sdk.preflight(WIRE, OPTS),
        ]);

        expect(first).to.equal(second);
        expect(() => first.findings.push({ code: 'MUTATED' })).to.throw(TypeError);
        expect(second.findings.some(f => f.code === 'MUTATED')).to.equal(false);
    });
});
