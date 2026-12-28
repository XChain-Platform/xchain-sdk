'use strict';

const coins = require('../coins');
const { parseCoinCode } = require('../utils/endpoints.js');

function sdkNetworkName(sdk) {
    const candidates = [
        sdk && sdk.network,
        sdk && sdk.options && sdk.options.network,
        sdk && sdk.actions && sdk.actions.network,
        sdk && sdk.config && sdk.config.network,
    ];
    const network = candidates.find((value) => typeof value === 'string' && value.trim() !== '');
    return network ? network.trim() : null;
}

function resolveSdkNetwork(sdk) {
    try {
        const name = String(sdkNetworkName(sdk) || '').toLowerCase();
        const [fullName, network] = name.split('-');
        const coin = coins.FULL_NAME_TO_TICK[fullName];
        if (coin && coins.NETWORKS.includes(network)) return { coin, network };

        const fromCoin = parseCoinCode(sdk && sdk.explorer && sdk.explorer.coin);
        if (coins.NETWORKS.includes(fullName) && !network)
            return { coin: fromCoin ? fromCoin.coin : null, network: fullName };
        return fromCoin;
    } catch (error) {
        return null;
    }
}

module.exports = { sdkNetworkName, resolveSdkNetwork };
