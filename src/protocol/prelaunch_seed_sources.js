'use strict';

const PRELAUNCH_SEED_SOURCES = Object.freeze({ 'BTC:mainnet': Object.freeze(['1XChain3M4uRwcHqt4XuhVBUQ8cL4qQsA']), 'LTC:mainnet': Object.freeze([]), 'DOGE:mainnet': Object.freeze([]) });

function isPrelaunchSeedSource(source, coin) {
    if (typeof source !== 'string' || source.length === 0) return false;
    if (typeof coin !== 'string' || coin.length === 0) return false;
    const key = coin + ':mainnet';
    if (!Object.prototype.hasOwnProperty.call(PRELAUNCH_SEED_SOURCES, key)) return false;
    return PRELAUNCH_SEED_SOURCES[key].includes(source);
}

module.exports = { PRELAUNCH_SEED_SOURCES, isPrelaunchSeedSource };
