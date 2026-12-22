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
 * Consensus static allocation gas schedule
 ********************************************************************/
'use strict';

const ALLOCATION_BASE_GAS = 64;
const ALLOCATION_SLOT_GAS = 8;
const CLOSURE_GAS = 64;
const REGEXP_CHAR_GAS = 2;
// A named property: its value, and the three-word dictionary entry at up to a third
// full that a delete, or use as a prototype, can move it to.
const PROPERTY_GAS = 24;
// A class adds a prototype object and two hidden classes to its constructor.
const CLASS_GAS = 128;
// The isolate heap limit, in MB, of every execution this schedule prices. It is part
// of the schedule: a run that spends the whole gas ceiling stays under half of it, so
// no execution ends on memory, and it replaces whatever limit a caller configures.
const ALLOCATION_HEAP_LIMIT_MB = 112;
// The fixed charge, on top of the source lint, for stored code the closed syntax table refuses.
const ALLOCATION_SYNTAX_REFUSAL_GAS = 1000;

module.exports = {
    ALLOCATION_BASE_GAS, ALLOCATION_SLOT_GAS, CLOSURE_GAS, REGEXP_CHAR_GAS, CLASS_GAS, PROPERTY_GAS,
    ALLOCATION_HEAP_LIMIT_MB, ALLOCATION_SYNTAX_REFUSAL_GAS,
};
