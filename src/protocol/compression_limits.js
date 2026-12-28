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
 ********************************************************************/

'use strict';

const { COMPRESSION_MAX_RATIO, COMPRESSION_MAX_INPUT_BYTES } = require('./constants.js');

const INFLATE_DEFAULT_MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

// Keep unusable ratios from making every ceiling comparison false and
// silently disabling the canonical guard.
function resolveMaxRatio(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) return parsed;
    }
    return COMPRESSION_MAX_RATIO;
}

function resolveMaxOutputBytes(value) {
    let parsed = value;
    if (typeof value === 'string' && value.trim() !== '') parsed = Number(value);
    if (typeof parsed === 'number' && Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    return INFLATE_DEFAULT_MAX_OUTPUT_BYTES;
}

// Keep an unusable input cap from disabling the guard or refusing every payload.
function resolveMaxInputBytes(value) {
    let parsed = value;
    if (typeof value === 'string' && value.trim() !== '') parsed = Number(value);
    if (typeof parsed === 'number' && Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    return COMPRESSION_MAX_INPUT_BYTES;
}

function inflationLimits(storedLength, options = {}) {
    const ratioCeiling = Math.max(1, Math.ceil(storedLength * resolveMaxRatio(options.maxRatio)));
    const outputCeiling = resolveMaxOutputBytes(options.maxOutputBytes);
    return {
        ceiling: Math.min(ratioCeiling, outputCeiling),
        error: outputCeiling <= ratioCeiling ? 'OUTPUT_LIMIT_EXCEEDED' : 'RATIO_GUARD_TRIPPED'
    };
}

function inflationCeiling(storedLength, options = {}) {
    return inflationLimits(storedLength, options).ceiling;
}

module.exports = {
    INFLATE_DEFAULT_MAX_OUTPUT_BYTES,
    resolveMaxRatio,
    resolveMaxInputBytes,
    resolveMaxOutputBytes,
    inflationLimits,
    inflationCeiling
};
