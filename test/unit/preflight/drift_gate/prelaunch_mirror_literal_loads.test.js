'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const sourcePath = path.join(__dirname, '../../../../bin/prelaunch_mirror_drift.js');

describe('prelaunch mirror module loading', function () {
    it('loads fixed SDK mirrors through literal require calls', function () {
        const source = fs.readFileSync(sourcePath, 'utf8');
        assert.match(source, /require\(['"]\.\.\/src\/protocol\/prelaunch_seed_sources\.js['"]\)/);
        assert.match(source, /require\(['"]\.\.\/src\/protocol\/validator_wire_actions\.js['"]\)/);
    });
});
