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
 * Deploy pre-flight: the allocation meter's closed syntax table.
 ********************************************************************/
'use strict';

const assert = require('assert');
const contracts = require('../../../../src/XChainSDK/contracts_and_sessions.js');
const { allocationSyntaxFinding, ALLOCATION_SYNTAX_REFUSAL } = require('../../../../src/contract/allocation_syntax_preflight.js');
const { ALLOCATION_SYNTAX_REFUSAL: TABLE_REFUSAL } = require('../../../../src/contract/metering/allocation_syntax.js');
const { ACTIVATION_MIRRORS } = require('../../../../src/preflight/activation.js');
const CONTRACT_SOURCES = require('../../../../src/contract/templates.js');
const ContractUtils = require('../../../../src/contract/utils.js');
const PUBLIC_GATES = Object.freeze({
    'BTC:mainnet': 982200, 'LTC:mainnet': 3238700, 'DOGE:mainnet': 6519700,
    'BTC:testnet': 168720, 'LTC:testnet': 5175540, 'DOGE:testnet': 68215100,
});

const META = 'meta:{name:"probe",description:"allocation syntax probe",version:"1.0.0"}';
const wrap = (body) => 'module.exports={' + META + ',run:function(){' + body + '}};';

// Each of these is outside the meter's closed table.
const REFUSED = {
    'super property write': wrap('var o={m(){super.x=1;return 1}};return o.m();'),
    'super computed read': wrap('var o={m(){return super["x"]}};return o.m();'),
    'member as an object pattern leaf': wrap('var o={},s={x:1};({x:o.a}=s);return o.a;'),
    'member as an array pattern leaf': wrap('var o={};[o.a]=[1];return o.a;'),
    'member as a for-in head': wrap('var o={},s={k:1};for(o.k in s){}return 1;'),
    'member as a for-of head': wrap('var o={};for(o.k of [1]){}return 1;'),
};
// Forms the table names, which must keep deploying.
const ACCEPTED = {
    'plain destructuring': wrap('var s={x:1,y:[2]};var {x,y:[z]}=s;return x+z;'),
    'member store and update': wrap('var o={};o.a=1;o.a++;o.b=[1,2];return o.a;'),
    'super read by name': wrap('var p={x:1},o={__proto__:p,m(){return super.x}};return o.m();'),
    'for-of over names': wrap('var t=0;for(var v of [1,2]){t+=v}return t;'),
    'class with a constructor super call': wrap('class A{constructor(){this.a=1}}class B extends A{constructor(){super();this.b=2}}return new B().b;'),
};

// A stand-in SDK: the pre-flight reads only config.network, explorer.coin and contracts.decode.
function sdkOn(network, coin = null) {
    const sdk = Object.create(contracts);
    sdk.config = { network };
    sdk.explorer = { coin };
    sdk.contracts = { decode: (s) => s, checkExportedMeta: () => ({ advisories: [], error: null }),
        getExportedMethodNames: () => [] };
    return sdk;
}

function tableVerdictCases() {
    it('uses the refusal text of the vendored table', function () {
        assert.strictEqual(ALLOCATION_SYNTAX_REFUSAL, TABLE_REFUSAL);
        assert.strictEqual(ALLOCATION_SYNTAX_REFUSAL, 'unsupported syntax under the allocation meter');
    });

    for (const [name, code] of Object.entries(REFUSED)) {
        it('refuses a ' + name + ' only when asked to', function () {
            assert.deepStrictEqual(contracts.validateContract(code).errors, [], name + ' must pass the plain lint');
            const finding = allocationSyntaxFinding(code);
            assert.ok(finding, name + ' should be outside the table');
            const verdict = contracts.validateContract(code, { enforceAllocationSyntax: true });
            assert.strictEqual(verdict.valid, false);
            assert.strictEqual(verdict.errors[0].rule, 'allocation-syntax');
            assert.strictEqual(verdict.errors[0].message, ALLOCATION_SYNTAX_REFUSAL);
        });
    }

    for (const [name, code] of Object.entries(ACCEPTED)) {
        it('accepts ' + name, function () {
            assert.strictEqual(allocationSyntaxFinding(code), null, name);
            assert.strictEqual(contracts.validateContract(code, { enforceAllocationSyntax: true }).valid, true);
        });
    }

    it('keeps the verdict for any option other than exactly true', function () {
        const code = REFUSED['super property write'];
        for (const opts of [undefined, {}, { enforceAllocationSyntax: false }, { enforceAllocationSyntax: 1 }])
            assert.strictEqual(contracts.validateContract(code, opts).valid, true, JSON.stringify(opts));
    });

    it('leaves a source acorn cannot parse to the lint', function () {
        assert.strictEqual(allocationSyntaxFinding('module.exports={'), null);
    });

    it('reports the other lint errors first, as the chain does', function () {
        const code = wrap('var o={m(){super.x=10n;return 1}};return o.m();');
        const verdict = contracts.validateContract(code, { enforceAllocationSyntax: true });
        assert.strictEqual(verdict.valid, false);
        assert.ok(verdict.errors.every((e) => e.rule !== 'allocation-syntax'));
    });

    it('accepts every shipped template and pattern under the table', function () {
        const all = Object.assign({}, CONTRACT_SOURCES.templates || {}, CONTRACT_SOURCES.patterns || {});
        assert.ok(Object.keys(all).length >= 5, 'no embedded contract sources found');
        for (const [name, b64] of Object.entries(all)) {
            const code = Buffer.from(b64, 'base64').toString('utf8');
            assert.strictEqual(allocationSyntaxFinding(code), null, name);
        }
    });
}

function warningCases() {
    it('warns of a refused form where no chain is named, and for a chain with the meter', function () {
        const told = (list) => list.filter((w) => String(w.message || w).includes(ALLOCATION_SYNTAX_REFUSAL)).length;
        for (const [code, times] of [...Object.values(REFUSED).map((c) => [c, 1]), [wrap('return new.target;'), 1], [ACCEPTED['plain destructuring'], 0]]) {
            const checked = new ContractUtils().validate(code);
            assert.strictEqual(checked.valid, true);
            assert.strictEqual(told(checked.warnings || []), times, code);
            const armed = contracts.validateContract(code, { allocationMeter: true });
            assert.strictEqual(armed.valid, true);
            assert.strictEqual(told(armed.warnings), times, code);
        }
        const both = contracts.validateContract(REFUSED['super property write'], { allocationMeter: true, enforceAllocationSyntax: true });
        assert.deepStrictEqual([told(both.errors), told(both.warnings)], [1, 0]);
    });
}

function activationGateCases() {
    it('mirrors the indexer v1.0.13 heights and keeps unidentified planes fail-closed', function () {
        const row = ACTIVATION_MIRRORS.VM_ALLOCATION_METER;
        assert.strictEqual(row.key, 'vm_allocation_meter_activation.VM_ALLOCATION_METER_ACTIVATION');
        assert.strictEqual(row.unit, 'height');
        assert.deepStrictEqual(row.table, Object.assign({ mainnet: 'UNARMED' }, PUBLIC_GATES,
            { testnet: 'UNARMED', regtest: 0 }));
    });

    it('blocks a refused deploy on regtest with the chain verdict', function () {
        const code = REFUSED['member as an object pattern leaf'];
        for (const network of ['regtest', 'bitcoin-regtest', 'dogecoin-regtest']) {
            const sdk = sdkOn(network);
            assert.strictEqual(sdk.allocationSyntaxEnforced(), true, network);
            assert.throws(() => sdk.preflightContractLint({ CODE: code }), (e) => {
                assert.strictEqual(e.code, 'CONTRACT_LINT_FAILED');
                assert.match(e.message, /unsupported syntax under the allocation meter \(MemberExpression in /);
                assert.strictEqual(e.details.verdict, 'invalid: CODE_ENCODING (unsupported syntax under the allocation meter)');
                return true;
            }, network);
        }
    });

    it('accepts below each public gate and refuses at it', function () {
        const code = REFUSED['member as an object pattern leaf'];
        for (const [key, height] of Object.entries(PUBLIC_GATES)) {
            const [coin, plane] = key.split(':');
            const name = { BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin' }[coin] + '-' + plane;
            const sdk = sdkOn(name, (plane === 'testnet' ? 'T' : '') + coin);
            assert.strictEqual(sdk.allocationSyntaxEnforced(height - 1), false, key + ' below');
            assert.doesNotThrow(() => sdk.preflightContractLint({ CODE: code }, 'block', height - 1), key + ' below');
            assert.strictEqual(sdk.allocationSyntaxEnforced(height), true, key + ' at');
            assert.throws(() => sdk.preflightContractLint({ CODE: code }, 'block', height),
                (e) => e.code === 'CONTRACT_LINT_FAILED', key + ' at');
        }
    });

    it('only warns in warn mode and skips in off mode', function () {
        const sdk = sdkOn('regtest');
        const code = REFUSED['super property write'];
        assert.doesNotThrow(() => sdk.preflightContractLint({ CODE: code }, 'warn'));
        assert.doesNotThrow(() => sdk.preflightContractLint({ CODE: code }, 'off'));
    });
}

describe('deploy pre-flight: allocation meter syntax table', function () {
    tableVerdictCases();
    warningCases();
    activationGateCases();
});
