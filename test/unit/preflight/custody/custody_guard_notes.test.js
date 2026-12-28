'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const { expect } = require('chai');
const fs = require('fs');
const path = require('path');
const { ASPECT_NOTES } = require('../../../../src/preflight/checks/misc.js');

const indexerMap = fs.readFileSync(path.join(__dirname, '../../../../src/preflight/INDEXER-MAP.md'), 'utf8');

describe('pre-flight custody guard notes', function () {
    const cases = [
        ['DEPOSIT', 'contract active-state resolves server-side', 'depositor'],
        ['WITHDRAW', 'deployer-only gate and contract credit resolve server-side', 'withdrawer'],
    ];

    for (const [action, currentClause, party] of cases) {
        it(`${action} names both custody guards and server-side resolution`, function () {
            const note = ASPECT_NOTES[action];

            expect(note).to.include(currentClause);
            expect(note).to.include('CONTROLLER_CUSTODY_GUARD');
            expect(note).to.include("token's transfer or all controller");
            expect(note).to.include(`SOURCE's own address controller (the ${party})`);
            expect(note).to.include('both guards and their gas resolve server-side');
        });
    }

    // The hashes follow the latest reviewed re-pin of each handler row (the 2026-11-18 guard
    // gas billing helper review); the custody note itself is unchanged by that review.
    const mapCases = [
        ['DEPOSIT', 'deposit', 'adaed6796a2da023b92e2fd6667b5876ab85c7db80be40fb98e65fff1133bfef'],
        ['WITHDRAW', 'withdraw', 'a367b284ded9dd653f54b096fb60f87ec9c836226c35bb7b69b1e72ebaaab7cc'],
    ];

    for (const [action, handler, hash] of mapCases) {
        it(`${action} maps its custody note to the landed indexer handler`, function () {
            const row = `| \`checks/misc.js\` (${action}) | \`src/actions/${handler}.js\` | \`${hash}\` |`;

            expect(indexerMap).to.include(row);
        });
    }
});
