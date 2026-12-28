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
 * The price of a contract's source in the pre-flight and in the gas suggestion.
 ********************************************************************/
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const seams = require('../../../../src/XChainSDK/contracts_and_sessions.js');
const ContractUtils = require('../../../../src/contract/utils.js');
const { sourceGas, sourceTokens } = require('../../../../src/contract/metering/source_price.js');

const padded = (tokens) => 'module.exports=function(x){return 7;' + ';'.repeat(tokens - 14) + '};';
const INDEXER_VECTOR_SOURCE = 'module.exports={run:function(){return 1}};';
const INDEXER_SOURCE_GAS = 1;
const PUBLIC_GATES = Object.freeze({
    'BTC:mainnet': 982272, 'LTC:mainnet': 3238988, 'DOGE:mainnet': 6520420,
    'BTC:testnet': 169121, 'LTC:testnet': 5206175, 'DOGE:testnet': 68219171,
});

function sdkOn(coin, network) {
    const sdk = Object.create(seams);
    sdk.config = { network: { BTC: 'bitcoin', LTC: 'litecoin', DOGE: 'dogecoin' }[coin] + '-' + network };
    sdk.explorer = { coin: (network === 'testnet' ? 'T' : '') + coin };
    sdk.contracts = {
        decode: (source) => source,
        checkExportedMeta: () => ({ advisories: [], error: null }),
        getExportedMethodNames: () => [],
    };
    return sdk;
}

function registerBoundaryTests() {
    it('warns when source pricing alone exceeds GAS_LIMIT only at an active height', function () {
        const code = padded(17);
        assert.strictEqual(sourceGas(code), 2);
        for (const [key, start] of Object.entries(PUBLIC_GATES)) {
            const [coin, network] = key.split(':');
            const sdk = sdkOn(coin, network);
            const sourceWarnings = (height) => {
                const lines = [];
                const old = console.warn;
                console.warn = (line) => lines.push(String(line));
                try { sdk.preflightContractLint({ CODE: code, GAS_LIMIT: '1' }, 'block', height); }
                finally { console.warn = old; }
                return lines.filter((line) => line.includes('source alone costs'));
            };
            assert.deepStrictEqual(sourceWarnings(start - 1), [], key + ' below');
            assert.deepStrictEqual(sourceWarnings(undefined), [], key + ' unknown');
            assert.strictEqual(sourceWarnings(start).length, 1, key + ' active');
        }
    });

    it('matches the indexer source quote across every coin boundary', function () {
        assert.strictEqual(sourceGas(INDEXER_VECTOR_SOURCE), INDEXER_SOURCE_GAS);
        const helper = new ContractUtils();
        for (const [key, start] of Object.entries(PUBLIC_GATES)) {
            const [coin, network] = key.split(':');
            const sdk = sdkOn(coin, network);
            for (const [height, indexerPrice] of [
                [start - 1, 0], [start, INDEXER_SOURCE_GAS], [start + 1, INDEXER_SOURCE_GAS],
            ]) {
                const allocationMeter = sdk.allocationSyntaxEnforced(height);
                const estimate = helper.suggestGasLimit(INDEXER_VECTOR_SOURCE, { allocationMeter });
                assert.strictEqual(estimate.sourceGas, indexerPrice, key + ':' + height);
            }
        }
        assert.strictEqual(Object.hasOwn(helper.suggestGasLimit(INDEXER_VECTOR_SOURCE), 'sourceGas'), false);
    });
}

describe('contract source price pre-flight', function () {
    const warned = (code, opts) => seams.validateContract(code, opts).warnings.filter((w) => w.rule === 'source-price');

    it('warns of a source past the ordinary number of tokens, and stays valid', function () {
        const code = padded(6145), result = seams.validateContract(code, { allocationMeter: true });
        assert.strictEqual(sourceTokens(code), 6145);
        assert.strictEqual(result.valid, true);
        const [warning] = warned(code, { allocationMeter: true });
        assert.strictEqual(warning.severity, 'warning');
        assert.ok(warning.message.includes('pays ' + sourceGas(code) + ' gas'), warning.message);
    });

    it('is typed, with the other options for a chain with the VM rules', function () {
        const types = fs.readFileSync(path.join(__dirname, '../../../../index.d.ts'), 'utf8');
        assert.ok(types.includes('validateContract(code: string, opts?: ContractValidationOptions): ContractValidationResult;'));
        const options = types.split('export interface ContractValidationOptions {')[1].split('\n}')[0];
        for (const name of ['allocationMeter', 'enforceAllocationSyntax', 'enforceMeteredSize']) assert.ok(options.includes('    ' + name + '?: boolean;'), name);
        assert.ok(options.includes('    gasLimit?: string | number;'));
        assert.ok(types.includes('    sourceGas?: number;'));
    });

    it('says nothing of an ordinary source, or where the rule is off', function () {
        assert.deepStrictEqual(warned(padded(6144), { allocationMeter: true }), []);
        assert.deepStrictEqual(warned(padded(7000)), []);
        assert.deepStrictEqual(warned(padded(7000), { allocationMeter: false }), []);
    });

    it('adds the price to the gas suggestion only where the rule is on', function () {
        const helper = new ContractUtils();
        const code = padded(9000);
        const [off, on] = [helper.suggestGasLimit(code), helper.suggestGasLimit(code, { allocationMeter: true })];
        assert.deepStrictEqual(helper.suggestGasLimit(code, {}), off);
        assert.ok(Math.abs(on.suggested - off.suggested - sourceGas(code)) <= 10000);
        assert.ok(on.rationale.endsWith(sourceGas(code) + ' gas for the source'));
    });

    registerBoundaryTests();
});
