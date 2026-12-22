'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The mandatory-native BATCH fee quote review of the pre-flight drift map (spec §8.5). It sits
// beside 06_drift_map_gate_retirement_reviews.test.js, which is at the part-file line cap, under
// the same suite name.

const { expect } = require('chai');
const fs = require('fs');
const path = require('path');
const { parseMap } = require('../../../../../bin/check-preflight-drift.js');

const REAL_MAP = path.join(__dirname, '..', '..', '..', '..', '..', 'src', 'preflight', 'INDEXER-MAP.md');

function entryOf(text, heading) {
    const start = text.indexOf(heading);
    return text.slice(start, text.indexOf('\n### ', start + heading.length));
}

// Only computeFeeQuote's synthetic transaction lets EXECUTE through a BATCH and records its fee,
// so the batch pin moves, the anchor stays and no client check moves.
function batchFeeQuoteReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/batch/').hash)
        .to.equal('5f4d0b3ad9fbe41d8a645d3ae0e44ede4ac3aaf23f6bd8bd4e69da218b8a8b1d');
    const heading = '### 2026-11-22 - a mandatory-native BATCH fee quote dispatches EXECUTE';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `batch` pin moves from `1c42ba29` to `ed92d5a2`');
    expect(entry).to.include('`fea02d561`');
    expect(entry).to.include('BATCH_FEE_QUOTE');
    expect(text).to.include('(Not re-anchored 2026-11-22.');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
    expect(entry).to.include('**Direction: NEUTRAL for validity.**');
}

function airdropAnchorBookkeeping() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(text).to.include('**Pins taken at indexer commit:** `34b92689b`');
    expect(text).to.include('git -C ../xchain-indexer diff 34b92689b..HEAD -- src/actions/<handler>.js');
    expect(text).to.include('(Re-anchored 2026-11-30 to `34b92689b`');
    expect(text).to.include('The review commit `3abcef85b`\nis not reachable from develop');
    const log = text.slice(text.indexOf('## Review log'));
    const newest = '### 2026-12-20 - prototype-named TICK and DESTINATION keys are own keys';
    expect(log.match(/^### \d{4}-\d{2}-\d{2}[^\n]*/m)[0]).to.equal(newest);
    const ownKeyEntry = entryOf(text, newest).replace(/\s+/g, ' ');
    expect(ownKeyEntry).to.include('The `send` pin moves from `b678b6a1` to `e64942bd` and the `batch` pin from `a814c087` to `5f4d0b3a`');
    expect(ownKeyEntry).to.include('NO CLIENT CHECK MOVES');
    const priceHeading = '### 2026-12-11 - a PRICE batch reaches the hub only from an admitted coin';
    const priceEntry = entryOf(text, priceHeading).replace(/\s+/g, ' ');
    expect(priceEntry).to.include('The `price` pin moves from `a741b3b3` to `01620592`');
    expect(priceEntry).to.include('NO CLIENT CHECK MOVES');
    const fieldsHeading = '### 2026-12-11 - SEND legs need a TICK, an AMOUNT and a DESTINATION';
    const fieldsEntry = entryOf(text, fieldsHeading).replace(/\s+/g, ' ');
    expect(fieldsEntry).to.include('The `send` pin moves from `fdb40425` to `39cddc4e`');
    expect(fieldsEntry).to.include('CLIENT CHECK MOVES');
    const capHeading = '### 2026-12-09 - the touched-key cap refuses an over-wide fan-out transaction whole';
    const capEntry = entryOf(text, capHeading).replace(/\s+/g, ' ');
    expect(capEntry).to.include('the `batch` pin moves from `a38e0bde` to `a814c087`');
    expect(capEntry).to.include('`8026aaf00`');
    expect(capEntry).to.include('CLIENT CHECK MOVES');
    const statusLog = '### 2026-12-08 - action status log lines escape and cap their wire-derived fields';
    expect(entryOf(text, statusLog).replace(/\s+/g, ' ')).to.include('NO CLIENT CHECK MOVES');
    const latest = '### 2026-12-08 - SEND resolves its touched SMT keys in bulk by canonical name';
    const sendEntry = entryOf(text, latest).replace(/\s+/g, ' ');
    expect(sendEntry).to.include('The `send` pin moves from `e7b4f107` to `124c096d`');
    expect(sendEntry).to.include('NO CLIENT CHECK MOVES');
    const heading = '### 2026-12-08 - resolve-only index reads are scoped and an unresolved ledger address halts the block';
    // The scoped resolve-only re-pin moves three rows while the anchor stays on develop.
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `send` pin moves from `bd576303` to `e7b4f107`');
    expect(entry).to.include('the `issue` pin moves from `898eadd4` to `335d896a`');
    expect(entry).to.include('the `batch` pin moves from `1d550586` to `dcbfcc88`');
    expect(entry).to.include('`f9acb1ce5`');
    expect(entry).to.include('LEDGER_ADDRESS_UNRESOLVED');
    expect(entry).to.include('**Direction: NEUTRAL for validity;');
    expect(entry).to.include('Three rows re-pin and the anchor stays.');
    expect(text).to.include('(Not re-anchored 2026-12-08. The `send`, `issue` and `batch` pins move');
}

function stakeKeyProofArmingReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const heading = '### 2026-12-04 - STAKE and DELEGATE key claims carry a key proof behind STAKE_KEY_PROOF';
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('mainnet 0, BTC:testnet 165450, LTC:testnet 5155700, ' +
        'DOGE:testnet 68153400, bare testnet 165450, regtest 0');
    expect(entry).to.not.include('unarmed on mainnet and testnet');
}

// The MR-61 lockstep arms the child independent-edit gate on mainnet, so the issue pin alone moves.
function mainnetArmingReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/issue/').hash)
        .to.equal('0cb0661e9c2f0c2e7bc4b39c92af5400d893f10c7e48679f7f9ab3e7db38957e');
    const heading = '### 2026-12-01 - the MR-61 mainnet arming moves CHILD_TOKEN_INDEPENDENT_EDITS and the mirrored rows';
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `issue` pin moves from `259d0055` to `3651b42a`');
    expect(entry).to.include('`33be265e9`');
    expect(entry).to.include('NO CLIENT CHECK MOVES for this row.');
    expect(text).to.include('(Not re-anchored 2026-12-01. The `issue` pin alone moves to `3651b42a`');
}

function batchFeeQuoteActivationReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const heading = '### 2026-11-27 - a mandatory-native BATCH quote dispatches EXECUTE only after activation';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `batch` pin moves from `8047029e` to `ffabf674`');
    expect(entry).to.include('`441c6c84e`');
    expect(entry).to.include('EXECUTE_NATIVE_METERED_GAS_ACTIVATION');
    expect(entry).to.include('BATCH_FEE_QUOTE');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
    expect(entry).to.include('**Direction: NEUTRAL for validity.**');
}

function batchMatchFeeReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const heading = '### 2026-11-22 - a filling BATCH offer reads its fee from the originating action';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `batch` pin moves from `ed92d5a2` to `8047029e`');
    expect(entry).to.include('`b89e4dc55`');
    expect(entry).to.include('96b78122449efed596ed53535d9aedc481350077728a7a958c3cbd2858fea76b probe.js');
    expect(entry).to.include('BATCH_FEE_QUOTE');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
    expect(entry).to.include('**Direction: NEUTRAL for validity.**');
}

// The bulk multi-leg SEND moves the send pin alone and holds the anchor.
function sendBulkLegReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/send/').hash)
        .to.equal('e64942bded3e39714b150f050f7e3716f6dd17db4570be0fc30bc4aa9813a89e');
    const heading = '### 2026-12-01 - a multi-leg SEND reads and writes its legs in bulk';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `send` pin moves from `3e4d1e27` to `6b817d5a`');
    expect(entry).to.include('NO CLIENT CHECK MOVES.');
    expect(text).to.include('(Not re-anchored 2026-12-01. The `send` pin alone moves to `6b817d5a`');
}

// The security-pattern hardening moves nine handler pins and no client check.
function securityPatternReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const heading = '### 2026-12-03 - the security-pattern hardening re-pins nine handlers with no client check moving';
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('`dd4ac6918`');
    expect(entry).to.include('the `dispenser` pin moves from `65209162` to `85e7214f`');
    expect(entry).to.include('NO CLIENT CHECK MOVES for any row.');
}

describe('pre-flight constants + registry drift map (§8.5) gate retirement reviews', function () {
    it('pins and records the security-pattern hardening review', securityPatternReview);
    it('pins and records the MR-61 mainnet arming review', mainnetArmingReview);
    it('pins and records the bulk multi-leg SEND review', sendBulkLegReview);
    it('records reachable AIRDROP anchor bookkeeping', airdropAnchorBookkeeping);
    it('records the armed STAKE key proof heights', stakeKeyProofArmingReview);
    it('pins and records the mandatory-native BATCH fee quote review', batchFeeQuoteReview);
    it('pins and records the filling-offer fee lookup review', batchMatchFeeReview);
    it('pins and records the BATCH fee quote activation review', batchFeeQuoteActivationReview);
});
