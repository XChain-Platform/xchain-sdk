/*********************************************************************
 *
 * Copyright © 2025–2026 Dankest, LLC
 * Based on XChain Platform by Dankest, LLC – https://dankest.llc
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * This file is part of XChain Platform. Licensed under the GNU Affero
 * General Public License v3.0 or later; see LICENSE.md. A commercial
 * license (without AGPL source-disclosure terms) is available -
 * contact legal@dankest.llc.
 *
 **********************************************************************
 *
 * Pre-flight Tier-2: ORDER + SWAP (spec §4.4; mirrors xchain-indexer
 * src/actions/order.js + swap.js:143-392). Balance-mode give checks
 * only: native-GIVE and GIVE_OWNERSHIP skip the balance check (info).
 * Same-chain creates refuse resolved GIVE and GET tick ids that match
 * once SAME_TOKEN_OFFER_REFUSAL is active. A non-positive GET_AMOUNT is a warning
 * here for both actions; a same-chain SWAP create is also refused as an error
 * where SWAP_POSITIVE_BALANCE_AMOUNTS is active.
 *
 ********************************************************************/

'use strict';

const {
    FINDING_CODES, EXPIRATION_MAX, activationThreshold, activeAtHeight, activeByWallClock, describeActivationHere,
} = require('../constants.js');
const numeric = require('../numeric.js');
const { declareRepresentability, tokenDecimals, checkAmountField } = require('./amount_format.js');
const { checkDurationFee } = require('./duration_fee.js');
const { getCoinConfig } = require('../../coins/index.js');
const { parseCoinCode } = require('../../utils/endpoints.js');
const Utility = require('../../utils/utility.js');

const util = new Utility();

// The indexer's contract-address shape (xchain-indexer src/utility/ledger.js isContractAddress).
const CONTRACT_ADDRESS = /^C:[A-Z]+:[0-9]+$/;

// Decimal places of a chain coin code (the indexer's COIN_DECIMALS), or null.
function coinDecimals(coin) {
    const plane = parseCoinCode(coin);
    if (!plane) return null;
    try { return getCoinConfig(plane.coin, 'mainnet').decimals; } catch (e) { return null; }
}

// Read the resolved ticker id from the explorer's nested or legacy flat token shape.
function tokenTickId(token) {
    const info = token && token.info;
    const id = (info && (info.tick_id ?? info.TICK_ID)) ?? (token && (token.tick_id ?? token.TICK_ID));
    return id === undefined || id === null || id === '' ? null : String(id);
}

/*
 * Refuse a same-chain create whose two wire spellings resolve to one token id, matching
 * order/validate.js and swap/validate.js. A cross-chain GET resolves on another indexer,
 * so this SDK cannot compare it locally. The height comes from the same Tier-1 response
 * the report exposes as stateHeight; without that height or either token lookup, disclose
 * the gap rather than applying a gate whose state is unknown.
 */
async function checkSameTokenOffer(ctx, noun) {
    if (String(ctx.parsed.version) !== '0') return;
    const plane = parseCoinCode(ctx.sdk && ctx.sdk.explorer && ctx.sdk.explorer.coin);
    const getCoin = ctx.field('GET_COIN');
    if (!plane || (getCoin && getCoin !== plane.coin)) return;

    const giveTick = ctx.field('GIVE_TICK');
    const getTick = ctx.field('GET_TICK');
    if (!giveTick || !getTick) return;
    const [giveToken, getToken] = await Promise.all([ctx.token(giveTick), ctx.token(getTick)]);
    if (giveToken === undefined || getToken === undefined) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'same-token offer check needs both token lookups');
        return;
    }
    const giveId = tokenTickId(giveToken);
    const getId = tokenTickId(getToken);
    if (giveId === null || getId === null) return;

    const targetHeight = await ctx.targetHeight;
    const active = activeAtHeight('SAME_TOKEN_OFFER_REFUSAL', ctx.sdk, targetHeight);
    if (active === undefined) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'same-token offer check needs the indexer target height; '
            + describeActivationHere('SAME_TOKEN_OFFER_REFUSAL', ctx.sdk));
        return;
    }
    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    if (!active || giveId !== getId) return;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `${noun} resolves GIVE_TICK and GET_TICK to token id ${giveId}; `
        + 'the indexer rejects this action as invalid: cannot trade a token for itself.',
        { giveTick, getTick, tickId: giveId, targetHeight });
}

async function checkCrossChainOfferClosed(ctx, noun) {
    if (String(ctx.parsed.version) !== '0') return;
    const plane = parseCoinCode(ctx.sdk && ctx.sdk.explorer && ctx.sdk.explorer.coin);
    const getCoin = ctx.field('GET_COIN');
    if (!plane || !getCoin || getCoin === plane.coin) return;
    const targetHeight = await ctx.targetHeight;
    const active = activeAtHeight('CROSS_CHAIN_OFFERS_CLOSED', ctx.sdk, targetHeight);
    if (active === undefined) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'cross-chain offer closure needs the indexer target height; '
            + describeActivationHere('CROSS_CHAIN_OFFERS_CLOSED', ctx.sdk));
        return;
    }
    if (!active) return;
    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `${noun} creates a cross-chain offer after this chain closed its cross-chain book; `
        + 'the indexer rejects this action as invalid: GET_COIN (cross-chain not enabled).',
        { field: 'GET_COIN', getCoin, targetHeight });
}

/*
 * Refuse a same-chain SWAP create that asks for an empty or zero balance GET_AMOUNT,
 * matching swap/validate.js validateFormats. An ownership GET side carries no amount and a
 * cross-chain GET amount is judged by the federation, so neither is judged here. A negative
 * or malformed amount is left to the amount-format check, which the handler runs first.
 */
async function checkSwapPositiveAsk(ctx) {
    if (String(ctx.parsed.version) !== '0' || Number(ctx.field('GET_OWNERSHIP') || 0) === 1) return;
    const plane = parseCoinCode(ctx.sdk && ctx.sdk.explorer && ctx.sdk.explorer.coin);
    const getCoin = ctx.field('GET_COIN');
    if (!plane || (getCoin && getCoin !== plane.coin)) return;
    const getAmount = ctx.field('GET_AMOUNT');
    if (Array.isArray(getAmount)) return;
    if (getAmount !== '' && !(numeric.isPlainDecimalAmount(getAmount) && !numeric.isPositive(getAmount))) return;

    // A gate active from genesis needs no height to be judged.
    const targetHeight = await ctx.targetHeight;
    const active = activationThreshold('SWAP_POSITIVE_BALANCE_AMOUNTS', ctx.sdk) === 0
        || activeAtHeight('SWAP_POSITIVE_BALANCE_AMOUNTS', ctx.sdk, targetHeight);
    if (active === undefined) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'SWAP positive GET_AMOUNT check needs the indexer target height; '
            + describeActivationHere('SWAP_POSITIVE_BALANCE_AMOUNTS', ctx.sdk));
        return;
    }
    if (!active) return;
    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `SWAP asks for ${getAmount === '' ? 'no GET_AMOUNT' : 'a GET_AMOUNT of ' + getAmount}; `
        + 'the indexer rejects this action as invalid: GET_AMOUNT (must be positive).',
        { field: 'GET_AMOUNT', getAmount, targetHeight });
}

/*
 * GIVE_AMOUNT and GET_AMOUNT of a create against their decimals, in the handler's
 * order. ORDER (xchain-indexer src/actions/order/validate.js:76-87): a native side
 * (empty TICK) is judged at COIN_DECIMALS, a token side at its token's DECIMALS, and
 * GET_AMOUNT is skipped on a cross-chain order (GET_COIN another chain). SWAP
 * (src/actions/swap/validate.js:70-75): each side only when its token row exists,
 * and swap/context.js loadTokens loads the GET row only when GET_COIN is this
 * chain's coin, so a SWAP naming another chain skips GET_AMOUNT as ORDER does.
 * An empty GET_COIN keeps the local check: both handlers refuse it as an
 * unsupported COIN before any format check, so a refusal here is never false.
 * A token side whose row is absent is left to TOKEN_NOT_FOUND, which the handler
 * refuses first.
 */
async function checkTradeAmountFormats(ctx, noun) {
    if (String(ctx.parsed.version) !== '0') return;
    const plane = parseCoinCode(ctx.sdk && ctx.sdk.explorer && ctx.sdk.explorer.coin);
    const sides = [['GIVE', 'GIVE_AMOUNT'], ['GET', 'GET_AMOUNT']];
    for (const [side, field] of sides) {
        const amount = ctx.field(field);
        if (amount === '' || Array.isArray(amount)) continue;
        const tick = ctx.field(side + '_TICK');
        const coin = ctx.field(side + '_COIN');
        let decimals = null;
        if (side === 'GET') {
            if (!plane) { ctx.addUnverified(FINDING_CODES.AMOUNT_FORMAT_INVALID, 'no chain coin is configured, so a cross-chain GET cannot be told apart'); continue; }
            if (coin && coin !== plane.coin) {
                if (numeric.exceedsAmountColumn(amount) && !ctx.findings.some((f) => f.code === FINDING_CODES.AMOUNT_FORMAT_INVALID
                    && f.severity === 'error' && f.data && f.data.field === field)) {
                    ctx.addFinding(FINDING_CODES.AMOUNT_FORMAT_INVALID, 'error',
                        `${field} is 251 or more characters wide and cannot fit the chain's 250-character amount column; `
                        + `the indexer rejects this action as invalid: ${field} (format).`,
                        { field, amount: String(amount), width: Array.from(String(amount).replace(/ +$/, '')).length, limit: 250 });
                }
                continue;
            }
        }
        if (tick) {
            const token = await ctx.token(tick);
            if (token === undefined) { ctx.addUnverified(FINDING_CODES.AMOUNT_FORMAT_INVALID, 'token lookup unavailable for ' + tick); continue; }
            decimals = tokenDecimals(token);
        } else if (noun === 'ORDER') {
            decimals = coinDecimals(coin);
        }
        if (checkAmountField(ctx, field, amount, decimals, tick ? { tick } : { coin })) return;
    }
}

/*
 * A cross-chain ORDER create's GET_ADDRESS against GET_COIN's address format, from
 * ORDER_GET_ADDRESS_COIN (xchain-indexer src/actions/order/context.js detectSides and
 * validate.js validateFormats). The validator's own GET_ADDRESS rule accepts an address
 * of any supported coin on this network tier, so it never refuses a payout address the
 * indexer accepts; this adds the refusal of one that is not GET_COIN's. Below the gate
 * the indexer checks the local chain's format instead, and that is left to the indexer
 * here, so nothing this check says is stricter than before the gate.
 *
 * A ^<id> reference resolves server-side and a contract address takes the indexer's
 * separate contract branch, so neither is judged here. The gate is a time row read by
 * the including block, which the wall clock stands in for.
 */
function checkOrderGetAddressCoin(ctx) {
    if (String(ctx.parsed.version) !== '0') return;
    const getAddress = ctx.field('GET_ADDRESS');
    const getCoin = ctx.field('GET_COIN');
    if (!getAddress || !getCoin || Array.isArray(getAddress)) return;
    const address = String(getAddress);
    if (address.charAt(0) === '^' || CONTRACT_ADDRESS.test(address)) return;
    const plane = parseCoinCode(ctx.sdk && ctx.sdk.explorer && ctx.sdk.explorer.coin);
    if (!plane) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'no chain coin is configured, so a cross-chain GET_ADDRESS cannot be checked against GET_COIN');
        return;
    }
    if (getCoin === plane.coin) return;
    const active = activeByWallClock('ORDER_GET_ADDRESS_COIN', ctx.sdk);
    if (active === undefined) {
        ctx.addUnverified(FINDING_CODES.VALIDATOR_SEMANTICS,
            'cross-chain GET_ADDRESS check needs this SDK\'s network; '
            + describeActivationHere('ORDER_GET_ADDRESS_COIN', ctx.sdk));
        return;
    }
    if (!active) return;
    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    if (util.isCryptoAddress(address, getCoin, plane.network)) return;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `GET_ADDRESS (${address}) is not a ${getCoin} ${plane.network} address; a cross-chain ORDER `
        + 'pays out on GET_COIN, so the indexer rejects this action as invalid: GET_ADDRESS (format).',
        { field: 'GET_ADDRESS', value: address, getCoin, network: plane.network });
}

/*
 * The EXPIRATION representability bound, mirrored from the handlers that carry
 * the field (xchain-indexer src/actions/order.js, swap.js, dispenser.js; the
 * dispenser copy lives in checks/dispenser.js and shares this reasoning).
 *
 * An EXPIRATION outside [0, EXPIRATION_MAX] is `invalid: EXPIRATION (format)`.
 * It is not normalized to NULL on the way to storage, so a client that says
 * nothing here tells the author "valid" for a payload every node refuses, and
 * the value it would have stored - no expiration at all - is an escrow that
 * never expires rather than the one they asked for.
 *
 * EVERY FORMAT THAT CARRIES THE FIELD, not just the create. The handler guards
 * this with isNull alone, with no format test, so a format-2 edit is judged by
 * the same rule; format 1 (cancel) carries no EXPIRATION and arrives here with
 * an empty field, which is what isNull answers true for. That is why this runs
 * ahead of the version fork in checkGiveBalance rather than inside it.
 *
 * ERROR, and so non-overridable, which VALIDATOR_SEMANTICS certifies as a local
 * code. The rule rides no activation table: its verdict is the same on every
 * plane at every height, this map's standing test for an error rather than a
 * warning. The negative half is refused even by a node predating the bound,
 * which reads a negative expiration as `invalid: EXPIRATION (past)`.
 *
 * The bound is exactly the handler's and no wider: a value the predicate cannot
 * prove out of range keeps its current verdict (numeric.js), and an EXPIRATION
 * that is merely far in the future, or already past, is not this check's to
 * judge - the tip it is measured against is server-side, which is what the
 * EXPIRY_IN_PAST notice below says.
 */
function checkExpirationRange(ctx) {
    const expiration = ctx.field('EXPIRATION');
    if (expiration === '') return;
    ctx.markRun(FINDING_CODES.VALIDATOR_SEMANTICS);
    if (!numeric.exceedsUnsignedColumn(expiration, EXPIRATION_MAX)) return;
    ctx.addFinding(FINDING_CODES.VALIDATOR_SEMANTICS, 'error',
        `EXPIRATION (${expiration}) is outside the range the chain can store (0 to ${EXPIRATION_MAX}); `
        + 'the indexer rejects this action as invalid: EXPIRATION (format).',
        { field: 'EXPIRATION', value: expiration, constraint: { min: '0', max: EXPIRATION_MAX } });
}

async function checkGiveBalance(ctx, noun) {
    const version = String(ctx.parsed.version);
    if (version !== '0') {
        // v1 cancel / v2 edit: reference existence is warning-max
        // (event-stream reconstruction); keep it unverified for now.
        ctx.addUnverified(noun + '_REFERENCE', 'cancel/edit reference resolution is server-side');
        return;
    }
    const giveTick = ctx.field('GIVE_TICK');
    const giveAmount = ctx.field('GIVE_AMOUNT');
    const giveOwnership = ctx.field('GIVE_OWNERSHIP') === '1';
    const giveCoin = ctx.field('GIVE_COIN');
    const getAmount = ctx.field('GET_AMOUNT');
    const expiration = ctx.field('EXPIRATION');

    if (giveOwnership || (!giveTick && giveCoin)) {
        ctx.addFinding(FINDING_CODES.GIVE_NOT_BALANCE_MODE, 'info',
            giveOwnership ? 'Ownership trade: no balance check applies.' : 'Native-coin give: settled by outputs, not balances.',
            {});
    } else if (giveTick && giveAmount && ctx.source) {
        const balance = await ctx.balance(ctx.source, giveTick);
        if (balance === null) {
            ctx.addUnverified(FINDING_CODES.BALANCE_INSUFFICIENT, 'balance lookup unavailable for ' + giveTick);
        } else {
            ctx.markRun(FINDING_CODES.BALANCE_INSUFFICIENT);
            if (!numeric.gte(balance, giveAmount)) {
                // §4.7 netting, same treatment as the SEND check.
                const inFlight = ctx.deltaApplied(giveTick);
                const netted = numeric.isPositive(inFlight);
                ctx.addFinding(FINDING_CODES.BALANCE_INSUFFICIENT, 'error',
                    netted
                        ? `Balance of ${giveTick} (${balance} after ${inFlight} already committed from this wallet) `
                            + `does not cover the give amount (${giveAmount}).`
                        : `Balance of ${giveTick} (${balance}) does not cover the give amount (${giveAmount}).`,
                    { tick: giveTick, balance, giveAmount, ...(netted ? { localDeltaApplied: inFlight } : {}) });
            }
        }
    }

    if (getAmount !== '' && !numeric.isPositive(getAmount) && ctx.field('GET_OWNERSHIP') !== '1') {
        ctx.addFinding(FINDING_CODES.AMOUNT_NOT_POSITIVE, 'warning',
            'Get amount is not positive.', { getAmount });
    }
    if (expiration && /^\d+$/.test(expiration)) {
        ctx.addFinding(FINDING_CODES.EXPIRY_IN_PAST, 'info',
            'Expiration is checked against the chain tip at confirmation time.', { expiration });
    }
    ctx.addUnverified(noun + '_RESTRICTIONS',
        'allow/block lists and list-for-sale veto are server-side only');
}

async function checkTrade(ctx, noun) {
    await checkCrossChainOfferClosed(ctx, noun);
    checkExpirationRange(ctx);
    await checkGiveBalance(ctx, noun);
    await checkTradeAmountFormats(ctx, noun);
    if (String(ctx.parsed.version) === '0') declareRepresentability(ctx);
    await checkDurationFee(ctx);
    // Last, because it waits on the Tier-1 height and the checks above need not.
    await checkSameTokenOffer(ctx, noun);
}

async function checkOrder(ctx) {
    await checkTrade(ctx, 'ORDER');
    checkOrderGetAddressCoin(ctx);
}
async function checkSwap(ctx) {
    await checkTrade(ctx, 'SWAP');
    await checkSwapPositiveAsk(ctx);
}

module.exports = { checkOrder, checkSwap };
