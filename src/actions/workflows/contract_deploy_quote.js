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
 * XChain Platform SDK - Whole-source deploy quotes
 *
 ********************************************************************/

const NATIVE_FEE_DISABLED_ERROR = 'native coin fee not enabled (no FEE_DESTINATION configured)';

function finalDeployQuoteBusy(quote) {
    return quote && quote.supported === true && quote.valid === false &&
        quote.busy === true && quote.retryable === true;
}

function acceptedDeployQuote(quote) {
    return quote && quote.supported === true && (quote.valid === true ||
        (quote.valid === null && quote.staticQuote === true && quote.validated === false));
}

function nativeFeeDisabledQuote(quote) {
    if (!quote || quote.supported !== false || quote.valid !== false ||
        quote.denied !== undefined || quote.error !== NATIVE_FEE_DISABLED_ERROR ||
        !Object.prototype.hasOwnProperty.call(quote, 'feeDestination')) return false;
    const destination = quote.feeDestination;
    return destination == null || destination === '' || /^X{34}$/.test(String(destination));
}

function missingDeployQuoteRoute(error) {
    return error && (error.code === 'EXPLORER_HTTP_404' || error.code === 'EXPLORER_HTTP_501');
}

function deployQuoteError(quote) {
    const busy = finalDeployQuoteBusy(quote);
    const refused = quote && typeof quote === 'object' && !Array.isArray(quote) &&
        (quote.supported === false || quote.valid === false || quote.denied === true);
    const error = new Error('deployContract: ' + String(quote && quote.error
        ? quote.error : 'the indexer returned no recognized whole-source DEPLOY quote'));
    error.code = busy ? 'DEPLOY_QUOTE_BUSY'
        : (refused ? 'DEPLOY_QUOTE_REFUSED' : 'DEPLOY_QUOTE_UNKNOWN');
    error.quote = quote;
    if (busy) {
        error.retryable = true;
        if (quote.retryAfterMs !== undefined) error.retryAfterMs = quote.retryAfterMs;
    }
    return error;
}

async function quoteWholeSourceBeforeChunks(owner, session, deployParams, plan, opts) {
    if (plan.single || !owner.sdk || typeof owner.sdk.quoteNativeFee !== 'function') return null;
    const quoteOpts = { source: session.address };
    for (const key of ['busyRetryDelayMs', 'feeMode', 'payFeeInNativeCoin']) {
        if (opts[key] !== undefined) quoteOpts[key] = opts[key];
    }
    let quote;
    try {
        quote = await owner.sdk.quoteNativeFee(
            { action: 'DEPLOY', params: deployParams }, quoteOpts);
    } catch (error) {
        if (!missingDeployQuoteRoute(error)) throw error;
        warnChunkGroup(opts, 'DEPLOY_QUOTE_UNAVAILABLE',
            'The explorer does not support whole-source DEPLOY quotes; continuing for compatibility.');
        return null;
    }
    if (acceptedDeployQuote(quote)) return quote;
    if (nativeFeeDisabledQuote(quote)) {
        warnChunkGroup(opts, 'DEPLOY_FEE_XCHAIN',
            'Native-coin fees are disabled; the publisher will pay the DEPLOY fee in XCHAIN.');
        return quote;
    }
    throw deployQuoteError(quote);
}

function warnChunkGroup(opts, code, message) {
    if (typeof opts.onWarning === 'function') opts.onWarning({ code, message });
}

module.exports = {
    quoteWholeSourceBeforeChunks,
    warnChunkGroup,
};
