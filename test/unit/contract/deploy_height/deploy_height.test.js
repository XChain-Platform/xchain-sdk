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
 * The deploy pre-flight reads each contract rule at the height the deploy is meant for.
 ********************************************************************/
'use strict';

const assert = require('assert');
const fs = require('fs');
const Module = require('module');
const path = require('path');

const SRC = path.join(__dirname, '../../../../src');
const ACTIVATION = path.join(SRC, 'preflight/activation.js');
const READERS = ['contract/deploy_height.js', 'XChainSDK/contracts_and_sessions.js'].map((f) => path.join(SRC, f));
const KEYS = { meter: 'vm_allocation_meter_activation.', size: 'metered_size_limit_heights.' };

// The source of activation.js with isolated mainnet Bitcoin heights in the two deploy rows.
function armedSource(heights) {
    let text = fs.readFileSync(ACTIVATION, 'utf8');
    for (const rule of Object.keys(KEYS)) {
        const height = Object.prototype.hasOwnProperty.call(heights, rule) ? heights[rule] : 'UNARMED';
        const at = text.indexOf("key: '" + KEYS[rule]);
        assert.ok(at > 0, 'no row for ' + rule);
        const value = height === 'UNARMED' ? "'UNARMED'" : String(height);
        text = text.slice(0, at) + text.slice(at).replace(
            /'BTC:mainnet': (?:'UNARMED'|"UNARMED"|[0-9]+)/,
            "'BTC:mainnet': " + value);
    }
    return text;
}

// The deploy pre-flight over those rows: every other module is the one the SDK ships.
function sdkArmedAt(heights, status) {
    const kept = [ACTIVATION, ...READERS].map((file) => [file, require.cache[file]]);
    try {
        const activation = new Module(ACTIVATION, null);
        activation.filename = ACTIVATION;
        activation.paths = module.paths;
        activation._compile(armedSource(heights), ACTIVATION);
        require.cache[ACTIVATION] = activation;
        for (const file of READERS) delete require.cache[file];
        const sdk = Object.create(require(READERS[1]));
        sdk.config = { network: 'bitcoin-mainnet' };
        sdk.explorer = { coin: 'BTC', getStatus: status || (async () => { throw new Error('offline'); }) };
        sdk.contracts = { decode: (source) => source, checkExportedMeta: () => ({ advisories: [], error: null }), getExportedMethodNames: () => [] };
        sdk.createAction = async (action) => action;
        return sdk;
    } finally {
        for (const [file, entry] of kept) {
            if (entry) require.cache[file] = entry;
            else delete require.cache[file];
        }
    }
}

const REFUSED_SYNTAX = 'module.exports=function(){var o={};({a:o.b}={a:1});return 1;};';
const OVERSIZE = 'module.exports=function(){var a,b;return 1;' + 'function f(){'.repeat(25) + 'a<b;' + '()=>1;'.repeat(10000) + '}'.repeat(25) + '};';
const H = 900000;

async function outcome(sdk, code, opts) {
    const lines = [], warn = console.warn;
    console.warn = (line) => lines.push(String(line));
    let error = null;
    try { await sdk.deploy({ CODE: code }, undefined, opts); } catch (e) { error = e; } finally { console.warn = warn; }
    return { error: error && error.message, lines };
}

const tipAt = (height) => async () => ({ chain_tip: { BTC: height } });

describe('deploy pre-flight at the inclusion height', function () {
    this.timeout(60000);

    const cases = [['meter', REFUSED_SYNTAX, /unsupported syntax under the allocation meter/],
        ['size', OVERSIZE, /contract too large to run once metered/]];
    for (const [rule, code, refusal] of cases) {
        it('refuses under the ' + rule + ' rule at its height and after, not one block before', async function () {
            const sdk = sdkArmedAt({ [rule]: H });
            assert.strictEqual((await outcome(sdk, code, { targetHeight: H - 1 })).error, null);
            assert.match((await outcome(sdk, code, { targetHeight: H })).error, refusal);
            assert.match((await outcome(sdk, code, { targetHeight: H + 1 })).error, refusal);
        });

        it('takes the block after the tip as the height of the ' + rule + ' rule', async function () {
            assert.strictEqual((await outcome(sdkArmedAt({ [rule]: H }, tipAt(H - 2)), code)).error, null);
            assert.match((await outcome(sdkArmedAt({ [rule]: H }, tipAt(H - 1)), code)).error, refusal);
        });

        it('warns plainly and does not refuse when the height is unknown under the ' + rule + ' rule', async function () {
            const { error, lines } = await outcome(sdkArmedAt({ [rule]: H }), code);
            assert.strictEqual(error, null);
            const notes = lines.filter((line) => /the block height of this deploy is unknown/.test(line));
            assert.strictEqual(notes.length, 1, lines.join('\n'));
            assert.match(notes[0], /enforces it from block 900000/);
        });
    }

    it('enforces the size rule alone while it is on and the memory rule is not', async function () {
        const sdk = sdkArmedAt({ size: H, meter: H + 100 });
        for (const targetHeight of [H, H + 99]) {
            assert.match((await outcome(sdk, OVERSIZE, { targetHeight })).error, /contract too large/);
            assert.strictEqual((await outcome(sdk, REFUSED_SYNTAX, { targetHeight })).error, null);
        }
        assert.match((await outcome(sdk, REFUSED_SYNTAX, { targetHeight: H + 100 })).error, /unsupported syntax/);
    });

    it('asks the explorer for nothing while no rule has a height', async function () {
        let asked = 0;
        const sdk = sdkArmedAt({}, async () => { asked++; return {}; });
        const { error, lines } = await outcome(sdk, REFUSED_SYNTAX);
        assert.strictEqual(error, null);
        assert.strictEqual(asked, 0);
        assert.deepStrictEqual(lines.filter((line) => /height/.test(line)), []);
    });
});
