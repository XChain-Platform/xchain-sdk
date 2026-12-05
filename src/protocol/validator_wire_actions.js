'use strict';

const FormatSelector = require('./format_selector.js');
const Utility = require('../utils/utility.js');

const ATTEST_BATCH_HEAD_VERSION = 5;
const ATTEST_BATCH_CONTINUATION_VERSION = 6;

const VALIDATOR_WIRE_FORMATS = Object.freeze({
    ANCHOR: Object.freeze([0, 1, 2, 3]),
    PRICE: Object.freeze([0]),
    NODEPROOF: Object.freeze([0]),
    ROLLCALL: Object.freeze([0, 1]),
    ATTEST: Object.freeze([1, 3, 4, ATTEST_BATCH_HEAD_VERSION, ATTEST_BATCH_CONTINUATION_VERSION]),
});

function explicitVersion(actionData, fields) {
    if (fields.VERSION !== undefined && fields.VERSION !== null && fields.VERSION !== '')
        return FormatSelector.canonicalVersion(fields.VERSION);
    if (actionData.version !== undefined && actionData.version !== null && actionData.version !== '')
        return FormatSelector.canonicalVersion(actionData.version);
    return undefined;
}

function selectedFormatVersion(actionData, action) {
    const params = actionData.params || actionData.fields || {};
    if (!params || typeof params !== 'object' || Array.isArray(params)) return null;
    const fields = new Utility().normalizeFields(params);
    const pinned = explicitVersion(actionData, fields);
    if (pinned !== undefined) return pinned;
    try {
        return FormatSelector.select(action, fields).version;
    } catch (error) {
        return null;
    }
}

function isValidatorWireAction(actionData) {
    if (!actionData || typeof actionData !== 'object' || Array.isArray(actionData)) return false;
    if (typeof actionData.action !== 'string' || actionData.action.length === 0) return false;
    const action = actionData.action.toUpperCase();
    if (!Object.prototype.hasOwnProperty.call(VALIDATOR_WIRE_FORMATS, action)) return false;
    const version = selectedFormatVersion(actionData, action);
    return version !== null && VALIDATOR_WIRE_FORMATS[action].includes(version);
}

module.exports = {
    VALIDATOR_WIRE_FORMATS,
    ATTEST_BATCH_HEAD_VERSION,
    ATTEST_BATCH_CONTINUATION_VERSION,
    isValidatorWireAction,
};
