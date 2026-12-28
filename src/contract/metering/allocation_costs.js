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

// One gas pays for one eight-byte word, except where a price below says why it is higher.
const ALLOCATION_BASE_GAS = 8;
const ALLOCATION_SLOT_GAS = 1;
const CLOSURE_GAS = 8;
// A plain function expression whose value is used where it is written: reading its
// prototype makes one more object. A declared or stored one costs CLOSURE_GAS.
const FUNCTION_GAS = 16;
const REGEXP_CHAR_GAS = 2;
// A named property: its value, and the three-word dictionary entry at up to a third
// full that a delete, or use as a prototype, can move it to.
const PROPERTY_GAS = 3;
// A class adds a prototype object and two hidden classes to its constructor.
const CLASS_GAS = 16;
// An instance has room for every field its constructor names, whether or not the call
// stores them, so `new`, and a builtin that runs a contract constructor, pays for that room.
const CONSTRUCT_GAS = 64;
// A delete can move an object with room for more fields into a dictionary, and one that is a
// prototype moves back when it is next read through: about a thousand properties each way.
const DELETE_GAS = 128;
// Characters of joined or host text one gas pays for, and the characters each part of a
// template counts as on top of its own, for the join node it can leave behind.
const TEXT_CHARS_PER_GAS = 4;
const TEXT_PART_CHARS = 8;
// The compiled form of a rewritten operator stays for the whole call: each helper call the
// rewrite adds past the first few hundred pays for it when the contract loads.
const REWRITE_HELPER_GAS = 16;
const REWRITE_HELPERS_FREE = 500;
// The text kept for function toString, original and rewritten, holds a nested function once
// for each function around it. Past the free characters it pays the text price. It is in the
// compiled source, held before any gas is spent, so a charge above FUNCTION_TEXT_MAX_GAS,
// more than any call can spend, stands alone and the text is left out.
const FUNCTION_TEXT_FREE_CHARS = 65536;
const FUNCTION_TEXT_MAX_GAS = 1000000;
// The isolate heap limit, in MB, of every execution this schedule prices. It is part
// of the schedule: a run that spends the whole gas ceiling stays under a fifth of it, so
// no execution ends on memory, and it replaces whatever limit a caller configures.
const ALLOCATION_HEAP_LIMIT_MB = 512;
// The fixed charge, on top of the source lint, for stored code the closed syntax table refuses.
const ALLOCATION_SYNTAX_REFUSAL_GAS = 1000;

// Work a native does without allocating. One gas pays for WORK_PER_GAS steps of a native
// loop: a character compared, or a step of a text search. The slowest of them, measured on
// x86-64 and arm64, is about half a nanosecond, and a gas is about half a microsecond.
const WORK_PER_GAS = 4096;
// Steps of one lookup in a Map or a Set, and for each entry it holds, whose keys a contract
// can choose to land in one bucket; of each entry a forEach walks; and of one search for each
// character it may stop at.
const LOOKUP_WORK = 1024;
const BUCKET_WORK = 4;
const ENTRY_WORK = 32;
const SEARCH_STOP_WORK = 8;
// Steps a remainder counts for when its quotient is past the safe integers.
const REMAINDER_WORK = 2048;
// Strings up to this length sort in the engine; longer ones through a comparison that pays.
const SORT_FREE_CHARS = 64;
// Weights of straight-line code, about a nanosecond each, that make one gas (block_work.js):
// a call the rewrite adds, any other call, an operator that walks a prototype chain, a member
// or a typeof, any other node.
const BLOCK_WORK_PER_GAS = 1024;
const HELPER_WORK = 64;
const CALL_WORK = 256;
const CHAIN_WALK_WORK = 256;
const MEMBER_WORK = 16;
const NODE_WORK = 3;
// A throw makes the engine go through the compiled code of the function that catches it to
// find where it was, so each catch and finally also pays for the size of its function: the
// weight of each call, each try, and each iterator the code closes.
const SCAN_CALL_WORK = 96;
const SCAN_TRY_WORK = 128;
const SCAN_ITERATOR_WORK = 640;
const EQUAL_CHARS_PER_WORK = 16;
// Naming what failed in a TypeError makes the engine read the function that threw again. The
// characters of the longest function of a contract one gas pays for, for each such error.
const ERROR_CHARS_PER_GAS = 32;
// The host math that repeats its work until the last digit is certain, on top of the price of
// a host call: the slowest input of 256 characters a search found takes about 1.5
// microseconds a gas on x86-64.
const MATH_WORK_GAS = Object.freeze({ sqrt: 300, pow: 900, log: 300, log2: 900, log10: 400 });
// The longest prototype chain a contract may build on, and the links it may add in all by
// giving an object that exists another prototype, which can join two chains into one.
const CHAIN_MAX = 32;
const CHAIN_MOVES_MAX = 64;
// The source of a contract, paid by every run before it is linted and metered, whether or not
// this host still has the result (source_price.js). Both take their time by the token: 17 to 26
// microseconds each for a contract in use on x86-64, and up to 59 for the dearest found, whose
// tokens are a character or two long. A source with as many tokens as a contract in use can need pays
// one gas for SOURCE_TOKENS_PER_GAS; each token past that pays SOURCE_TOKEN_GAS more, close to
// what the same time costs a running contract. The most tokens a source can have cost 835,584,
// which leaves a contract stored before the rule room to run.
const SOURCE_TOKENS_PER_GAS = 16;
const SOURCE_TOKENS_ORDINARY = 6144;
const SOURCE_TOKEN_GAS = 14;

module.exports = {
    ALLOCATION_BASE_GAS, ALLOCATION_SLOT_GAS, CLOSURE_GAS, FUNCTION_GAS, REGEXP_CHAR_GAS, CLASS_GAS, PROPERTY_GAS,
    CONSTRUCT_GAS, DELETE_GAS, TEXT_CHARS_PER_GAS, TEXT_PART_CHARS,
    REWRITE_HELPER_GAS, REWRITE_HELPERS_FREE, FUNCTION_TEXT_FREE_CHARS, FUNCTION_TEXT_MAX_GAS,
    ALLOCATION_HEAP_LIMIT_MB, ALLOCATION_SYNTAX_REFUSAL_GAS,
    WORK_PER_GAS, LOOKUP_WORK, BUCKET_WORK, ENTRY_WORK, SEARCH_STOP_WORK, REMAINDER_WORK, SORT_FREE_CHARS, BLOCK_WORK_PER_GAS, HELPER_WORK, CALL_WORK,
    CHAIN_WALK_WORK, MEMBER_WORK, NODE_WORK, SCAN_CALL_WORK, SCAN_TRY_WORK, SCAN_ITERATOR_WORK, EQUAL_CHARS_PER_WORK, ERROR_CHARS_PER_GAS, MATH_WORK_GAS, CHAIN_MAX, CHAIN_MOVES_MAX,
    SOURCE_TOKENS_PER_GAS, SOURCE_TOKENS_ORDINARY, SOURCE_TOKEN_GAS,
};
