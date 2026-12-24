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
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

// The bitcoinjs-lib 6 shim only runs when version 6 is what resolves, and this
// package pins 7, so the check runs in a child process whose bitcoinjs-lib
// resolves to the dev-only bitcoinjs-lib-v6 alias.
const MODULES = path.resolve(__dirname, '../../../node_modules');
const V6_SHIM = path.resolve(__dirname, '../../../src/utils/apply_bufferutils_patch/v6.js');

const CHILD = `
const Module = require('module');
const resolve = Module._resolveFilename;
const modules = process.env.V6_MODULES;
Module._resolveFilename = function (request, parent, ...rest) {
    const hit = /^(bitcoinjs-lib)(\\/.*|)$/.exec(request);
    if (hit) request = modules + '/bitcoinjs-lib-v6' + hit[2];
    return resolve.call(this, request, parent, ...rest);
};
const { Psbt } = require('bitcoinjs-lib');
require(process.env.V6_SHIM);
function finalized(inputValue, outputValue) {
    const psbt = new Psbt();
    psbt.addInput({ hash: Buffer.alloc(32, 1), index: 0,
        witnessUtxo: { script: Buffer.from('0014' + '11'.repeat(20), 'hex'), value: inputValue } });
    psbt.addOutput({ script: Buffer.from('0014' + '22'.repeat(20), 'hex'), value: outputValue });
    psbt.updateInput(0, { finalScriptWitness: Buffer.from([0]) });
    return psbt;
}
const small = finalized(9007199254740993n, 9007199254740000n);
const big = finalized(20000000000000001n, 9007199254740993n);
let extractError = null;
try { big.extractTransaction(); } catch (e) { extractError = e.message; }
const bigFee = big.getFee();
console.log(JSON.stringify({
    smallFeeType: typeof small.getFee(), smallFee: String(small.getFee()),
    bigFeeType: typeof bigFee, bigFee: String(bigFee),
    bigRateType: typeof big.getFeeRate(), extractError,
}));
`;

const LOAD_CHILD = `
const Module = require('module');
const resolve = Module._resolveFilename;
const modules = process.env.V6_MODULES;
Module._resolveFilename = function (request, parent, ...rest) {
    const hit = /^(bitcoinjs-lib)(\\/.*|)$/.exec(request);
    if (hit) request = modules + '/bitcoinjs-lib-v6' + hit[2];
    return resolve.call(this, request, parent, ...rest);
};
require(process.env.V6_SHIM);
const psbtPath = modules + '/bitcoinjs-lib-v6/src/psbt.js';
const fromPsbt = Module.createRequire(psbtPath);
const toolsPath = fromPsbt.resolve('bip174/src/lib/converter/tools');
const witnessPath = fromPsbt.resolve('bip174/src/lib/converter/input/witnessUtxo');
const tools = require(toolsPath);
const witness = require(witnessPath);
let readsBigInt = true;
try { tools.readUInt64LE(Buffer.from([0,0,0,0,0,0,0x20,0]), 0); } catch (_) { readsBigInt = false; }
console.log(JSON.stringify({
    nestedCopy: toolsPath.includes('bitcoinjs-lib-v6/node_modules/bip174'),
    readsBigInt,
    acceptsBigInt: witness.check({ script: Buffer.alloc(1), value: 1n }),
}));
`;

describe('bitcoinjs-lib 6 fee shim keeps the Number-or-BigInt reader rule', function () {
    let result;

    before(function () {
        const modules = MODULES;
        const manifest = path.join(modules, 'bitcoinjs-lib-v6', 'package.json');
        const version = JSON.parse(fs.readFileSync(manifest, 'utf8')).version;
        expect(version, 'the bitcoinjs-lib-v6 dev alias must be version 6').to.match(/^6\./);
        const out = cp.execFileSync(process.execPath, ['-e', CHILD], {
            encoding: 'utf8', env: Object.assign({}, process.env, { V6_MODULES: modules, V6_SHIM }),
        });
        result = JSON.parse(out.trim().split('\n').pop());
    });

    it('patches the bip174 copy that bitcoinjs-lib 6 loads', function () {
        const out = cp.execFileSync(process.execPath, ['-e', LOAD_CHILD], {
            encoding: 'utf8', env: Object.assign({}, process.env, { V6_MODULES: MODULES, V6_SHIM }),
        });
        const loadResult = JSON.parse(out.trim().split('\n').pop());
        expect(loadResult.nestedCopy).to.equal(true);
        expect(loadResult.readsBigInt).to.equal(true);
        expect(loadResult.acceptsBigInt).to.equal(true);
    });

    it('returns a Number for a fee that is exactly representable', function () {
        expect(result.smallFeeType).to.equal('number');
        expect(result.smallFee).to.equal('993');
    });

    it('returns the exact BigInt for a fee above 2^53-1', function () {
        expect(result.bigFeeType).to.equal('bigint');
        expect(result.bigFee).to.equal((20000000000000001n - 9007199254740993n).toString());
    });

    it('keeps the fee rate a Number so the stock fee check can multiply it', function () {
        expect(result.bigRateType).to.equal('number');
        expect(result.extractError).to.match(/paying around/);
    });
});
