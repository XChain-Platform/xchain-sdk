'use strict';

const coins = require('../coins');
const { resolveSdkNetwork } = require('./sdk_network.js');
const { SDKConfigError } = require('../utils/errors.js');
const { parse } = require('../decoder/parse.js');
const { FEE_CHARGING_ACTIONS } = require('./constants.js');
const { createFeeBuild, readWithinBudget } = require('./fee_build.js');
const FEE_SCHEDULE = Symbol('feeSchedule');
const schedules = new WeakMap();
const SCHEDULE_TTL_MS = 5000;

// Select the first fee output, matching the chain's payment accounting.
function firstFeeOutput(sdk, outputs, feeDestination) {
    if (!Array.isArray(outputs)) return null;
    const plane = resolveSdkNetwork(sdk);
    const chain = plane && coins.getCoinConfig(plane.coin, plane.network);
    const destination = plane && plane.network === 'regtest' && feeDestination
        ? feeDestination : chain && chain.addresses && chain.addresses.FEE_DESTINATION;
    return destination ? outputs.find(output => output && output.address === destination) || null : null;
}

// Resolve payment from the outputs before consulting a caller's hint.
function feeModeForOutputs(sdk, outputs, fallback, feeDestination) {
    if (!Array.isArray(outputs)) return fallback;
    return firstFeeOutput(sdk, outputs, feeDestination) ? 'native' : 'xchain';
}

// Cache per SDK route, including unavailable answers, to coalesce parallel builds.
async function readFeeSchedule(sdk, build) {
    if (typeof sdk.getFeeSchedule !== 'function') return null;
    const explorer = sdk.explorer;
    const route = JSON.stringify([explorer && explorer.coin, explorer && explorer.baseUrl, explorer && explorer.port]);
    let entry = schedules.get(sdk);
    if (!entry || entry.explorer !== explorer || entry.route !== route ||
        entry.reader !== sdk.getFeeSchedule || entry.expires <= Date.now()) {
        const budget = { deadline: build ? build.deadline : Date.now() + 3000 };
        entry = { explorer, route, reader: sdk.getFeeSchedule, expires: Infinity };
        entry.promise = readWithinBudget(budget, opts => sdk.getFeeSchedule(opts))
            .catch(() => null).then(answer => {
                entry.expires = Date.now() + SCHEDULE_TTL_MS;
                return answer;
            });
        schedules.set(sdk, entry);
    }
    return build ? readWithinBudget(build, () => entry.promise) : entry.promise;
}

function hasFeeAction(parsed) {
    return !!parsed && (FEE_CHARGING_ACTIONS.includes(parsed.action) ||
        (Array.isArray(parsed.commands) && parsed.commands.some(hasFeeAction)));
}

// Require a positive price before refusing a payment method for this action.
async function feeIsDue(sdk, actionData, source, build) {
    const wire = typeof actionData === 'string' ? actionData : sdk.actions.createAction(actionData).actionString;
    if (!hasFeeAction(parse(wire))) return false;
    try {
        if (build.quote === undefined) build.quote = readWithinBudget(build, opts =>
            sdk.quoteNativeFee(wire, { ...opts, source, feeMode: 'native', feeCheckOnly: true }));
        const quote = await build.quote;
        if (!quote || quote.supported === false || quote.valid === false) return false;
        const amount = quote.requiredFeeSatsExact ?? quote.xchainFee ?? quote.leastXchainFee;
        return /^\d+(\.\d+)?$/.test(String(amount)) && /[1-9]/.test(String(amount));
    } catch (error) {
        if (error.name === 'AbortError') throw error;
        return false;
    }
}

async function assertXchainFeeAccepted(sdk, mode, schedule, actionData, source, build = createFeeBuild()) {
    if (mode !== 'xchain') return;
    if (schedule === undefined) schedule = await readFeeSchedule(sdk, build);
    // Refuse a known unavailable payment method before a transaction is built.
    if (schedule && schedule.xchainFeeAccepted === false && await feeIsDue(sdk, actionData, source, build))
        throw new SDKConfigError('XCHAIN_FEE_NOT_ACCEPTED',
            'XCHAIN protocol fees are not accepted on this chain at the current height; choose native coin payment.',
            { xchainFeeStartHeight: schedule.xchainFeeStartHeight });
}

// Identify VM commands whose validity the public dry-run cannot judge.
function hasContractAction(parsed) {
    return !!parsed && (['DEPLOY', 'EXECUTE'].includes(parsed.action) ||
        (Array.isArray(parsed.commands) && parsed.commands.some(hasContractAction)));
}

module.exports = { FEE_SCHEDULE, firstFeeOutput, feeModeForOutputs, readFeeSchedule, assertXchainFeeAccepted, hasContractAction, hasFeeAction };
