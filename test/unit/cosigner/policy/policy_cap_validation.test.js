// Copyright © 2025–2026 Dankest, LLC
// Based on XChain Platform by Dankest, LLC
//
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// This file is part of XChain Platform. Licensed under the GNU Affero
// General Public License v3.0 or later; see LICENSE.md.

'use strict';

const { expect } = require('chai');
const {
    evaluatePolicy, hasEnforceableCap, invalidCapEntries, isValidCapValue,
} = require('../../../../src/cosigner/policy_evaluator.js');

const send = (amount) => ({ action: 'SEND', params: { tick: 'TOK', amount } });

describe('policy cap value validation', function () {
    it('accepts only canonical decimal strings or finite non-negative numbers', function () {
        for (const value of ['0', '10', '0.5', 0, 10, 0.5])
            expect(isValidCapValue(value), String(value)).to.equal(true);
        for (const value of ['NaN', 'Infinity', '1,000', '1e5', ' 5', '-1', -1, NaN, Infinity, null])
            expect(isValidCapValue(value), String(value)).to.equal(false);
        expect(hasEnforceableCap({ '*': 'NaN' })).to.equal(false);
        expect(hasEnforceableCap({ '*': '10' })).to.equal(true);
    });

    it('reports every malformed own cap entry, including a named override', function () {
        const policy = {
            maxPerAction: { SEND: { '*': '10', TOK: 'NaN' }, MINT: '5' },
            maxPerWindow: { perTick: { '*': 'Infinity' } },
            confirmAbove: { perTick: { TOK: '1,000' } },
        };
        expect(invalidCapEntries(policy).map((entry) => entry.path)).to.deep.equal([
            'maxPerAction.SEND.TOK',
            'maxPerAction.MINT',
            'maxPerWindow.perTick.*',
            'confirmAbove.perTick.TOK',
        ]);
    });

    it('denies malformed action and window caps without throwing', function () {
        const policies = [
            { allowedActions: ['SEND'], maxPerAction: { SEND: { TOK: 'NaN' } } },
            { allowedActions: ['SEND'], maxPerAction: { SEND: { TOK: 'Infinity' } } },
            { allowedActions: ['SEND'], maxPerAction: { SEND: { TOK: '1,000' } } },
            { allowedActions: ['SEND'], maxPerWindow: { hours: 1, perTick: { TOK: 'NaN' } } },
            { allowedActions: ['SEND'], maxPerWindow: { hours: 1, perTick: { TOK: 'Infinity' } } },
            { allowedActions: ['SEND'], maxPerWindow: { hours: 1, perTick: { TOK: '1,000' } } },
        ];
        for (const policy of policies) {
            let verdict;
            expect(() => { verdict = evaluatePolicy(policy, send('1')); }).to.not.throw();
            expect(verdict.ok).to.equal(false);
            expect(verdict.violation.code).to.equal('POLICY_CAP_INVALID');
        }
    });

    it('requires confirmation when a malformed advisory threshold reaches evaluation', function () {
        const policy = { allowedActions: ['SEND'], confirmAbove: { perTick: { TOK: 'NaN' } } };
        const verdict = evaluatePolicy(policy, send('1'));
        expect(verdict.ok).to.equal(true);
        expect(verdict.evaluation.needsConfirmation).to.equal(true);
    });
});
