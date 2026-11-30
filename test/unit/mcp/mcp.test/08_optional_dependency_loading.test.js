'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const fs = require('fs');
const os = require('os');
const path = require('path');
const { expect } = require('chai');
const { optional } = require('../../../../mcp/server_dependencies.js');

describe('MCP optional dependency loading', function () {
    let missing;
    let noMember;
    let ok;
    let throws;

    before(function () {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mcp-optional-load-'));
        missing = path.join(dir, 'missing.js');
        noMember = path.join(dir, 'no-member.js');
        ok = path.join(dir, 'ok.js');
        throws = path.join(dir, 'throws.js');
        fs.writeFileSync(noMember, "'use strict';\nmodule.exports = {};\n");
        fs.writeFileSync(ok, "'use strict';\nmodule.exports = { fn: () => 1 };\n");
        fs.writeFileSync(throws, "'use strict';\nthrow new Error('boom-at-load');\n");
    });

    it('distinguishes an absent module from one that throws while loading', function () {
        expect(optional([missing])).to.equal(null);
        expect(() => optional([throws])).to.throw('boom-at-load');
        expect(() => optional([missing, throws])).to.throw('boom-at-load');
    });

    it('loads a resolved fallback and preserves a missing member', function () {
        expect(optional([missing, ok], 'fn')()).to.equal(1);
        expect(optional([noMember], 'fn')).to.equal(undefined);
    });
});
