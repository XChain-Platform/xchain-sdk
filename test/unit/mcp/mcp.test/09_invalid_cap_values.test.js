'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const { buildServer } = require('../../../../mcp/server.js');
const { buildCapValidator } = require('../../../../mcp/server_dependencies.js');

const build = (policy) => () => buildServer({
    sdkFactory: () => ({ agentSession: () => ({ address: 'agentaddr' }) }),
    wallet: { wif: 'W', policy },
});

describe('MCP wallet invalid cap values', function () {
    it('refuses malformed action and window caps at startup', function () {
        const malformed = [
            { allowedActions: ['SEND'], maxPerAction: { SEND: { '*': 'NaN' } } },
            { allowedActions: ['SEND'], maxPerAction: { SEND: { '*': 'Infinity' } } },
            { allowedActions: ['SEND'], maxPerWindow: { hours: 1, perTick: { '*': 'NaN' } } },
            { allowedActions: ['SEND'], maxPerWindow: { hours: 1, perTick: { '*': 'Infinity' } } },
        ];
        for (const policy of malformed)
            expect(build(policy), JSON.stringify(policy)).to.throw(/binding amount ceiling/);
    });

    it('refuses a malformed named override hidden by a valid wildcard', function () {
        const policy = {
            allowedActions: ['SEND'],
            maxPerAction: { SEND: { '*': '10', TOK: 'NaN' } },
        };
        expect(build(policy)).to.throw(/maxPerAction\.SEND\.TOK/);
    });

    it('fails closed when an installed SDK predates cap-value validation', function () {
        const validate = buildCapValidator(undefined, undefined);
        const policy = { allowedActions: ['SEND'], maxPerAction: { SEND: { '*': '10' } } };
        expect(() => validate(policy)).to.throw(/requires SDK cap-value validation support/);
    });
});
