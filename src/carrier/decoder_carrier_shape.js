/*********************************************************************
 *
 * Copyright © 2025-2026 Dankest, LLC
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 ********************************************************************/

'use strict';

const bitcoin = require('bitcoinjs-lib');
const { isBytes } = require('../utils/bytes');

// Match the decoder's Buffer-to-number coercion exactly. Data pushes arrive in
// the decoder as Buffers, while bitcoinjs exposes them here as byte arrays.
function decoderOpcodeEquals(chunk, opcode) {
    if (isBytes(chunk)) chunk = Buffer.from(chunk);
    // eslint-disable-next-line eqeqeq
    return chunk == opcode;
}

function isCanonicalOpReturnCarrier(decompiled) {
    return Array.isArray(decompiled) && decompiled.length === 2
        && decompiled[0] === bitcoin.opcodes.OP_RETURN && isBytes(decompiled[1]);
}

function isDecoderOpReturnCarrierShape(decompiled) {
    return Array.isArray(decompiled) && decompiled.length === 2
        && decoderOpcodeEquals(decompiled[0], bitcoin.opcodes.OP_RETURN)
        && isBytes(decompiled[1]);
}

function isDecoderMultisigCarrierShape(decompiled) {
    return Array.isArray(decompiled) && decompiled.length === 6
        && decoderOpcodeEquals(decompiled[5], bitcoin.opcodes.OP_CHECKMULTISIG)
        && isBytes(decompiled[1]) && isBytes(decompiled[2]);
}

module.exports = {
    decoderOpcodeEquals,
    isCanonicalOpReturnCarrier,
    isDecoderOpReturnCarrierShape,
    isDecoderMultisigCarrierShape,
};
