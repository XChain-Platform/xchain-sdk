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
const { evaluatePolicy, capFor, windowUsedFor } = require('../../../../src/cosigner/policy_evaluator.js');

const send = (params) => ({ action: 'SEND', params });

describe('policyEvaluator scalar fields', function () {
    it('denies non-scalar value fields before cap lookup or serialization', function () {
        const policy = { allowedActions: new Set(['SEND']),
            maxPerAction: { SEND: { GOLD: '1', '*': '1000' } } };
        for (const params of [
            { tick: ['GOLD'], amount: '500', destination: 'addr' },
            { tick: true, amount: '1', destination: 'addr' },
            { tick: 'GOLD', amount: ['1'], destination: 'addr' },
            { tick: 'GOLD', amount: '1', destination: [['addr']] },
        ]) {
            const verdict = evaluatePolicy(policy, send(params));
            expect(verdict.ok).to.equal(false);
            expect(verdict.violation.code).to.equal('POLICY_PARAM_INVALID');
        }
    });

    it('makes tick-keyed cap helpers fail closed on non-scalar keys', function () {
        expect(() => capFor({ '*': '5' }, ['TOK'])).to.throw(TypeError);
        expect(() => windowUsedFor({ TOK: '1' }, ['TOK'])).to.throw(TypeError);
        expect(capFor({ '*': '5' }, undefined)).to.equal('5');
    });
});
