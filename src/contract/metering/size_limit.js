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
 * XChain VM: metered text limit
 *
 * The longest metered contract an execution compiles. Metering repeats the text of
 * every nested function, so a few hundred source bytes can grow past it.
 ********************************************************************/
// @ts-nocheck

// The engine refuses to compile a string longer than an eighth of the heap limit in bytes.
const CHARS_PER_HEAP_MB = 1024 * 1024 / 8;
// What the Function constructor adds around the body the contract wrapper hands it.
const FUNCTION_SHELL = '(function anonymous(module,exports,xchain\n) {\n\n})';
// The limit under the allocation meter. The engine would take far more, but the script, the
// text and what it compiles to are made before any gas is spent, so their cost in time and
// memory is bounded here: this is fourteen times the largest contract in use.
const ALLOCATION_METERED_CHARS = 1024 * 1024;

class MeteredSizeError extends Error {
    constructor() {
        super('contract too large to run once metered');
        this.name = 'MeteredSizeError';
    }
}

function maxMeteredChars(heapLimitMb, allocationMeter) {
    return allocationMeter ? ALLOCATION_METERED_CHARS : heapLimitMb * CHARS_PER_HEAP_MB - FUNCTION_SHELL.length;
}

// An undefined limit checks nothing.
function assertMeteredSize(chars, maxChars) {
    if (chars > maxChars) throw new MeteredSizeError();
}

module.exports = { MeteredSizeError, ALLOCATION_METERED_CHARS, maxMeteredChars, assertMeteredSize };
