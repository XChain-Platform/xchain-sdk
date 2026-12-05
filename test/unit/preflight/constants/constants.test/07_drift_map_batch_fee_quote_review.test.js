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
        .to.equal('1d550586a19551d646c33fb69eafe1061065e80cc1680cc8a261d53b5ffab3bc');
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
    expect(log.match(/^### \d{4}-\d{2}-\d{2}[^\n]*/m)[0])
        .to.equal('### 2026-12-04 - STAKE and DELEGATE key claims carry a key proof behind STAKE_KEY_PROOF');
}

function stakeKeyProofArmingReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const heading = '### 2026-12-04 - STAKE and DELEGATE key claims carry a key proof behind STAKE_KEY_PROOF';
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('mainnet 0, BTC:testnet 165210, LTC:testnet 5133800, ' +
        'DOGE:testnet 68146200, bare testnet 165210, regtest 0');
    expect(entry).to.not.include('unarmed on mainnet and testnet');
}

// The MR-61 lockstep arms the child independent-edit gate on mainnet, so the issue pin alone moves.
function mainnetArmingReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/issue/').hash)
        .to.equal('898eadd4f550a1e827070bf18a2b67ea6d1ce687cc77ba3942780473801b9c80');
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
        .to.equal('bd576303a558ab81026a8da291d811e8ce9b7662b7a4394c2fb807b36cc7553f');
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
