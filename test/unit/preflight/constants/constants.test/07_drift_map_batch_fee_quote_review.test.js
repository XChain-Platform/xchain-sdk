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
        .to.equal('ffabf6745abe572be6405f939424612e42c399dcbf40704a5bb38f812ed73bae');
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
        .to.equal('### 2026-11-30 - restore AIRDROP anchor bookkeeping');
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

describe('pre-flight constants + registry drift map (§8.5) gate retirement reviews', function () {
    it('records reachable AIRDROP anchor bookkeeping', airdropAnchorBookkeeping);
    it('pins and records the mandatory-native BATCH fee quote review', batchFeeQuoteReview);
    it('pins and records the filling-offer fee lookup review', batchMatchFeeReview);
    it('pins and records the BATCH fee quote activation review', batchFeeQuoteActivationReview);
});
