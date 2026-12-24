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
 * Author-facing pre-flight for the VM's metered text limit.
 ********************************************************************/
'use strict';

const { meterCode } = require('./metering.js');
const { MeteredSizeError, maxMeteredChars, assertMeteredSize } = require('./metering/size_limit.js');

// The VM's ordinary isolate limit. Once VM_ALLOCATION_METER is active, a fixed text limit
// replaces the one this gives, exactly as meter_contract.js chooses the bound.
const DEFAULT_HEAP_LIMIT_MB = 8;

function meteredSizeFinding(code, opts) {
    if (typeof code !== 'string') return null;
    const allocationMeter = !!(opts && opts.allocationMeter);
    const enforce = !!(opts && opts.enforce);
    try {
        // Authoring pre-flight uses the newest VM transforms, matching the form a new
        // deployment reaches after the currently published metering gates.
        const maxChars = maxMeteredChars(DEFAULT_HEAP_LIMIT_MB, allocationMeter);
        const metered = meterCode(code, {
            specEvalOrder: true,
            meterCallSpread: true,
            meterRestPattern: true,
            meterToNumber: true,
            nativeStackTerminal: true,
            // The VM arms these two together.
            meterAllocations: allocationMeter,
            nativeDepth: allocationMeter,
            maxChars,
        });
        // meterCode's early guard bounds its function-source pair expansion. The
        // VM's getMeteredCode adds this final check over the complete output.
        assertMeteredSize(metered.length, maxChars);
        return null;
    } catch (e) {
        // Syntax and allocation-table findings belong to the existing lint passes.
        if (!(e instanceof MeteredSizeError)) return null;
        return {
            rule: 'metered-size',
            message: e.message,
            line: null,
            severity: enforce ? 'error' : 'warning',
        };
    }
}

module.exports = { meteredSizeFinding, DEFAULT_HEAP_LIMIT_MB };
