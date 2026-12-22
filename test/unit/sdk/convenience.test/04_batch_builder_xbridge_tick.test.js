/*
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of XChain Platform. Licensed under the GNU Affero
 * General Public License v3.0 or later; see LICENSE.md.
 */

'use strict';

const { expect } = require('chai');
const { XChainSDK } = require('../../../../index.js');

const ADDRESS = 'D5EQRCnPMXmRvUoZwC7gu7fYspean3PQ9a';

function compactingSdk(lookups) {
    const sdk = new XChainSDK({
        network: 'bitcoin-regtest',
        tickIds: { BRPB1201: 47, 'DOGE.BRPB1201': 47 },
    });
    sdk.explorer.getToken = async (tick) => {
        lookups.push(tick);
        return { info: { tick, tick_id: 47 } };
    };
    return sdk;
}

const subCommands = (result) => result.actionString.split('|').slice(2).join('|').split(';');

describe('BatchBuilder XBRIDGE ticker compaction', function () {
    it('keeps v3 and v4 TICK values in the resolver for any VERSION key casing', async function () {
        const lookups = [];
        const sdk = compactingSdk(lookups);
        for (const params of [
            { version: 3, tick: 'BRPB1201' },
            { version: '03', tick: 'BRPB1201' },
            { Version: '3', tick: 'BRPB1201' },
            { VERSION: 4, TICK: 'DOGE.BRPB1201' },
        ]) {
            const result = await sdk.tickResolver.resolveActionParams('xbridge', params);
            expect(result.tick || result.TICK).to.equal(params.tick || params.TICK);
        }
        expect(lookups).to.deep.equal([]);
    });

    it('keeps XBRIDGE v3 and v4 TICK values by name', async function () {
        const lookups = [];
        const result = await compactingSdk(lookups).batch()
            .add('XBRIDGE', {
                version: 3, tick: 'BRPB1201', destCoin: 'DOGE',
                destAddress: ADDRESS, amount: '1',
            })
            .add('XBRIDGE', {
                version: 4, tick: 'DOGE.BRPB1201', originAddress: ADDRESS, amount: '1',
            })
            .build();

        expect(subCommands(result)).to.deep.equal([
            `XBRIDGE|3|BRPB1201|DOGE|${ADDRESS}|1`,
            `XBRIDGE|4|DOGE.BRPB1201|${ADDRESS}|1`,
        ]);
        expect(lookups).to.deep.equal([]);
    });
});

describe('BatchBuilder XBRIDGE ticker compaction', function () {
    it('keeps selector-chosen XBRIDGE v3 and v4 TICK values by name', async function () {
        const lookups = [];
        const sdk = compactingSdk(lookups);
        const created = await sdk.createAction({
            action: 'XBRIDGE',
            params: { tick: 'BRPB1201', destCoin: 'DOGE', destAddress: ADDRESS, amount: '1' },
        });
        const batched = await sdk.batch()
            .add('XBRIDGE', {
                tick: 'BRPB1201', destCoin: 'DOGE', destAddress: ADDRESS, amount: '1',
            })
            .add('XBRIDGE', {
                tick: 'DOGE.BRPB1201', originAddress: ADDRESS, amount: '1',
            })
            .build();

        expect(created.actionString).to.equal(`XBRIDGE|3|BRPB1201|DOGE|${ADDRESS}|1`);
        expect(subCommands(batched)).to.deep.equal([
            `XBRIDGE|3|BRPB1201|DOGE|${ADDRESS}|1`,
            `XBRIDGE|4|DOGE.BRPB1201|${ADDRESS}|1`,
        ]);
        expect(lookups).to.deep.equal([]);
    });

    it('leaves XBRIDGE formats outside v3 and v4 on the normal compaction path', async function () {
        const lookups = [];
        const sdk = compactingSdk(lookups);
        const result = await sdk.tickResolver.resolveActionParams('XBRIDGE', {
            version: 2, tick: 'BRPB1201',
        });
        expect(result.tick).to.equal('^47');
        expect(lookups).to.deep.equal(['BRPB1201']);
    });

    it('still compacts another action in the same batch', async function () {
        const lookups = [];
        const result = await compactingSdk(lookups).batch()
            .add('XBRIDGE', {
                version: 3, tick: 'BRPB1201', destCoin: 'DOGE',
                destAddress: ADDRESS, amount: '1',
            })
            .add('DESTROY', { tick: 'DOGE.BRPB1201', amount: '1' })
            .build();

        expect(subCommands(result)).to.deep.equal([
            `XBRIDGE|3|BRPB1201|DOGE|${ADDRESS}|1`,
            'DESTROY|0|^47|1',
        ]);
        expect(lookups).to.deep.equal(['DOGE.BRPB1201']);
    });
});
