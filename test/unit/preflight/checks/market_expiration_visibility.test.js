'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

const fs = require('fs');
const path = require('path');
const { expect } = require('chai');
const resolvers = require('../../../../src/preflight/resolvers.js');

const PREFLIGHT_ROOT = path.join(__dirname, '..', '..', '..', '..', 'src', 'preflight');
const read = (name) => fs.readFileSync(path.join(PREFLIGHT_ROOT, name), 'utf8');

describe('market edit expiration visibility', function () {
    it('pins why an expired dispenser edit cannot be refused client-side', async function () {
        const record = { action: 'DISPENSER', state: { expiration: '1792923623', status: 'open' } };
        const ctx = {
            fetch: async (_name, _key, producer) => ({ ok: true, value: await producer() }),
            sdk: { explorer: { getAction: async () => ({ data: record }) } },
        };
        const resolved = await resolvers.resolveDispenserState(ctx, '42');
        expect(resolved.dispenser.state.expiration).to.equal('1792923623');

        const pipeline = read('index.js');
        expect(pipeline).to.include('ctx.targetHeight = targetHeight;');
        expect(pipeline).to.not.match(/\b(?:targetBlockTime|blockTime|blockTimestamp|block_time)\b/);
    });

    it('pins why expired ORDER and SWAP edits cannot be refused client-side', function () {
        expect(Object.keys(resolvers).sort()).to.deep.equal([
            'actionRecord', 'resolveDispenserState', 'resolveGiveRemaining', 'rows',
        ]);

        const trading = read(path.join('checks', 'trading.js'));
        expect(trading).to.include("ctx.addUnverified(noun + '_REFERENCE', 'cancel/edit reference resolution is server-side')");
    });
});
