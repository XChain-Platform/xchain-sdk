/*********************************************************************
 *
 * Copyright © 2025-2026 Dankest, LLC
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 ********************************************************************/

'use strict';

function pinnedTickId(pins, tick) {
    if (!pins || typeof pins !== 'object' || Array.isArray(pins)) return null;
    const wanted = String(tick).toUpperCase();
    const matches = Object.keys(pins).filter(key => key.toUpperCase() === wanted);
    if (matches.length !== 1) return null;
    const id = String(pins[matches[0]]);
    return /^[1-9][0-9]*$/.test(id) ? id : null;
}

module.exports = { pinnedTickId };
