'use strict';

const { expect } = require('chai');
const XChainSDK = require('../../../../src/XChainSDK/index.js');
const { resolveSdkNetwork, sdkNetworkName } = require('../../../../src/preflight/sdk_network.js');
const { gasConfig, xchainFeeDebit } = require('../../../../src/preflight/checks/batch/fee_projection.js');
const { activationPlane } = require('../../../../src/preflight/activation.js');

describe('pre-flight SDK network resolution', function () {
    for (const [name, coin] of [
        ['dogecoin-regtest', 'DOGE'],
        ['litecoin-regtest', 'LTC'],
        ['bitcoin-regtest', 'BTC'],
    ]) {
        it(`resolves ${name} from a real SDK instance`, function () {
            const sdk = new XChainSDK({ network: name });
            expect(sdk.config.network).to.equal(undefined);
            expect(sdkNetworkName(sdk)).to.equal(name);
            expect(resolveSdkNetwork(sdk)).to.deep.equal({ coin, network: 'regtest' });
            expect(activationPlane(sdk)).to.deep.equal({ coin, network: 'regtest' });
            expect(gasConfig(sdk).coin).to.equal(coin);
        });
    }

    it('uses the resolved coin when choosing the fee debit mode', function () {
        const dogeGas = gasConfig(new XChainSDK({ network: 'dogecoin-regtest' }));
        const btcGas = gasConfig(new XChainSDK({ network: 'bitcoin-regtest' }));
        expect(xchainFeeDebit({}, dogeGas)).to.equal(false);
        expect(xchainFeeDebit({}, btcGas)).to.equal(true);
    });
});
