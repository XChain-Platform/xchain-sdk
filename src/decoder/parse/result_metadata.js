'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later

function attachWireVersion(result, segments) {
    // Pre-flight needs the original VERSION token for activation-gated
    // canonical-wire checks. Keep it out of the public ParsedAction JSON shape.
    Object.defineProperty(result, 'wireVersion', {
        value: segments.length > 1 ? String(segments[1]) : '',
        enumerable: false,
    });
}

module.exports = { attachWireVersion };
