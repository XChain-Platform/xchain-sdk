'use strict';

const { resolveSdkNetwork } = require('./sdk_network.js');
const { FINDING_CODES } = require('./constants.js');
const { firstFeeOutput } = require('./fee_payment.js');

// Describe settlement without turning a fee estimate into a validity verdict.
function pushFeeDisclosure(findings, quote, sdk, fallbackMode, opts = {}) {
    if (!quote || typeof quote !== 'object') return;
    const feeMode = Array.isArray(opts.feeOutputs) ? fallbackMode : quote.feeMode || fallbackMode;
    if (!['native', 'xchain'].includes(feeMode)) return;
    const plane = resolveSdkNetwork(sdk);
    const unit = feeMode === 'native' ? (plane && plane.coin) || 'native coins' : quote.feeTick || 'XCHAIN';
    const payment = firstFeeOutput(sdk, opts.feeOutputs, opts.feeDestination);
    const amount = feeMode === 'native' ? (payment ? payment.value : quote.requiredFeeNative) : quote.xchainFee;
    let description = amount == null ? 'the amount is not known' : String(amount) + ' ' + unit;
    if (feeMode === 'xchain' && quote.leastXchainFee != null && quote.constructorLimitXchainFee != null)
        description = String(quote.leastXchainFee) + ' to ' + String(quote.constructorLimitXchainFee) + ' ' + unit;
    let message = 'The protocol fee is quoted in ' + unit + ': ' + description + '.';
    if (amount == null && !payment &&
        !(feeMode === 'xchain' && quote.leastXchainFee != null && quote.constructorLimitXchainFee != null))
        message = 'No fee output is built; the protocol fee amount is not known.';
    // A zero quote describes a free action even when XCHAIN payment is closed.
    const free = /^0+(\.0+)?$/.test(String(quote.xchainFee)) ||
        /^0+$/.test(String(quote.requiredFeeSatsExact)) ||
        /^0+(\.0+)?$/.test(String(quote.requiredFeeNative));
    if (free || (!payment && /^0+(\.0+)?$/.test(String(amount))))
        message = 'There is no fee for this action.';
    else if (payment && /^0+(\.0+)?$/.test(String(payment.value)))
        message = 'The built output pays no fee.';
    // Avoid claiming an old server permits XCHAIN on native-default chains.
    if (feeMode === 'xchain' && !quote.feeMode && plane && plane.coin !== 'BTC'
        && !free)
        message = 'No native fee output is built; whether XCHAIN can pay the protocol fee is not known.';
    if (!free && feeMode === 'xchain' && opts.feeSchedule && opts.feeSchedule.xchainFeeAccepted === false
        && !/^0+(\.0+)?$/.test(String(quote.xchainFee)))
        message = 'No native fee output is built; XCHAIN protocol fee payment is closed on this chain.';
    if (payment && quote.requiredFeeNative != null) {
        message = 'The built fee output is ' + payment.value + ' ' + unit +
            '; the server requires ' + quote.requiredFeeNative + ' ' + unit + '.';
        if (canonicalAmount(payment.value) !== canonicalAmount(quote.requiredFeeNative))
            message += ' These amounts differ.';
    } else if (payment && !free) {
        message = 'The built fee output is ' + payment.value + ' ' + unit +
            '; the required protocol fee amount is not known.';
        if (/^0+(\.0+)?$/.test(String(payment.value)))
            message += ' The built output pays no fee.';
    }
    if (payment)
        message += ' The first fee output is ' + payment.value + ' ' + ((plane && plane.coin) || 'native coins')
            + '; the chain does not add later outputs to the fee address.';
    findings.push({ code: FINDING_CODES.PROTOCOL_FEE_DISCLOSURE, severity: 'info', source: 'dryrun',
        message,
        data: { feeMode, xchainFee: quote.xchainFee ?? null, feeTick: quote.feeTick || 'XCHAIN',
            requiredFeeNative: quote.requiredFeeNative ?? null,
            builtFeeNative: payment ? payment.value : null,
            leastXchainFee: quote.leastXchainFee ?? null,
            constructorLimitXchainFee: quote.constructorLimitXchainFee ?? null,
            feeModeNeeded: quote.feeModeNeeded === true,
            xchainFeeStartHeight: quote.xchainFeeStartHeight ?? null } });
}

function canonicalAmount(value) {
    const text = String(value);
    if (!/^\d+(\.\d+)?$/.test(text)) return text;
    const [whole, fraction = ''] = text.split('.');
    return (whole.replace(/^0+/, '') || '0') + '.' + fraction.replace(/0+$/, '');
}

module.exports = { pushFeeDisclosure };
