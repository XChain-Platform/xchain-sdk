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

const { MULTIPART_FILE_MAX_BYTES } = require('../protocol/constants.js');

// Bound every buffered JSON response, decompressed bytes included, so a
// hostile endpoint cannot grow a reader's memory without limit.
const HTTP_MAX_CONTENT_BYTES = 64 * 1024 * 1024;

// Default a raw FILE read to the largest stored file the protocol accepts, so
// the SDK can read back anything it can publish; a caller that holds the bytes
// in memory passes its own smaller maxBytes.
const RAW_FILE_DEFAULT_MAX_BYTES = MULTIPART_FILE_MAX_BYTES;

// Fall back to the protocol bound for any unusable limit, so a bad option can
// never switch the cap off.
function resolveRawFileMaxBytes(value) {
    let parsed = value;
    if (typeof value === 'string' && value.trim() !== '') parsed = Number(value);
    if (typeof parsed === 'number' && Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    return RAW_FILE_DEFAULT_MAX_BYTES;
}

// Tell a response refused for its size apart from a network fault.
function isResponseTooLarge(err) {
    return !!err && !err.response && /maxContentLength size of \d+ exceeded/.test(String(err.message));
}

function responseTooLarge(maxBytes) {
    const error = new Error('response body exceeds ' + maxBytes + ' bytes');
    error.code = 'RESPONSE_TOO_LARGE';
    return error;
}

// Parse a fetch Response as JSON while counting the decoded body, so a large
// or decompression-amplified reply aborts before it fills memory. A stand-in
// response without a readable stream keeps its own json() reader.
async function readJsonBounded(res, maxBytes = HTTP_MAX_CONTENT_BYTES) {
    if (!res.body || typeof res.body.getReader !== 'function') return res.json();
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            throw responseTooLarge(maxBytes);
        }
        chunks.push(Buffer.from(value.buffer, value.byteOffset, value.length));
    }
    return JSON.parse(Buffer.concat(chunks, total).toString('utf8'));
}

module.exports = {
    HTTP_MAX_CONTENT_BYTES,
    RAW_FILE_DEFAULT_MAX_BYTES,
    resolveRawFileMaxBytes,
    isResponseTooLarge,
    readJsonBounded
};
