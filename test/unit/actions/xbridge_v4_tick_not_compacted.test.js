'use strict';

const { expect } = require('chai');
const { XChainSDK } = require('../../../index.js');

function sdkWithTokenLookups(tokenLookups) {
    const sdk = new XChainSDK({ network: 'bitcoin-regtest', tickIds: { 'DOGE.BRPB1201': 47 } });
    sdk.explorer.getToken = async (tick) => {
        tokenLookups.push(tick);
        return { info: { tick, tick_id: 47 } };
    };
    return sdk;
}

describe('XBRIDGE ticker compaction', function () {
    let sdk;
    let tokenLookups;

    beforeEach(function () {
        tokenLookups = [];
        sdk = sdkWithTokenLookups(tokenLookups);
    });

    it('keeps an XBRIDGE v4 bridged TICK unchanged with default options', async function () {
        expect(sdk.options.compactTickers).to.equal(undefined);

        const result = await sdk.createAction({
            action: 'XBRIDGE',
            params: {
                version: 4,
                tick: 'DOGE.BRPB1201',
                originAddress: 'D5EQRCnPMXmRvUoZwC7gu7fYspean3PQ9a',
                amount: '1'
            }
        });

        expect(result.fields.TICK).to.equal('DOGE.BRPB1201');
        expect(result.actionString).to.equal(
            'XBRIDGE|4|DOGE.BRPB1201|D5EQRCnPMXmRvUoZwC7gu7fYspean3PQ9a|1'
        );
        expect(tokenLookups).to.deep.equal([]);
    });

    it('keeps an XBRIDGE v3 origin TICK unchanged with default options', async function () {
        const result = await sdk.createAction({
            action: 'XBRIDGE',
            params: {
                version: 3,
                tick: 'BRPB1201',
                destCoin: 'DOGE',
                destAddress: 'D5EQRCnPMXmRvUoZwC7gu7fYspean3PQ9a',
                amount: '1'
            }
        });

        expect(result.fields.TICK).to.equal('BRPB1201');
        expect(result.actionString).to.equal(
            'XBRIDGE|3|BRPB1201|DOGE|D5EQRCnPMXmRvUoZwC7gu7fYspean3PQ9a|1'
        );
        expect(tokenLookups).to.deep.equal([]);
    });

    it('still compacts ticker fields for non-XBRIDGE actions', async function () {
        const result = await sdk.createAction({
            action: 'DESTROY',
            params: { tick: 'DOGE.BRPB1201', amount: '1' }
        });

        expect(result.fields.TICK).to.equal('^47');
        expect(result.actionString).to.equal('DESTROY|0|^47|1');
        expect(tokenLookups).to.deep.equal(['DOGE.BRPB1201']);
    });
});
