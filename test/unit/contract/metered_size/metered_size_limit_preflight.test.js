/*********************************************************************
 *
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC – https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of XChain Platform. Licensed under the GNU Affero
 * General Public License v3.0 or later; see LICENSE.md.
 *
 **********************************************************************
 * SDK pre-flight for the VM's metered text limit.
 ********************************************************************/
'use strict';

const assert = require('assert');
const contracts = require('../../../../src/XChainSDK/contracts_and_sessions.js');
const { meterCode } = require('../../../../src/contract/metering.js');
const { maxMeteredChars, ALLOCATION_METERED_CHARS } = require('../../../../src/contract/metering/size_limit.js');
const { meteredSizeFinding, DEFAULT_HEAP_LIMIT_MB } = require('../../../../src/contract/metered_size_preflight.js');
const { ACTIVATION_MIRRORS } = require('../../../../src/preflight/activation.js');
const PUBLIC_GATES = Object.freeze({
    'BTC:mainnet': 982200, 'LTC:mainnet': 3238700, 'DOGE:mainnet': 6519700,
    'BTC:testnet': 168720, 'LTC:testnet': 5175540, 'DOGE:testnet': 68215100,
});

const wrap = (body) => 'module.exports=function(){var a,b,c;return 1;' + body + '};';
function nested(open, close, depth, unit, bytes) {
    const build = (n) => wrap(open.repeat(depth) + 'a<b;' + unit.repeat(n) + close.repeat(depth));
    return build(Math.max(0, Math.floor((bytes - build(0).length) / unit.length)));
}

// Every one of these sources crosses the ordinary 8 MB isolate's metered-text bound
// without crossing the 64 KB source bound.
const OVERSIZE = {
    ARROWS_232: wrap('x=>'.repeat(60) + '(a<b)'),
    ARROWS_1105: nested('()=>{', '}', 20, ';', 1105),
    FUNCTIONS_16K: nested('function f(){', '}', 25, '()=>1;', 16384),
    FUNCTIONS_64K: nested('function f(){', '}', 25, '()=>1;', 65536),
    ABORTS_WORKER: 'var module;' + wrap('class A{m(){()=>{try{typeof '.repeat(6) + 'class A{m(){a<b;' +
        'if(a);'.repeat(613) + '}}' + '}finally{}}}}'.repeat(6)),
};

const newestMetering = Object.freeze({
    specEvalOrder: true,
    meterCallSpread: true,
    meterRestPattern: true,
    meterToNumber: true,
    nativeStackTerminal: true,
    meterAllocations: false,
});

function sdkOn(network, coin = null) {
    const sdk = Object.create(contracts);
    sdk.config = { network };
    sdk.explorer = { coin };
    sdk.contracts = {
        decode: (source) => source,
        checkExportedMeta: () => ({ advisories: [], error: null }),
        getExportedMethodNames: () => [],
    };
    return sdk;
}

function edge(limit, depth, metering) {
    const source = (units, pad) => "var P='" + 'p'.repeat(pad) + "';" + wrap(
        'function f(){'.repeat(depth) + 'a<b;' + '()=>1;'.repeat(units) + '}'.repeat(depth));
    const size = (units, pad) => meterCode(source(units, pad), metering).length;
    let lo = 0;
    let hi = 10000;
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (size(mid, 0) <= limit) lo = mid;
        else hi = mid - 1;
    }
    const pad = limit - size(lo, 0);
    const at = source(lo, pad);
    const over = source(lo, pad + 1);
    assert.ok(Buffer.byteLength(over) <= 65536, 'edge fixture must be deployable source text');
    assert.strictEqual(size(lo, pad), limit);
    assert.strictEqual(size(lo, pad + 1), limit + 1);
    return { at, over };
}

function surfacesAtEveryBoundary() {
    assert.strictEqual(sdkOn('mainnet').meteredSizeLimitEnforced(), false);
    assert.strictEqual(sdkOn('bitcoin-mainnet').meteredSizeLimitEnforced(), false);
    const sdk = sdkOn('regtest');
    assert.strictEqual(sdk.meteredSizeLimitEnforced(), true);
    assert.throws(() => sdk.preflightContractLint({ CODE: OVERSIZE.FUNCTIONS_64K }), (e) => {
        assert.strictEqual(e.code, 'CONTRACT_LINT_FAILED');
        assert.match(e.message, /contract too large to run once metered/);
        return true;
    });
    for (const [key, height] of Object.entries(PUBLIC_GATES)) {
        const [coin, plane] = key.split(':');
        const name = { BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin' }[coin] + '-' + plane;
        const live = sdkOn(name, (plane === 'testnet' ? 'T' : '') + coin);
        assert.strictEqual(live.meteredSizeLimitEnforced(height - 1), false, key + ' below');
        assert.strictEqual(live.meteredSizeLimitEnforced(height), true, key + ' at');
    }
}

describe('contract metered-size pre-flight', function () {
    this.timeout(60000);

    it('mirrors the VM and indexer v1.0.13 heights with fail-closed plane fallbacks', function () {
        const row = ACTIVATION_MIRRORS.VM_METERED_SIZE_LIMIT;
        assert.strictEqual(row.key, 'metered_size_limit_heights.METERED_SIZE_LIMIT_ACTIVATION');
        assert.strictEqual(row.unit, 'height');
        assert.deepStrictEqual(row.table, Object.assign({ mainnet: 'UNARMED' }, PUBLIC_GATES,
            { testnet: 'UNARMED', regtest: 0 }));
    });

    it('surfaces the VM error on regtest and at every public boundary', surfacesAtEveryBoundary);

    it('warns for all five recorded failures when enforcement is not selected', function () {
        for (const [name, code] of Object.entries(OVERSIZE)) {
            const verdict = contracts.validateContract(code);
            assert.strictEqual(verdict.valid, true, name);
            assert.deepStrictEqual(verdict.errors, [], name);
            assert.strictEqual(verdict.warnings.at(-1).rule, 'metered-size', name);
            assert.strictEqual(verdict.warnings.at(-1).message, 'contract too large to run once metered', name);
        }
    });

    it('refuses the same five failures with the VM error when the rule is armed at the ordinary heap limit', function () {
        for (const [name, code] of Object.entries(OVERSIZE)) {
            const verdict = contracts.validateContract(code, { enforceMeteredSize: true });
            assert.strictEqual(verdict.valid, false, name);
            assert.strictEqual(verdict.errors.at(-1).rule, 'metered-size', name);
            assert.strictEqual(verdict.errors.at(-1).message, 'contract too large to run once metered', name);
        }
    });

    it('uses the allocation-meter limit on regtest, on the text left once it is priced', function () {
        const armed = { allocationMeter: true, enforceMeteredSize: true };
        for (const name of ['ARROWS_232', 'ABORTS_WORKER'])
            assert.strictEqual(contracts.validateContract(OVERSIZE[name], armed).valid, true, name);
        for (const name of ['ARROWS_1105', 'FUNCTIONS_16K', 'FUNCTIONS_64K'])
            assert.strictEqual(contracts.validateContract(OVERSIZE[name], armed).errors.at(-1).rule, 'metered-size', name);
        const { at, over } = edge(ALLOCATION_METERED_CHARS, 25, { ...newestMetering, meterAllocations: true, nativeDepth: true });
        assert.strictEqual(meteredSizeFinding(at, armed), null);
        assert.strictEqual(meteredSizeFinding(over, { ...armed, enforce: true }).severity, 'error');
    });

    it('accepts a metered source exactly at the limit and finds the next character over it', function () {
        const { at, over } = edge(maxMeteredChars(DEFAULT_HEAP_LIMIT_MB), 18, newestMetering);
        assert.strictEqual(meteredSizeFinding(at), null);
        assert.strictEqual(meteredSizeFinding(over).severity, 'warning');
        assert.strictEqual(meteredSizeFinding(over, { enforce: true }).severity, 'error');
    });
});
