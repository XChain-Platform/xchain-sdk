'use strict';

// Copyright © 2025–2026 Dankest, LLC
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Gate retirement reviews of the pre-flight drift map (spec §8.5). Each retirement that
// re-pins a mapped handler records a dated review entry; these cases pin the hashes that
// entry names and the entry's direction line. They live beside 01_drift_map.test.js,
// which is at the part-file line cap.

const { expect } = require('chai');
const fs = require('fs');
const path = require('path');
const { parseMap } = require('../../../../../bin/check-preflight-drift.js');

const REAL_MAP = path.join(__dirname, '..', '..', '..', '..', '..', 'src', 'preflight', 'INDEXER-MAP.md');
// The live batch pin; every review that re-pinned batch checks the map still carries it.
const BATCH_PIN = 'a814c08754d778ec0a5a2ce1b61e0dd546a205f71a52d811dfbf1917efff9996';

function entryOf(text, heading) {
    const start = text.indexOf(heading);
    return text.slice(start, text.indexOf('\n### ', start + heading.length));
}

function dispenserPositivityReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    expect(rows.find((r) => r.handler === 'src/actions/dispenser/'), 'dispenser directory row').to.exist;
    expect(rows.find((r) => r.handler === 'src/actions/dispense/').hash)
        .to.equal('117f45b4be72f33f10f700cff307cccb52b2d338ccc108699b25b81bd774a61d');
    const heading = '### 2026-10-18 - DISPENSER_AMOUNT_POSITIVITY gate is retired';
    expect(text).to.include(heading);
    expect(entryOf(text, heading)).to.include('**Direction: NEUTRAL.**');
}

function dispenserPinChainEnd() {
    const text = fs.readFileSync(REAL_MAP, 'utf8').replace(/\s+/g, ' ');
    const dispenser = parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/dispenser/');
    expect(dispenser, 'dispenser directory row').to.exist;
    const moves = [...text.matchAll(/the `dispenser` pin moves from `([0-9a-f]{8})` to `([0-9a-f]{8})`/gi)];
    const live = dispenser.hash.slice(0, 8);
    expect(moves.map((move) => move[2]), 'review-log destination pins').to.include(live);
    expect(moves.map((move) => move[1]), 'superseded review-log pins').to.not.include(live);
}

function airdropFeeTallyReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/airdrop/').hash)
        .to.equal('ac503ce72457e0397267e74c2033eaca3d730e7c556f08c91dc15ae8ec3a0f00');
    const heading = '### 2026-10-18 - AIRDROP_NATIVE_FEE_TALLY gate is added';
    expect(text).to.include(heading);
    expect(entryOf(text, heading)).to.include('**Direction: TIGHTENING at the gate height only.**');
}

function sendHandoffRetirementReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/send/').hash)
        .to.equal('fdb40425b58b013d0e9126e09ea0c40cfe79a87e46c4168240ac6fdf9f06a4dc');
    const heading = '### 2026-10-18 - GATED_HANDOFF_REF gate is retired';
    expect(text).to.include(heading);
    expect(entryOf(text, heading)).to.include('**Direction: NEUTRAL.**');
}

// The batch pin follows the hash origin develop carries, so each entry must name the pairing.
function batchSnapshotReviews() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/batch/').hash).to.equal(BATCH_PIN);
    const reviews = [
        ['### 2026-10-19 - BATCH probe sub-verdicts carry their own match snapshot', '`7e138a16` to `e7d7825d`'],
        ['### 2026-10-20 - a BATCH\'s own status is restored off the probe path too', '`e7d7825d` to `9f1e45a3`']
    ];
    for (const [heading, move] of reviews) {
        expect(text).to.include(heading);
        const entry = entryOf(text, heading).replace(/\s+/g, ' ');
        expect(entry).to.include('The `batch` pin moves from ' + move);
        expect(entry).to.include('cross-repo pairing exception');
        expect(entry).to.include('**Direction: NEUTRAL** for validity.');
        expect(entry).to.include('NO CLIENT CHECK MOVES');
    }
}

// The send, destroy and mint pins move ahead of their indexer commit, so the entry names the pairing.
function gasBalanceReadReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    const moves = [
        ['send', '`ee30f903` to `0cbeede9`', 'fdb40425b58b013d0e9126e09ea0c40cfe79a87e46c4168240ac6fdf9f06a4dc'],
        ['destroy', '`597c2728` to `b172b6cc`', '4181ffbb396b213e678f22f5265667d3fd6f52526ccb3fa3f5eb08ff4c917d43'],
        ['mint', '`f69fdb91` to `998c2d88`', 'd281421907ed3d4d110af5d9b3acad215850db0139170551821672fbfb76fc82']
    ];
    const heading = '### 2026-10-20 - SEND, DESTROY and MINT read only the gas token\'s balance';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    for (const [name, move, hash] of moves) {
        expect(rows.find((r) => r.handler === 'src/actions/' + name + '/').hash).to.equal(hash);
        expect(entry).to.include('`' + name + '` from ' + move);
    }
    expect(entry).to.include('cross-repo pairing exception');
    expect(entry).to.include('**Direction: NEUTRAL** for validity.');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
}

// The three 2026-10-23 activations: AIRDROP and DIVIDEND move their pins for the reviewed
// settlement changes, while the equal-price ORDER ranking sits outside every mapped row.
function october23GatesReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    expect(rows.find((r) => r.handler === 'src/actions/airdrop/').hash)
        .to.equal('ac503ce72457e0397267e74c2033eaca3d730e7c556f08c91dc15ae8ec3a0f00');
    expect(rows.find((r) => r.handler === 'src/actions/dividend/').hash)
        .to.equal('77676efba94e6056c6636f1a5501d6646d5fc48eb226f4f92025a1d4cfea0cc2');
    expect(rows.find((r) => r.handler.startsWith('src/actions/order_match')), 'no ORDER_MATCH row').to.equal(undefined);
    const expected = [
        ['### 2026-10-23 - AIRDROP_ZERO_LEGS_OMITTED gate is wired into the AIRDROP settlement',
            'AIRDROP_ZERO_LEGS_OMITTED_ACTIVATION', '**Direction: NEUTRAL for validity; ledger rows change at the gate height only.**'],
        ['### 2026-10-23 - DIVIDEND_EMPTY_ALLOW_LIST_DENIES gate is wired into the DIVIDEND recipient set',
            'DIVIDEND_EMPTY_ALLOW_LIST_DENIES_ACTIVATION', '**Direction: NARROWS the recipient set at the gate height only.**'],
        ['### 2026-10-23 - ORDER matching takes equal-price makers oldest first behind an activation',
            'MATCH_EQUAL_PRICE_OLDEST_FIRST', '**Direction: NEUTRAL for validity, outside every mapped row.**'],
    ];
    for (const [heading, gate, direction] of expected) {
        expect(text).to.include(heading);
        const start = text.indexOf(heading);
        const entry = text.slice(start, text.indexOf('\n### ', start + heading.length));
        expect(entry, heading).to.include(gate);
        expect(entry, heading).to.include(direction);
        expect(entry, heading).to.include('NO CLIENT CHECK MOVES');
    }
}

// The NOT NULL follow-up re-pins send, destroy and stake ahead of indexer dc4e4544f; one STAKE
// check moves, and the SEND and DESTROY legs stay with the server.
function notNullAmountWidthReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    const moves = [
        ['send', '`6bd08ac4` to `82c77168`', 'fdb40425b58b013d0e9126e09ea0c40cfe79a87e46c4168240ac6fdf9f06a4dc'],
        ['destroy', '`56a05750` to `f6423fc8`', '4181ffbb396b213e678f22f5265667d3fd6f52526ccb3fa3f5eb08ff4c917d43'],
        ['stake', '`eef1360e` to `b38ea784`', '9d5ddf7b0a700cb72e2dd76b76fe5c82fbe56ea1d36696b6beed537607a9b0e1'],
    ];
    const heading = '### 2026-10-23 - SEND, DESTROY and STAKE refuse amounts their NOT NULL row columns cannot store';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    for (const [name, move, hash] of moves) {
        expect(rows.find((r) => r.handler === 'src/actions/' + name + '/').hash, name).to.equal(hash);
        expect(entry).to.match(new RegExp('`' + name + '` pin (moves )?from ' + move));
    }
    expect(entry).to.include('committed indexer lane tree `dc4e4544f`');
    expect(entry).to.include('cross-repo pairing exception');
    expect(entry).to.include('**Direction: WIDENS rejection of malformed wire input, no activation row.**');
    expect(entry).to.include('For SEND and DESTROY, NO CLIENT CHECK MOVES');
    expect(entry).to.include('checks.test/18_stake_amount_column_width.test.js');
    expect(entry).to.include('The anchor stays at `52a82367`.');
}

// The TICK_NORMALIZE gate re-pinned issue ahead of indexer 32b4fa8f0, and the 2026-11-02 prefixed
// mint window review pins it now; one ISSUE pre-flight warning
// moves, and the ticker key widening stays outside every mapped row.
function tickNormalizeReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/issue/').hash)
        .to.equal('0cb0661e9c2f0c2e7bc4b39c92af5400d893f10c7e48679f7f9ab3e7db38957e');
    const heading = '### 2026-10-23 - ISSUE caret TICK ids must be canonical behind TICK_NORMALIZE';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `issue` pin moves from `be5cd48c` to `c7d81c14`');
    expect(entry).to.include('committed indexer lane tree `32b4fa8f0`');
    expect(entry).to.include('cross-repo pairing exception');
    expect(entry).to.include('tick_normalize_activation.TICK_NORMALIZE_ACTIVATION');
    expect(entry).to.include('XC_TICK_NORMALIZE_REGTEST_ACTIVATION');
    expect(entry).to.include('One client check moves.');
    expect(entry).to.include('checks.test/19_issue_caret_tick_normalize.test.js');
    expect(entry).to.include('**Direction: TIGHTENING at the gate height only.**');
    expect(entry).to.include('The anchor stays at `52a82367`.');
}

function sameTokenOfferReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    const expected = {
        'src/actions/order/': 'c80b3760b0c8d463602aeb02f36271e8366f6d36c15c986a163860fa2a160734',
        'src/actions/swap/': '8ec89e36d746ce2a693ae7763869e942acdfdf3c16c4fd0ddde387087b34dfe7',
    };
    for (const [handler, hash] of Object.entries(expected))
        expect(rows.find((row) => row.handler === handler).hash, handler).to.equal(hash);
    const heading = '### 2026-10-27 - same-chain ORDER and SWAP refuse offers of one resolved token';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading);
    expect(entry).to.include('invalid: cannot trade a token for itself');
    expect(entry).to.include('**Direction: WIDENS rejection behind an activation row.**');
}

// The column-width refusals re-pinned issue, price and bet; the prefixed integer review below
// pins issue and bet now, and holds the anchor.
function columnWidthReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    const moves = [
        ['issue', '`c7d81c14` to `37ac3260`'],
        ['price', '`9028c8c2` to `0b7385b1`'],
        ['bet', '`59ff86ee` to `1afee772`'],
    ];
    const heading = '### 2026-11-02 - ISSUE, PRICE v1 and BET refuse valid wire text wider than its column';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    for (const [name, move] of moves)
        expect(entry).to.match(new RegExp('`' + name + '` pin (moves )?from ' + move));
    expect(rows.find((r) => r.handler === 'src/actions/price/').hash)
        .to.equal('a741b3b35a7217253d5eb476e70694e6ac64433dab87f84f3efd7e63e22db191');
    expect(entry).to.include('issue/stored_widths.js');
    expect(entry).to.include('universal/column_widths.js');
    expect(entry).to.include('**Direction: TIGHTENING, ungated.**');
}

// The hexadecimal, binary and octal integer refusals re-pinned issue, dispenser, order, swap and
// bet; the prefixed mint window review below pins issue now, and holds the anchor.
function prefixedIntegerReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    const moves = [
        ['issue', '`37ac3260` to `48e96f75`', null],
        ['dispenser', '`3c0163d6` to `8130c1a2`', '6d6f8474157d951d78fef5318bbfe8d3dfbeb692048c4df19cb29b03fbf609d4'],
        ['order', '`294bc04f` to `86b0a7c3`', 'c80b3760b0c8d463602aeb02f36271e8366f6d36c15c986a163860fa2a160734'],
        ['swap', '`1f77aa82` to `2ee469e1`', '8ec89e36d746ce2a693ae7763869e942acdfdf3c16c4fd0ddde387087b34dfe7'],
        ['bet', '`1afee772` to `d1d5a599`', '5c84e8b94a813fbe20a61602fc5e4ea9bb1860f7e0e093093aeecc3455297c2b'],
    ];
    const heading = '### 2026-11-02 - ISSUE, DISPENSER, ORDER, SWAP and BET refuse hexadecimal, binary and octal '
        + 'integer fields';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    for (const [name, move, hash] of moves) {
        if (hash) expect(rows.find((r) => r.handler === 'src/actions/' + name + '/').hash, name).to.equal(hash);
        expect(entry).to.match(new RegExp('`' + name + '` pin (moves )?from ' + move));
    }
    expect(entry).to.include('util.keepsPrefixedSpelling');
    expect(entry).to.include('universal/prefixed_integers.js');
    expect(entry).to.include('indexer_value_checks_parity.test.js');
    expect(entry).to.include('**Direction: TIGHTENING, ungated.**');
}

// The prefixed mint window refusal re-pins issue and moves the anchor to the committed indexer tree.
function mintWindowReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/issue/').hash)
        .to.equal('0cb0661e9c2f0c2e7bc4b39c92af5400d893f10c7e48679f7f9ab3e7db38957e');
    const heading = '### 2026-11-02 - ISSUE refuses a hexadecimal, binary or octal mint window';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `issue` pin moves from `48e96f75` to `259d0055`');
    expect(entry).to.include('validateStoredMintWindow');
    expect(entry).to.include('universal/prefixed_integers.js');
    expect(entry).to.include('**Direction: TIGHTENING, ungated.**');
}

// The BATCH probe's per-leg SEND fold re-pins send and batch and holds the anchor.
function batchLegFoldReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    expect(rows.find((r) => r.handler === 'src/actions/send/').hash)
        .to.equal('fdb40425b58b013d0e9126e09ea0c40cfe79a87e46c4168240ac6fdf9f06a4dc');
    const heading = '### 2026-11-14 - a BATCH probe answers a multi-leg SEND sub-command with its first refused leg';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `send` pin moves from `1591aa81` to `341e2755`');
    expect(entry).to.include('the `batch` pin moves from `9a5147d0` to `c6ca292c`');
    expect(entry).to.include('foldLegVerdicts');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
    expect(entry).to.include('**Direction: NEUTRAL for validity.**');
}

// The BATCH probe's DISPENSE note re-pins batch and moves the anchor to the origin develop head.
function batchDispenseNoteReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/batch/').hash).to.equal(BATCH_PIN);
    const heading = '### 2026-11-15 - a BATCH probe says why it cannot judge a payment-triggered DISPENSE';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `batch` pin moves from `c6ca292c` to `ca3e05eb`');
    expect(text).to.include('(Re-anchored 2026-11-16 to `93cde565f`');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
    expect(entry).to.include('**Direction: NEUTRAL for validity.**');
}

// The ORDER GET_ADDRESS coin gate re-pins order and moves the anchor to the indexer branch tip.
function orderGetAddressCoinReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    expect(parseMap(REAL_MAP).find((r) => r.handler === 'src/actions/order/').hash)
        .to.equal('c80b3760b0c8d463602aeb02f36271e8366f6d36c15c986a163860fa2a160734');
    const heading = '### 2026-11-16 - a cross-chain ORDER\'s GET_ADDRESS is judged against GET_COIN behind '
        + 'ORDER_GET_ADDRESS_COIN';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `order` pin moves from `86b0a7c3` to `4e130541`');
    expect(text).to.include('(Re-anchored 2026-11-16 to `a6b8655f2`');
    expect(entry).to.include('checkOrderGetAddressCoin');
    expect(entry).to.include('STATE_VALUE_ASTRAL_ESCAPE');
    expect(entry).to.include('LINT_REGEX_GROUP_DEPTH');
    expect(entry).to.include('**Direction: TIGHTENS for a cross-chain ORDER whose GET_ADDRESS is not GET_COIN\'s');
}

// The review round re-pins send, destroy, dispenser and airdrop, adds the AIRDROP leg parse
// refusal and moves the anchor to the indexer branch tip.
function airdropLegParseReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    const pins = {
        'src/actions/send/': 'fdb40425b58b013d0e9126e09ea0c40cfe79a87e46c4168240ac6fdf9f06a4dc',
        'src/actions/destroy/': '4181ffbb396b213e678f22f5265667d3fd6f52526ccb3fa3f5eb08ff4c917d43',
        'src/actions/dispenser/': '6d6f8474157d951d78fef5318bbfe8d3dfbeb692048c4df19cb29b03fbf609d4',
        'src/actions/airdrop/': 'ac503ce72457e0397267e74c2033eaca3d730e7c556f08c91dc15ae8ec3a0f00',
    };
    for (const [handler, hash] of Object.entries(pins))
        expect(rows.find((r) => r.handler === handler).hash, handler).to.equal(hash);
    const heading = '### 2026-11-18 - AIRDROP refuses a leg amount the ledger cannot parse, and DESTROY and '
        + 'AIRDROP keep per-leg probe verdicts';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `send` pin moves from `341e2755` to `d5063639`');
    expect(entry).to.include('the `airdrop` pin moves from `9b3ade3b` to `a7083540`');
    expect(text).to.include('(Re-anchored 2026-11-18 to `6257fff51`');
    expect(entry).to.include('checkAmountParses');
    expect(entry).to.include('**Direction: TIGHTENS AIRDROP, ungated.**');
}

// Every guard-gas settle path calls one billing helper and BATCH probe collectors key on
// DRY_RUN, so twelve rows re-pin with no client check moving.
function guardGasBillingReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    const pins = {
        'src/actions/send/': 'fdb40425b58b013d0e9126e09ea0c40cfe79a87e46c4168240ac6fdf9f06a4dc',
        'src/actions/destroy/': '4181ffbb396b213e678f22f5265667d3fd6f52526ccb3fa3f5eb08ff4c917d43',
        'src/actions/mint/': 'd281421907ed3d4d110af5d9b3acad215850db0139170551821672fbfb76fc82',
        'src/actions/dispenser/': '6d6f8474157d951d78fef5318bbfe8d3dfbeb692048c4df19cb29b03fbf609d4',
        'src/actions/order/': 'c80b3760b0c8d463602aeb02f36271e8366f6d36c15c986a163860fa2a160734',
        'src/actions/swap/': '8ec89e36d746ce2a693ae7763869e942acdfdf3c16c4fd0ddde387087b34dfe7',
        'src/actions/airdrop/': 'ac503ce72457e0397267e74c2033eaca3d730e7c556f08c91dc15ae8ec3a0f00',
        'src/actions/dividend/': '77676efba94e6056c6636f1a5501d6646d5fc48eb226f4f92025a1d4cfea0cc2',
        'src/actions/batch/': BATCH_PIN,
        'src/actions/deposit.js': '0337e430577e6781c7be4c79b621ac6fb8a359e5692f18086ae93213507611e1',
        'src/actions/withdraw.js': 'cdc2c3cffcaa7bb8901df84279f9dd5971a3423e3d141862ca3b104d7f57d54f',
        'src/actions/stake/': '9d5ddf7b0a700cb72e2dd76b76fe5c82fbe56ea1d36696b6beed537607a9b0e1',
    };
    for (const [handler, hash] of Object.entries(pins))
        expect(rows.find((r) => r.handler === handler).hash, handler).to.equal(hash);
    const heading = '### 2026-11-18 - guard gas is billed through one helper and BATCH probe collectors key on DRY_RUN';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('the `batch` pin moves from `ca3e05eb` to `cb526c2f`');
    expect(entry).to.include('billGuardGas');
    expect(text).to.include('(Re-anchored 2026-11-18 to `33fbabce2`');
    expect(text).to.include('(Re-anchored 2026-11-18 to `33fbabce2`');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
    expect(entry).to.include('**Direction: NEUTRAL for validity.**');
}

// A skipped COINPAY sub-command in an authenticated dry-run reports null, so only the batch pin
// moves and the anchor stays on origin develop.
function coinpayDryRunStatusReview() {
    const text = fs.readFileSync(REAL_MAP, 'utf8');
    const rows = parseMap(REAL_MAP);
    expect(rows.find((r) => r.handler === 'src/actions/batch/').hash).to.equal(BATCH_PIN);
    const heading = '### 2026-11-19 - an authenticated BATCH dry-run reports a skipped COINPAY sub-command as unjudged';
    expect(text).to.include(heading);
    const entry = entryOf(text, heading).replace(/\s+/g, ' ');
    expect(entry).to.include('The `batch` pin moves from `cb526c2f` to `1c42ba29`');
    expect(entry).to.include('`a11e0d7be`');
    expect(text).to.include('(Re-anchored 2026-11-18 to `33fbabce2`');
    expect(text).to.include('(Not re-anchored 2026-11-19.');
    expect(entry).to.include('NO CLIENT CHECK MOVES');
    expect(entry).to.include('**Direction: NEUTRAL for validity.**');
}

describe('pre-flight constants + registry drift map (§8.5) gate retirement reviews', function () {
    it('pins and records the authenticated BATCH dry-run COINPAY status review', coinpayDryRunStatusReview);
    it('pins and records the guard gas billing helper and BATCH dry-run collector review', guardGasBillingReview);
    it('pins and records the AIRDROP leg amount parse refusal review', airdropLegParseReview);
    it('pins and records the ORDER GET_ADDRESS coin gate review', orderGetAddressCoinReview);
    it('pins and records the BATCH probe DISPENSE unjudged note review', batchDispenseNoteReview);
    it('pins and records the BATCH probe multi-leg SEND fold review', batchLegFoldReview);
    it('pins and records the ISSUE prefixed mint window review', mintWindowReview);
    it('pins and records the ISSUE, DISPENSER, ORDER, SWAP and BET prefixed integer review', prefixedIntegerReview);
    it('pins and records the ISSUE, PRICE v1 and BET column-width review', columnWidthReview);
    it('pins and records the DISPENSER and DISPENSE amount positivity gate retirement review', dispenserPositivityReview);
    it('the live dispenser pin is the end of the review-log pin chain', dispenserPinChainEnd);
    it('pins and records the AIRDROP native fee tally gate review', airdropFeeTallyReview);
    it('pins and records the SEND gated handoff reference gate retirement review', sendHandoffRetirementReview);
    it('pins and records the BATCH probe sub-verdict match snapshot review', batchSnapshotReviews);
    it('pins and records the SEND, DESTROY and MINT gas balance read review', gasBalanceReadReview);
    it('pins and records the AIRDROP zero leg, DIVIDEND empty allow list and equal-price ORDER reviews', october23GatesReview);
    it('pins and records the SEND, DESTROY and STAKE NOT NULL amount width review', notNullAmountWidthReview);
    it('pins and records the ISSUE caret TICK canonical id review', tickNormalizeReview);
    it('pins and records the ORDER and SWAP same-token offer refusal review', sameTokenOfferReview);
});
