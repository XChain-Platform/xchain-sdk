'use strict';

function cloneConfig(value) {
    if (Array.isArray(value)) return value.map(cloneConfig);
    if (!value || typeof value !== 'object') return value;
    const copy = {};
    for (const key of Object.keys(value)) copy[key] = cloneConfig(value[key]);
    return copy;
}

function documentIsHidden() {
    return typeof document !== 'undefined' && document.hidden === true;
}

function initSharedPolling(hub) {
    hub._pollCallback = null;
    hub._pollGroupKey = null;
    hub._pollRef = null;
}

module.exports = { cloneConfig, documentIsHidden, initSharedPolling };
