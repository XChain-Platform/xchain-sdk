# Pre-flight ↔ indexer-handler drift map

The Tier-2 client checks in `checks/` mirror validity logic that lives
authoritatively in `xchain-indexer/src/actions/*.js`. When an indexer
handler's validity logic changes, the corresponding client check can
silently drift out of ground-truth, so the drift gate
(`bin/check-preflight-drift.js`, run by `npm run ci` here and by the CI
job on both repos) fails when any mapped indexer handler's SHA-256
of normalized source changes without a matching update here. JavaScript
comments are removed and line-end whitespace is trimmed before hashing;
an inline comment that separates two tokens preserves that boundary, empty
source lines are ignored, and multiline source keeps one terminal line ending,
while quoted string and template contents remain byte-exact.

To resolve a drift-gate failure: re-read the changed handler, update the
client check (or confirm no client-visible logic changed), then refresh
the hash below and re-run `node bin/check-preflight-drift.js`.

A drift no longer kills `npm run ci` before the suites load. The chain
opens with `ci:drift:soft`, which prints the whole finding and returns 0,
and closes with `ci:drift:verdict`, which re-asserts it and exits 1 after
a test tally exists. A finding is therefore still fatal to the run, and
is now reported as a named failure rather than as a dead run: it used to
exit before mocha started, and the shared pre-push gate reads "no tally,
no named failure" as THE SUITE NEVER RAN, so three drifts in three weeks
each blocked every push from this repo behind a banner that could not
tell a bad commit from a bad venue. The bare
`node bin/check-preflight-drift.js` is unchanged and still exits 1; that
is what the CI drift jobs on both repos run.

Ground-truthed against HEAD 2026-07-20; `dispenser.js` and `dispense.js`
re-reviewed against HEAD 2026-07-26, nine handlers re-reviewed against
HEAD 2026-08-08, ALL ELEVEN re-reviewed against indexer HEAD
`22f0f31` on 2026-08-13, NINE re-reviewed against indexer HEAD
`58ab8e9` on 2026-08-15, three re-pinned after the comment-hygiene pass
at `1a4b78a4` on 2026-08-17, `batch.js` re-reviewed at `188554e5` on
2026-08-20, `issue.js` re-reviewed at `2d9cbbbf` on 2026-08-23, and
`dispenser.js` + `dispense.js` re-reviewed at `2b65e8a4` on 2026-08-25, and
`send.js` + `dispense.js` re-reviewed at `0d7074ad` on 2026-09-06, and
`batch.js` re-pinned at `717e7abe` on 2026-09-08 after a comment-only edit, and
again at `8778008d` the same day after the chunk-carrier weight comment was
rewritten for deferred assembly, and `batch.js` + `dispense.js` re-pinned at
`d362079e` on 2026-09-09 after the genesis-arm comment edits, and NINE
re-reviewed on 2026-09-11 for the amount-representability gate, read against
indexer HEAD `88f4efaf` plus its paired change (see the review
log below), and `dispenser.js` re-pinned at `62c8d7c7` later the same day
after the freshness-shape fail-closed change (no client change), and `issue.js` +
`destroy.js` re-reviewed at `97e7ae1f` on 2026-09-12 for the bridge landing (four
client checks added, see the review log), and `issue.js` re-reviewed AGAIN later the
same day against the now-pushed `97e7ae1f`, which confirmed the pin and moved no
hash but did move a client rule (the caret TICK, see the second 2026-09-12 entry in
the review log). Hashes
are of the indexer handler source files, resolved via
`XCHAIN_INDEXER_PATH` when it is set, else `XCHAIN_INDEXER_DIR` when that
is set (either one is authoritative: there is no fallback to the sibling),
or else the sibling `../xchain-indexer` checkout. The
gate FAILS (exit 1) when no indexer checkout resolves, naming every path
it tried and why each was rejected, because a skip there would compare
nothing and still read as a clean run. A clone with no indexer checkout
on purpose declares it with `XCHAIN_ALLOW_NO_INDEXER=1`, which skips the
handler comparison and exits 0 (the anchor-consistency check below still
runs); `XCHAIN_REQUIRE_SIBLINGS=1` overrides that declaration. The CI
drift job checks the indexer out beside the SDK and sets
`XCHAIN_REQUIRE_SIBLINGS=1`. A standalone `npm run ci` with neither the
sibling nor the declaration therefore ends red at `ci:drift:verdict`.

Note when running this locally: the gate hashes the sibling WORKING TREE,
so an uncommitted edit in `xchain-indexer` reports as drift. CI checks out
HEAD, so CI sees only committed change. Hashes recorded here are always
HEAD hashes.

One documented exception to that last sentence existed for part of 2026-09-11
and is closed: the paired indexer change landed as `e3398122` and the table is
re-anchored past it below. The reasoning is kept because the situation recurs. A
cross-repo pairing has to be written on ONE side first, and the side that moves
second cannot know the other side's commit id. The nine rows re-pinned on
2026-09-11 are the content of the indexer amount-representability change, which
is a paired working-tree change at the time this was written and becomes the
indexer commit that lands with it. So those nine pins are HEAD hashes as of the
landing and not of the anchor below; the review-log entry states which files
differ and why, and the gate is green only once both sides land together. Treat
a green gate here against an indexer tree WITHOUT that change as the finding it
is: the nine rows will report drift, and the answer is the missing indexer
commit, not a re-pin back.

**Pins taken at indexer commit:** `34b92689b`

(The touched-key interval tables and SEND handler pin mirror indexer commit `37f3a644d`. The
interval rows are also independently compared by value by the activation drift gate.)

(Not re-anchored 2026-12-11. The `price` pin moves to the hash of indexer develop with the PRICE
batch hub push admission row on top of `9fa59db94`. It lands on indexer develop with that row, and
the pin matches only a tree holding it, so until it lands a run against indexer develop reports the
`price` row as drifted. The review log below says what was read. The anchor stays on `34b92689b`.)

(Not re-anchored 2026-12-11. The `send` pin moves to the hash of indexer develop with two paired
changes on top of `9fa59db94`: the ledger key merge, then the SEND required-fields refusal. Both
land on indexer develop with this commit, and the pin matches only a tree holding both, so until
they land a run against indexer develop reports the `send` row as drifted. The review log below
says what was read. The anchor stays on `34b92689b`.)

(Not re-anchored 2026-12-09. The `send`, `airdrop`, `dividend` and `batch` pins move to the hashes
of indexer `8026aaf00`, where the touched-key cap refuses an over-wide fan-out transaction whole;
the review log below says what was read and which client checks move. The anchor stays on
`34b92689b`.)

(Not re-anchored 2026-12-08. The `send`, `issue` and `batch` pins move to the hashes of indexer
`f9acb1ce5`, where resolve-only index reads are scoped to their own async chain and a ledger row
with an unresolved address halts the block; the review log below says what was read. That commit
lands on indexer develop paired with this one, so until it does, a run against indexer develop
reports these three rows as drifted. The anchor stays on `34b92689b`.)

(Not re-anchored 2026-12-06. The `dispenser`, `order` and `swap` pins move to the hashes of
indexer `da36f7cf6`, where format-2 edits of expired market items are refused behind the expiry
cap; the review log below records why pre-flight cannot mirror the refusal. The anchor stays on
`34b92689b`.)

(Not re-anchored 2026-12-03. Nine pins move to the hashes of indexer `dd4ac6918`, where the
security-pattern hardening lands; the review log below says what was read. The anchor stays on
`34b92689b`.)

(Not re-anchored 2026-12-01. The `issue` pin alone moves to `3651b42a`, the hash of indexer
`33be265e9`, where the MR-61 lockstep arms CHILD_TOKEN_INDEPENDENT_EDITS on mainnet; the review
log below says what was read. The anchor stays on `34b92689b`.)

(Not re-anchored 2026-12-01. The `send` pin alone moves to `6b817d5a`, the hash of indexer
`ae7609e22`, where a multi-leg SEND reads and writes its legs in bulk; the review log below
says what was read. The anchor stays on `34b92689b`.)

(Re-anchored 2026-11-30 to `34b92689b`, the current reachable indexer develop tip. The
`airdrop` pin previously moved from `188c409e` to `c3b5f928` for the review recorded in the
2026-11-29 entry, and all sixteen mapped rows match this tree. The review commit `3abcef85b`
is not reachable from develop; its AIRDROP changes landed there through `f59dcc0d9`. The
previous anchor `441c6c84e` is an ancestor.)

(Re-anchored 2026-11-27 to `441c6c84e`, the committed indexer tip containing the activation-bound
mandatory-native BATCH fee quote review below. Only the `batch` pin moves, from `8047029e` to
`ffabf674`; the other fifteen rows match this tree. The previous anchor `33fbabce2` is an ancestor.)

(Not re-anchored 2026-11-22. The `batch` pin alone moves to `8047029e`, the hash of indexer
`b89e4dc55`, where a BATCH fee quote reads a filling ORDER or SWAP fee from its original action
index. The anchor stays on `33fbabce2`; the review log below records the seven hashed parts.)

(Not re-anchored 2026-11-22. The `batch` pin alone moves to `ed92d5a2`, the hash of indexer
`fea02d561`, the mandatory-native BATCH fee quote, which lands on develop paired with this
commit; the review log below says what was read. The anchor stays on `33fbabce2`.)

(Not re-anchored 2026-11-19. The `batch` pin alone moves to `1c42ba29`, the hash of indexer
`a11e0d7be`, a commit of the next review-round branch that sits ahead of this anchor and is not yet
on origin develop; the other fifteen rows hash as pinned at both commits. The anchor stays on
`33fbabce2` because it is on origin develop and stays reachable however that branch lands, and the
review range from it still covers the moved `batch/index.js`. Until the branch lands, SDK CI, which
grades this map against indexer develop, reports `batch` as drifted.)

(Re-anchored 2026-11-18 to `33fbabce2`, the committed tip of the indexer review-round branch that
bills every controller-guard gas debit through `billGuardGas` and keys the BATCH probe collectors on
`DRY_RUN`. The `send`, `destroy`, `mint`, `dispenser`, `order`, `swap`, `airdrop`, `dividend`,
`batch`, `deposit.js`, `withdraw.js` and `stake` pins move; the other four rows hash as pinned there.
The previous anchor `6257fff51` is its ancestor, and `33fbabce2` sits one commit ahead of origin
develop `1e4a03de1`, so it stays reachable only if the branch lands by fast-forward or as a merge
parent; a squash or rebased landing orphans it, and the anchor then moves to the landed commit with no
pin change. Until that branch lands, SDK CI, which grades this map against indexer develop, reports
the twelve moved rows as drifted.)

(Re-anchored 2026-11-18 to `6257fff51`, the committed tip of the indexer review-round branch that
records per-leg probe verdicts for DESTROY and AIRDROP, refuses an AIRDROP leg amount the ledger
cannot parse, and stops a DISPENSER create skipping the legacy tracker freshness read. The `send`,
`destroy`, `dispenser` and `airdrop` pins move; the other twelve rows hash as pinned there. The
previous anchor `a6b8655f2` is its ancestor and is on origin develop. `6257fff51` stays reachable only
if the branch lands by fast-forward or as a merge parent; a squash or rebased landing orphans it, and
the anchor then moves to the landed commit with no pin change. Until that branch lands, SDK CI, which
grades this map against indexer develop, reports the four moved rows as drifted.)

(Re-anchored 2026-11-16 to `a6b8655f2`, the committed tip of the indexer hand branch that adds
ORDER_GET_ADDRESS_COIN, STATE_VALUE_ASTRAL_ESCAPE and LINT_REGEX_GROUP_DEPTH. Only the `order` pin
moves, to `4e130541`; the other fifteen rows hash as pinned there. The previous anchor `93cde565f` is
its ancestor. `a6b8655f2` sits six commits ahead of origin develop `5ceaa07c4`, so it stays reachable
only if the branch lands by fast-forward or as a merge parent; a squash or rebased landing orphans it,
and the anchor then moves to the landed commit with no pin change. Until that branch lands, SDK CI,
which grades this map against indexer develop, reports `order` as drifted.)

(Re-anchored 2026-11-16 to `93cde565f`, the origin develop commit where the `batch` pin
`ca3e05eb` was taken and all sixteen rows hash as pinned. The previous anchor `8960c6ed1`
hashes `batch` to `c6ca292c`; it remains an ancestor of this anchor. No pin moves.)

(Re-anchored 2026-11-15 to `8960c6ed1`, the origin develop head the next review round sits on. At
that commit every one of the sixteen rows hashes as pinned. The `batch` pin moved to `ca3e05eb` once the
review round's two `batch/` commits reached origin develop (indexer `93cde565f`), as the 2026-11-15
entry below records. The previous anchor `f9d86586d` is an
object no branch reaches, the review-round landing having reached origin develop under other commit
ids with the same mapped content, so it could not begin a range; `8960c6ed1` is on origin develop
itself and stays reachable whether the round lands by fast-forward, as a merge parent or squashed.)

(Re-anchored 2026-11-14 against the committed indexer tree `f9d86586d`, the review-round landing
that folds a multi-leg SEND sub-command's leg verdicts into the BATCH probe answer, reviewed in the
first entry of the review log below, which had not landed on origin develop when this was written.
Only the `send` and `batch` directory pins move. The other fourteen rows are unchanged and match
this tree, and `265c85c86` is an ancestor of this anchor. The commit lands on origin develop as
this exact commit, by fast-forward or as a parent of the landing merge, so the anchor stays
reachable; a squashed or rebased landing would orphan it, and the section on an unreachable anchor
below is then the way back.)

(Re-anchored 2026-11-02 a third time, against the committed indexer tree `265c85c86`, the
prefixed mint window refusal reviewed in the first entry of the review log below, which had not
landed on origin develop when this was written. Only the `issue` directory pin moves. The other
fifteen rows are unchanged and match this tree, and `0d08f2d77` is an ancestor of this anchor. The
commits land on origin develop as these exact commits, by fast-forward or as parents of the
landing merge, so the anchor stays reachable; a squashed or rebased landing would orphan it, and
the section on an unreachable anchor below is then the way back.)

(Re-anchored 2026-11-02 a second time, against the committed indexer lane tree `0d08f2d77`, the
head of the prefixed integer refusals reviewed in the first entry of the review log below, which
had not landed on origin develop when this was written. Only the `issue`, `dispenser`, `order`,
`swap` and `bet` directory pins move. The other eleven rows are unchanged and match this tree,
and `8185158fa` is an ancestor of this anchor. The commits land on origin develop as these exact
commits, by fast-forward or as parents of the landing merge, so the anchor stays reachable; a
squashed or rebased landing would orphan it, and the section on an unreachable anchor below is
then the way back.)

(Re-anchored 2026-11-02 against the committed indexer lane tree `8185158fa`, the head of the
column-width refusals reviewed in the first entry of the review log below, which had not landed
on origin develop when this was written. Only the `issue`, `price` and `bet` directory pins move.
The other thirteen rows are unchanged and match this tree, and `e1befbb1` is an ancestor of this
anchor. The commits land on origin develop as these exact commits, by fast-forward or as parents
of the landing merge, so the anchor stays reachable; a squashed or rebased landing would orphan
it, and the section on an unreachable anchor below is then the way back.)

(Re-anchored 2026-11-01 against indexer `e1befbb1`, the committed landing tree for the
SEND per-leg probe verdict review below. Only the `send` directory pin moves. The other
fifteen rows are unchanged and match this tree. `3387e7bd` is not an ancestor: the v0.27.0
release merge left it unreachable, and origin develop `7e699207` hashes `send` to the prior
`bb0ad388` pin, so this landing is the only mapped change since that anchor.)

(Re-anchored 2026-10-31 against indexer `3387e7bd`, the committed landing tree for the
SEND destination-policy cache review below. Only the `send` directory pin moves. The other
fifteen rows are unchanged from `630a136d` and match this tree, and `630a136d` is an ancestor
of this anchor.)

(Re-anchored 2026-10-30 against indexer `630a136d`, the origin develop head at which all sixteen
rows hash as pinned. The review-log entries from 2026-10-20 to 2026-10-27 moved the `send`,
`destroy`, `issue`, `order`, `swap`, `airdrop`, `dividend`, `batch`, `price` and `stake` pins past
`52a82367` without moving this line, so those ten rows no longer matched it. The paired indexer
changes behind them have landed (`900de7df6`, `32b4fa8f0`, `dc4e4544f` and `951a1f844` are
ancestors of `630a136d`, and the `batch` and `price` companion trees hash as pinned there). No pin
moves here, and `52a82367` is an ancestor of `630a136d`.)

(Re-anchored 2026-10-20 against indexer `52a82367`, the origin develop head at which all sixteen
rows hash as pinned. The four re-pins logged on 2026-10-20 moved the `send`, `destroy`, `mint`
and `batch` pins past `e903e370` as paired working-tree changes; those changes landed in
`17a2c486` and `e49fc3e3`, and the rows match the landed tree with no pin moving here.
`e903e370` is an ancestor of `52a82367`.)

(Re-anchored 2026-10-19 against indexer `e903e370`, the origin develop merge that landed the
GATED_HANDOFF_REF retirement and the first develop commit at which all sixteen rows hash as
pinned. The eleven re-pins logged on 2026-10-17 and 2026-10-18 moved the `send`, `destroy`,
`dispenser`, `dispense`, `order`, `swap` and `airdrop` pins off `85f1d334` without moving this
line, so those seven rows no longer matched it. No pin moves here, and `85f1d334` is an
ancestor of `e903e370`. The `batch` row was then re-pinned the same day ahead of its indexer
commit (review log, "BATCH probe sub-verdicts"), so fifteen rows match `e903e370` and `batch`
matches the paired indexer change that lands with it.)

(Rows added 2026-10-15 at the same anchor `85f1d334` for the off-rail pre-flight conformance pass
reviewed under "off-rail conformance" in the review log below: `price`, `stake` and `bet`, because
Tier 2 now mirrors a rule in each. No existing row moves, and all sixteen rows match that tree.)

(Re-anchored 2026-10-15 against the committed indexer lane tree `85f1d334`, the head of the
NOT NULL row key refusal change, which had not landed on origin develop when this was written.
Only the `dispenser`, `order` and `swap` directory pins and the `deposit.js` and `withdraw.js`
file pins move, for the change reviewed in the first entry of the review log below. The other
eight rows are unchanged and match that tree. `90e92858` is an ancestor of this anchor. The
commit lands on origin develop as that exact commit, by fast-forward or as a parent of the
landing merge, so the anchor stays reachable; a squashed or rebased landing would orphan it,
and the section on an unreachable anchor below is then the way back.)

(Re-anchored 2026-10-15 against the committed indexer lane tree `90e92858`, the head of the
text-amount refusal change, which had not landed on origin develop when this was written.
Only the `send`, `destroy` and `dividend` directory pins move, for the change reviewed in the
first entry of the review log below. The other ten rows are unchanged and match that tree.
`19f2314d` is an ancestor of this anchor. The commit lands on origin develop as that exact commit
by fast-forward, so the anchor stays reachable; a squashed or rebased landing would orphan it,
and the section on an unreachable anchor below is then the way back.)

(Re-anchored 2026-10-14 against the committed indexer lane tree `19f2314d`, the head of the
fiat dispenser pricing change, which had not landed on origin develop when this was written.
Only the `dispenser` and `dispense` directory pins move, for the change reviewed in the first
entry of the review log below. The other eleven rows are unchanged and match that tree.
`6ae5b8c8` is an ancestor of this anchor. The commit lands on origin develop as that exact commit
by fast-forward, so the anchor stays reachable; a squashed or rebased landing would orphan it,
and the section on an unreachable anchor below is then the way back.)

(Re-anchored 2026-10-14 against the committed indexer lane tree `6ae5b8c8`, the head of the
token supply representation change, which had not landed on origin develop when this was
written. Only the `mint` and `issue` directory pins move, for the change reviewed in the first
entry of the review log below. The other eleven rows are unchanged and match that tree.
`b55d539d` is an ancestor of this anchor. The commit lands on origin develop as that exact commit
by fast-forward, so the anchor stays reachable; a squashed or rebased landing would orphan it,
and the section on an unreachable anchor below is then the way back.)

(Re-anchored 2026-10-14 against the committed indexer lane tree `b55d539d`, the head of the
ownership-transfer block-fields change, which had not landed on origin develop when this was
written. Only the `dispense` directory pin moves, for the change reviewed in the first entry of
the review log below. The other twelve rows are unchanged and match that tree. `a406de91` is an
ancestor of this anchor. The commit lands on origin develop as that exact commit by fast-forward,
so the anchor stays reachable; a squashed or rebased landing would orphan it, and the section on
an unreachable anchor below is then the way back.)

(Re-anchored 2026-10-10 against the committed indexer lane tree `a406de91`, the head of the
refill token-policy change, which had not landed on develop when this was written. Only the
`dispenser` directory pin moves, for the gated refill token policy reviewed in the first entry of
the review log below. The other twelve rows are unchanged and match that tree. `6b0a43ea` is not
an ancestor of this anchor: the two share the base `26bdfcf22`, and `src/actions/dispenser/` is
the only mapped directory that differs between them, so the batch review taken at `6b0a43ea`
stands as read. This anchor joins develop when the lane lands as a merge commit, as the two
commits beneath it did; a squashed or rebased landing would orphan it, and the section on an
unreachable anchor below is then the way back.)

(Re-anchored 2026-10-10 against committed indexer develop `6b0a43ea`. Only the `batch` directory
pin moves, for the gated sub-command admission by dispatch coverage reviewed in the first entry of
the review log below. The other twelve rows are unchanged and match that tree, including the
`dispenser`, `order` and `swap` pins the exact integer wire review took from `090a25136`
while the anchor line still read `6f22f0bc`; `090a25136` is an ancestor of this anchor.)

(Re-anchored 2026-10-09 against committed indexer develop `6f22f0bc`. Only the `send` directory
pin moves, for the gated handoff totals by resolved tick id reviewed in the first entry of the
review log below. The remote-token accept check paired with the prior `order` and `swap` pins
has landed on develop as `a9870b8d`, so those two rows now match committed develop unchanged,
and so do the other ten rows, including the paired `issue`, `dispenser` and `dispense` pins.)

(Paired 2026-10-09 update, superseded by the re-anchor above: the `order` and `swap` directory
pins moved to the committed indexer lane tree at `ba82c424` for the remote-token accept check
reviewed below, while the map stayed anchored at `e545c8d5` until that change landed.)

(Re-anchored 2026-10-08 against committed indexer develop `e545c8d5`. Four directory pins move, each
reviewed in the first three entries of the review log below: `send` from that tree plus the paired
`dde40808` change adding the unwired gated-totals helper, `dispenser` and `dispense` from the paired
`1e1adf86` change passing the delay-clock block index to their callers, and `issue` from the paired
`6f531460` change adding the lazy distribution probe. A comment-only edit in `send/gated_handoff.js`
normalizes away, and the other nine rows are byte-identical to the prior anchor `31ee72dc`.)

(Re-anchored 2026-10-06 against indexer `31ee72dc`. Only the `send` and `dispenser` directory pins move,
for the caret pack key lookup and the dispenser refill controller guard reviewed in the first entry of
the review log below. The other eleven rows are byte-identical to the prior anchor `6efa8403`.)

(Re-anchored 2026-10-06 against indexer `6efa8403`. Only the `issue` directory pin moves,
for the owner History mapping reviewed in the first entry of the review log below. The other
twelve rows are byte-identical to the prior anchor `02e25669`.)

(Re-anchored 2026-10-04 against indexer develop `02e25669`. All thirteen
rows were regenerated in one pass with the comment-insensitive digest. Comment
text and line-end whitespace no longer move a pin, while code and quoted
content still do.)

(The range from the prior anchor has one mapped executable change:
`dispenser/validate_format.js` passes the existing hub database handle, with
the local database as fallback, to the same oracle price and fee methods. No
predicate, field format or error path mirrored by the client checks changed.)

(Re-anchored 2026-10-01 for the coin-qualified LIST item consumers reviewed below.
`93de40d1` is the clean, passed LS-85 lane tip used for this paired landing. The ISSUE
and AIRDROP directory pins move; the LIST handler changes were also re-read but remain
intentionally unmapped because Tier 2 makes no LIST validity verdict. The other eleven
mapped handlers are byte-identical at `500b5d4f` and `93de40d1`.)

(Earlier note. Re-anchored 2026-09-30 for the coin-keyed gate reads reviewed below. `500b5d4f` is the
committed indexer develop tip; the commit that moves the three re-pinned directories
(dispenser, order, swap) is `77e4f462`. It also closes the 2026-09-29 paired-change
exception: the round's indexer edits those six pins were taken from are committed in the
range `0773b436..500b5d4f`, and all thirteen rows are HEAD hashes at `500b5d4f`.)

(Earlier note. Re-anchored 2026-09-29 for the review-round handler edits reviewed below. `0773b436` is
the indexer develop tip the round's worktree sits on, and no mapped row moves between
`c9ba4f9c` and it. The six re-pinned directories (send, issue, dispenser, dispense,
airdrop, dividend) are hashed from that tip PLUS the round's uncommitted indexer edits,
the paired-change exception described above: they match the indexer commit that lands
with this round, and a tree without those edits reports these six rows as drift, whose
answer is the missing indexer landing, not a re-pin back. The other seven rows are HEAD
hashes at `0773b436`.)

(Earlier note. Re-anchored 2026-09-27 for the DEPOSIT and WITHDRAW custody-controller review below.
`c9ba4f9c` is the clean committed indexer tip carrying both guarded custody handlers.
The two new rows are flat-file hashes from that tree; the eleven existing mapped
directories are byte-identical at `bafc027d` and `c9ba4f9c`.)

(Earlier note. Re-anchored 2026-09-26 for the gated list, dispenser, policy and payout validity
batch reviewed below. `bafc027d` is the committed indexer tip carrying the five-commit
batch from `5c581d27`; ten mapped directories move and `batch/` stays byte-identical.
Every new admission boundary is behind a registry row that is unarmed on mainnet and
testnet and active from genesis on regtest. The indexer lands before this map, so a
checkout without `bafc027d` reports the ten rows as drifted and the answer is the
missing indexer batch, never a re-pin back. `4fd091c7` stays reachable.)

(Earlier note. Re-anchored 2026-09-16, eighth pass, for the activation-registry (W5) landing; the read is
logged in the 2026-09-22 seventh- and eighth-pass entry of the review log below.
`4fd091c7` is the indexer tip that carries the W5 consolidation: the last thirteen predicate-only
activation modules retired and the fourteen logic-bearing gate modules moved under
`src/consensus/gates/`. One mapped directory drifted on a real byte change to a pre-existing
handler file: `issue/wire.js` swaps its two require lines (`token_bridge_activation.js`,
`token_policy_activation.js`) for two literal registry keys and calls
`gateRegistry.activeAt(<key>, network, null, blockIndex, null)` where it called the retired
modules' own `is<Name>Active(...)`. The registry rows carry the same per-network activation
values the retired modules declared (the W5 commit is reviewed as part of the Activation
Registry build; no activation window moves), so no client-visible validity logic moved and no
`checks/` module needs an update - only the `issue/` hash below. The other ten rows are
byte-identical at `c5f9ba85` and at `4fd091c7`. `c5f9ba85` stays reachable.)

(Re-anchored 2026-09-15, seventh pass, for the activation-registry (W4) landing; the read is
logged in the 2026-09-22 seventh- and eighth-pass entry of the review log below.
`c5f9ba85` is the indexer tip that carries the W4 migration retiring ten per-flag activation
modules in favor of the shared registry aliased at `src/consensus/gate_registry.js` (itself
`require('../protocol_changes')`): `consolidation_leg_amount_activation.js`,
`gated_handoff_ref_activation.js`, `tick_namespace_activation.js`, `dispenser_freshness_activation.js`,
`dispenser_freshness_shape_activation.js`, `dispenser_caps_activation.js`,
`dispenser_give_amount_activation.js`, `dispenser_oracle_price_activation.js`,
`dispenser_amount_positivity_activation.js` and `dispense_payment_tally_scale_activation.js`. Every
call site that used to do `require('../../<name>_activation.js')` and call its own
`is<Name>Active(...)` now calls `gateRegistry.activeAt('<name>_activation.<CONSTANT>', network,
coin, blockIndex, blockTime)` (or `copy()`/`get()` for a bare constant), so five mapped
directories drifted on a real byte change to a pre-existing handler file, not merely a moved
comment: `send/legs.js`, `send/gated_handoff.js`, `destroy/legs.js`, `issue/wire.js`,
`dispenser/index.js`, `dispenser/validate.js`, `dispenser/validate_format.js`,
`dispense/context.js`, `dispense/index.js` and `dispense/pricing.js` each swap their require
line and their gate-check call expression. `dispense/` additionally gains
`dispense_payment_tally_scale_gate.js`, the old shared `src/dispense_payment_tally_scale_activation.js`
moved INTO the handler directory and rewritten to read its three constants off the registry by
key rather than declaring them locally, which is the one case in this pass where a NEW file
landing inside a mapped directory would have moved that row's hash even had every pre-existing
file stayed byte-identical. The registry rows carry the same per-network activation values the
retired modules declared (this is the migration commit itself, already reviewed as part of the
Activation Registry build; nothing here changes an activation window), so no client-visible
validity logic moved and no `checks/` module needs an update - only the five hashes below. The
other six rows (`mint`, `order`, `swap`, `airdrop`, `dividend`, `batch`) are byte-identical at
`4d5e2d0a` and at `c5f9ba85`. `4d5e2d0a` stays reachable.)

(Re-anchored 2026-09-15, sixth pass, by the `reserved_roots.js` rename review below. `4d5e2d0a`
is the indexer landing tip that carries `cc462708`, the commit that renames
`src/consensus/reservedRoots.js` to `src/consensus/reserved_roots.js` and repoints the one
require of it inside `src/actions/issue/issuance_limits.js`. Only the `issue` row moves; the
other ten rows are byte-identical at `0e53e6c7` and at `4d5e2d0a`. A checkout without
`cc462708` reports the `issue` row as drifted AND the RESERVED_FUTURE_ROOTS mirror as unreadable
(the drift gate reads the list by its new path and fails closed), and the answer is the
missing indexer commit, never a re-pin back. `0e53e6c7` stays reachable.)

(Re-anchored 2026-09-14, fifth pass, by the dispenser/dispense split review below. `0e53e6c7`
is the indexer commit that moves the DISPENSER and DISPENSE entries to `<name>/index.js`
beside the parts its two parents `d1c2105c` and `e2748a6f` split out of them, with no flat
file left, so the last two flat rows become directory rows and all eleven are now hashed
over every part. The other nine rows are byte-identical at `71f3d080` and at `0e53e6c7`
(the eight commits between `71f3d080` and the parent `4759f9eb` touch nothing under
`src/actions/`, and these three touch no other mapped directory). The indexer lands before
this map. A checkout without `0e53e6c7` reports both rows as flat handlers turned
directories, and the answer is the missing indexer commit, never a re-pin back. `71f3d080`
stays reachable.)

(Anchor note. This pass was first written against a branch based on `71f3d080`. Its three
commits were re-picked onto the landed tip `4759f9eb` before they were pushed, with
identical patches and identical `dispenser/`, `dispense/` and `handler_wiring.js` bytes, so
the anchor, both pins and the verification below were re-derived from the re-picked tree.
Only the three commit ids above are ever cited.)

(Earlier note. Re-anchored 2026-09-14, fourth pass, by the handler-split review below. `71f3d080` is the
indexer commit that finishes the split of nine handlers into directories and points every
requirer at them, so nine rows change SHAPE as well as value: they are directory rows now,
hashed over every part, and the two unsplit handlers (`dispenser.js`, `dispense.js`) keep
their flat rows unchanged from `a6300a2f`. The indexer lands before this map, so every row
is content of the anchor tree. A checkout without `71f3d080` reports all nine drifted, and
the answer is the missing indexer commit, never a re-pin back. `a6300a2f` stays reachable.)

(Anchor note. This pass was written first against `d38e218c`, which was based on the
pre-stack-3 indexer tip `708b52fb`. That branch was rebased onto the landed tip `1f558d9e`
before it was pushed, which renamed every one of its commits, so the anchor moved to
`71f3d080` and the rows below were re-derived from that tree rather than carried over.
`d38e218c` was never on origin and must not be cited.)

(Earlier note. Re-anchored 2026-09-14, third pass, by the `dispense.js` comment review below. `a6300a2f`
is the indexer commit that follows the snake_case rename of the consensus twins and price
modules in comments, and `dispense.js` is the only mapped handler it or its parent `99ff4ecf`
touches, so the other ten rows are byte-identical at `57e49dd0` and at `a6300a2f`. The indexer
lands before this map, so every row is a plain blob of the anchor. A checkout without
`a6300a2f` reports the `dispense.js` row drifted: the answer is the missing indexer commit,
never a re-pin back. The previous anchor `57e49dd0` is an ancestor and stays reachable.)

(Earlier note. Re-anchored 2026-09-14, second pass, by the `batch.js` loader-seam review below. `57e49dd0`
is the indexer commit that moves the BATCH probe-path sub-action refusal onto the action
loader instance, and `batch.js` is the only mapped handler it touches, so the other ten
rows are byte-identical at `5bfa3a7b` and at `57e49dd0`. The indexer lands before this map,
so every row is a plain blob of the anchor. A checkout without `57e49dd0` reports the
`batch.js` row drifted: the answer is the missing indexer commit, never a re-pin back.
The previous anchor `5bfa3a7b` is an ancestor and stays reachable.)

(Earlier note. Re-anchored 2026-09-14 by the comment-label review of six handlers below. `5bfa3a7b` is
the indexer tip pushed with that review. Its parent `9c50f503` rewrites internal design
labels in handler comments as plain descriptions, and `5bfa3a7b` itself moves one comment
in `src/actions/broadcast.js`, which is not mapped, so all eleven mapped handler blobs are
identical at the two commits. The indexer lands before this map, so every row is a plain
blob of the anchor. A checkout without `9c50f503` reports the six re-pinned rows drifted:
the answer is the missing indexer commit, never a re-pin back. The previous anchor
`2bd35c36` is an ancestor and stays reachable. Five rows (`mint.js`, `dispense.js`,
`swap.js`, `airdrop.js`, `dividend.js`) do not move: their bytes are identical before and
after `9c50f503`.)

(Earlier note. Re-anchored 2026-09-13, third pass, by the M4 code-structure review of all eleven
handlers below. `2bd35c36` is the pushed `origin/develop` head of xchain-indexer, which
now carries the M3 feature-directory commits, so the four M3 rows the previous note
describes as paired working-tree hashes are plain blobs of it. The previous anchor
`63f49c38` is its ancestor and stays reachable. ALL ELEVEN rows are now hashes of the
PAIRED WORKING TREE of the M4 pass rather than of this anchor: the indexer half (file
renames, private methods losing their underscore, and `console.*` calls moved onto the
observability logger) and this half land together, so a checkout at `2bd35c36` reports
all eleven rows drifted, and the answer is the missing indexer commits, never a re-pin
back. The review-log entry below records that the eleven diffs reduce to those three
declared transformations with zero token residue.)

(Earlier note. Re-anchored 2026-09-13, second pass, by the comment-merge review of `send.js` and
`airdrop.js`. `63f49c38` is the pushed `origin/develop` head, which now carries the
`docs(...)` commits that merged the explanation back onto rewritten comment lines;
the previous anchor `e8ae831e` is its ancestor and stays reachable. Seven rows are
plain blobs of `63f49c38`: the five that have not moved since `e8ae831e`
(`destroy.js`, `mint.js`, `order.js`, `swap.js`, `dividend.js`) plus `send.js` and
`airdrop.js`, whose pins move in this pass because a comment commit changed their
bytes. Four rows, `issue.js`, `dispenser.js`, `dispense.js` and `batch.js`, are
hashes of the PAIRED WORKING TREE of the M3 feature-directory pass rather than of
this anchor, exactly like the 2026-09-11 nine: the indexer half and this half land
together, so a checkout without the M3 commits reports those four drifted and the
answer is the missing indexer commit, never a re-pin back. The M3 commits leave
`send.js` and `airdrop.js` byte-identical, so those two rows are in sync against
the pushed tree and against the M3 tree alike. The two review-log entries below
record what the diffs contain: for the four, relative-require and comment-path
repoints; for the two, comment text only.

Earlier note. Re-anchored 2026-09-13 by the EXPIRATION representability review of `dispenser.js`,
`order.js` and `swap.js` below. `3353ae26` is the tree those three rows were hashed
from; the bound itself arrives four commits earlier at `c0752359`, and nothing under
`src/actions/` moves between the two, so a reviewer may diff from either and see the
same handlers. The eight unchanged rows are plain HEAD hashes of this tree as well,
which the gate confirms by exiting 0 against it.

READ THIS BEFORE TREATING A RED ROW AS DRIFT: at the time of the re-anchor
`3353ae26` had not been pushed, so a checkout at `origin/develop` carries neither it
nor the three new handler hashes and reports all three rows drifted. That is the
missing indexer commit, not drift, and the answer is the paragraph above this one,
never a re-pin back. The previous anchor `97e7ae1f` is `origin/develop` and stays
reachable; the three rows are the only ones that move off it.

Earlier note. Re-anchored 2026-09-12 by the bridge-landing review of `issue.js` and
`destroy.js` below. `97e7ae1f` is the indexer commit that lands the XBRIDGE handler
and the bridge's ISSUE and DESTROY rules; a reviewer diffing `97e7ae1f..HEAD` sees
only what moves after this pin. The other six files under `src/actions/` that move
in `62c8d7c7..97e7ae1f` (`list.js`, `slash.js`, `sleep.js`, `stake.js`, `sweep.js`,
`xbridge.js`) are unmapped rows.

CONFIRMED LATER THE SAME DAY, and read this before you re-pin anything from a local
run. `97e7ae1f` was written here while it still sat on a landing branch; it is now
the PUSHED `origin/develop` head of xchain-indexer, so the anchor is authoritative
and every row above is a plain HEAD hash of it. Against that tree the gate exits 0.

What it does NOT exit 0 against is a local `xchain-indexer` checkout sitting on the
platform's TWIN lineage, and that is not drift. The public lineage is produced by
squashing and scrubbing the local one, and the scrub rewrites comments, so the two
copies of `src/actions/issue.js` differ by comment text alone (a pair of internal
tracker id tags the public scrub strips, plus a reworded reserved-tick paragraph)
and hash differently:
`75a86a10` on `origin/develop`, `3744f957` on the local twin. The executable code is
identical, which the second 2026-09-12 review-log entry records line by line. DO NOT
re-pin to the local hash to silence a local red: CI on BOTH repos clones the sibling
at `develop` from GitHub, so that pin goes red in the venue that blocks pushes and
stays red, because the scrub keeps the two spellings apart. Reproduce the venue's
verdict instead, with the env var CI itself sets:

    git -C ../xchain-indexer archive origin/develop | tar -x -C /tmp/indexer-develop
    XCHAIN_INDEXER_PATH=/tmp/indexer-develop node bin/check-preflight-drift.js

and see what the twin actually carries with
`git -C ../xchain-indexer diff origin/develop..HEAD -- src/actions/issue.js`. A local
red that this pair explains is a checkout that needs reconciling with origin, not a
handler that needs reviewing.

Earlier note. Re-anchored 2026-09-11, second pass, by the `dispenser.js` re-pin below.
`62c8d7c7` is the indexer develop head that pin was read against. It contains
the amount-representability change, landed as `e3398122`, which the nine-row
review earlier the same day read as a paired working-tree change against
`88f4efaf`; with it landed, every row in the table is a plain HEAD hash of
`62c8d7c7` and the working-tree exception above applies to no row. A reviewer
diffing `62c8d7c7..HEAD` sees only what moves after this pin.

Earlier note, same day. Re-anchored 2026-09-11 by the amount-representability
review below. `88f4efaf` was the reachable indexer develop head that review was
read against, and the nine re-pinned rows were that head PLUS the paired change.
A reviewer diffing `88f4efaf..62c8d7c7` sees the amount-representability change
itself, which that entry reviews line by line, plus the `dispenser.js` change
the second-pass entry reviews; no other mapped row moved in that range.

Earlier note, kept because the reasoning is still the rule. Re-anchored
2026-09-09 by the genesis-arm re-pin of `batch.js` and
`dispense.js`, whose entry below declares this anchor. `d362079e` is reachable
from the indexer develop head, and the gate re-checks that reachability at run
time before it hands a reviewer a range built on it.

No byte-identity claim survives a re-anchor, so none is made here. Four files
under `src/actions/` differ between `8778008d` and `d362079e`: `batch.js` and
`dispense.js` are the mapped rows, and the executable code of each is
byte-identical to its previous pin (only comments describing the mainnet arming
state moved); `cross_settle.js` and `deploy.js` are unmapped handlers, which is
exactly why the older anchor is a
baseline for the older review only. Each review-log entry names the baseline it
was read against; use that one, never this line, to reconstruct a past review.

History, because it is why the rule below exists twice over. The 2026-08-23
re-anchor moved the table and missed THIS line, which kept saying `188554e5`,
the 2026-08-20 `batch.js` anchor, for three days. The 2026-08-25 pass then
broke the same rule with the halves reversed: the anchor line moved and the
review command below it did not, so the map named `2b65e8a4` while handing
reviewers a `2d9cbbbf` range. Twice by careful authors is a rule that wants an
assertion behind it, so `checkAnchorConsistency` in
`bin/check-preflight-drift.js` now fails the gate when the anchor line and the
review command below disagree. That leg needs no sibling checkout, so it runs
in single-repo CI too, which is the one venue a docs-only edit reaches.)

(Standing caveat on the 2026-08-15 anchor, which the paragraph above and
the review log below both still cite: `58ab8e9` is a local commit the
LIST-memo rebase orphaned before push. It is still present in the indexer
object store, so an existence check answers yes, but it is NOT reachable
from develop and a diff range built on it resolves to nothing useful, the
trap the next section names. Every hash pinned by that pass is
byte-identical at `a1d36eb`, the pushed develop head, so that review
stands and only its anchor is unreachable.)

That anchor is the left-hand side of the review. To see what a drifted
handler actually did since it was pinned:

    git -C ../xchain-indexer diff 34b92689b..HEAD -- src/actions/<handler>.js

Re-anchor this line whenever you re-pin the table, in the same edit. The gate
asserts it: `checkAnchorConsistency` reads the commit id out of the command
above and fails when it is not the one on the anchor line.

### When the anchor is not reachable

A hash is not a baseline on its own, and this bit the review on 2026-08-13.
The indexer's history was rewritten by the published-history scrub, and SIX
of the eleven pinned hashes survived only as **unreachable blobs**: the
content still existed in the object store, but no commit reached it. A
reviewer following the instruction above would have got an empty or
misleading range, reviewed against the wrong baseline, and re-pinned on it,
which defeats the whole gate. The drift gate now checks the anchor's
reachability and says so before you build a range on it.

If the anchor is gone, recover the pinned CONTENT as a blob rather than
guessing a commit. Find the object whose SHA-256 matches the pinned hash:

    git -C ../xchain-indexer cat-file --batch-all-objects \
      --batch-check='%(objecttype) %(objectname)' | awk '$1=="blob"{print $2}' \
      | while read o; do \
          [ "$(git -C ../xchain-indexer cat-file blob $o | sha256sum | cut -d' ' -f1)" \
            = "<pinned hash>" ] && echo "$o"; \
        done

Then `git -C ../xchain-indexer cat-file blob <object>` is the exact file
that was reviewed, and diffing it against the current handler is the real
review. Re-anchor to the new HEAD once you re-pin.

Note the two hashes are different things and mixing them up wastes an hour:
the table pins a **SHA-256 of file content**, while git object names are
SHA-1, so the pinned hash never appears as an object name and can only be
found by hashing candidate blobs as above.

### Directory handler rows

A handler the indexer has split into `src/actions/<name>/` (an `index.js` entry
with its parts beside it) is pinned as a DIRECTORY row: the handler column
carries the directory path with a TRAILING SLASH, and that slash is the whole
marker.

    | `checks/batch.js` | `src/actions/batch/` | `<64-hex digest>` |

The digest covers every file in the directory, recursively, so code or quoted
content in any part cannot be edited and no part can be added, removed or
renamed without the row going red. It is the SHA-256 of a manifest carrying
one line per file, sorted by name in byte order:

    <sha256 of that file's normalized source>  <path relative to the directory>

Use the canonical helper to recompute a pin and print every part it hashed:

    node bin/preflight_handler_dirs.js <indexer root> src/actions/batch/

Flat rows use the same normalized source digest for their one file. Three
shapes are refused rather than hashed, because each would leave
part of a handler unreviewed: a row naming a file INSIDE a handler directory (it
pins `index.js` while the parts beside it escape), a directory row while a flat
`<name>.js` still sits beside the directory (`require('./<name>')` resolves the
flat file first, so the directory is not the code that runs), and a part that is
a symbolic link, or a directory holding no files at all.

A split moves more than handler logic. The fee-quote seam therefore reads every
source file of a directory handler, so a `createFeesObject` call that moved into
`fees.js` still enrols its action; and it reads `FEE_QUOTE_DENYLIST`,
`FEE_QUOTE_STATIC` and `FEE_QUOTE_EXEMPT` wherever under `src/` the indexer
declares them, requiring exactly one declaration of each, so a stale copy left
behind by a move is a finding instead of the value that happens to be read.

| Client check module | Indexer handler | SHA-256 |
|---|---|---|
| `checks/send.js` (SEND) | `src/actions/send/` | `688904ec6296cab90afe64963bfa15ce504e0c68a8c57231d82aa04aa80d072f` |
| `checks/send.js` (DESTROY) | `src/actions/destroy/` | `d86b2b4a9c0eb1beda4ce4ca0210d90341d764c6e820b6e95b88f41fb40edd9b` |
| `checks/mint.js` | `src/actions/mint/` | `baa8659ac63960651884b8a75595a0df82547dfad9e9a68ccf8d41eb19f2d2db` |
| `checks/issue.js` | `src/actions/issue/` | `3137135f49f1f32431fd81b3d10420ad696c31163cf3170e3043c534843f16a0` |
| `checks/dispenser.js` (open/edit/close) | `src/actions/dispenser/` | `f4d939ff6e2fa3c383594614a28c3c2a4f5f6fc487f64d0c0feb4b3b70c14eef` |
| `checks/dispenser.js` (DISPENSE) | `src/actions/dispense/` | `2926178f29a5d247895eb4b9626b28948065ab446440bbd49d437a8c158281f8` |
| `checks/trading.js` (ORDER) | `src/actions/order/` | `26e7d1f74add12974c881fd6521392ad0ab18d15699f77929b9a4fca804120c0` |
| `checks/trading.js` (SWAP) | `src/actions/swap/` | `1a76e412c4919744c9b904aef0c96240e418071844e0b6f9086888e46be85fa5` |
| `checks/xbridge.js` | `src/actions/xbridge/` | `214367b2e19ab21bec79cdc450cb54b00ef99768710ac38d1a55ac54f4250ac7` |
| `checks/airdrop.js` | `src/actions/airdrop/` | `e1163f31917156fc54216eead77a7f6dab59cc7399da778e9d179a9e8a6a10a4` |
| `checks/dividend.js` | `src/actions/dividend/` | `870d2c48da0c9b61ba08e24b6d3c43aebeca161d9c46f4b5271792904c8eda70` |
| `checks/batch.js` | `src/actions/batch/` | `0d42a149b6e77d499c10d9599bdbbb1d13b7969a61bc5708da4c8b4a198cfa9a` |
| `checks/misc.js` (DEPOSIT) | `src/actions/deposit.js` | `adaed6796a2da023b92e2fd6667b5876ab85c7db80be40fb98e65fff1133bfef` |
| `checks/misc.js` (WITHDRAW) | `src/actions/withdraw.js` | `a367b284ded9dd653f54b096fb60f87ec9c836226c35bb7b69b1e72ebaaab7cc` |
| `universal.js` (PRICE v1 TICK, VALUE and FEE width) | `src/actions/price/` | `0162059265a5f08398e36eff69500becefecd32ca1a65588d5289a73e7bcf51d` |
| `checks/misc.js` (STAKE) | `src/actions/stake/` | `3cf4a6f65b6d10f379bbe319eee2a9d8e576655c4971bfb94da9e38f7259a569` |
| `universal.js` (BET halt field, feed FEE width, prefixed integers) | `src/actions/bet/` | `a1710666e1df1afbc9cc3a40102bebcfaa24f1b4278703f8a5bebe28d74106b9` |

The mapped custody disclosures are checks/misc.js (DEPOSIT) and
checks/misc.js (WITHDRAW). The STAKE row covers the capability-stake balance check in
checks/misc.js, and the PRICE and BET rows cover the universal.js rules in
universal/tick_rules.js, universal/halt_fields.js and universal/column_widths.js. The
hexadecimal, binary and octal integer refusals of the ISSUE, DISPENSER, ORDER, SWAP and BET
rows live in universal/prefixed_integers.js, which halt_fields.js runs for every action and
every BATCH sub-command.

Other actions covered by `checks/misc.js` (unverified-only, no client validity
logic) remain intentionally unmapped: there is nothing to drift from.

DEPLOY is the one exception. Its CONTRACT_META_REQUIRED pre-flight
(`src/contract/utils/meta_literals.js`, which blocks a deploy by default)
mirrors the indexer's `src/actions/deploy/contract_meta.js` and
`contract_meta/meta_text.js`. That mirror is guarded by a behavioural parity
test, `test/unit/contract/contract_meta_parity.test.js`, not by a hash row
here: a row for the deploy directory would hash every deploy handler file to
guard two, and a matching hash proves a file changed, never that the SDK still
agrees with it.

## Review log

A hash refresh is only honest if someone actually read the diff. What was
read, and what it changed on the client side, goes here.

### 2026-12-20 - prototype-named TICK and DESTINATION keys are own keys

The `send` pin moves from `b678b6a1` to `e64942bd` and the `batch` pin from `a814c087` to
`5f4d0b3a`, hashed from the committed indexer tree at `5f1518d87` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/` and read against the anchor
`34b92689b`. The mapped diff is `send/legs.js`, `send/prefetch.js`, the new part
`send/tick_own_key.js` and `batch/fees.js`.

- **send, per-tick tables.** From `anchor_row_root_activation.ANCHOR_ROW_ROOT_ACTIVATION` the TICK
  sleeping, SOURCE allow/block and gated-pack tables are null-prototype, so a TICK spelled like an
  Object.prototype member is looked up like any other. Below it, a top-level or BATCH SEND of a
  member name whose inherited value is a callable (`constructor`, `hasOwnProperty` and six more) now
  takes the ordinary gated-pack lookup instead of throwing in the pack loop; that throw rolled its
  block back on every retry, so no such block ever committed. Emitted SENDs and the names that
  committed `valid` with the handoff rule skipped keep their answers. NO CLIENT CHECK MOVES.
- **send, gated totals.** `legs.js` `gatedTotalsByTickId` keys its per-recipient totals by own key at
  every height. A SEND to DESTINATION `__proto__` used to write its total onto Object.prototype.
  When its TICK_ID was at or above the wire leg count, the leg loop then threw on the inherited
  entry, so a top-level or BATCH one rolled its block back and never committed; below that count
  the inherited entry became an extra leg refused as `invalid: TICK (required)` or
  `invalid: TICK (unknown)`. Either way the `__proto__` leg is now refused as
  `invalid: DESTINATION (format)` and no extra leg appears. Below the activation an emitted SEND
  to it still fails its emission with the same TypeError. The client's DESTINATION checks do not
  change. NO CLIENT CHECK MOVES.
- **batch, ISSUE price memo.** `fees.js` memoizes the nominal ISSUE fee per TICK in an own-keyed
  table from the same activation. NO CLIENT CHECK MOVES.

No prototype-named token exists on any live chain, so refusals can only appear above the
activation. **Direction: NEITHER for the client.** Two rows re-pin and the anchor stays.

### 2026-12-11 - a PRICE batch reaches the hub only from an admitted coin

The `price` pin moves from `a741b3b3` to `01620592`. It is hashed by
`node bin/preflight_handler_dirs.js <indexer> src/actions/price/` from indexer `9fa59db94` with the
PRICE batch admission row applied, and read against the anchor `34b92689b`. `index.js` moves and
one new part is added; the other five files hash as at `9fa59db94`.

- **price, batch hub push admission.** The new part answers whether a PRICE batch in a block is
  pushed to the hub. Below its activation (gates_7.js; mainnet, BTC:mainnet, LTC:mainnet,
  DOGE:mainnet, BTC:testnet, LTC:testnet, DOGE:testnet and bare testnet UNARMED, regtest 0) every
  coin pushes as before; from it on, only a coin in the network's admitted set in
  `price_fee_batch_landed_activation` pushes. `index.js` asks it before the hub push, and the
  rollback read phase asks the same predicate before it retracts a window. It decides
  which indexer hands a batch to the hub, not which PRICE actions are valid, their status strings or
  their fees, and the PRICE v1 TICK, VALUE and FEE width rule that `universal.js` mirrors is
  untouched. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** No admission boundary moves. One row re-pins and the anchor stays.

### 2026-12-11 - SEND legs need a TICK, an AMOUNT and a DESTINATION

The `send` pin moves from `fdb40425` to `39cddc4e`. It is hashed by
`node bin/preflight_handler_dirs.js <indexer> src/actions/send/` from indexer `9fa59db94` with the
two paired changes applied, and read against the anchor `34b92689b`. `settle.js` and `validate.js`
are the only files that move; the other six hash as at `9fa59db94`. The ledger key merge alone
hashes the directory to `1368966c`, so it is not a pin of its own.

- **send, ledger key merge.** `settle.js` `consolidated` merges the bulk writer's staged ledger
  rows by prefetched tick and address ids above `ledger_key_merge_activation.LEDGER_KEY_MERGE_ACTIVATION`
  (gates_7.js; every mainnet and testnet key UNARMED, regtest 0) and keeps `consolidateLedgerRecords`
  below it. It changes how the rows of a valid action are stored, not which legs are valid, their
  status strings or their fees. NO CLIENT CHECK MOVES.
- **send, empty DESTINATION.** `settle.js` `creditsNoHolder` refuses a wire leg whose DESTINATION is
  empty and whose AMOUNT is positive and on the tick's grid as `invalid: DESTINATION (required)`, at
  every height on every network, before the debit. Contract-emitted legs are exempt below the gate
  in the next entry. The SDK validator checks the DESTINATION of the first leg (its
  first-slot projection); `checks/send_required_fields.js`
  reads every leg as `send/legs.js` `pushSendLegs` does and raises the refusal as an error per leg,
  at any target height. A trailing empty field never reaches this check, because the parser trims
  trailing empty fields from the canonical action, which then carries an absent DESTINATION instead.
  CLIENT CHECK MOVES.
- **send, required fields.** `validate.js` `missingFieldError` refuses, first in `validateSendLeg`, a
  leg whose TICK, AMOUNT or DESTINATION is absent or empty as `invalid: <FIELD> (required)`, behind
  `send_required_fields_activation.SEND_REQUIRED_FIELDS_ACTIVATION` (gates_7.js; mainnet, BTC:mainnet,
  LTC:mainnet, DOGE:mainnet, BTC:testnet, LTC:testnet, DOGE:testnet and bare testnet UNARMED, regtest 0).
  It covers wire legs, BATCH sub-commands and contract emissions; this SDK never builds an emission.
  The row is mirrored as `ACTIVATION_MIRRORS.SEND_REQUIRED_FIELDS`, so this gate binds it by value, and
  `checks/send_required_fields.js` raises the refusal as an error where the gate is active from genesis
  or at the target height, and declares `SEND_REQUIRED_FIELDS` when that height is unknown. CLIENT CHECK MOVES.

**Direction: TIGHTENS.** The empty-DESTINATION refusal is ungated; the required-fields refusal is behind
a gate armed only on regtest. One row re-pins and the anchor stays.

### 2026-12-18 - pre-flight retires the fan-out cap with the indexer

Indexer commit `37f3a644d` unpins the touched-key activation on every mainnet and LTC testnet,
keeps BTC testnet active from 166300 through 167499 and DOGE testnet active from 68166900 through
68199699, and deactivates regtest from block 1. The SDK mirrors both rows and applies the cap only
when activation is active and deactivation is not.

The `send` pin moves from `39cddc4e` to `b678b6a1`, hashed from the committed indexer tree at
`2c3ce62b1` by `node bin/preflight_handler_dirs.js <indexer> src/actions/send/` and read against
the anchor `34b92689b`. The mapped change makes the handler use the same activation and
deactivation predicate mirrored here.

SEND and BATCH retain their exact wire-leg count. AIRDROP, DIVIDEND and SWEEP disclose their
server-resolved recipient limit only inside a historical cap window. The separate 10-wire-leg
AIRDROP limit remains because the indexer still enforces it in `src/actions/airdrop/index.js`.

**Direction: WIDENS pre-flight acceptance.** Mainnet, LTC testnet, retired BTC and DOGE testnet
windows, and regtest from block 1 no longer receive a touched-key refusal or disclosure.

### 2026-12-09 - the touched-key cap refuses an over-wide fan-out transaction whole

Four pins move: the `send` pin moves from `9be9232b` to `fdb40425`, the `airdrop` pin moves from
`caac54fc` to `ac503ce7`, the `dividend` pin moves from `8fb3916f` to `77676efb`, and the `batch`
pin moves from `a38e0bde` to `a814c087`. Each is hashed from the committed indexer tree at
`5a98405e4` by `node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/` and read
against the anchor `34b92689b`. Indexer `8026aaf00` is the only commit since `c504ad82` that
touches these four directories, and its parent matches `c504ad82` there, so it is the whole
unreviewed diff. Every new refusal reads `src/consensus/gates/touched_key_cap.js`: the height gate
`touched_key_cap_activation.TOUCHED_KEY_CAP_ACTIVATION` (gates_7.js; mainnet 981500, BTC:mainnet
981500, LTC:mainnet 3235500, DOGE:mainnet 6512500, BTC:testnet 166300, LTC:testnet 5162100,
DOGE:testnet 68166900, bare testnet UNARMED, regtest 0) and the constant
`MAX_TOUCHED_KEYS_PER_TX` = 1000. The gate is now mirrored as `ACTIVATION_MIRRORS.TOUCHED_KEY_CAP`,
so this gate binds it by value, and the constant is bound by value in
`test/unit/preflight/checks/activation_splits_mirrored.test.js`.

- **send.** `index.js` refuses a SEND whose wire legs (`readSendLegs`) number more than the cap as
  `invalid: SEND (too many legs)`, before any per-leg read. The count is a pure function of the
  wire, so `checks/touched_key_cap.js` counts legs exactly as `send/legs.js` `pushSendLegs` does
  and `checks/send.js` raises the refusal as an error at the target height, declaring
  `TOUCHED_KEY_CAP` when that height is unknown. `prefetch.js` and `settle.js` keep a SEND with
  malformed destinations on the bulk path above the gate; those legs still fail their format
  check, so no verdict moves there. CLIENT CHECK MOVES.
- **batch.** `validate.js` `sendLegCapError` counts the wire legs of every SEND sub-command
  together, second after the command cap, and refuses the BATCH as `invalid: BATCH (too many legs)`
  with no database read. `checks/batch.js` mirrors it in the same order: skipped when the command
  cap already reported, an error where the gate is active from genesis or at a known target height.
  A BATCH is Tier-1 denylisted, so it never has a quoted target height: it is refused only on
  regtest, where the gate is active from genesis, and on mainnet and testnet the cap is declared
  as `TOUCHED_KEY_CAP` instead of refused. CLIENT CHECK MOVES.
- **airdrop.** `recipients.js` `capAirdropRecipients` judges and expands every leg before any is
  recorded and refuses the action as `invalid: AIRDROP (too many recipients)` once the legs reach
  more recipients than the cap. The count is taken before the allow filter, summed over legs, and
  a leg that fails its own checks adds none. An ADDRESS LIST's size is readable from its
  `current_list`, but a TICK LIST reaches every current holder of each listed tick and a leg's
  server-side verdict decides whether it counts at all, so a client count could refuse an action
  the indexer accepts. `checks/airdrop.js` therefore names the cap in its
  `AIRDROP_TOTAL_VS_BALANCE` declaration rather than predicting it. The pre-pass reads the same
  leg verdicts in the same order, so every result under the cap is unchanged. DECLARED, NOT MIRRORED.
- **dividend.** `index.js` refuses a DIVIDEND whose holder set is wider than the cap as
  `invalid: DIVIDEND (too many recipients)` with no debit. The holder set resolves server-side, so
  `checks/dividend.js` names the cap in its `DIVIDEND_DEBIT_TOTAL` declaration. DECLARED, NOT MIRRORED.

`src/actions/sweep/` also gains the cap (`invalid: SWEEP (too many legs)` over settled items) but
is not a mapped row. Its item count reads balances and escrows, so it would be declared, not mirrored.

**Direction: TIGHTENS, behind a height gate armed for 1.0.2.** Four rows re-pin and the anchor stays.

### 2026-12-08 - action status log lines escape and cap their wire-derived fields

Sixteen pins move: the `send` pin moves from `124c096d` to `9be9232b`, the `destroy` pin moves from `29c606df` to `4181ffbb`, the `mint` pin moves from `8321748e` to `d2814219`, the `issue` pin moves from `335d896a` to `0cb0661e`, the `dispenser` pin moves from `db3d0205` to `6d6f8474`, the `dispense` pin moves from `47bbf733` to `117f45b4`, the `order` pin moves from `67e322d1` to `c80b3760`, the `swap` pin moves from `75c3bf6b` to `8ec89e36`, the `airdrop` pin moves from `dd4f9fca` to `caac54fc`, the `dividend` pin moves from `869e7653` to `8fb3916f`, the `batch` pin moves from `dcbfcc88` to `a38e0bde`, the `deposit` pin moves from `2d858584` to `0337e430`, the `withdraw` pin moves from `cb8b7bf3` to `cdc2c3cf`, the `price` pin moves from `0b7385b1` to `a741b3b3`, the `stake` pin moves from `e8c9c80d` to `9d5ddf7b`, the `bet` pin moves from `d0a21f8a` to `5c84e8b9`. Each is hashed from the committed indexer tree at `a728c11cd` by
`node bin/preflight_handler_dirs.js <indexer> <handler>` and read against the anchor `34b92689b`.
The whole mapped diff in those directories is log statements: wire-derived values (tick, status,
address, memo, id and similar fields) pass through `src/util/log_field.js` before they reach an
action status line, and five unmapped handler files gain only a final newline. No condition, return value,
error string, fee or settlement result changes, and `checks/` mirrors none of it. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** Sixteen rows re-pin and the anchor stays.

### 2026-12-08 - SEND resolves its touched SMT keys in bulk by canonical name

The `send` pin moves from `e7b4f107` to `124c096d`. It is hashed from the committed indexer
tree at `a41771631` by `node bin/preflight_handler_dirs.js <indexer> src/actions/send/` and read
against the anchor `34b92689b`. The whole mapped diff is in `settle.js` `writeLedgerRows`: the
state-commitment touched set is now filled from one bulk read of canonical address and tick names
(`db.smtTouchNames`) instead of the raw row address and token info. No validation gate and no
error string moves, and admission, fees and settlement results are unchanged. `checks/send.js`
mirrors none of it. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity; the touched key is the stored spelling on both axes.** One row
re-pins and the anchor stays.

### 2026-12-08 - resolve-only index reads are scoped and an unresolved ledger address halts the block

The `send` pin moves from `bd576303` to `e7b4f107`, the `issue` pin moves from `898eadd4` to
`335d896a`, and the `batch` pin moves from `1d550586` to `dcbfcc88`. Each is hashed from the
committed indexer tree at `f9acb1ce5` by `node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`
and read against the anchor `34b92689b`. Every other commit in that range that touches these three
directories (`a4755c1d8`, `561bd85a0`, `33be265e9`, `574e8d9c9` and `5f771285c`) is already reviewed
below, and indexer develop at `ae479a324` still hashes to the old pins, so `f9acb1ce5` is the whole
unreviewed diff. It is the same resolve-only lever in a new place:

- **issue.** `index.js` `resolveOnlyGetTokenInfo` runs its `getTokenInfo` inside `runResolveOnly`
  (`src/db/index_tables/resolve_only.js`) instead of saving, setting and restoring the shared
  `suppressIndexIdCreation` flag across the await. The read, the null tick for a never-interned
  name and the gate behind BATCH_ISSUANCE_LIMITS are unchanged. NO CLIENT CHECK MOVES.
- **batch.** `fees.js` `probeTokenInfo` and `mint_cap.js` `probeTickerId` make the same swap. The
  token and ticker reads, and the fee and MINT cap they feed, are unchanged. NO CLIENT CHECK MOVES.
- **send.** `prefetch.js` `loadAddressIds` asks `indexIdCreationSuppressed(db)`, which is the old
  instance flag OR the new scope. No SEND prefetch runs inside a resolve-only scope (the scope wraps
  only the token and ticker reads above), so in block processing and in the `/preflight` dry run the
  predicate answers what the flag answered. NO CLIENT CHECK MOVES.

Outside the mapped directories the same commit clears the instance flag as each block opens, and
`createLedgerChangeRecord` now throws `LEDGER_ADDRESS_UNRESOLVED` for a non-caret address that fits
utf8mb3 yet resolved to no id. `rethrowIfInfraFault` re-throws that code, so the block retries and
no verdict is recorded. A healthy node never reaches it: the dry run behind `/preflight` and
`/feequote` runs on the transaction-holding instance, where the flag is false and a new address is
assigned an id. If it ever fires there, the handler throw is answered by `preflightNoVerdict` or
`feeQuoteNoVerdict` (`valid: null`, `retryable: true`), never as `valid: false`, and
`classifyNonVerdict` in `tier1.js` reads that as unavailable. There is no verdict for a client
check to mirror.

**Direction: NEUTRAL for validity; a node whose index state went wrong now halts instead of
writing a credit with no address behind it.** Three rows re-pin and the anchor stays.

### 2026-12-06 - expired market items reject format-2 edits behind the expiry cap

The `dispenser` pin moves from `85e7214f` to `db3d0205`, the `order` pin moves from
`276ac28e` to `67e322d1`, and the `swap` pin moves from `964b08e4` to `75c3bf6b`. The hashes
come from the committed indexer tree at `da36f7cf6`, printed by
`node bin/check-preflight-drift.js`, and were read against anchor `34b92689b`. The mapped changes
are the three `validate.js` files. For format 2, after the expiry-cap height gate is active, each
handler reads the referenced item's effective stored expiration and rejects it when that value is
less than the including block's `BLOCK_TIME`, with the action-specific `dispenser expired`,
`order expired` or `swap expired` error.

Pre-flight cannot make the same comparison. `resolvers.js:79-92` fetches a dispenser action and
passes its record through, including `state.expiration`, but `index.js:280-292` derives only
`targetHeight` from Tier 1 and exposes no block time or chain-tip time. ORDER and SWAP have neither
half: `trading.js:217-223` declares cancel/edit reference resolution server-side, and the only
market-item resolver exported by `resolvers.js:116` is the dispenser resolver. A wall-clock guess
cannot certify the including block's timestamp and would create a false block at the boundary.
The focused code-shape test in `test/unit/preflight/checks/market_expiration_visibility.test.js`
pins these dependencies so gaining either required input forces this verdict to be reviewed.
NO CLIENT CHECK MOVES.

**Direction: WIDENS format-2 rejection after expiry once the height gate is active.** Three rows
re-pin and the anchor stays.

### 2026-12-04 - STAKE and DELEGATE key claims carry a key proof behind STAKE_KEY_PROOF

The `stake` pin moves from `791da27d` to `e8c9c80d`, hashed from the committed indexer tree that lands with it by `node bin/preflight_handler_dirs.js <indexer> src/actions/stake/`, and read against the anchor `34b92689b`. The mapped diff is in `stake/index.js`, `capability_stake.js` and `contract_stake.js`, which read a trailing `KEY_PROOF` on STAKE v1 and v3 and check it through `src/consensus/key_proof/` at or above `stake_key_proof_activation.STAKE_KEY_PROOF_ACTIVATION` (mainnet 0, BTC:testnet 165450, LTC:testnet 5155700, DOGE:testnet 68153400, bare testnet 165450, regtest 0). Above the gate a missing proof gives `invalid: KEY_PROOF (required)` and a wrong or malformed one gives `invalid: KEY_PROOF (bad signature)`, both after the shape checks and before the key-in-use reads. STAKE v3 checks the AMOUNT shape before it checks the proof. Below the gate the trailing field is ignored and every result is unchanged.

`checks/misc.js` (STAKE) does not check KEY_PROOF. The SDK builders sign it when given the claimed key seed, and the serializer and decoder refuse a proof that is not 128 lowercase hex, so a malformed proof never reaches the wire; a missing proof is left to the server at the gate height. NO CLIENT CHECK MOVES.

**Direction: WIDENS STAKE rejection at the gate height only.** One row re-pins and the anchor stays.

### 2026-12-04 - a BATCH fee quote dispatches EXECUTE only on the exact quote path

The `batch` pin moves from `ffabf674` to `1d550586`, hashed from the committed indexer tree that lands with it by `node bin/preflight_handler_dirs.js <indexer> src/actions/batch/`, and read against the anchor `34b92689b`. The whole mapped diff is in `batch/index.js`: the sub-command dispatch that lets EXECUTE through a BATCH fee quote now also requires the synthetic `BATCH_FEE_QUOTE_EXACT` marker, which only the API-key gated exact quote sets and no decoded transaction carries. A keyless fee quote can no longer run a BATCH EXECUTE in the VM. Block processing never sets either marker, so no on-chain verdict moves.

`checks/batch.js` reads neither marker and judges a BATCH by its legs, so nothing in it must follow. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity; the keyless BATCH fee quote narrows.** One row re-pins and the anchor stays.

### 2026-12-04 - DIVIDEND rejects holder-independent failures before its holder read behind REJECTED_HOLDER_SCAN

The `dividend` pin moves from `6f309158` to `869e7653`, hashed from the committed indexer tree that lands with it by `node bin/preflight_handler_dirs.js <indexer> src/actions/dividend/`, and read against the anchor `34b92689b`. The whole mapped diff is in `dividend/index.js`. At or above `rejected_holder_scan_activation.REJECTED_HOLDER_SCAN_ACTIVATION` (unarmed on mainnet and testnet, regtest 0), the handler runs `validateDividend` before it reads TICK holders, and refuses a DIVIDEND whose SOURCE holds no DIVIDEND_TICK with `invalid: insufficient funds (TICK)`, the same text settle.js already gives an uncovered DEBIT. Below the gate the order and results are unchanged.

One result narrows at the gate height: a zero DIVIDEND_TICK balance with no eligible holders, which settles today as a valid no-op with a zero DEBIT, is refused. `checks/dividend.js` leaves the debit (balance against per-unit times holder units) to Tier-1 and keeps its estimate a warning, so it holds no balance check that must follow. NO CLIENT CHECK MOVES.

**Direction: NARROWS DIVIDEND validity at the gate height only.** One row re-pins and the anchor stays.

### 2026-12-03 - the security-pattern hardening re-pins nine handlers with no client check moving

Nine pins move, each hashed from the committed indexer tree at `dd4ac6918` and read against the anchor `34b92689b`: the `send` pin moves from `6b817d5a` to `bd576303`, the `destroy` pin moves from `a52180e4` to `29c606df`, the `issue` pin moves from `3651b42a` to `898eadd4`, the `dispenser` pin moves from `65209162` to `85e7214f`, the `dispense` pin moves from `302ff0ba` to `47bbf733`, the `order` pin moves from `faa64e31` to `276ac28e`, the `swap` pin moves from `93af1143` to `964b08e4`, the `airdrop` pin moves from `c3b5f928` to `dd4f9fca`, the `bet` pin moves from `d1d5a599` to `d0a21f8a`. Most of the change is bound-and-isolate hardening (leg caps, list lookup budgets, `bcparses` before balance arithmetic) plus address-identity normalization behind ADDRESS_IDENTITY_POLICY_ACTIVATION. Every new refusal on a public network is either behind a gate whose mainnet and testnet entries are unarmed, or already rejected earlier by the SDK. NO CLIENT CHECK MOVES for any row.

- **send.** Read all src/actions/send/ changes from anchor 34b92689b through indexer dd4ac6918, including a4755c1d8, 561bd85a0 and 574e8d9c9. The bulk read and write path bounds statements without moving admission, fees or settlement results. The new address-identity normalization can change destination-list and gated-handoff outcomes only behind ADDRESS_IDENTITY_POLICY_ACTIVATION, whose mainnet and testnet entries are unarmed, so it stays on the arming list. The bcparses isolation prevents malformed unknown-token legs from reaching merge arithmetic, but a well-formed action cannot hit it and checks/send.js already rejects known-token malformed legs while universal TOKEN_NOT_FOUND rejects the unknown-token case. The explicit await and VERSION comment are neutral. Direction: resource bound plus publicly unarmed normalization, with no current public-network refusal gap. NO CLIENT CHECK MOVES.
- **destroy.** Read the src/actions/destroy/ mapped diff at indexer commit dd4ac6918 against anchor 34b92689b. Commit 574e8d9c9 adds bcparses to the consolidation-key predicate, isolating an unparsable raw amount before any bcadd. The newly settled unknown-token case is already rejected client-side by the universal TICK existence rule, and checks/send.js already rejects a known-token raw leg that fails isValidAmountMergeFormat; the remaining legacy-shape known-token unparsable case is not newly refused by destroy/validate.js in this diff. The client check would therefore not let through a newly introduced active refusal. NO CLIENT CHECK MOVES.
- **issue.** Read src/actions/issue/bridge_opt_in.js and tick_rules.js from anchor 34b92689b through indexer dd4ac6918. CHILD_TOKEN_INDEPENDENT_EDITS is armed from genesis on mainnet, which loosens the parent ownership and escrow coupling for dotted-child edits and creates no client refusal. Format 7 gains a rooted-copy length refusal only when an existing BRIDGE_CHAINS value is set and BRIDGE_TICK_HARDENING_ACTIVATION is active. That gate is now mirrored as live from genesis on mainnet, armed at the per-chain testnet heights and live from genesis on regtest, so checks/issue.js raises invalid: TICK (too long to bridge) at an exact target height. Direction: one mainnet loosening plus one armed tightening. CLIENT CHECK MOVES.
- **dispenser.** Read src/actions/dispenser/ from the 34b92689b merge-base through indexer dd4ac6918; the mapped change is in 574e8d9c9. context.js compares the raw TX_DATA VERSION token with the parsed format and adds invalid: VERSION (non-canonical) for alternate spellings such as an empty, quoted, or hexadecimal version. DISPENSER_CANONICAL_WIRE_ACTIVATION is now mirrored as live from genesis on mainnet, armed at the per-chain testnet heights and live from genesis on regtest. checks/dispenser.js preserves the original VERSION token and raises the refusal at an exact target height. Direction: widens rejection where the armed gate is active. CLIENT CHECK MOVES.
- **dispense.** Read src/actions/dispense/ from the 34b92689b merge-base through indexer dd4ac6918; the mapped change is in 574e8d9c9. pricing.js routes all six DISPENSE list reads through readAddressList, preserving exact-string membership below the gate and using stored address identity after an exact miss above it, with a shared cache bounding repeated address-id reads. ADDRESS_IDENTITY_POLICY_ACTIVATION is UNARMED on mainnet and testnet and active only on regtest from height 0, so the normalization is on the arming list rather than a current public-network client refusal. checks/dispenser.js already declares DISPENSER_RESTRICTIONS and exact settlement matching as server-side, so no client check moves. Direction: gated normalization, neutral on current public networks.
- **order.** Read src/actions/order/ from the 34b92689b merge-base through indexer dd4ac6918; the mapped change is in 574e8d9c9. reserveGiveAmount adds an ungated bcparses refusal for format-0 non-native, non-ownership GIVE_AMOUNT immediately before balance arithmetic. The SDK does not let the indexer's regression spelling 1.+5 through: universal numeric field validation already returns the non-overridable GIVE_AMOUNT must be numeric error before checks/trading.js runs, while canonical 1.5 remains accepted. The active indexer hardening therefore closes a server halt path without opening a client false accept, so no client check moves. Direction: widens safe server rejection, client-neutral.
- **swap.** Read src/actions/swap/validate.js from anchor 34b92689b through indexer dd4ac6918. reserveGiveAmount adds an ungated bcparses guard for format 0 balance-mode GIVE_AMOUNT before hasBalance and debitBalances, converting the malformed amount's former arithmetic halt into invalid: GIVE_AMOUNT (format). The SDK already rejects this wire earlier through its universal whole-field GIVE_AMOUNT numeric validation and its armed public-network amount-representability check; focused probes rejected 1.+5, 1.-5, 01 .5 and 00e5. on mainnet, and the parser trims whitespace exactly as the indexer does. checks/trading.js therefore does not move. Direction: ungated tightening and halt hardening already covered client-side. NO CLIENT CHECK MOVES.
- **airdrop.** Read the src/actions/airdrop/ mapped diff at indexer commit dd4ac6918 against anchor 34b92689b. Commit 574e8d9c9 adds a ten-leg action cap and a shared ten-member TICK LIST lookup budget, with the two new verdicts invalid: AIRDROP (too many legs) and invalid: LIST (too many ticks). AIRDROP_LEG_CAP_ACTIVATION is now mirrored as live from genesis on mainnet, armed at the per-chain testnet heights and live from genesis on regtest. checks/airdrop.js raises both refusals at an exact target height. CLIENT CHECK MOVES.
- **bet.** Read the src/actions/bet/ mapped diff at indexer commit dd4ac6918 against anchor 34b92689b. Commit 574e8d9c9 replaces exact-string SOURCE membership misses with addressListMatcher, which keeps exact matches unchanged and, only when ADDRESS_IDENTITY_POLICY_ACTIVATION is active, compares the stored address row identity for feed allow and block lists. The gate is 0 only on regtest and UNARMED on mainnet and testnet, and universal.js does not claim to predict server-side feed list membership. The tightening side of the normalization therefore stays on the arming list. NO CLIENT CHECK MOVES.

**Direction: WIDENS rejection where the newly armed gates are active, plus server halt hardening the client already covers.** Nine rows re-pin and the anchor stays.

### 2026-12-01 - the MR-61 mainnet arming moves CHILD_TOKEN_INDEPENDENT_EDITS and the mirrored rows

The `issue` pin moves from `259d0055` to `3651b42a`, hashed from the committed indexer tree at
`33be265e9` (the MR-61 lockstep hand worktree) by
`node bin/preflight_handler_dirs.js <indexer> src/actions/issue/` and read against the anchor
`34b92689b`. The whole mapped diff is one line in `issue/tick_rules.js`: the
`CHILD_TOKEN_INDEPENDENT_EDITS_ACTIVATION` height gate moves its mainnet entry from `UNARMED` to
`0`, so the loosening described in the 2026-10-20 entry below is active from genesis on mainnet.
Testnet and regtest entries do not move. `checks/issue.js` never judged parent ownership or parent
escrow for a dotted child, so it raises no refusal this removes. NO CLIENT CHECK MOVES for this row.

The same lockstep arms every mainnet entry of the mirrored activation rows at `0`, matching the
armed indexer: LIST_ADDRESS_REF, LIST_TICK_COIN, LIST_REFERENCE_VALIDITY, LIST_META,
DISPENSER_SETTLEMENT_PRICE, TICK_NAMESPACE, TOKEN_BRIDGE, AMOUNT_REPRESENTABILITY,
BATCH_AIRDROP_LEG_WEIGHT and SAME_TOKEN_OFFER_REFUSAL in `activation.js`, and the
ORDER_GET_ADDRESS_COIN time row (indexer `flag_times.js` `ORDER_GET_ADDRESS_COIN_MAINNET_TIME = 0`).
Only the bare `testnet` key keeps `UNARMED`. This supersedes every earlier entry that calls one of
these rows unarmed on mainnet, the 2026-11-27 LIST_TICK_COIN entry included.

**Direction: WIDENS rejection on mainnet** for the mirrored rows, which now refuse there from
genesis, and LOOSENS the dotted-child edit path on mainnet. One row re-pins and the anchor stays.

### 2026-12-01 - a multi-leg SEND reads and writes its legs in bulk

The `send` pin moves from `3e4d1e27` to `6b817d5a`, hashed from the committed indexer tree at
`ae7609e22` by `node bin/preflight_handler_dirs.js <indexer> src/actions/send/` and read against
the anchor `34b92689b`. The whole mapped diff is one commit, `a4755c1d8`, which touches `index.js`,
`prefetch.js` and `settle.js`:

- `prefetch.js` reads balances, policies and recipient addresses for all legs of one SEND in one
  bulk read per table, and `settle.js` stages the ledger rows and writes them in one bulk write per
  table.
- `index.js` installs the action-wide controller-policy snapshot around the leg loop and skips
  `runSendGuards` when the snapshot shows no controller, which yields the same error, fee and tick
  result the guard returns for a token without one.
- No admission predicate, error text, amount rule or fee rule moves; the indexer pins its ledger
  rows against the pre-change code in `test/unit/actions/send/multi_leg_query_count.test.js`.

**Client side:** `checks/send.js` judges the same predicates in the same order. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** One row re-pins and the anchor stays.

### 2026-11-30 - restore AIRDROP anchor bookkeeping

The AIRDROP review entry dated 2026-11-29 sits below the 2026-10-10 entry and records the
`airdrop` pin move from `188c409e` to `c3b5f928` at review commit `3abcef85b`. That commit
is not reachable from current indexer develop, where the equivalent AIRDROP change landed
through `f59dcc0d9`. The map is therefore re-anchored to reachable develop tip `34b92689b`:
the prior anchor `441c6c84e` is in its history, and the drift gate confirms that all sixteen
mapped handlers match their pins there.

### 2026-11-27 - a mandatory-native BATCH quote dispatches EXECUTE only after activation

The `batch` pin moves from `8047029e` to `ffabf674`, hashed from committed indexer
`441c6c84e` by `node bin/preflight_handler_dirs.js <indexer> src/actions/batch/` and read from
the previous anchor `33fbabce2` through that HEAD. Of the seven normalized parts only `index.js`
moves from the preceding pin:

    b19e6a088facfac26bd67855a59bfddbb1d28f6bbbfff0149724979c00b6d039  fees.js
    38f95b3df5b91fbb3b6f2dc563e8cfcda70a5170efd6ce02966ae1c7a059336b  index.js
    693aa2d033af778c86089f2113e802c666c5fbe2642d765ea90766ea39cd6b75  limits.js
    321cf64a145bfb338c519663c6a2d97c7e4786e83c4070271c8ea5dca22aff4c  mint_cap.js
    96b78122449efed596ed53535d9aedc481350077728a7a958c3cbd2858fea76b  probe.js
    d236111c50707f972a4909c5c0ce244b4fa0a10810a48ae28ea9f755b1ceda26  sub_command.js
    582b7844ae32d30d5c600120dab7985c8f06a90688e01d0131ee86aa108c7ecc  validate.js

The full `33fbabce2..441c6c84e` range also contains the COINPAY dry-run status isolation,
initial mandatory-native fee collection and filling-offer fee lookup already reviewed in the
2026-11-19 and two 2026-11-22 entries below. Their client conclusions remain unchanged.

- **BATCH, `batch/index.js`:** the mandatory-native fee quote exception that dispatches an
  `EXECUTE` sub-command now also requires `EXECUTE_NATIVE_METERED_GAS_ACTIVATION` to be active at
  the synthetic transaction's block index. Before activation the inert guard refuses that
  sub-command as it did before the fee quote exception existed. At and after activation the quote
  still executes it and records its settled metered fee.
- **BATCH, `batch/probe.js`:** no bytes move from the preceding pin. Its collectors still create
  `PROBE_BATCH_FEES` only for the synthetic `BATCH_FEE_QUOTE` run and return without fee work on
  every other probe path.

**Client side:** decoded transactions and the SDK pre-flight surface never set
`BATCH_FEE_QUOTE`, so this activation condition cannot change their command dispatch, status or
sub-command verdicts. BATCH remains in `TIER1_DENYLIST`, and `checks/batch.js` neither refuses nor
allows a new transaction shape. The only observable change is the synthetic public quote below
activation. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** One row re-pins and the anchor moves.

### 2026-11-27 - the ISSUE coin-qualified tick check runs on every ISSUE format

No handler pin moves. The SDK now applies `LIST_TICK_COIN` to ISSUE formats 0 through 7,
matching `validateTickCoinPrefix`, whose call path and probe predicate have no FORMAT condition.
The gate is active from genesis on regtest and at its pinned per-chain height on testnet, but it
remains unarmed on mainnet. This supersedes the 2026-10-01 entry's statement that testnet is
unarmed.

The indexer predicate lives under `src/utility/list_tick/`, outside every mapped `src/actions/`
hash row, so the drift gate cannot detect a change to it. The format coverage is bound by
`test/unit/preflight/issue/issue_tick_coin_prefix.test.js`, while
`test/unit/preflight/issue/tick_coin_prefix_verdict.test.js` binds candidate tick behavior.

**Direction: WIDENS rejection, behind the LIST_TICK_COIN activation.**

### 2026-11-22 - a filling BATCH offer reads its fee from the originating action

The `batch` pin moves from `ed92d5a2` to `8047029e`, hashed from committed indexer `b89e4dc55`
by `node bin/preflight_handler_dirs.js <indexer> src/actions/batch/` and read from the map anchor
`33fbabce2` through that HEAD. The gate printed these seven normalized parts:

    b19e6a088facfac26bd67855a59bfddbb1d28f6bbbfff0149724979c00b6d039  fees.js
    f5c765aa7b605772050d90c6c4d61650df40e9b04e5aec39f617a7b951067e00  index.js
    693aa2d033af778c86089f2113e802c666c5fbe2642d765ea90766ea39cd6b75  limits.js
    321cf64a145bfb338c519663c6a2d97c7e4786e83c4070271c8ea5dca22aff4c  mint_cap.js
    96b78122449efed596ed53535d9aedc481350077728a7a958c3cbd2858fea76b  probe.js
    d236111c50707f972a4909c5c0ce244b4fa0a10810a48ae28ea9f755b1ceda26  sub_command.js
    582b7844ae32d30d5c600120dab7985c8f06a90688e01d0131ee86aa108c7ecc  validate.js

Only `index.js` and `probe.js` move from the preceding pin. `dispatchSubCommands` now passes the
sub-command's primary verdict snapshot into `recordSubFee`, which uses its original action index
after a filling ORDER or SWAP replaces `ACTION_INDEX` with the match index. This changes which
already-staged fee a mandatory-native BATCH quote reports. It does not change command dispatch,
status, validation, persisted rows, or any check in `checks/batch.js`.

On a decoded transaction `collect` is false. On the SDK's BATCH pre-flight path
`BATCH_FEE_QUOTE` is false, so `PROBE_BATCH_FEES` is absent and `recordSubFee` returns before the
new lookup. The only observable change is the public quote amount for a filling offer, not a
client-visible validity rule. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** One row re-pins and the anchor stays.

### 2026-11-22 - a mandatory-native BATCH fee quote dispatches EXECUTE and records each sub-command's fee

The `batch` pin moves from `1c42ba29` to `ed92d5a2`, hashed from the committed indexer branch at
`fea02d561` by `node bin/preflight_handler_dirs.js <indexer> src/actions/batch/` and read against
the indexer develop tip `9f6d7aafb` it sits on. Of the seven parts `index.js` and `probe.js` move;
`fees.js`, `limits.js`, `mint_cap.js`, `sub_command.js` and `validate.js` hash as before.

- **BATCH, `batch/index.js`:** the structural VM refusal on the inert-guard path now lets an
  `EXECUTE` sub-command through only when `data['BATCH_FEE_QUOTE']` is true, a flag set by nothing
  but `computeFeeQuote`'s synthetic transaction for a mandatory-native (LTC, DOGE) BATCH quote. Every
  other forbidden sub-action, and `EXECUTE` on every other run, is refused as before. When the probe
  collectors are seeded (`collect`, from `DRY_RUN`), each sub-command's staged fee is recorded after
  it runs.
- **BATCH, `batch/probe.js`:** `seedProbeCollectors` seeds `PROBE_BATCH_FEES` only under
  `BATCH_FEE_QUOTE`, and the new `recordSubFee` returns at once when it is absent, so a
  feequote, preflight or feequotedryrun run without the flag writes nothing new.

**Client side:** on a decoded transaction neither `DRY_RUN` nor `BATCH_FEE_QUOTE` is set, so no
verdict, error text or fee written to a block moves. The pre-flight surface never sets
`BATCH_FEE_QUOTE`, so `applyTier1` reads the same `status` and `subCommands`, and BATCH stays in
`TIER1_DENYLIST` (see the note beside it in `src/preflight/constants.js`). NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** One row re-pins and the anchor stays.

### 2026-11-19 - the client mirrors the 250-character amount width on stored amounts and lone SEND and DESTROY legs

No pin moves: this is a client follow-up to the 2026-10-23 entry, whose refusal sits in
`utility/validation/amount_validation.js`, outside every mapped row's hash. The SDK's two-argument
`Utility.isValidAmountFormat` now refuses a string or number wider than 250 code points ahead of
its shape rule, as the indexer's does, so `amountFormatOk` and `checkAmountField` raise
AMOUNT_FORMAT_INVALID for an overlong MINT, AIRDROP, DIVIDEND, ORDER, SWAP, dispenser or ISSUE
supply amount on every network. The shape rule alone stays reachable as the non-enumerable
`number_format.js` `isValidAmountMergeFormat`, which is not installed on `Utility.prototype`, and
pre-flight reaches it through `numeric.isValidAmountMergeFormatWhere` and `amountMergeFormatOk`.

- **SEND and DESTROY, `checks/send.js`:** `checkLegAmountFormat` judges each raw leg with the merge
  rule, as `send/legs.js` and `destroy/legs.js` do, and then counts the legs that merge on each key
  (`DESTINATION|TICK` for SEND, `TICK|MEMO` for DESTROY, raw wire spellings). A key holding two or
  more legs is summed by `bcadd` into a number object, which the indexer's width refusal does not
  read, so it stays clear. A leg alone on its key reaches `send/validate.js` or `destroy/validate.js`
  as its raw text, and a width over 250 now raises a non-overridable AMOUNT_FORMAT_INVALID error
  naming `invalid: AMOUNT (format)`. This replaces the 2026-10-23 entry's "lone leg stays a
  server-side refusal": the mirror needs the merge keys only, never the `bcadd` text.
- STAKE, DEPOSIT and WITHDRAW keep their own width check in `checks/misc.js` and raise it once.

**Direction: WIDENS client refusal to match consensus; no activation row and no consensus change.**

### 2026-11-19 - an authenticated BATCH dry-run reports a skipped COINPAY sub-command as unjudged

The `batch` pin moves from `cb526c2f` to `1c42ba29`, hashed from the committed indexer review-round
branch at `a11e0d7be` by `node bin/preflight_handler_dirs.js <indexer> src/actions/batch/` and read
against the anchor `33fbabce2`. Of the seven parts only `index.js` moves; `fees.js`, `limits.js`,
`mint_cap.js`, `probe.js`, `sub_command.js` and `validate.js` hash as before. The other commits in the
range touch no mapped row.

- **BATCH, `batch/index.js`:** the per-sub-command STATUS delete in the dispatch loop fired only when
  `FEE_PROBE` is true. It now also fires when the probe collectors are seeded (`collect`, which
  `seedProbeCollectors` sets from `DRY_RUN`) and the sub-command is COINPAY, because COINPAY's
  intentional skip paths write no status and the sub-verdict row inherited the previous
  sub-command's verdict. Both public surfaces (feequote and preflight) pass `feeProbe: true`, so on
  them the delete already fired for every sub-command and nothing moves. On a decoded transaction
  `DRY_RUN` is never set, so `collect` is false and the inherited-status behaviour is unchanged. Only
  the regtest-only `feequotedryrun` differs: its `subCommands` row for a skipped COINPAY now carries
  status null instead of its predecessor's verdict, and the BATCH's own STATUS is still restored
  after the loop.

**Client side:** no admission predicate, error text, amount rule or fee rule moves. `applyTier1`
reads the `status` and `subCommands` of the feequote and preflight surfaces, whose answers are
unchanged; `feequotedryrun` is not a surface the pre-flight calls (see `index/tier1_findings.js`).
NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** One row re-pins and the anchor stays.

### 2026-11-18 - guard gas is billed through one helper and BATCH probe collectors key on DRY_RUN

The `send` pin moves from `d5063639` to `3e4d1e27`, the `destroy` pin moves from `16967859` to
`a52180e4`, the `mint` pin moves from `998c2d88` to `8321748e`, the `dispenser` pin moves from
`d424db43` to `65209162`, the `order` pin moves from `4e130541` to `faa64e31`, the `swap` pin moves
from `2ee469e1` to `93af1143`, the `airdrop` pin moves from `a7083540` to `188c409e`, the `dividend`
pin moves from `7d66516b` to `6f309158`, the `batch` pin moves from `ca3e05eb` to `cb526c2f`, the
`deposit.js` pin moves from `3e1dd191` to `2d858584`, the `withdraw.js` pin moves from `99cae8fa` to
`cb8b7bf3` and the `stake` pin moves from `b38ea784` to `791da27d`, hashed from the committed indexer
tree at the anchor above by `node bin/preflight_handler_dirs.js <indexer> src/actions/<name>` and read
against the previous anchor `6257fff51`. The whole mapped diff is one review-round landing
(`33fbabce2`); the CI pin commit in the range touches no mapped row. Outside the map, the same commit
adds `resetGuardGasTotals`, `billGuardGas` and `guardGasTotal` to `src/utility/controller_guard.js`
and a `guardGasFee` disclosure to the dry-run result.

- **Guard gas, every settle path:** `send/settle.js`, `destroy/settle.js`, `mint/settle.js`,
  `dispenser/settle.js`, `order/settle.js`, `swap/settle.js`, `airdrop/settle.js`,
  `dividend/settle.js`, `deposit.js`, `withdraw.js` and `stake/contract_stake.js` replace
  `debits.push([gasTick, guardFee, source])` with `this.util.billGuardGas(debits, gasTick, guardFee,
  source, data)` (`handler.util` in ORDER and SWAP). The arguments are the ones the push used, and the
  helper pushes that same row first; only when `data['DRY_RUN']` is true does it also add the fee to a
  per-source total the dry-run result reads as `guardGasFee`. `DRY_RUN` is set only from the synthetic
  dry-run transaction, so every decoded transaction's debits, balances and verdicts are unchanged.
- **SEND, `send/leg_verdicts.js`:** `recordProbeLegVerdict` records a leg when `DRY_RUN` is true
  instead of `FEE_PROBE`. DESTROY and AIRDROP share the recorder, so their leg lists follow the
  same flag. Both public surfaces (feequote and preflight) set both flags, so their leg lists are
  unchanged; the regtest-only `feequotedryrun` now carries them too.
- **BATCH, `batch/index.js`, `batch/probe.js`:** the three probe-only gates of the dispatch loop now
  read three flags. The VM-forbidden sub-action skip reads `GUARD_INERT`, the per-sub-command STATUS
  delete keeps `FEE_PROBE`, and the sub-verdict collectors and the `_primaryVerdict` snapshot read
  `DRY_RUN` (the refusal row is recorded only when collecting). Both public surfaces pass `guardInert:
  true` and `feeProbe: true` unconditionally, so on them all three gates fire exactly as before. On a
  decoded transaction all three flags are false, as before. Only `feequotedryrun`, which sets neither
  `guardInert` nor `feeProbe`, behaves differently: it now reports `subCommands` and `legs`, and the
  BATCH's own verdict there is no longer taken over by a sub-command's match snapshot.

**Client side:** no admission predicate, error text, amount rule or fee rule moves in any mapped
handler. `applyTier1` reads the network `status` of the feequote and preflight surfaces, whose
verdicts are unchanged; `feequotedryrun` is not a surface the pre-flight calls (see
`index/tier1_findings.js`), and no `checks/` module reads `guardGasFee`. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity.** Twelve rows re-pin, the anchor moves to the committed indexer
tree, and the other four rows are unchanged.

### 2026-11-18 - AIRDROP refuses a leg amount the ledger cannot parse, and DESTROY and AIRDROP keep per-leg probe verdicts

The `send` pin moves from `341e2755` to `d5063639`, the `destroy` pin moves from `f6423fc8` to
`16967859`, the `dispenser` pin moves from `8130c1a2` to `d424db43` and the `airdrop` pin moves from
`9b3ade3b` to `a7083540`, hashed from the committed indexer tree at the anchor above by `node bin/preflight_handler_dirs.js <indexer>
src/actions/<name>/` and read against the previous anchor `a6b8655f2`. The whole mapped diff is one
review-round landing (`778f7049a`); the origin develop merge in the range touches no mapped row.

- **AIRDROP, `airdrop/index.js`:** `processAirdropLeg` refuses a leg whose AMOUNT `bcparses` rejects
  as `invalid: AMOUNT (format)`, after every earlier verdict and before the DEBIT `bcmul`. Where
  AMOUNT_REPRESENTABILITY is unarmed (mainnet) the legacy format rule passes text such as `1.+5`,
  `1.-5` or `01 .5`, which used to halt the block on the DEBIT math. Ungated.
- **AIRDROP `airdrop/settle.js`, DESTROY `destroy/settle.js`:** each leg's status is appended to
  `PROBE_LEG_VERDICTS` through `recordProbeLegVerdict` when `FEE_PROBE` is true, as SEND has since
  2026-11-01. The key never exists on a decoded transaction, so no on-chain verdict, row or balance moves.
- **SEND, `send/settle.js`, `send/leg_verdicts.js`:** `recordProbeLegVerdict` moves from `settle.js`
  into `leg_verdicts.js` and is shared by the three actions. A leg with no DESTINATION now omits the
  key instead of carrying `undefined`; every SEND leg has one, so SEND rows are unchanged.
- **DISPENSER, `dispenser/index.js`:** below DISPENSER_FRESHNESS_ACTIVATION, a node whose utxo-tracker
  client is present but unconfigured now runs the legacy freshness read, whose call throws the tagged
  unavailable error and halts the block, where it used to skip the read and judge the create not fresh.
  A node-local fault path: tracker-backed nodes reach the same verdict as before.

**Client follow-up.** AIRDROP moves. Pre-flight already refused a first-leg `1.+5` through the
validator (`AMOUNT must be numeric`), but on mainnet a later leg of a format-1 or format-2 AIRDROP,
alone or as a BATCH sub-command, passed both the validator and `checkAirdropAmountFormat`'s legacy
rule. `checks/airdrop.js` now runs `checkAmountParses` (`checks/amount_format.js`, over
`numeric.bignumberParses`, the indexer's `bcparses` on the same mathjs 15.2.0) on each leg whose token
resolves, an AMOUNT_FORMAT_INVALID error that never duplicates a validator refusal of the field. It
carries `haltClass`, as the 2026-11-02 entries set it, because an indexer without this commit halts on
the leg, so a network answer of valid never demotes it. Every
string of up to five characters over `0 1 5 . + - e x b o` and space that the indexer's legacy rule
passes and mathjs refuses (588 cases over 0 and 8 decimals) is now refused on mainnet and regtest as a single leg,
a later leg and a BATCH sub-command. DESTROY and SEND need nothing: no admission predicate moves, and
`applyTier1` reads the network's `status` alone, which for a multi-leg DESTROY or AIRDROP now names
the first refused leg (standalone through `dry_run_support.js`, in a BATCH through `batch/probe.js`)
where it named the last leg's, as SEND's has since 2026-11-01. DISPENSER needs nothing: freshness stays
server-side under DISPENSER_ORIGIN_STANDING. Tests:
`test/unit/preflight/checks/airdrop_leg_amount_parse.test.js`.

**Direction: TIGHTENS AIRDROP, ungated.** The refused amounts halted the chain before. One client
check is added; DESTROY, SEND and DISPENSER are NEUTRAL for validity. The anchor moves to the committed
indexer tree, and the other twelve rows are unchanged.

### 2026-11-16 - a cross-chain ORDER's GET_ADDRESS is judged against GET_COIN behind ORDER_GET_ADDRESS_COIN

The `order` pin moves from `86b0a7c3` to `4e130541`, hashed from the committed indexer tree at the
anchor above by `node bin/preflight_handler_dirs.js <indexer> src/actions/order/` and read against the
previous anchor `93cde565f`. Two parts change; `controller_guard.js`, `fees.js`, `index.js` and
`settle.js` are untouched in the range.

- **ORDER, `order/context.js`:** `detectSides` resolves `getAddressOnGetCoin`, true when the ORDER is
  cross-chain (format 0, GET_COIN set and not this chain's COIN) and `ORDER_GET_ADDRESS_COIN` is
  enabled at the ORDER's block. A same-chain ORDER skips the lookup.
- **ORDER, `order/validate.js`:** `validateFormats` passes GET_COIN to `isCryptoAddress` when that flag
  is set, so a cross-chain GET_ADDRESS must be a valid GET_COIN address on this network; below the flag
  it is still checked against the local chain's format. The contract-address branch, the
  missing-GET_ADDRESS rule and every error string are unchanged.

**Activation.** `ORDER_GET_ADDRESS_COIN` is a `protocol_changes` time row (`changes_5.js`), unarmed on
mainnet, armed on testnet at 1794873600 (2026-11-17T00:00Z) and active from genesis on regtest. It is
not an `addGate` row, so it cannot join `ACTIVATION_MIRRORS`, whose drift-gate reader finds addGate
calls only. It joins `DISCLOSURE_MIRRORS` in `activation.js` and is bound by value against `changes_5.js`
and `flag_times.js` in `test/unit/preflight/checks/activation_splits_mirrored.test.js`.

**Client follow-up.** The validator's GET_ADDRESS rule (`protocol/validator/field_rules_basic.js`
`validateAddressFields`, through `isValidListAddress`) accepts an address of any supported coin on the
SDK's network tier, so it already admits every payout address the indexer now accepts, and nothing is
loosened. `checks/trading.js` gains `checkOrderGetAddressCoin`: for a v0 cross-chain ORDER with a full
GET_ADDRESS (not `^<id>`, not a contract address) where the gate is active by the wall clock, a
GET_ADDRESS that is not a valid GET_COIN address on this network is an error, `invalid: GET_ADDRESS
(format)`. Where the gate is unarmed it adds nothing, and with no known chain coin or network it
discloses the check as unverified. The pre-activation local-chain refusal (a foreign payout address
below the flag, today's mainnet rule) stays the indexer's to report, as it was before this change.
Tests: `test/unit/preflight/checks/trading_order_get_address_coin.test.js`.

**Handler changes in the same range outside every mapped row.**
- **EXECUTE and DEPLOY state writes, `STATE_VALUE_ASTRAL_ESCAPE`** (`execute/run_vm.js`,
  `execute/guard_effects.js`, new `execute/state_value_text.js`, `deploy/constructor_effects.js`): each
  stored state value's JSON text writes a character above U+FFFF as its escape pair. Storage-only: no
  verdict, status or fee moves, and JSON.parse returns the same value. The SDK light client hashes the
  server's raw stored `state_value` into the contract leaf (`protocol/light_client/proof_checks.js`
  `verifyContractStateProof`) and never re-serializes it, so it verifies either spelling. No client
  check reads the gate, so no mirror row is added.
- **DEPLOY lint, `LINT_REGEX_GROUP_DEPTH`** (`deploy/lint.js`): `resolveLintFlags` passes
  `enforceLintRegexGroupDepth`, so a deploy holding a regex literal nested past 64 groups is refused from
  the gate (a time row: unarmed on mainnet, testnet 1794873600, regtest 0). Pre-flight DEPLOY runs no
  lint (`checks/misc.js` declares VM syntax server-side). The SDK's lint-core copy carries the same bound
  (`contract/lint-core/regex_group_depth.js`), and its callers (`validateContract` and
  `contract/utils.js` `validate`) pass no options, so the bound applies on every network whatever the
  gate, as the nesting and syntax depth bounds already do. It is not advisory on the deploy path: the
  builder's `preflightContractLint` runs `validateContract` in `block` mode by default and throws
  `CONTRACT_LINT_FAILED`, so such a deploy is refused client-side on mainnet and on testnet below the
  gate, where the indexer still accepts it; `{ lint: 'warn' }` or `'off'` lets it through. No mirror row
  is added, since no client predicate reads the gate.
- `file.js`, the `file_multipart*` parts and `slash/bounty.js` also change in the range. None is a
  mapped row and none was reviewed here.

**Direction: TIGHTENS for a cross-chain ORDER whose GET_ADDRESS is not GET_COIN's, where the gate is
active.** One client check is added. The anchor moves to the committed indexer tree, and the other
fifteen rows are unchanged.

### 2026-11-15 - a BATCH probe says why it cannot judge a payment-triggered DISPENSE

The `batch` pin moves from `c6ca292c` to `ca3e05eb` once the round's commits are on origin develop (held at
`c6ca292c` until then, since a pin ahead of origin fails every SDK push), hashed from the committed review-round tree by
`node bin/preflight_handler_dirs.js <indexer> src/actions/batch/` and read against the anchor above
(`8960c6ed1`, which hashes `batch` to `c6ca292c`). The round's two commits change three parts of the
directory and no other mapped row.

- **BATCH, `batch/probe.js`:** `recordSubVerdict` now sets the `refused` note on a DISPENSE
  sub-command whose probe status is null and which carries no `COIN_DESTINATION`, because the
  synthetic pre-flight transaction pays no dispenser address. The row's `status` stays null, as it
  already was for that case, and the note is the only new field value.
- **BATCH, `batch/limits.js`, `batch/sub_command.js`:** comment-only, shortened. Every weight,
  cap and activation constant and every code path is unchanged.

**Client follow-up.** No admission predicate, status string, fee or weight rule, or validation order
moves, so every on-chain verdict and row is unchanged and `checks/batch.js` stands. The network's
BATCH answer for that sub-command was already unjudged and stays unjudged; only its stated reason
changes. `classifySubCommands` in `index/tier1_findings.js` already files a `status: null` row as
`DRYRUN_SUBCOMMAND_UNJUDGED` and prints the row's `refused` text in the disclosure, so the note
reaches the caller with no code change, and only the comment naming the live causes of an unjudged
row is extended. Tests:
`test/unit/preflight/tier1/batch_tier1.test/10_a_payment_triggered_dispense_is_unjudged_with_its_reason.test.js`,
the note carried into the disclosure, an unjudged row never overriding a client error, and an older
answer with no note.

**Direction: NEUTRAL for validity.** NO CLIENT CHECK MOVES. The anchor moves to the origin develop
head and the other fifteen rows are unchanged.

### 2026-11-14 - a BATCH probe answers a multi-leg SEND sub-command with its first refused leg

The `send` pin moves from `1591aa81` to `341e2755` and the `batch` pin moves from `9a5147d0` to
`c6ca292c`, hashed from the committed indexer tree at the anchor above by
`node bin/preflight_handler_dirs.js <indexer> src/actions/send/` and `src/actions/batch/`. That
tree is origin develop `a26636f04` plus one review-round landing (`f9d86586d`); origin develop
carried no change to either directory since `265c85c86`, so the whole mapped diff is that
landing. Per-part digests at the two commits differ only in `send/leg_verdicts.js` (new) and
`batch/probe.js`: `send/settle.js`, `batch/fees.js`, `batch/limits.js` and `batch/sub_command.js`
change comments alone and hash identically at both.

- **SEND, `send/leg_verdicts.js` (new):** `foldLegVerdicts(legs, isGuardInert)` copies the `PROBE_LEG_VERDICTS` rows `send/settle.js` records on a `FEE_PROBE` run and answers with the first leg whose status is neither `valid` nor guard-inert, else the first leg that is not `valid`, else `valid`, plus the copied `legs`; an absent or empty list is null. The indexer's standalone dry-run reader (`actions_class/dry_run_support.js`, outside this map) now calls it too, so a standalone multi-leg SEND prefers a real refusal over a guard-inert one where it used to take the first non-valid leg.
- **BATCH, `batch/probe.js`:** `recordSubVerdict` folds the legs before the per-sub-command key clear drops them, so a SEND sub-command's row in `PROBE_SUB_VERDICTS` carries the first refused leg's status where it carried the last leg's (`send/settle.js` writes `data['STATUS']` per leg), and gains a `legs` list. A folded guard-inert status still becomes `status: null` with a `refused` note. A sub-command that set off a match keeps its match snapshot and is not folded.
- **SEND `send/settle.js`, BATCH `batch/fees.js`, `batch/limits.js`, `batch/sub_command.js`:** comment-only, re-pointing references at the files `actions/index.js` was split into.

**Client follow-up.** No admission predicate, status string, fee or weight rule, or validation
order moves, and `FEE_PROBE` never exists on a decoded transaction, so every on-chain verdict and
row is unchanged and `checks/send.js` and `checks/batch.js` stand. What moves is the network's
BATCH answer: a multi-leg SEND sub-command whose earlier leg is refused and whose last leg settles
used to read `valid`, which `applyTier1` takes as the network accepting that command and so
downgraded a Tier-2 error on it to info; it now reads as the refusal, and the Tier-2 error stays.
`normalizeSubCommands` reads `status` and `refused` alone and drops `legs`, which nothing in the
report needs. Tests: `test/unit/preflight/tier1/batch_tier1.test/09_a_multi_leg_send_answers_with_its_first_refused_leg.test.js`,
a folded refusal with `legs` and a folded guard-inert row through `runTier1` and `applyTier1`.

**Direction: NEUTRAL for validity.** NO CLIENT CHECK MOVES. A client reading the indexer
pre-flight answer for a BATCH holding a multi-leg SEND now sees a refusal it was previously told
was valid. The anchor moves to the committed indexer tree, and the other fourteen rows are
unchanged.

### 2026-11-02 - ISSUE refuses a hexadecimal, binary or octal mint window

The `issue` pin moves from `48e96f75` to `259d0055`, hashed from the committed indexer tree at
the anchor above by `node bin/preflight_handler_dirs.js <indexer> src/actions/issue/`. That tree is
`0d08f2d77` plus two commits that touch no mapped row and "Refuse a hexadecimal, binary or octal
mint window on a valid ISSUE" (`265c85c86`). No gate: `db/tokens/token_writer.js` binds
MINT_START_BLOCK and MINT_STOP_BLOCK as carried whenever `isNumeric` accepts them, into BIGINT
UNSIGNED columns, so a valid ISSUE carrying `0x7fffffff`, `0b1111111111`, `0o7777` or `0x0` halted its
block wherever `isValidAmountFormat` let the spelling through, and no indexed history holds one.

- **ISSUE, `issue/edit_rules.js` and `issue/index.js`:** `validateStoredMintWindow` runs after `validateStoredCallbackBlock`, as the last rule, and refuses `invalid: MINT_START_BLOCK (format)` or `invalid: MINT_STOP_BLOCK (format)` when no earlier rule failed and the field keeps its prefixed spelling (`util.keepsPrefixedSpelling` against the u64 bound in `INTEGER_FIELDS`). There is no above-zero condition, unlike CALLBACK_BLOCK, because the tokens row binds any numeric value. Only formats 0 and 2 carry the fields on the wire; `ctx.data` holds the stored decimal value otherwise. Where the amount-representability rule is armed (regtest from genesis, BTC, LTC and DOGE testnet from time `1791061097`) `issue/token_state.js` already refused these spellings with the same text, so the new rule decides only on mainnet and on testnet below that time.

**Client follow-up.** `universal/prefixed_integers.js` adds MINT_START_BLOCK and MINT_STOP_BLOCK to
ISSUE formats 0 and 2 at the u64 bound, with no above-zero condition. Where the representability
rule is armed, `checks/issue/supply_rules.js` `checkMaxSupplyFormat` already refused these spellings
as AMOUNT_FORMAT_INVALID; on mainnet nothing did. The verdict is the same on every plane, so the
check reads the wire alone and fires on both, beside the amount-format finding where that one
also fires; it also covers a BATCH sub-command and an ISSUE whose token lookup failed, where the
amount-format rule is declared unverified. Decimal spellings and a literal past the u64 bound stay
clear. Tests: `test/unit/preflight/checks/prefixed_integer_fields.test.js`, both fields on both formats
in every radix and case, a literal reading zero, the past-range literal, a mainnet ISSUE and BATCH
sub-command, and the armed regtest verdict beside the amount-format finding.

**Direction: TIGHTENING, ungated.** The refused values halted the chain before. The anchor moves
to the committed indexer tree, and the other fifteen rows are unchanged.

### 2026-11-02 - ISSUE, DISPENSER, ORDER, SWAP and BET refuse hexadecimal, binary and octal integer fields

The `issue` pin moves from `37ac3260` to `48e96f75`, the `dispenser` pin moves from `3c0163d6`
to `8130c1a2`, the `order` pin moves from `294bc04f` to `86b0a7c3`, the `swap` pin moves from
`1f77aa82` to `2ee469e1` and the `bet` pin moves from `1afee772` to `d1d5a599`, each hashed from
a `git archive` export of the committed indexer lane tree at the anchor above by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`. That tree is origin develop
`f87970cee` plus "Keep hexadecimal, binary and octal integer fields out of integer columns"
(`d558034d2`) and "Store NULL for a refused literal naming a contract or a list" (`0d08f2d77`);
the second touches only `db/`, so both commits hash every row alike. Between `8185158fa` and
`f87970cee` no mapped row moves. No gate: `isNumeric` and `isInteger` accept `0x10`, `0b101` and
`0o17`, normalization keeps them, and the row writers bound the wire text into an integer column,
which a strict session refuses (errno 1265), so every such action halted its block whatever its
verdict and no indexed history holds one. The mapped diff is seven files, each calling the new
`util.keepsPrefixedSpelling(value, config['INTEGER_FIELDS'][field])` in `utility/value_checks.js`:
true for an unsigned radix literal (any letter case, trimmed) that `exceedsUnsignedColumn` does
not place past the column, false for every decimal spelling (`1e12`, `+100`, `00100`) and for a
literal past the range, which normalization stores as NULL.

- **DISPENSER, `dispenser/validate_format.js`; ORDER, `order/validate.js`; SWAP, `swap/validate.js`:** after the integer and range rules, a prefixed EXPIRATION is `invalid: EXPIRATION (format)`. No format test, so it binds the create (format 0) and the edit (format 2), the formats that carry the field.
- **BET format 0, `bet/create_feed.js`:** a prefixed DEADLINE, after its integer rule and before the past rule, and a prefixed REFUND_WINDOW, after its integer rule and before the range rule, are `invalid: <FIELD> (format)`.
- **BET formats 2 and 3, `bet/validate.js`:** after the OUTCOME range rule in `validatePlaceBet` and `validateResolve`, a prefixed OUTCOME (bound INT UNSIGNED, `4294967295`) is `invalid: OUTCOME (format)`.
- **ISSUE, `issue/edit_rules.js` and `issue/index.js`:** `validateStoredCallbackBlock` runs after the fee verdict, as the last rule, and refuses `invalid: CALLBACK_BLOCK (format)` when no earlier rule failed, CALLBACK_BLOCK reads above zero (the case `db/tokens/token_writer.js` binds as carried) and it keeps its prefixed spelling. `ctx.data` carries the stored token value for a field the wire omits, so only a wire CALLBACK_BLOCK (formats 0 and 4) can be prefixed.

The same commits refuse a prefixed LINK COIN1_ACTION_INDEX or COIN2_ACTION_INDEX and XCALL
TARGET_CONTRACT_INDEX (`link.js`, `xcall/request.js`), and fit or null refused rows' integer
columns in `db/`. Pre-flight mirrors both field refusals through `PREFIXED_INTEGER_FIELDS` (LINK 0
and XCALL 0); XCALL is VM-emitted, so no user wire reaches its entry.

**Client follow-up.** `numeric.keepsPrefixedSpelling` mirrors the indexer helper, and
`indexer_value_checks_parity.test.js` runs both over one corpus (radix, case, sign, whitespace and
both column bounds). `universal/prefixed_integers.js` `checkPrefixedIntegers` refuses each field
above, per action and format, as a non-overridable VALIDATOR_SEMANTICS error naming the indexer
verdict with `haltClass` set, because an indexer without these commits can halt on the action, and
keeps the ISSUE rule's above-zero condition. `checkHaltFields` calls it, so it also runs per BATCH
sub-command. As with the column widths, each refusal stands on its own rather than behind the
indexer's earlier rules; where an earlier rule also fails, the indexer names that verdict and the
action is refused either way. The compose-time validator (`src/protocol/validator`) is unchanged.
Tests: `test/unit/preflight/checks/prefixed_integer_fields.test.js`, every field and format in
every radix and case, the decimal spellings kept, both column bounds, a zero CALLBACK_BLOCK, an
unjudged field, and a BATCH sub-command.

**Direction: TIGHTENING, ungated.** The refused values halted the chain before. The anchor moves
to the committed lane tree, and the other eleven rows are unchanged.

### 2026-11-02 - ISSUE, PRICE v1 and BET refuse valid wire text wider than its column

The `issue` pin moves from `c7d81c14` to `37ac3260`, the `price` pin from `9028c8c2` to
`0b7385b1` and the `bet` pin from `59ff86ee` to `1afee772`, hashed from the committed indexer
lane tree at the anchor above by `node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`.
The tree is two indexer commits ahead of origin develop, "Mark integer fields their columns
cannot store as invalid from genesis" and "Fit wire text to its column and refuse valid actions
that overflow it", plus a suite-title pin commit. No gate: each refusal replaces a block that
failed its row INSERT under the strict SQL mode and retried forever, so no indexed history holds
one and no recorded verdict moves. The mapped diff is four files.

- **ISSUE, `issue/token_state.js`:** `validateFieldFormats` ends with `storedWidthError`, which runs `normalizeDataValues` on a copy of the wire snapshot and refuses `invalid: <FIELD> (length)` when the value the writer would bind is wider than its `issues` column: DECIMALS 2, CALLBACK_BLOCK, MINT_START_BLOCK and MINT_STOP_BLOCK 15, BRIDGE_CHAINS 250, LOCK_BRIDGE 1 (`STORED_TEXT_WIDTHS`). Normalization stores NULL for a non-numeric or out-of-range DECIMALS and for a non-numeric block field or one past the u64 ceiling, so those never reach the width rule; LOCK_BRIDGE is in no normalized LOCK list, so `01` passes the 0/1 rule and stores as two characters.
- **ISSUE, `issue/bridge_opt_in.js`:** a format 7 MIN_DEPTH longer than 15 characters (`issues.min_depth`, VARCHAR(15)) is `invalid: MIN_DEPTH (format)`, the same verdict as the digits rule.
- **PRICE v1, `price/v1.js`:** after every other rule, a VALUE or a present FEE wider than 250 code points is `invalid: VALUE (length)` or `invalid: FEE (length)`. Below the canonical gate both patterns admit any number of leading zeros.
- **BET format 0, `bet/create_feed.js`:** after the format and range rules, a FEE wider than 11 code points (`bet_feeds.fee`, VARCHAR(11)) is `invalid: FEE (length)`.

The same commits refuse an overlong LIST TYPE or EDIT, MESSAGE ENCRYPTION_METHOD and SLASH
EQUIV_KEY, bound VOTE create integer fields to their columns through the new
`storesInIntegerColumn` helper, and clip refused rows' text in `db/`; `list.js`, `message.js`,
`slash/`, `vote/`, `db/` and `utility/` sit outside every mapped row, and no shared helper a
mapped row reads changes.

**Client follow-up.** Every refusal moves into pre-flight as a non-overridable
VALIDATOR_SEMANTICS error naming the indexer verdict, with `haltClass` set, because an indexer
without these commits can halt on the action. ISSUE: `checks/issue/stored_widths.js`
`checkIssueStoredWidths` mirrors `storedWidthError` field for field, including the
normalization that stores NULL (a scratch parity run of the indexer's own `normalizeDataValues`
and `exceedsCodePoints` against it agreed on 222 cases, 66 refused), and `checkMinDepthWidth`
adds the MIN_DEPTH bound beside the existing digits rule in `checkBridgeOptIn`. Both read the
wire alone, so they run before the token lookup gate. PRICE v1 and BET: `universal/column_widths.js`
`checkColumnTextWidths` measures the wire VALUE and FEE, or the format 0 FEE, in code points, and
`checkHaltFields` calls it, so it also runs per BATCH sub-command. Each pre-flight refusal stands
on its own rather than behind the indexer's earlier rules: where an earlier rule also fails, the
indexer names that verdict instead and the action is refused either way. The compose-time
validator (`src/protocol/validator`) is unchanged; its PRICE v1 length caps bind only behind the
canonical gate. Tests: `test/unit/preflight/issue/issue_stored_widths.test.js` and
`test/unit/preflight/checks/column_text_widths.test.js`, each at the limit and one past it.

**Direction: TIGHTENING, ungated.** The refused values halted the chain before. The anchor moves
to the committed lane tree, and the other thirteen rows are unchanged.

### 2026-11-01 - SEND keeps each leg's verdict on fee-probe runs

The `send` pin moves from `bb0ad388` to `1591aa81`, hashed from indexer commit
`e1befbb18e05906cb3e3f8024e05980ab9707421` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/send/`. The mapped diff changes only
`settle.js`: after each leg's status is set, `recordProbeLegVerdict` appends
`{ tick, amount, destination, status }` to `PROBE_LEG_VERDICTS` when `FEE_PROBE` is true. That
key exists only on the synthetic transaction the public quote surfaces build, never on a
decoded transaction, so the per-leg status, the action STATUS, the sends rows and every
balance write are unchanged on chain. The indexer's dry-run reader (outside this map) now
answers a multi-leg SEND with the first refused leg's status instead of the last leg's, and
adds a `legs` list.

**Direction: NEUTRAL for validity.** NO CLIENT CHECK MOVES: no SEND admission predicate,
error text or validation order changed. A client reading the indexer pre-flight answer for a
multi-leg SEND now sees a refusal it was previously told was valid.

### 2026-10-31 - SEND reuses destination token-list policy across legs

The `send` pin moves from `82c77168` to `bb0ad388`, hashed from indexer commit
`3387e7bdc60639d74013fa0cd93d9caef9e00506` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/send/`. The mapped diff changes
`prefetch.js` and `validate.js`. The source context now holds one policy cache per SEND, and a
non-null destination reads each tick's token row and allow/block lists once before applying the
same membership predicate separately to every destination. The former `isActionAllowed` call
already skipped sleeping checks when both address and tick were non-null and delegated to the
same `readTickListPolicy` and `isAddressAllowedByTickPolicy` helpers at the same block index. A
null destination still calls `isActionAllowed`, preserving that path exactly. SEND cannot edit a
token policy or list membership between legs, so reusing the read cannot move a verdict.

The same indexer commit changes `src/actions/index.js` only for VOTE fee-quote dispatch. It does
not change SEND routing, context construction, validation order, fee policy or error text.

**Direction: NEUTRAL, read deduplication only.** NO CLIENT CHECK MOVES: `checks/send.js` already
declares allow/block-list authorization server-side only, and every SEND admission predicate is
unchanged.

### 2026-10-31 - the anchor includes the landed AIRDROP fee-record change

No pin moves. The prior `630a136d` anchor matches fifteen rows, but AIRDROP hashes there to
`4d7279d0` rather than the pinned `9b3ade3b`. That pin was taken from `9fce0883`, and the same
mapped AIRDROP content landed on origin develop in `18caa12e`. A clean export of `18caa12e`
matches all sixteen rows, so the anchor line and review command move to `18caa12e` together.

**Direction: NEUTRAL.** This corrects the review baseline only. No pin, validity verdict, error
text, fee or `checks/` module changes.

### 2026-10-30 - shared integer-storage refusals are mirrored in pre-flight

The client copy of `exceedsUnsignedColumn` now matches
`src/utility/validation/value_checks.js` at the exact `max + 0.5` rounding boundary. The halt-field
check also mirrors `storesAsNull` refusing `0x`, `0b` and `0o` action-index spellings, and the
miscellaneous-action check applies the shared 250-character amount-column limit to DEPOSIT and
WITHDRAW as well as STAKE. `indexer_value_checks_parity.test.js` runs the SDK and indexer range
predicates over the same boundary corpus and pins the authority's width and radix refusals, while
the action tests exercise every affected client path.

**Direction: TIGHTENING.** Pre-flight refuses only the storage spellings the indexer already
refuses; decimal action indexes, 250-character amounts and values below the half-unit boundary
retain their prior verdicts. No handler hash or anchor moves.

### 2026-10-30 - AIRDROP records the total XCHAIN-balance fee across its legs

The `airdrop` pin moves from `4d7279d0` to `9b3ade3b`, hashed from indexer commit
`9fce088305eb5e10d1752abd45a5dfefca2eed9e` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/airdrop/`. The mapped diff changes
`legs.js` and `settle.js`. The `legs.js` edit is comment-only and normalizes out of the hash; it
documents the existing behavior that an unknown FORMAT or short parameter list produces no legs.
For each valid leg whose fee is paid from the XCHAIN balance, `settle.js` now accumulates the fee
amount and gas cost after the existing `processTransactionFees` call. Once all legs settle, it
rewrites the action's single fee row with that total when at least two legs contributed. Each
leg's debit remains staged by the existing fee processing, and neither the per-leg fee object nor
the recipient, amount, list, token, format or controller checks change.

**Direction: NEUTRAL for validity and fee charging; stored fee bookkeeping changes only.**
NO CLIENT CHECK MOVES: `checks/airdrop.js` stays unchanged because the action admits and rejects
the same wire inputs, and the client-visible protocol fee is unchanged.

### 2026-10-30 - the anchor moves to the landed paired changes behind ten re-pinned rows

No pin moves. The re-pins logged from 2026-10-20 to 2026-10-27 were taken from paired indexer
trees, and those changes have landed on indexer develop: `900de7df6` (`order/`, `swap/`),
`32b4fa8f0` (`issue/`), `dc4e4544f` (`send/`, `destroy/`, `stake/`) and `951a1f844` (`airdrop/`,
`dividend/`), each an ancestor of `630a136d`; the `batch` and `price` companion trees landed with
them. The drift gate run
against a clean export of indexer `630a136d` reports all sixteen rows in sync, and the same run
against `52a82367` reports ten rows drifted (`send`, `destroy`, `issue`, `order`, `swap`,
`airdrop`, `dividend`, `batch`, `price` and `stake`). So the anchor line and the review command
move to `630a136d` together.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/` module
changes.

### 2026-10-27 - same-chain ORDER and SWAP refuse offers of one resolved token

The `order` pin moves from `139612e7` to `294bc04f` and the `swap` pin from
`470d4c11` to `1f77aa82`, hashed from indexer commit `900de7df6` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`. The cross-repo pairing
exception above the anchor applies: these pins match the indexer change that lands with this
SDK change. Within
the two mapped directories only `validate.js` changes. Each handler adds the same format-0,
same-chain check after both token rows resolve: equal `TICK_ID` values become
`invalid: cannot trade a token for itself` when
`same_token_offer_refusal_activation.SAME_TOKEN_OFFER_REFUSAL_ACTIVATION` is active. The new
height row is unarmed on mainnet and testnet, has no per-chain testnet keys, and is active from
genesis on regtest.

**Direction: WIDENS rejection behind an activation row.** `checks/trading.js` now compares the
resolved token ids for ORDER and SWAP creates. It raises non-overridable
`VALIDATOR_SEMANTICS` only when the mirrored height gate is definitely active at the Tier-1
target height. A missing target height or failed token lookup is disclosed as unverified, and
an unarmed network, cross-chain GET, different id, or non-create remains accepted by this rule.
The explorer looks token names up exactly, so a case-variant spelling of one token is not
caught on the client; the indexer still refuses it. The Tier-1 quote height feeds only this
gate: `stateHeight` stays tied to a Tier-1 verdict.

### 2026-10-23 - ISSUE caret TICK ids must be canonical behind TICK_NORMALIZE (tick_normalize)

The `issue` pin moves from `be5cd48c` to `c7d81c14`, hashed from the committed indexer lane tree
`32b4fa8f0`, one commit ahead of indexer `origin/develop` (`1a1b0fe95`), by
`node bin/preflight_handler_dirs.js <indexer> src/actions/issue/`. The cross-repo pairing
exception above the anchor applies: the pin matches the indexer change that lands with it, not
the anchor below, and the lander re-hashes the directory at the landed commit. The tree at
`32b4fa8f0~1` hashes to `be5cd48c`, so the whole mapped diff is in `issue/tick_rules.js`:
`validateTickForm` reads the `tick_normalize_activation.TICK_NORMALIZE_ACTIVATION` height gate
(unarmed on mainnet and testnet, armed on a regtest venue by
`XC_TICK_NORMALIZE_REGTEST_ACTIVATION`) for a caret TICK. At the gate the id after `^` must match
`/^[1-9]\d*$/`, so `^0`, `^007`, `^+7`, `^-7`, `^0x10` and `^1e3` are `invalid: TICK (id)`; below
it the parseFloat-based `isNumeric` check stays, and a format 0 to 5 ISSUE of `^007` lands valid
as before. The rule runs ahead of the token row read, so for such a TICK it is the first verdict,
ahead of `ISSUE_CARET_TICK_NO_CREATE`. The regex is written inline in `tick_rules.js`, not taken
from the shared `CANONICAL_CARET_ID` in `db/shared.js`, so `checkRegexMirrors` cannot see it;
only this pin does.

The same commit widens the `index_tickers` unique key from `tick(200)` to `tick(250)`
(`sql/index_tickers.sql` and an automatic migration) and, in `db/index_tables/tickers.js`, keeps
the 200-character prefix collision, trailing-space comparison included, below the gate, so from
the gate two TICK names that differ only after character 200 get their own ticker ids. `db/` and
`sql/` sit outside every mapped row. The client looks a TICK up by its full name through the
explorer and reads no ticker id table, so a prefix collision stays a server-side outcome on both
sides of the gate.

**Client follow-up.** One client check moves. The SDK mirrors `CANONICAL_CARET_ID` in
`constants.js`, but no ISSUE pre-flight path applied it: the `universal.js` token-exists loop
skips ISSUE, `checks/issue.js` judged a caret TICK only through the explorer lookup, which may
answer a non-canonical id by number and name a different token, and the builder validator
(`protocol/validator/tick_and_text.js`) refuses a non-canonical id on formats 6 and 7 only,
where it resolves on no node at any height. `checks/issue.js` now raises a TICK_FORMAT warning
(rule `TICK_NORMALIZE`) on regtest and testnet for a caret TICK that fails `CANONICAL_CARET_ID`,
naming `invalid: TICK (id)` and `XC_TICK_NORMALIZE_REGTEST_ACTIVATION`. It is judged before the
lookup result and in place of the `ISSUE_CARET_TICK_NO_CREATE` warning, which the chain would
reach second (`checks.test/19_issue_caret_tick_normalize.test.js`). It is a warning, never an
error: pre-flight cannot read the venue's arming variable or the including block's height, and
below the gate the ISSUE is valid, so an error would false-block it (spec §4.2). Mainnet gets no
warning, as with `ISSUE_CARET_TICK_NO_CREATE`. No `ACTIVATION_MIRRORS` row is added: the warning
is keyed to the plane, and the gate has no height on a public chain to mirror. A non-canonical
caret TICK that the explorer answers by number is still judged as an edit of that token
(`NOT_OWNER` when the owner differs), while the chain below the gate treats it as a name; that
predates this change and is a follow-up for `checks/issue.js`, not a move made here.

**Direction: TIGHTENING at the gate height only.** The anchor stays at `52a82367`.

### 2026-10-23 - SEND, DESTROY and STAKE refuse amounts their NOT NULL row columns cannot store

The `send` pin moves from `6bd08ac4` to `82c77168`, the `destroy` pin from `56a05750` to
`f6423fc8` and the `stake` pin from `eef1360e` to `b38ea784`, hashed from the committed indexer
lane tree `dc4e4544f`, one commit ahead of indexer `origin/develop`, by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`. The cross-repo pairing
exception above the anchor applies: the pins match the indexer change that lands with them, not
the anchor below, and the lander re-hashes the three directories at the landed commit. No gate:
every refusal holds at every height on every network. The mapped diff is seven changed lines.

- **SEND and DESTROY:** `send/legs.js` (the leg merge and the gated totals) and `destroy/legs.js` (the leg merge) call the new `isValidAmountMergeFormat`, which is the previous `isValidAmountFormat` body. `isValidAmountFormat` itself, which `send/validate.js` and `destroy/validate.js` apply to each consolidated leg, now first refuses an amount wider than 250 characters (`utility/validation/amount_validation.js`). A leg therefore merges exactly as before: a leg that shares its `destination|tick` (SEND) or `tick|memo` (DESTROY) key with a sibling is summed by `bcadd` to tick-precision text and stays valid even when its own text was wider than 250 characters, and only a leg alone on its key reaches the validator with its raw text and is refused `invalid: AMOUNT (format)`. Before the change that leg stopped the block at the row write on a strict server.
- **STAKE:** `stake/capability_stake.js` (formats 1 and 2) and `stake/contract_stake.js` (format 3) refuse an AMOUNT for which `storesAsNull` answers true, which now includes text wider than the VARCHAR(250) amount column, as `invalid: AMOUNT (format)` ahead of the shape check. An empty SIGNING_PUBKEY was already refused `invalid: SIGNING_PUBKEY (required)`; its row now stores the placeholder pubkey id 0 (`db/stakes/stake_records.js`, `db/contracts/stakes.js`) where it bound NULL, so the stored row changes and the verdict does not. The `capability_stake.js` comment says so.

The same commit refuses an overlong poll DEPOSIT or GAS_ESCROW in `vote/index.js`, bounds a DEPLOY
v4 CHUNK_INDEX and TOTAL_CHUNKS to the INT UNSIGNED range in `deploy/deploy_chunk/settle.js`, and
writes `'0'` for an invalid row's overlong decimal text in `db/database/normalize.js`; `vote/`,
`deploy/`, `db/` and `utility/` sit outside every mapped row. Two of its `utility/` changes reach
mapped rows whose hashes do not move, so the gate cannot see them: `storesAsNull` now refuses a
`0x`, `0b` or `0o` index spelling and an amount wider than 250 characters, and
`exceedsUnsignedColumn` now refuses a non-literal value at or past the u64 ceiling plus one half.
`order/`, `swap/`, `dispenser/`, `bet/`, `deposit.js` and `withdraw.js` read them. Today the SDK
pre-flight raises no error on `ORDER|1|0x10|m`, `SWAP|1|0o7|m`, `BET|2|0x1|0|5|m` or
`ORDER|1|18446744073709551615.6|m`, nor on a DEPOSIT or WITHDRAW AMOUNT wider than 250 characters,
and the "byte-for-byte the indexer's exceedsUnsignedColumn" claim in `numeric.js` no longer holds
against `dc4e4544f`. These are a follow-up for those rows, not a move made here.

**Client follow-up.** For STAKE, one client check moves: `checks/misc.js` now refuses, on every
STAKE format, an AMOUNT wider than 250 characters (counted as the indexer counts it) as a
non-overridable AMOUNT_FORMAT_INVALID error naming `invalid: AMOUNT (format)`, and skips the
capability balance check for that amount (`checks.test/18_stake_amount_column_width.test.js`). The
pre-flight accepted such an amount before, and a node without this commit halts on it. The empty
SIGNING_PUBKEY needs nothing new: `universal/halt_fields.js` already refuses it on formats 1, 2
and 3 as a non-overridable halt-class finding, which stays until every node runs this commit. For
SEND and DESTROY, NO CLIENT CHECK MOVES: `checkLegAmountFormat` in `checks/send.js` already judges
each raw leg with the two-argument rule `isValidAmountMergeFormat` keeps, and a per-leg width
refusal would false-block a wide leg that merges with a sibling, which the indexer settles valid
(its tests `merges a storable SEND total formed from an overlong leading-zero leg` and the DESTROY
twin). An exact mirror needs the indexer's merge keys and `bcadd` formatting, so a lone leg padded
with leading zeros past 250 characters stays a server-side refusal; a leg with more than 250
significant digits already fails the balance check wherever the balance is readable.

**Direction: WIDENS rejection of malformed wire input, no activation row.** Each new refusal
replaces a halt at the row write, so no committed outcome changes. The anchor stays at `52a82367`.

### 2026-10-23 - AIRDROP_ZERO_LEGS_OMITTED gate is wired into the AIRDROP settlement (airdrop_zero_legs_omitted)

The `airdrop` pin moves from `3fe395e0` to `4d7279d0`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/airdrop/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it (`951a1f844`), not the
anchor below. The whole mapped diff is in `airdrop/settle.js`: for a valid AIRDROP leg it reads
the `airdrop_zero_legs_omitted_activation.AIRDROP_ZERO_LEGS_OMITTED_ACTIVATION` height gate
(unarmed on mainnet and testnet, armed on a regtest venue by
`XC_AIRDROP_ZERO_LEGS_OMITTED_REGTEST_ACTIVATION`) and, at the gate, pushes the SOURCE debit and
each recipient credit only when its amount is above zero, so a zero-amount leg writes no
zero-value ledger rows and they stay out of the ledger hash and the block-content Merkle root.
Below the gate the rows are written as before. No verdict, error text or fee moves.
`checks/airdrop.js` already warns that the chain accepts a null or zero AMOUNT as a zero airdrop
with the fee still charged, which holds on both sides of the gate, and the client computes no
ledger rows. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL for validity; ledger rows change at the gate height only.** The anchor stays
unchanged.

### 2026-10-23 - DIVIDEND_EMPTY_ALLOW_LIST_DENIES gate is wired into the DIVIDEND recipient set (dividend_empty_allow_list_denies)

The `dividend` pin moves from `c0afa565` to `7d66516b`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/dividend/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it (`951a1f844`), not the
anchor below. The whole mapped diff is in `dividend/index.js`: when `DIVIDEND_TICK` carries an
attached `ALLOW_LIST` that resolves to no members, the
`dividend_empty_allow_list_denies_activation.DIVIDEND_EMPTY_ALLOW_LIST_DENIES_ACTIVATION` height
gate (unarmed on mainnet and testnet, armed on a regtest venue by
`XC_DIVIDEND_EMPTY_ALLOW_LIST_DENIES_REGTEST_ACTIVATION`) makes every holder ineligible, so the
DIVIDEND pays no one. A reference the list validity gate rejects, for which `getList` answers
null, still reads as no attached list, and below the gate an empty list keeps admitting every holder.
No error text moves. `checks/dividend.js` reads no allow or block list and leaves the effective
recipient set and total debit to the server as `DIVIDEND_DEBIT_TOTAL` (unverified), so nothing in
it must follow at activation. NO CLIENT CHECK MOVES.

**Direction: NARROWS the recipient set at the gate height only.** The anchor stays unchanged.

### 2026-10-23 - ORDER matching takes equal-price makers oldest first behind an activation

No pin moves, no row is added and the anchor stays. The indexer change (`1716d1c90`) is in
`src/actions/order_match/index.js`, `src/db/orders/order_info.js` and
`src/utility/validation/value_checks.js`, none of which a row here maps: at or above
`match_equal_price_oldest_first_activation.MATCH_EQUAL_PRICE_OLDEST_FIRST` (armed on testnet at each
chain's own height, unarmed on mainnet, armed on a regtest venue by `XC_MATCH_EQUAL_PRICE_OLDEST_FIRST_REGTEST_ACTIVATION`),
candidate makers at an equal price are taken by lowest `ACTION_INDEX` first; below it the highest
`ACTION_INDEX` stays first. The `order/` row hashes unchanged.

**Client follow-up.** None. `checks/trading.js` judges an ORDER's own fields and never ranks
candidate makers, so which resting order fills first is not a client verdict.

**Direction: NEUTRAL for validity, outside every mapped row.** No `ACTIVATION_MIRRORS` row is added
because no client predicate reads this gate. NO CLIENT CHECK MOVES.

### 2026-10-21 - AIRDROP_NATIVE_FEE_TALLY_ROLLBACK gate is wired into the AIRDROP fee tally (airdrop_native_fee_tally_rollback)

The `airdrop` pin moves from `8bc4bac2` to `3fe395e0`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/airdrop/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it, not the anchor below. The
whole mapped diff is in `airdrop/fees.js`: `validateAirdropFeePayment` copies the non-BATCH native
fee tally before a leg adds to it and, when that leg then fails `validateNativeCoinFee` at or above
the `airdrop_native_fee_tally_rollback_activation.AIRDROP_NATIVE_FEE_TALLY_ROLLBACK_ACTIVATION`
height gate (unarmed on mainnet and testnet, active from genesis on regtest), restores the tally in
place, so later legs record only the fee and gas the valid legs owe. Below the gate the failed
leg's fee and gas stay in the tally as before, which keeps fees-row replay identical where the
tally gate is already armed. No error text moves. At the gate the summed AMOUNT and GAS_COST
written for later legs drop the failed leg's share, and a later leg's native fee check is judged
against that smaller total, so a later leg can pass at the gate where it failed below it. `checks/airdrop.js` computes no native fee quote of its own (the quote
it shows comes from the indexer fee probe), so nothing in it must follow at activation.
NO CLIENT CHECK MOVES.

**Direction: NARROWS rejection at the gate height only.** The anchor stays unchanged.

### 2026-10-21 - BATCH_AIRDROP_LEG_WEIGHT gate is wired into the BATCH weight (batch_airdrop_leg_weight)

The `batch` pin moves from `9f1e45a3` to `9a5147d0`, hashed from indexer `origin/develop` with the
committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/batch/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it, not the anchor below. The
mapped diff is in `batch/sub_command.js`: `subCommandWeight` reads the
`batch_airdrop_leg_weight_activation.BATCH_AIRDROP_LEG_WEIGHT_ACTIVATION` height gate (unarmed on
mainnet and testnet, active from genesis on regtest) and, at the gate, multiplies an AIRDROP
sub-command's table weight of 25 by its leg count from `readAirdropLegs` (at least 1, no database
read); DIVIDEND stays flat 25 and below the gate every weight is unchanged. `batch/limits.js`
changes only its header comment.

`checks/batch.js` weighs a BATCH through `batchWeight` in `src/protocol/batch_limits.js`, which
keeps AIRDROP flat at 25. On mainnet and testnet, where the gate is unarmed, that is the chain's
weight, so the client verdict matches. Before the gate arms on a public chain, `batchWeight` needs
the per-leg AIRDROP weight keyed to the activation, or the client would pass a multi-leg AIRDROP
batch the chain refuses on weight; on regtest the client already reads looser than the chain.
NO CLIENT CHECK MOVES.

**Direction: TIGHTENING at the gate height only.** The anchor stays unchanged.

### 2026-10-30 - BATCH AIRDROP leg weight follows the armed testnet rows

The client mirror now carries the indexer's coin-specific testnet heights for
`BATCH_AIRDROP_LEG_WEIGHT` and the drift gate compares that table by value. Known heights are
evaluated exactly; an unknown height stays flat so historical decoding and offline composition do
not reject a batch that is valid below activation. The builder checks serialized command strings
at an explicit target height or the explorer's projected next height, while decoder and pre-flight
pass their available network and confirmed or quoted height into the shared weight scan.

**Direction: TIGHTENING on BTC, LTC and DOGE testnet at their activation heights.** Mainnet stays
flat until its row is armed.

### 2026-10-21 - TICK_CACHE_NULL_PROTOTYPE gate is wired into AIRDROP, SEND and DESTROY (tick_cache_null_prototype)

The `send` pin moves from `0cbeede9` to `6bd08ac4`, `destroy` from `b172b6cc` to `56a05750` and
`airdrop` from `b04e9b5e` to `8bc4bac2`, hashed from indexer `origin/develop` with the committed
companion handler tree merged by `node bin/preflight_handler_dirs.js <indexer> <handler dir>`. The
pins are a paired working-tree change: they match the indexer change that lands with them, not the
anchor below. The whole mapped diff is one small `createTickCache` helper in `send/prefetch.js`,
`destroy/legs.js` and `airdrop/legs.js`, each reading the
`tick_cache_null_prototype_activation.TICK_CACHE_NULL_PROTOTYPE_ACTIVATION` height gate
(unarmed on mainnet and testnet, active from genesis on regtest). At the gate the per-action TICK
cache is `Object.create(null)`, so a TICK spelled like an `Object.prototype` member
(`constructor`, `toString`, `__proto__`) is fetched like any other name and reads
`invalid: TICK (unknown)` when no token row exists; below the gate the cache is the old `{}`.
No other verdict, error text or fee moves. The client checks in `checks/send.js` and
`checks/airdrop.js` look each TICK up on its own through `ctx.token` (SEND nets its totals in a
`Map`), so no plain-object cache a prototype name could hit exists on the client, and a TICK with
no token row is left to `TOKEN_NOT_FOUND`, the same verdict the gate brings. NO CLIENT CHECK MOVES.

**Direction: TIGHTENING at the gate height only.** The anchor stays unchanged.

### 2026-10-20 - `price/v0.js` stops exporting three internal helpers (price_v0_unexport)

The `price` pin moves from `67c631c8` to `9028c8c2`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/price/`, on the tree that already
carries the `batch_signatures.js` unexport above. The pin is a paired working-tree change: it
matches the indexer change that lands with it, not the anchor below. The whole mapped diff is the
`module.exports` line of `price/v0.js`, which drops `readWindowHeader`, `checkWindowHeader` and
`resolveRoundBounds`; they were never imported elsewhere and stay module-local. No function body,
verdict, error text or fee moves, and the PRICE v1 TICK rule `universal.js` mirrors is untouched.
NO CLIENT CHECK MOVES.

**Direction: NEUTRAL.** The anchor stays unchanged.

### 2026-10-20 - `price/batch_signatures.js` stops exporting three internal helpers (price_batch_signatures_unexport)

The `price` pin moves from `b7633153` to `67c631c8`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/price/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it, not the anchor below.
The whole mapped diff is the `module.exports` line of `price/batch_signatures.js`, which now
exports only `verifyBatchSignatures`; `resolveCapableSet`, `tallyQualifiedSigners` and
`checkBatchQuorum` were never imported elsewhere and stay module-local. No function body, verdict,
error text or fee moves, and the PRICE v1 TICK rule `universal.js` mirrors is untouched.
NO CLIENT CHECK MOVES.

**Direction: NEUTRAL.** The anchor stays unchanged.

### 2026-10-20 - CHILD_TOKEN_INDEPENDENT_EDITS gate is added (child_token_independent_edits)

The `issue` pin moves from `22c8cdb0` to `be5cd48c`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/issue/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it, not the anchor below.
The mapped diff is in `issue/tick_rules.js`: a new `CHILD_TOKEN_INDEPENDENT_EDITS_ACTIVATION`
height gate (unarmed on mainnet, armed at BTC:testnet 157235, LTC:testnet 4930600 and
DOGE:testnet 68012800, active from genesis on regtest). At the gate, an ISSUE naming a dotted
child that already exists skips the parent-owner and parent-escrow refusals, so the child's own
owner can edit, transfer and unbind it; a first creation of a child still needs the parent owner
and an unescrowed parent. Below the gate the path is the old one.

`checks/issue.js` never judged parent ownership or parent escrow for a dotted child (the existing
child's owner check is the only owner rule it mirrors), so it raises no refusal the gate removes.
NO CLIENT CHECK MOVES.

**Direction: LOOSENING at the gate height only.** The anchor stays unchanged.

### 2026-10-20 - ISSUE v6 controller binds refuse a COOLDOWN_BLOCKS above the column range (cooldown_blocks_range_refusal)

The `issue` pin moves from `02cc05ee` to `22c8cdb0`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/issue/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it, not the anchor below.
The mapped diff is one condition in `issue/controller_binding.js`: a bind's COOLDOWN_BLOCKS must
now also be at most 4294967295, the INT UNSIGNED column range, or the ISSUE is
`invalid: COOLDOWN_BLOCKS (format)`. The same rule lands in `src/actions/address.js` for ADDRESS v1
binds, which no row here maps. The rule is not gated: a larger value made the row insert throw
under the pinned strict SQL mode and the block retry forever, so no such ISSUE ever landed and no
past verdict moves.

No `checks/` module judges COOLDOWN_BLOCKS; the SDK bind builder in `src/actions/controller.js` is
separate code from pre-flight. NO CLIENT CHECK MOVES.

**Direction: TIGHTENING, ungated.** The refused values halted the chain before. The anchor stays
unchanged.

### 2026-10-20 - ISSUE_CARET_TICK_NO_CREATE gate is added (caret_tick_issue_refusal)

The `issue` pin moves from `8f29219d` to `02cc05ee`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/issue/`. The pin is a paired
working-tree change: it matches the indexer change that lands with it, not the anchor below.
The mapped diff adds `validateCaretTickExists` to `issue/tick_rules.js` and calls it from
`issue/index.js` right after the token row is read. At or above the `ISSUE_CARET_TICK_NO_CREATE`
protocol change a caret `^<id>` TICK that resolves to no existing token row is
`invalid: TICK (unknown)`; genesis is exempt and an owner's caret edit of an existing token is
untouched. The row is a `changes_5.js` time row, unarmed on mainnet and testnet and active from
genesis on regtest, so no public chain changes verdict today.

`checks/issue.js` reads the row for a caret TICK through the explorer, which resolves the id, and
treats a missing row as a fresh create. Before the protocol change arms on a public chain, the
caret create case needs a client warning keyed to a mirrored table; until then the client verdict
matches the indexer on mainnet and testnet. NO CLIENT CHECK MOVES.

**Direction: TIGHTENING at the gate height only.** The anchor stays unchanged.

### 2026-10-20 - the anchor moves to the landed SEND, DESTROY, MINT and BATCH changes

No pin moves. The four 2026-10-20 re-pins below were taken from paired working-tree changes,
which landed on indexer develop as `17a2c486` and `e49fc3e3` (`batch/` in both; `send/prefetch.js`,
`destroy/controller_guard.js` and `mint/controller_guard.js` in `e49fc3e3`). The landed diff from `e903e370` is
exactly what those entries describe: the gas balance read narrowed to the gas `TICK_ID`, and
the BATCH status restore. The drift gate run against indexer `52a82367` reports all sixteen rows
in sync, so the anchor line and the review command move to `52a82367` together.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/` module
changes.

### 2026-10-20 - SEND, DESTROY and MINT read only the gas token's balance

Three pins move: `send` from `ee30f903` to `0cbeede9`, `destroy` from `597c2728` to
`b172b6cc` and `mint` from `f69fdb91` to `998c2d88`, each hashed by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/` from the paired indexer
working-tree change, which has no commit id yet. The cross-repo pairing exception above the
anchor applies: the lander re-hashes the three directories at the landed indexer commit before
moving the anchor to it.

- **What moved:** `send/prefetch.js`, `destroy/controller_guard.js` and `mint/controller_guard.js` pass the gas token's `TICK_ID` (or `null` when the gas token is unknown) to `getAddressBalances`, where they passed the gas ticker name. That function ignored its tick argument before and now narrows the credit and debit reads to a whole-number `TICK_ID`; a ticker name or `null` still returns every token.
- **What did not move:** the controller guard reads and debits only the gas token's `TICK_ID` key of `gasBalances`, and that key's balance is the same whether the read is narrowed or not. No verdict, error text or fee moves.
- **Client side:** no `checks/` module mirrors the indexer's balance query. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL** for validity.

### 2026-10-20 - a BATCH's own status is restored off the probe path too

The `batch` pin moves from `e7d7825d` to `9f1e45a3`, hashed by
`node bin/preflight_handler_dirs.js <indexer> src/actions/batch/` from the paired indexer
working-tree change, which has no commit id yet. The cross-repo pairing exception above the
anchor applies: the lander re-hashes `src/actions/batch/` at the landed indexer commit before
moving the anchor to it.

- **What moved:** `index.js` `parse` restores `data['STATUS']` to the BATCH's own verdict after the dispatch loop on every run, where it did so only under FEE_PROBE. The non-probe dry-run (`feequotedryrun`) therefore reports the BATCH's verdict rather than its last sub-command's. On a decoded block nothing reads that field after the parse except the in-memory action counter: the batch row and every sub-command row are written before it, and no consensus caller of `processTransaction` injects a BATCH.
- **What did not move:** the probe-only `_primaryVerdict` snapshot, the per-sub-command STATUS reset and the VM refusal keep their FEE_PROBE gate. The `fees.js` edit is comment-only and hashes as before. No verdict, error text or fee written to a block moves.
- **Client side:** no `checks/` module reads the post-parse STATUS of a decoded BATCH, and `feequotedryrun` is not a surface the pre-flight calls. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL** for validity.

### 2026-10-19 - BATCH probe sub-verdicts carry their own match snapshot

The `batch` pin moves from `7e138a16` to `e7d7825d`, hashed by
`node bin/preflight_handler_dirs.js <indexer> src/actions/batch/` from the paired indexer
working-tree change, which has no commit id yet. This is the cross-repo pairing exception
described above the anchor: the gate is green only once both sides land, and the lander
re-hashes `src/actions/batch/` at the landed indexer commit before moving the anchor to it.

- **What moved:** `index.js` gives each FEE_PROBE sub-command its own `_primaryVerdict` snapshot and restores the outer one after it, and `probe.js` `recordSubVerdict` reads that snapshot's status when the sub-command set off a match. Before, a filling ORDER's sub-verdict was its match's status (such as `pending_coinpay`), and that ORDER's snapshot answered for the whole BATCH.
- **What did not move:** the edits to `limits.js` and `sub_command.js` are comment-only and hash as before. Nothing outside the FEE_PROBE path changes, so no decoded transaction's verdict, error text or fee moves.
- **Client side:** `tier1.js` `normalizeSubCommands` reads each sub-command's `status` as the arbiter reports it and keeps no rule of its own about matches. NO CLIENT CHECK MOVES.

**Direction: NEUTRAL** for validity. The pre-flight report for a filling ORDER or SWAP inside a
BATCH now shows that command's own verdict, and the BATCH's own verdict is no longer a
sub-command's.

### 2026-10-19 - the anchor catches up with the 2026-10-17 and 2026-10-18 re-pins

No pin moves. Hashing every mapped row with `node bin/preflight_handler_dirs.js` against
indexer trees extracted by `git archive` shows the `send`, `destroy`, `dispenser`, `dispense`,
`order`, `swap` and `airdrop` rows differing at `85f1d334` and all sixteen rows matching at
`e903e370` and at the develop head after it, with no first-parent develop commit between them
touching `src/actions/`. The anchor line and the review command move to `e903e370` together,
so the next drift review on those seven rows diffs from the tree they were pinned at.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/` module
changes.

### 2026-10-18 - GATED_HANDOFF_REF gate is retired

The `send` pin moves from `4d458bc1` to `ee30f903`, hashed from indexer `origin/develop` with the
committed companion handler tree merged by `node bin/preflight_handler_dirs.js <indexer> src/actions/send/`.
The mapped diff is the GATED_HANDOFF_REF retirement making the caret-reference resolution of a
gated SEND handoff destination unconditional in `gated_handoff.js`. The gate was armed at height 0
on every network, so no reachable validity verdict, error text or fee moves and no `checks/` module
changes.

**Direction: NEUTRAL.** The anchor stays unchanged.

### 2026-10-18 - AIRDROP_NATIVE_FEE_TALLY gate is added

The `airdrop` pin moves from `0174875c` to `b04e9b5e`, hashed from indexer `origin/develop` with
the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/airdrop/`. The mapped diff is the
`AIRDROP_NATIVE_FEE_TALLY_ACTIVATION` gate (unarmed off regtest) adding one native-fee tally over
non-BATCH AIRDROP legs in `fees.js`, `legs.js` and `index.js`. Below the gate the airdrop path is
byte for byte the old one; at the gate the FEE_PROBE quote is the summed tally. `checks/airdrop.js`
computes no native fee quote of its own, so nothing in it must follow at activation: the quote it
shows comes from the indexer fee probe.

**Direction: TIGHTENING at the gate height only.** The anchor stays unchanged.

### 2026-10-18 - DISPENSER_ORACLE_PRICE gate is retired

The `dispenser` pin moves from `c99f7897` to `3c0163d6`, hashed from indexer
`origin/develop` with the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/dispenser/`. The mapped diff is
`dispenser/validate_format.js` requiring an effective oracle price on a format-0 create with an
`ORACLE_ADDRESS` unconditionally, still behind `FIAT_DISPENSER_PRICING`, once the
`dispenser_oracle_price` gate is retired. The gate was armed at height 0 on every network, so no
reachable validity verdict, error text or fee moves and no `checks/` module changes.

**Direction: NEUTRAL.** The anchor stays unchanged.

### 2026-10-18 - DISPENSER_AMOUNT_POSITIVITY gate is retired

The `dispenser` pin moves from `30f35536` to `c99f7897` and the `dispense` pin moves from
`eb8ecc4c` to `302ff0ba`, hashed from indexer `origin/develop` with the committed companion
handler tree merged by `node bin/preflight_handler_dirs.js <indexer> src/actions/dispenser/` and
`node bin/preflight_handler_dirs.js <indexer> src/actions/dispense/`. The mapped diff is
`dispense/pricing.js`, `dispense/pricing_paths.js` and `dispenser/validate_format.js` applying the
native GET_AMOUNT format and positivity rules unconditionally once the
`dispenser_amount_positivity` gate is retired. The gate was armed at height 0 on every network,
so no reachable validity verdict, error text or fee moves and no `checks/` module changes.

**Direction: NEUTRAL.** The anchor stays unchanged.

### 2026-10-18 - CONSOLIDATION_LEG_AMOUNT gate is retired

The `send` pin moves from `769c0736` to `4d458bc1` and the `destroy` pin moves from
`d7b449ec` to `597c2728`, hashed from indexer `origin/develop` with the committed companion
handler tree merged by `node bin/preflight_handler_dirs.js <indexer> src/actions/send/` and
`node bin/preflight_handler_dirs.js <indexer> src/actions/destroy/`. The mapped diff is
`send/legs.js` and `destroy/legs.js` applying the per-leg amount format check unconditionally
once the `consolidation_leg_amount` gate is retired. The gate was armed at height 0 on every
network, so no reachable validity verdict, error text or fee moves and no `checks/` module
changes.

**Direction: NEUTRAL.** The anchor stays unchanged.

### 2026-10-17 - DISPENSER prefetch skips unused supply queries

The `dispenser` pin moves from `fde5c385` to `5727252f`, hashed from indexer
`origin/develop` with the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/dispenser/`. The mapped diff is only
the `getTokenInfo` calls in `context.js` (GIVE and GET ticks) and `controller_guard.js` (gas
tick, refill and create), each gaining the `{ supply: false }` option. No file in
`src/actions/dispenser/` reads `SUPPLY`, so the omitted query result is unused.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/`
module changes. The anchor stays unchanged.

### 2026-10-17 - ORDER prefetch skips unused supply queries

The `order` pin moves from `25dd0ed7` to `139612e7`, hashed from indexer
`origin/develop` with the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/order/`. The mapped diff is only
the `getTokenInfo` calls in `context.js` (GIVE and GET ticks) and `controller_guard.js` (gas
tick), each gaining the `{ supply: false }` option. No file in `src/actions/order/` reads
`SUPPLY`, so the omitted query result is unused.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/`
module changes. The anchor stays unchanged.

### 2026-10-17 - SWAP prefetch skips unused supply queries

The `swap` pin moves from `466350e4` to `470d4c11`, hashed from indexer
`origin/develop` with the committed companion handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/swap/`. The mapped diff is only
the `getTokenInfo` calls in `context.js` (GIVE and GET ticks) and `controller_guard.js` (gas
tick), each gaining the `{ supply: false }` option. No file in `src/actions/swap/` reads
`SUPPLY`, so the omitted query result is unused.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/`
module changes. The anchor stays unchanged.

### 2026-10-18 - DISPENSER give amount gate is retired

The `dispenser` pin moves from `5727252f` to `30f35536`, hashed from indexer
`origin/develop` (merge `216aec4f`) by
`node bin/preflight_handler_dirs.js <indexer> src/actions/dispenser/`. The mapped diff is
only `validate_format.js`: the `dispenser_give_amount_activation` gate check is removed, so
the GIVE_AMOUNT greater-than-zero rule for GIVE_OWNERSHIP=0 creates now runs unconditionally. The
gate was armed at 0 on mainnet, testnet and regtest, so behaviour at every current height is
unchanged. `checks/dispenser.js` reads no gate for this rule and no `checks/` module reads the
retired gate.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/`
module changes. The anchor stays unchanged.

### 2026-10-17 - DISPENSE token-payment tally scale is unconditional

The `dispense` pin moves from `2fded8ad` to `eb8ecc4c`, hashed from indexer
`origin/develop` by `node bin/preflight_handler_dirs.js <indexer> src/actions/dispense/`. The
mapped diff is the retired flag day in `context.js` and `dispense_payment_tally_scale_gate.js`:
a token-denominated payment now always nets its tally at the exact scale, with no block-time
activation. The batch pool and native-coin paths keep the legacy scale as before.

The tally is keyed on `COIN_AMOUNT` and on the set of open dispensers behind the paid address,
which pre-flight cannot read before a transaction exists, so `checks/dispenser.js` already
declares settlement unverified and needs no change.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves. The anchor stays unchanged.

### 2026-10-17 - SEND prefetch skips unused supply queries

The `send` pin moves from `f8211a03` to `769c0736`, hashed from indexer
`origin/develop` with the committed companion send-handler tree merged by
`node bin/preflight_handler_dirs.js <indexer> src/actions/send/`. The mapped diff is only
the two `getTokenInfo` calls in `src/actions/send/prefetch.js`, for the sent tick and the
gas tick, gaining the `{ supply: false }` option. No file in `src/actions/send/` reads
`SUPPLY`, so the omitted query result is unused.

**Direction: NEUTRAL.** No validity verdict, error text or fee moves, and no `checks/`
module changes. The anchor stays unchanged.

### 2026-10-15 - ORDER_MATCH and SWAP_MATCH require an open origin behind an activation

No pin moves, no row is added and the anchor stays. The indexer change in
`src/actions/order_match/index.js` and `src/actions/swap_match/index.js` returns before
candidate lookup at or above `MATCH_ORIGIN_OPEN_ACTIVATION` unless the latest status of the
originating order or swap is `open`. That stops order and swap matching when a LIST rematch
plan reaches an origin its earlier step completed, and when an ORDER or SWAP cancel dispatches
a match from the offer it has just cancelled; below the height both handlers replay unchanged.
The row is unarmed on mainnet and testnet, and a regtest venue arms it with
`XC_MATCH_ORIGIN_OPEN_REGTEST_ACTIVATION`, which the SDK's registry copy now reads through
`src/config.js` and `src/consensus/gate_registry.js`. `order_match/` and `swap_match/` sit
outside every mapped row; the mapped `order/` and `swap/` directories do not change.

**Client follow-up.** None. Matching is a protocol step the indexer runs after an ORDER, SWAP
or LIST action, not a field a client builds, so pre-flight has no check to mirror.

**Direction: NARROWS matching behind an activation row, outside every mapped row.** An ORDER
or SWAP this SDK builds is admitted exactly as before. No `ACTIVATION_MIRRORS` row is added
because no client predicate reads this gate. NO CLIENT CHECK MOVES.

### 2026-10-15 - VOTE v3 refuses an unknown TICK behind an activation

No pin moves, no row is added and the anchor stays. The indexer change in
`src/actions/vote/index.js` makes a VOTE v3 delegation whose `TICK` has no valid ISSUE row `invalid: TICK (unknown)` at or above
`VOTE_V3_TICK_EXISTENCE_ACTIVATION`, with no delegation row stored. The legacy check is
null-only, so the `false` that `getTokenInfo` returns for an unknown ticker passed it and the
delegation was stored; below the height that predicate still runs unchanged. The row is
unarmed on mainnet and testnet, and a regtest venue arms it with
`XC_VOTE_V3_TICK_EXISTENCE_REGTEST_ACTIVATION`, which the SDK's registry copy now reads through
`src/config.js` and `src/consensus/gate_registry.js`. `vote/` sits outside every mapped row and
has no mirror.

**Client follow-up.** Pre-flight should refuse an unknown VOTE v3 `TICK` only where this
activation is armed. `checks/misc.js` carries VOTE as a disclosure with no client validity
logic, and the refusal needs a token lookup plus an activation read, so it is not a two-line
mirror of the gate and is left for a follow-up.

**Direction: WIDENS rejection behind an activation row, outside every mapped row.** A VOTE v3
this SDK builds for an issued TICK is unaffected. No `ACTIVATION_MIRRORS` row is added because no
client predicate reads this gate. NO CLIENT CHECK MOVES.

### 2026-10-15 - EXECUTE fee debit capped at held gas and emitted amounts held to the plain decimal form, behind two activations

No pin moves and the anchor stays. Both changes sit in `src/actions/execute/`, which no row here
maps. In `execute/settle.js` the XCHAIN-balance fee debit of an EXECUTE is capped at the gas the
caller holds when the run settles, floored at zero, behind
`execute_fee_cap_activation.EXECUTE_FEE_CAP_ACTIVATION`. In `execute/emission.js` (with its
`execute/index.js` wrapper) an amount a contract emits must be a plain unsigned decimal numeral
before it is rounded to its tick, or the emission is refused and the EXECUTE rolls back, behind
`vm_emission_amount_format_activation.VM_EMISSION_AMOUNT_FORMAT_ACTIVATION`. Both rows are
`mainnet: UNARMED, testnet: UNARMED`, with regtest armed only by
`XC_EXECUTE_FEE_CAP_REGTEST_ACTIVATION` and `XC_VM_EMISSION_AMOUNT_FORMAT_REGTEST_ACTIVATION`.
Below each activation the handler reads nothing new and debits and rounds as before.

**Direction: SETTLE PATH for the fee cap, and WIDENS rejection of contract emissions behind an
activation row.** The fee cap changes how much gas a valid or failed run is charged, not whether an
EXECUTE is valid. The emission format rule judges amounts a contract computes during the run, which
pre-flight never sees. No `ACTIVATION_MIRRORS` row is added because no client predicate reads
either gate. NO CLIENT CHECK MOVES.

### 2026-10-15 - off-rail conformance: three new rows and the client checks they cover

No existing pin moves. The off-rail conformance lane ran Tier 2 and the indexer side by side
over one store and found pre-flight refusing what the indexer accepts and accepting what it
refuses. Every client change below mirrors a handler line read at `c0924632` and re-read at
`85f1d334`, the anchor the three new rows are hashed at by
`node bin/preflight_handler_dirs.js <indexer> <handler>`.

**New rows.** `price/`: universal.js skips the local existence check for PRICE v1 TICK and
refuses only its length (`v1.js:41-43`), since COIN may name another chain. `stake/`:
checks/misc.js refuses a capability STAKE (formats 1 and 2) over the gas-token balance
(`capability_stake.js:69-75`); format 3 (`contract_stake.js`) is not judged. `bet/`: universal.js
refuses an empty or unstorable FEED_ACTION_INDEX on BET format 2. The halt-class rules lean on
`src/db/database/normalize.js:46-56, 71-74` and the NOT NULL columns in `src/sql/`, which no
`src/actions/` row can cover; a change there is found by the conformance harness, not this gate.
At `85f1d334` the indexer refuses the ORDER, SWAP and DISPENSER cancel and edit indexes and the
BET format-2 feed index through `storesAsNull` (`utility/validation/value_checks.js`), the same
empty, non-numeric and out-of-range set pre-flight refuses; a node below that commit still stops
the block on them, so the refusal stays non-overridable until the fleet runs it. An empty STAKE
SIGNING_PUBKEY is refused as required by every STAKE format and is refused here too.

**Rows already pinned, read again for the client checks they now drive.** `send/`, `destroy/`,
`mint/`, `airdrop/`, `dividend/`: a native-coin TICK is `TICK (unknown)` (send `validate.js:33-34`,
mint `validate.js:92-93`, destroy `validate.js:32-33`, airdrop `validate.js:34-35`, dividend
`validate.js:31-36`); MINT honours LOCK_MINT (`mint/validate.js:121-123`); AIRDROP and DIVIDEND
AMOUNT formats (`airdrop/validate.js:41-43`, `dividend/validate.js:41-43`, an empty DIVIDEND
AMOUNT included). `issue/`: every fieldList['AMOUNT'] field but CALLBACK_AMOUNT
(`token_state.js:75-84`), MAX_SUPPLY below SUPPLY and both MINT_SUPPLY caps
(`supply_rules.js:41-42, 126-127, 140-145`). `dispenser/`: GIVE_AMOUNT, GIVE_ESCROW (formats 0
and 2) and GET_AMOUNT formats (`validate_format.js:37-46, 87-89`), the refill escrow balance
(`validate.js:213-215`), the native GIVE_TICK and GET_TICK (`validate.js:53-58`) and the
empty DISPENSER_ACTION_INDEX halt. `dispense/` and `src/db/dispensers/dispense_matching.js:51`:
a cancelling dispenser settles where `dispense_cancelling_match_activation` is armed. `order/`,
`swap/`: GIVE_AMOUNT and GET_AMOUNT formats (`order/validate.js:76-87`, `swap/validate.js:70-75`),
native and cross-chain GET_TICK (`order/validate.js:58-65`, `swap/validate.js:48-58`), the
expiration fee of a lone create (`order/fees.js:77-78` and its swap and dispenser twins) and the
empty or unstorable cancel and edit index halts.

**Activation rows.** `AMOUNT_REPRESENTABILITY` moves from `DISCLOSURE_MIRRORS` into
`ACTIVATION_MIRRORS`, so the drift gate binds it by value: pre-flight now refuses a non-numeral
amount where it is armed (BTC, LTC and DOGE testnet at time 1791061097, regtest from genesis) and
declares it on mainnet. `DISPENSE_CANCELLING_MATCH` joins `ACTIVATION_MIRRORS` (`gates_1.js:263`).
`ISSUE_MINT_SUPPLY_CUMULATIVE_CAP` (`changes_3.js:94`) joins `DISCLOSURE_MIRRORS`, and
`AMOUNT_MAX_INTEGER_DIGITS` (42) is a constant; both are bound by value in
`test/unit/preflight/checks/activation_splits_mirrored.test.js`.

**Direction: NARROWS client refusals on four false refuses (caret and case-variant balance
lookups, a paged balance listing, a cancelling dispenser, a remote PRICE TICK) and WIDENS them on
rules the indexer already enforces without an unarmed activation.** Rules that depend on state the
explorer does not serve stay declared: a format-2 expiration fee, CALLBACK_AMOUNT, the subasset
parent rules and the origin-standing gate.

### 2026-10-15 - ORDER, SWAP, DISPENSER, DEPOSIT and WITHDRAW refuse values a NOT NULL column stores as NULL

The `dispenser` pin moves from `03c4c858` to `fde5c385`, the `order` pin from `79fdae31` to
`25dd0ed7`, the `swap` pin from `9bb11486` to `466350e4`, the `deposit.js` pin from `bbddd777` to
`3e1dd191` and the `withdraw.js` pin from `b68c8738` to `99cae8fa`, hashed from the committed
indexer lane tree `85f1d334` by `node bin/preflight_handler_dirs.js <indexer> <handler>`. The
mapped diff touches `dispenser/index.js`, `order/validate.js`, `order/settle.js`,
`swap/validate.js`, `swap/settle.js`, `deposit.js` and `withdraw.js`. A cancel or edit whose
ORDER_ACTION_INDEX, SWAP_ACTION_INDEX or DISPENSER_ACTION_INDEX is empty, not numeric or outside
its unsigned column, and a DEPOSIT or WITHDRAW whose AMOUNT is empty or not numeric, is now refused
with a `(format)` error, and its row is stored under the placeholder 0 (`'0'` for an amount),
through a new `storesAsNull` check in `utility/validation/value_checks.js`. Before the change each
of these values reached a NOT NULL column as NULL and the INSERT stopped the block, so no committed
outcome changes. The same change refuses a format-2 BET with such a FEED_ACTION_INDEX and stores a
DEPLOY v4 carrier's non-finite CHUNK_INDEX or TOTAL_CHUNKS under 0; `bet/` and `deploy/` sit
outside every mapped row and have no mirror.

**Direction: WIDENS rejection of malformed wire input, no activation row.** The client validator
already refuses a non-numeric value in each of these fields (INVALID_FIELD_VALUE, which
`universal.js` raises as AMOUNT_FORMAT_INVALID for the QUANTITY of a DEPOSIT or WITHDRAW) and an
empty one (an empty QUANTITY is MISSING_REQUIRED_FIELD, and an empty action index reads as a
format-0 create that lacks its create fields). A negative or past-u64 action index passes the field validator and names no
order, swap or dispenser: `checks/trading.js` leaves the cancel or edit reference unverified as
server-side, and `checks/dispenser.js` looks the dispenser up. The indexer refused such a
reference before as well, as an unknown one, at the cost of the halt this change removes. The
change replaces a halt on malformed wire data with a refusal. NO CLIENT CHECK MOVES, and the SDK
pre-flight should not change; a local range check on these index fields would only move an
existing server-side refusal earlier.

### 2026-10-15 - SEND, DESTROY and DIVIDEND refuse text amounts and unknown-tick legs

The `send` pin moves from `bf2126e3` to `f8211a03`, the `destroy` pin from `3671cf3e` to
`d7b449ec` and the `dividend` pin from `d4f5c14d` to `c0afa565`, hashed from the committed indexer
lane tree `90e92858` by `node bin/preflight_handler_dirs.js <indexer> src/actions/send/`,
`src/actions/destroy/` and `src/actions/dividend/`. The mapped diff touches `send/legs.js`,
`destroy/legs.js` and `dividend/index.js`. Each now refuses a text amount, and a leg naming an
unknown tick, before the arithmetic that halted the block, through a new check in
`utility/bcmath.js`. The same change adds a refusal in `vote/settle.js`, which sits outside every
mapped row and has no mirror.

**Direction: WIDENS rejection of malformed wire input, no activation row.** The indexer now
refuses inputs that the pre-flight already refuses or warns on: a transaction built by this SDK
never reaches the new refusal, because `checks/send.js` and `checks/dividend.js` already reject a
non-numeric amount and leave an unknown tick unverified before any arithmetic. The change replaces
a halt on hostile wire data with a refusal. NO CLIENT CHECK MOVES, and the SDK pre-flight should
not change.

### 2026-10-14 - DISPENSER and DISPENSE fiat pricing behind an activation

The `dispenser` pin moves from `6369bdf9` to `03c4c858` and the `dispense` pin from `99116a2d`
to `2fded8ad`, hashed from the committed indexer lane tree `19f2314d` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/dispenser/` and `src/actions/dispense/`.
Every change sits behind `dispenser_fiat_pricing_activation.DISPENSER_FIAT_PRICING_ACTIVATION`,
`mainnet: UNARMED, testnet: UNARMED`, with regtest armed only by
`XC_DISPENSER_FIAT_PRICING_REGTEST_ACTIVATION`. In `dispenser/validate_format.js` the FIAT
create and refill price check and the settlement price gap read now pass `BLOCK_INDEX`, so from the
activation they read only validator rounds bound to the including block. In `dispense/` the same
bound reaches the settlement and oracle-fee reads, a Mode A fill on a non-batch coin payment runs
at the exact tally scale and is charged `multiplier x FIAT_AMOUNT / price`
(`dispense_payment_tally_scale_gate.js`, `context.js`, `pricing.js`, `pricing_paths.js`).

**Direction: WIDENS rejection behind an activation row, and SETTLE PATH.** The bounded price
read can refuse a FIAT open, refill or dispense that a later-anchored round would have priced,
and that verdict is chain state at the including block: `checks/dispenser.js` already declares
price availability and the oracle fee unverified because pre-flight has neither a height nor the
round set. The tally scale and the exact Mode A charge run after a dispense is judged valid and
change how much of a shared payment a fill drains, not whether it is valid. A hard client block
would also be wrong on its own terms while the row is unarmed on every public network. No
`ACTIVATION_MIRRORS` row is added because no client predicate reads this gate.
NO CLIENT CHECK MOVES.

### 2026-10-14 - MINT and ISSUE total supply bound behind an activation

The `mint` pin moves from `0f2b6b03` to `f69fdb91` and the `issue` pin from `95dff217` to
`8f29219d`, hashed from the committed indexer lane tree `6ae5b8c8` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/mint/` and `src/actions/issue/`. The
mapped diff touches `mint/validate.js` and `issue/supply_rules.js`. While
`gateRegistry.activeAt('token_supply_representation_activation.TOKEN_SUPPLY_REPRESENTATION_ACTIVATION',
NETWORK, COIN, BLOCK_INDEX, null)` is active, `validateSupplyCaps` refuses a MINT whose `SUPPLY`
plus `AMOUNT` passes `MAX_TOKEN_SUPPLY` (`invalid: mint exceeds MAX_TOKEN_SUPPLY`), and
`validateMintSupplyCaps` refuses an ISSUE whose `MINT_SUPPLY` would carry the stored total supply
past it (`invalid: MINT_SUPPLY exceeds MAX_TOKEN_SUPPLY`), reading that supply with
`getTokenSupply` at the including block. Both apply whether or not the token declares
`MAX_SUPPLY`. The registry row is `mainnet: UNARMED, testnet: UNARMED`, with regtest armed only
by `XC_TOKEN_SUPPLY_REPRESENTATION_REGTEST_ACTIVATION`.

**Direction: WIDENS rejection behind an activation row.** On a capped token the new bound adds
nothing the client does not already check: `MAX_SUPPLY` is itself bounded by `MAX_TOKEN_SUPPLY`,
so the `SUPPLY_EXCEEDED` headroom check in `checks/mint.js` refuses first. The bound only bites
on an uncapped token, where `checkSupplyLimit` already declares `SUPPLY_EXCEEDED` unverified
because pre-flight has no chain height, and on an ISSUE, where the total supply is chain state
at the including block that pre-flight is not handed. A hard client block would also be wrong
on its own terms while the row is unarmed on every public network. No `ACTIVATION_MIRRORS` row
is added because no client predicate reads this gate. NO CLIENT CHECK MOVES.

### 2026-10-14 - DISPENSE ownership-transfer block fields

The `dispense` pin moves from `0ba2b8e2` to `99116a2d`, hashed from the committed indexer lane
tree `b55d539d` by `node bin/preflight_handler_dirs.js <indexer> src/actions/dispense/`. The
mapped diff touches one file, `settle.js`: `applyDispenseLedger` passes the paying transaction's
data to `transferTokenOwnership`, so the ownership-transfer ledger row takes its block fields
from the paying transaction. A guard in `src/utility/ledger.js`, outside the mapped directories,
refuses a transfer whose data lacks `BLOCK_INDEX` or `BLOCK_TIME`.

**Direction: SETTLE PATH ONLY.** The change runs after the dispense has been judged valid, when
the ledger rows are written, and it alters no validity rule: `validate.js`, `pricing.js` and
`pricing_paths.js` are byte-identical, and an ownership dispense was already a valid verdict.
`checkDispense` in `checks/dispenser.js` mirrors validity only, so there is no predicate to move
and no `ACTIVATION_MIRRORS` row to add. NO CLIENT CHECK MOVES.

### 2026-10-10 - DISPENSER refill token policy

The `dispenser` pin moves from `e4d3f5f8` to `6369bdf9`, hashed from the committed indexer lane
tree `a406de91` by `node bin/preflight_handler_dirs.js <indexer> src/actions/dispenser/`. The
mapped diff from the `26bdfcf22` base touches one file, `validate.js`, whose content at that
base is the content at the `6b0a43ea` anchor. `validateDispenserEditRules` gains one branch
between the ownership-escrow rule and the `MAX_REFILLS` cap. It runs on a format-2 edit whose
`GIVE_ESCROW` is supplied and greater than zero, while
`gateRegistry.activeAt('dispenser_refill_policy_activation.DISPENSER_REFILL_POLICY_ACTIVATION',
NETWORK, COIN, BLOCK_INDEX, null)` is active, and it takes the tick from the dispenser row
because an edit carries no `GIVE_TICK`. `isActionAllowed(null, tick, BLOCK_INDEX)` false
refuses the edit with `invalid: TICK (sleeping)`, and otherwise
`isActionAllowed(SOURCE, tick, BLOCK_INDEX)` false refuses it with
`invalid: SOURCE (not authorized)`. These are the token sleep rule and the SOURCE allow and
block list rule `validateGeneralRules` already applies to a format-0 create. An edit that adds
no escrow is not judged. The registry row is `mainnet: UNARMED, testnet: UNARMED, regtest: 0`
with every coin testnet UNARMED, so the rule runs on regtest only today.

**Direction: WIDENS rejection behind an activation row.** The gate only adds refusals, and
both read chain state at the including block: the token's sleep window and the token's allow
and block lists as they stand for the refilling SOURCE. Pre-flight is handed an action string
before any block exists, and `checks/send.js` already declares the same two inputs server-side
only for SEND and DESTROY. `checkDispenser` in `checks/dispenser.js` mirrors neither rule on
the create path, where the indexer has applied both all along, so the refill path gains
nothing to mirror: `checkEditEscrow` keeps its ownership-escrow warning, its settlement-price
and oracle-fee notes and its `MAX_REFILLS` declaration unchanged. A hard client block would
also be wrong on its own terms, because the row is unarmed on every public network and
pre-flight has no chain height, the reasoning the ownership-escrow rule already records.
Where the row is active the refusal is a server-side verdict, the standing every sleep and
list refusal on a create already has. No `ACTIVATION_MIRRORS` row is added because no client
predicate reads this gate. One gap is older than this change and stays outside this re-pin: the dispenser create
and refill paths carry no unverified declaration for sleep and list state, where SEND
carries one. NO CLIENT CHECK MOVES.

### 2026-10-10 - BATCH sub-command admission by dispatch coverage

The `batch` pin moves from `e2904841` to `7e138a16`, hashed from committed indexer develop
`6b0a43ea` by `node bin/preflight_handler_dirs.js <indexer> src/actions/batch/`. The mapped
diff from the `6f22f0bc` anchor touches two files. `limits.js` repoints one comment citation
and normalizes away. `validate.js` carries the whole move: `resolveGates` reads one more
verdict per BATCH, `gateRegistry.activeAt('action_admission_dispatched_only.ACTION_ADMISSION_DISPATCHED_ONLY',
NETWORK, COIN, BLOCK_INDEX, null)`, and while it is active the activation scan refuses the
whole batch with `invalid: ACTION (unknown)` when a sub-command's ACTION (alias-rewritten
where sub-action normalization is active) is a non-empty name outside `DISPATCHED_ACTIONS` (the set of names
`actions_class/dispatch.js` has a handler line for). An empty ACTION skips the new branch and
keeps the enabled-at-this-block test it already had, and so does every name inside the set.
The registry row is `mainnet: UNARMED, testnet: UNARMED, regtest: 0`, so the rule runs on
regtest only today. The top-level reader of the same key in `actions_class/transaction.js`
is outside every mapped directory.

**Direction: WIDENS rejection behind an activation row.** The gate only adds refusals, and
each one is a batch the client already refuses. The decoder fails a sub-command whose ACTION
is not a key of `src/protocol/formats.js` (after `ACTION_ALIASES`) with `UNKNOWN_ACTION`,
and `checkBatch` in `checks/batch.js` raises an error-severity `PARSE_INVALID` for every
sub-command that does not parse, on every network and at every height. Machine-verified
against the `6b0a43ea` tree: all 32 format keys and all five alias targets are members of
`DISPATCHED_ACTIONS`, so no sub-command the client composes or passes is refused by the new
branch, and every name the new branch refuses is outside the format table. The client stays
the stricter side where it already was (an empty element, and dispatched names with no client
wire format such as `XEXEC`), and none of that moves. No `ACTIVATION_MIRRORS` row is added
because no client predicate reads this gate; a format key added for a name the dispatcher does
not handle would be the first case that needs one. NO CLIENT CHECK MOVES.

### 2026-10-09 - send gated handoff totals by resolved tick id

The `send` pin moves from `dcf4e6d4` to `bf2126e3`, hashed from committed indexer develop
`6f22f0bc` by `node bin/preflight_handler_dirs.js <indexer> src/actions/send/`. The mapped
diff from the `e545c8d5` anchor wires the `gatedTotalsByTickId` helper that the 2026-10-08
entry recorded as installed but uncalled. `consolidateSendLegs` in `legs.js` now captures
per-recipient totals keyed by resolved `TICK_ID` before literal TICK spellings are
consolidated, and only while `SEND_GATED_TOTAL_TICK_ID_ACTIVATION` is active; below it the
totals stay null and the new arithmetic never runs. The helper skips a leg whose tick does not
resolve or whose amount fails its tick's format, so placeholder records of an invalid action
never reach decimal arithmetic. `checkGatedHandoff` in `gated_handoff.js` then hands
`gatedHandoffRequired` the action total for that (DESTINATION, resolved TICK_ID) in place of
the literal consolidated leg amount, and the post-send balance compared against each pack
threshold is built from that total. Settlement legs, balances and every other error path are
unchanged.

**Direction: WIDENS rejection behind an activation row.** The resolved total is at least the
amount of any one spelling, so a recipient reaches a pack threshold at least as often and the
key handoff MESSAGE is required at least as often; alternate spellings of one token can no
longer split a transfer under the threshold. Whether the handoff is required at all depends on
the destination's pre-send balance at (BLOCK_INDEX, ACTION_INDEX), the tick's pack thresholds
and the including block's activation state, none of which Tier 2 can read, so it stays the
declared server-side aspect it already is in `checks/send.js` (`SEND_RESTRICTIONS` and
`GATED_HANDOFF_REF`). NO CLIENT CHECK MOVES.

### 2026-10-09 - ORDER and SWAP remote token accept check

The `order` pin moves from `66728bf5` to `150f49fc` and the `swap` pin from
`54ea109e` to `f04acff4`, hashed from the committed paired indexer tree at
`ba82c424` by `node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`.
The mapped diff from the `e545c8d5` anchor imports the shared
`cross_chain_remote_token.js` helper in both handlers and calls it from
`validateGeneral` after reference checks and before expiration.

The helper applies only to format-0 cross-chain creates with a nonempty GET token.
Before its registry row exists or while the row is inactive, the prior behavior is
preserved. Once active, it asks the hub mirror for the finalized remote token row
identified by network, GET_COIN and GET_TICK; a missing row, reader or mirror rejects
the action as `invalid: GET_TICK (no pinned remote token)`.

**Direction: WIDENS rejection behind an activation row.** The decision depends on
authoritative finalized hub-mirror state that Tier 2 cannot read. Treating a local
or cached token lookup as equivalent would make the pre-flight claim a verdict it
cannot prove, so the server-only restriction remains unverified in `checks/trading.js`.
NO CLIENT CHECK MOVES.

### 2026-10-08 - send gated totals by tick id

The `send` pin moves from `d82275d1` to `dcf4e6d4`, hashed from committed indexer develop
`e545c8d5` plus the paired `dde40808` change by
`node bin/preflight_handler_dirs.js <composed-indexer-tree> src/actions/send/`. The full diff
since the prior anchor has two parts: `gated_handoff.js` rewords a comment without moving its
normalized digest, and `legs.js` adds `gatedTotalsByTickId(sends, ticks)`.

The helper groups resolved tick amounts by recipient and tick id, but no indexer source calls it.
The SEND parse path still consolidates legs, loads destination balances, and processes each leg
without invoking this helper. **Direction: NEITHER.** An installed but uncalled method cannot move
an admission predicate, field format, fee, settlement, or error path, so no validity rule mirrored
by `checks/send.js` changed. NO CLIENT CHECK MOVES.

### 2026-10-08 - dispenser delay clock callers

The `dispenser` pin moves from `da2a7d7c` to `4e6fabc3` and the `dispense` pin from
`40bacc5f` to `0ba2b8e2`, hashed from the committed indexer tree at `1e1adf86` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`. The full source
diff from the branch merge base changes five callers.

- **`dispenser/context.js` and `dispense/pricing.js`:** the format-1/2 dispenser lookup
  and DISPENSE settlement lookup now pass the action's `BLOCK_INDEX` after `BLOCK_TIME`.
  At this reviewed tree `getDispenserInfo` still accepts three arguments and calls
  `getDispenserEdits` without a block index, so JavaScript ignores the new fourth
  argument. These two mapped edits establish the caller contract but do not yet move
  a predicate, field format, fee, state overlay or error path. **Direction: NEITHER.**
- **`dispenser_close/index.js` and `dispenser_expire/index.js`:** the two internal
  maintenance actions pass the same fourth argument. They are not mapped client-check
  handlers, and at this tree the argument is ignored for the same reason.
- **`utility/block_passes.js`:** cancellation scanning now passes `block_index` to
  `findCancelledDispensers`, which already accepts it and selects the delay clock.
  This changes when the indexer emits its internal close action, not any DISPENSER or
  DISPENSE validity rule mirrored by `checks/dispenser.js`.

NO CLIENT CHECK MOVES.

### 2026-10-08 - issue lazy distribution probe

The `issue` pin moves from `9936894a` to `95dff217`, hashed from the committed indexer tree at
`6f531460` by `node bin/preflight_handler_dirs.js <indexer> src/actions/issue/`. The executable
diff from its parent changes `token_state.js` and `edit_rules.js`; the new
`distribution_probe.test.js` drives the same behavior and is also covered by the directory pin.

The handler used to read token holders eagerly for every non-genesis ISSUE. It now creates a
cached probe and awaits it only when CALLBACK_BLOCK, CALLBACK_TICK, or CALLBACK_AMOUNT differs
from the stored token value. Each changed callback field still rejects when supply is distributed,
with the same error text and after the same earlier validations. An unchanged callback field and a
description-only edit now avoid the holder read. Genesis still produces `false` without a holder
read, and the first probe result is reused if more than one callback field reaches it.

**Direction: NEITHER, no admission boundary moves.** This is a deferred database read with the
same verdict at every call site. No predicate, field format, fee, activation condition, or error
path mirrored by `checks/issue.js` changed. NO CLIENT CHECK MOVES.

### 2026-10-06 - caret pack key for SEND and the DISPENSER_REFILL controller guard

The `send` pin moves from `a6ab5ff2` to `d82275d1` and the `dispenser` pin from `abe6e7af` to
`da2a7d7c`, hashed from the committed indexer tree at `31ee72dc` by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/`. Two executable changes were read.

- **`send/prefetch.js`:** once the caret pack-key row is active, the gated-pack lookup is keyed by the
  tick name a caret id resolves to, so a caret-id SEND of a gated token now meets the key-handoff rule it
  used to skip. **Direction: WIDENS rejection, behind a row unarmed on mainnet.** The handoff is already a
  declared-unverified aspect (`SEND_RESTRICTIONS` and `GATED_HANDOFF_REF` in `checks/send.js`), because
  it needs the recipient's post-send balance and the pack thresholds, which pre-flight cannot read.
  Mirroring it would be a new error needing state the client lacks, so nothing is added.
- **`dispenser/controller_guard.js` and `utility/controller_guard.js`:** from the DISPENSER_REFILL row,
  a format-2 edit that tops up GIVE_ESCROW consults the token's `trade` controller, and a denial rejects
  the edit. **Direction: WIDENS rejection, behind a row unarmed on mainnet and testnet.** The outcome is
  the result of executing the bound contract's guard, which the Tier-2 checks never model for the create
  either; the network's Tier-1 answer carries it (`index/tier1_findings.js`). No predicate, field format
  or fee mirrored by `checks/dispenser.js` changed.

NO CLIENT CHECK MOVES.

### 2026-10-06 - `issue/settle.js` lists a named owner in the ISSUE's History addresses

The `issue` pin moves from `bbd56bb1` to `9936894a`, hashed from the committed indexer tree at
`6efa8403` by `node bin/preflight_handler_dirs.js <indexer> src/actions/issue/`. The whole diff
of `src/actions/issue/` since `02e25669` is one executable statement in `settle.js`, inside
`settleValidIssue`: when the ISSUE names an owner other than its source, that owner is passed to
`addAddressTicker` so the ISSUE appears in the owner's address History feed.

**Direction: NEITHER, no admission boundary moves.** The statement runs only after validation
has accepted the ISSUE and writes only the addresses-by-ticker list that History reads. No
predicate, field format, fee or error path changed, so a transaction is accepted or rejected
exactly as before. NO CLIENT CHECK MOVES.

### 2026-10-01 - tick-namespace and token-bridge arming now pinned by value

No handler diff; this entry reads two registry rows. The v0.21.0 freeze height plan
arms `TICK_NAMESPACE_ACTIVATION` (`gates_3.js`) and `TOKEN_BRIDGE_ACTIVATION`
(`shared_rows_4.js`) at `BTC:testnet` 154567, `LTC:testnet` 4903068 and `DOGE:testnet`
67951140, with mainnet and the bare testnet key at the sentinel and regtest at 0. That
supersedes the "neither mainnet nor testnet is armed" readings in the 2026-09-29 and
2026-09-12 entries for these two rows. Both tables are now pinned in
`ACTIVATION_MIRRORS` and bound by value by the drift gate, whose parser reads the
literal 9999999999 as `UNARMED`. `checks/issue.js` builds the TICK_FORMAT namespace
warning and the `ISSUE_BRIDGE_ACTIVATION` note from those tables, so the text moves
with the pinned heights. Severity is unchanged: pre-flight still cannot read the
including block's height.

### 2026-10-01 - coin-qualified LIST items and their ISSUE and AIRDROP consumers

Baseline was the prior anchor `500b5d4f`; the reviewed tree is the clean LS-85 lane tip
`93de40d1`. The full diffs under `src/actions/issue/`, `src/actions/airdrop/` and the
unmapped `src/actions/list.js` plus `src/actions/list/` were re-read, and the two mapped
directory pins were derived with `bin/preflight_handler_dirs.js` against that tree.

**ISSUE widens rejection and the client check changes.** At or above
`LIST_TICK_COIN_ACTIVATION`, a fresh, top-level ticker whose case-folded prefix before
the first colon is a configured coin or a reserved future root is refused as
`invalid: TICK (reserved)`. Existing rows, dotted children and caret references keep
their prior treatment. `checks/issue.js` now reads the shared activation helper and
token lookup, raises a blocking `VALIDATOR_SEMANTICS` finding carrying that exact
verdict for a proven fresh create, and declares `ISSUE_TICK_COIN_PREFIX` unverified
when the lookup is unavailable. Mainnet and testnet remain unarmed.

**AIRDROP changes recipient resolution but no client verdict.** Above the same gate,
type-1 LIST entries are filtered to the action chain, coin-qualified ticker ids are
resolved there, foreign-coin entries are ignored, and bare entries retain their
own-chain meaning. This moves the effective recipient set and debit total, both of
which remain server-side and are already declared by `AIRDROP_TOTAL_VS_BALANCE`; no
client finding changes. The LIST handler adds the corresponding item admission and
storage paths, plus the previously reviewed share, transfer, union, address-reference
and fee paths. LIST is still intentionally unmapped because `checks/misc.js` makes no
LIST verdict.

### 2026-09-30 - LIST sharing, transfer, union and shared-edit refusals

The LIST range after the `500b5d4f` anchor was read through indexer develop tip
`d3b305f1`, together with the separate fee change at `95f0176a`. None of the thirteen
mapped handlers changed bytes, including `src/actions/issue/`; the LIST handler remains
intentionally unmapped because `checks/misc.js` makes no client-side LIST verdict.

LIST formats 2 and 3 add SHARE and TRANSFER. Both refuse a non-owner source for the whole
action. SHARE also refuses a union, an already-shared list, or membership over 10,000, and
an edit that would take a shared list over 10,000 is likewise refused whole. Item validity
for create and edit stays per-item. The separate fee change charges LIST_SHARE and
shared-edit base and per-item fees through `createFeesObject`; `FEE_CHARGING_ACTIONS` now
includes LIST so a native payment carries the existing NATIVE_FEE_FORFEIT disclosure.

**Direction: NEITHER for client verdicts.** The client adds disclosures for server-side
state and fee-forfeiture risk, but does not accept or reject a LIST locally. NO CLIENT
VERDICT MOVES.

### 2026-09-30 - DISPENSER, ORDER and SWAP pass the chain's COIN to three gate reads

Baseline was the prior anchor `0773b436`; the reviewed tree is the committed indexer develop
tip `500b5d4f`. Hashing `git archive 77e4f462^ src/actions` with
`node bin/preflight_handler_dirs.js` reproduces all three prior pins, so the whole delta read
here is `77e4f462`, read with `git -C ../xchain-indexer diff 0773b436..HEAD -- <handler>`.
The new pins were derived with `node bin/preflight_handler_dirs.js <indexer> <handler>/`.

**What moved: five gate reads now pass `this.config['COIN']` instead of `null`.** They are
DISPENSER_FRESHNESS_PROVEN_USE (`dispenser/index.js`), DISPENSER_SETTLEMENT_PRICE
(`dispenser/validate_format.js`) and LIST_EDIT_REMOVE (`dispenser/validate.js`,
`order/validate.js`, `swap/validate.js`), so a `<COIN>:<network>` slot in those registry
rows is now honoured before the bare network. Every coin-keyed slot equals its bare network
slot today, so no indexer verdict changes on any network.

**Client mirrors.** `activationThreshold` already resolves `<COIN>:<network>` first with the
bare network as fallback, the same order as the indexer's `resolveThreshold`, and both
tables it reads are now coin-keyed on the indexer side (LIST_REFERENCE_VALIDITY through
`src/db/lists/index.js`). DISPENSER_SETTLEMENT_PRICE is never resolved by the client: it is
an unverified disclosure whose text lists every pinned slot, now matching what the indexer
reads. LIST_EDIT_REMOVE and DISPENSER_FRESHNESS_PROVEN_USE have no client mirror; the
removal sentinel is not judged by Tier 2 and freshness stays under `DISPENSER_ORIGIN_STANDING`
(2026-09-26 entry). The same round's LIST_CHANGE_REMATCH read in `list.js` and the
VOTE callback-usability read in `vote/` sit outside every mapped row and have no mirror.

**Direction: NEITHER, no admission boundary moves in the client. NO CLIENT VERDICT MOVES.**

### 2026-09-29 - review-round indexer edits over six handler directories

Baseline was the prior anchor `c9ba4f9c`; the reviewed tree is indexer develop `0773b436`
plus the review round's uncommitted edits (the paired-change exception, see the anchor
note). `git -C ../xchain-indexer diff --stat c9ba4f9c 0773b436` over every mapped row is
empty, so every change read here is the round's own. Each drifted directory was read with
`git -C ../xchain-indexer diff c9ba4f9c -- <handler>` and `diff HEAD -- <handler>`, and each
pin derived with `node bin/preflight_handler_dirs.js <indexer> <handler>/`.

**SEND, DISPENSE, AIRDROP, DIVIDEND: comment-only.** Each `index.js` changes one comment line,
the path of the sibling install pattern (`dispenser_close.js` to `dispenser_close/index.js`).
No code moves.

**ISSUE: behavioural in mechanism, inert on every current row.** `wire.js` now passes the
chain's COIN, not null, to the four flag-day reads (TOKEN_BRIDGE, TOKEN_POLICY_INHERITANCE,
ISSUE_POLICY_LIST_DETACH, TICK_NAMESPACE), so a per-chain `<COIN>:<network>` entry is
honoured. In all four registry rows every coin-keyed entry equals its bare network entry
(sentinel or UNARMED on mainnet and testnet, 0 on regtest), so no verdict changes on any
network today. The client reads none of these activations: format 7, the tick-namespace
floor and the bridge-policy exclusion are already declared as unverified or warning-only
with "neither mainnet nor testnet is armed", which still holds.

**DISPENSER: refactor plus a node-local fault change, no client-visible rule.** `index.js`
moves the below-gate tracker freshness read into `readLegacyTrackerFreshness` byte for byte,
and its catch now calls `rethrowIfInfraFault`, so a `UTXO_TRACKER_UNAVAILABLE` outage halts
and retries the block instead of committing not-fresh; an RPC error answer or a shape
violation still reads as not fresh. `controller_guard.js` is a comment rewrite (the guard's
payoutLegs are still validated by `runControllerGuard`, already true). Freshness stays under
the existing `DISPENSER_ORIGIN_STANDING` unverified declaration.

**Direction: NEITHER, no admission boundary moves in the client. NO CLIENT VERDICT MOVES.**

### 2026-09-27 - DEPOSIT and WITHDRAW custody controller guards

Baseline was the indexer develop tip `bafc027d`; the reviewed tip is the clean committed
tree at `c9ba4f9c`. The full range was read for `src/actions/deposit.js` and
`src/actions/withdraw.js`, and both pins were derived from those files at the reviewed tip.

The custody gate runs after the existing action validations and before settlement. It runs
the token's `transfer` or `all` controller and SOURCE's own address controller, rejects a
denial, and burns the metered guard gas from SOURCE only on valid settlement. The range also
adds the contract-meta owner-withdraw opt-in for newly deployed contracts. Controller
bindings, contract state, activation at the landing block, guard execution and gas balances
all resolve server-side. The two `checks/misc.js` notes disclose the custody guards and their
gas without claiming a local decision, while the existing WITHDRAW state disclosure remains
the server-side verdict for owner authority and contract state.

**Direction: NEITHER, no admission boundary moves in the client. NO CLIENT VERDICT MOVES.**

### 2026-09-26 - gated list, dispenser, policy and payout validity batch

Baseline was the indexer develop tip `5c581d27`; the reviewed tip is the clean committed
tree at `bafc027d`. The five-commit range was read over each of the ten drifted handler
directories with `git -C ../xchain-indexer diff 5c581d27..bafc027d -- <handler>`. Pins were
then derived with `node bin/preflight_handler_dirs.js <indexer> <handler>/`; `batch/` is the
only mapped directory whose digest does not move.

All admission changes are behind new registry rows with the same deployment table: mainnet
and every testnet key are `UNARMED`, and regtest is active from height or time 0. The
non-gated edits only pass the action block into the gated database reads or preserve the
existing empty-value contract when a gated invalid LIST reference resolves to `null`.

**SEND, DESTROY and MINT.** The three handlers pass `BLOCK_INDEX` into their source and
destination policy lookups. At the token-policy and LIST-validity flag days this makes the
lookup use token and LIST state at the action block and makes a stored invalid LIST behave
as absent. `SEND_RESTRICTIONS`, `DESTROY_RESTRICTIONS` and `MINT_ADDRESS_HEADROOM` already
declare allow/block-list decisions server-side, so no client check moves.

**ISSUE.** Format 5 gains the gated `0` sentinel that detaches ALLOW_LIST or BLOCK_LIST, and
list validation becomes block-scoped and validity-aware. This loosens the edit path where
the detach gate is active. Tier 2 does not reject numeric list fields or attempt to resolve
their state, and its bridge-policy exclusion is already declared server-side, so no client
check moves.

**DISPENSER and DISPENSE.** A gated fresh-address read counts only activity that proves use;
format 2 gains the gated `0` list-removal sentinel; creates and positive refills gain a gated
FIAT settlement-price precondition; and policy list reads treat a gated invalid reference as
absent. Origin freshness, list state and settlement policy remain server-side. The client
change is one `DISPENSER_SETTLEMENT_PRICE` unverified disclosure on FIAT opens and refills,
so the new refusal cannot read as a complete Tier-2 pass. DISPENSE already declares its
settlement match server-side and has no client list verdict, so no DISPENSE check moves.

**ORDER and SWAP.** Create-time maker admission checks the local GET_ADDRESS policy; payout
policy becomes per delivered token at its own flag day; edits gain the gated `0` list-removal
sentinel; and policy reads become block-scoped and validity-aware. `ORDER_RESTRICTIONS` and
`SWAP_RESTRICTIONS` already declare allow/block-list policy server-side, while Tier 2 does
not reject the removal sentinel, so no client check moves.

**AIRDROP and DIVIDEND.** AIRDROP now validates the referenced LIST and token policies at
the action block, and both recipient walkers treat a gated invalid policy-list reference as
absent instead of throwing. The AIRDROP action-detail lookup already receives the LIST row,
so Tier 2 now rejects a non-valid LIST on regtest, where the gate is active from genesis,
and declares the conditional rule elsewhere. Recipient-policy filtering and DIVIDEND debit
remain in their existing server-side declarations, so no DIVIDEND check moves.

### 2026-09-22 (seventh and eighth passes, logged) - the activation-registry W4 and W5 re-anchors, read after the fact

The two re-anchors of 2026-09-15 (seventh pass, `4d5e2d0a` to `c5f9ba85`) and 2026-09-16
(eighth pass, `c5f9ba85` to `4fd091c7`) were written up only in their anchor notes above,
which pointed at a log entry that did not exist. This entry is that read, done on 2026-09-22
against the committed trees, not a copy of the notes.

Pins, each hashed from `git archive <commit> src/actions` by
`node bin/preflight_handler_dirs.js <tree> src/actions/<name>/` (never by hand), for all eleven
rows at all three commits. At `c5f9ba85` five rows moved: `send` `caf45dac` to `fb94d4c1`,
`destroy` `4fcdfcde` to `6f15d0f2`, `issue` `e75a3af1` to `848d23eb`, `dispenser` `fa6a3c6a`
to `7f65cdaa`, `dispense` `7a31e158` to `66b5a180`. At `4fd091c7` only `issue` moved, `848d23eb`
to `9ff550c0`. The other six rows are byte-identical across all three commits. Range read:
`git -C ../xchain-indexer log --name-status 4d5e2d0a..4fd091c7 -- src/actions/`, which reaches
the mapped directories through exactly two commits, `a55d59f4` (W4) and `5b84ef90` (W5), and the
full diffs `4d5e2d0a..c5f9ba85` and `c5f9ba85..4fd091c7` over those directories.

**What moved: how each gate is reached, not what it decides.** Every non-comment change in the
ten W4 handler files and in `issue/wire.js` under W5 replaces a require of a per-flag
`src/<name>_activation.js` module and its own `is<Name>Active(...)` call with
`gateRegistry.activeAt('<name>_activation.<CONSTANT>', network, coin, blockIndex, blockTime)`,
passing the height or the time in the slot the retired predicate read it from and keeping the
coin for the two DISPENSER freshness gates. The only other non-comment change is `dispense/`
gaining `dispense_payment_tally_scale_gate.js`, the old shared
`src/dispense_payment_tally_scale_activation.js` moved into the directory, with its two
requirers (`dispense/context.js`, `dispense/pricing.js`) repointed at it. The W4 anchor note above says the migration retired five modules and
then names ten; ten is the count.

Machine-verified. With both trees loaded against the indexer's own dependencies, each of the
eleven retired predicates (the nine W4 flags the mapped handlers read, and W5's
`isTokenBridgeActive` and `isTokenPolicyInheritanceActive`) was compared with its registry row
at every network (mainnet, testnet, regtest and an unknown name), every coin the freshness
gates key on, and at 0, 1, one below, at and one above each declared threshold: 820 points,
no disagreement. The same grid with the registry read one unit later disagrees at the
thresholds, so the comparison can fail. The moved tally-scale gate exports the same names and
constants, and its two functions agree with the retired copy at 784 points.

**Direction: NEITHER, no admission boundary moves.** No threshold, fee, field, format version,
error string or activation window changed. NO CLIENT CHECK MOVES.

### 2026-09-22 - two comment citations in `issue/` name the controller-bound-tokens spec by its current path

The `issue` pin moves from `9ff550c0` to `b76a638d`, hashed from the committed indexer tree at
`f0c21e31`. The whole diff of `src/actions/issue/` since the `4fd091c7` anchor is two comment
lines, in `controller_binding.js` and `index.js`, that replace the retired
`Controller_Bound_Tokens.md` filename with `xchain-documentation/protocol/controller-bound-tokens.md`.

**Direction: NEITHER, no admission boundary moves.** No code line changed. NO CLIENT CHECK MOVES.

### 2026-09-15 (sixth pass) - `reservedRoots.js` becomes `reserved_roots.js`, one require line in `issue/` follows it

Baseline pin was the `issue` directory digest `41f20369` at `0e53e6c7`; the new pin is
`e75a3af1`, hashed from the committed indexer tree at `4d5e2d0a` with its handlers clean, by
`node bin/preflight_handler_dirs.js <indexer> src/actions/issue/` (never by hand). Range read:
`git -C ../xchain-indexer log --name-status 0e53e6c7..HEAD -- src/actions/` (a log, so the
anchor-consistency check still finds exactly one review command), which is thirteen commits.
Twelve of them touch no mapped directory except `batch/validate.js` and `dispenser/index.js`,
which `e785db5e` edits in a comment citation and `4f781a52` puts back byte for byte (the net
diff of both files over the range is empty). The thirteenth, `cc462708`, renames
`src/consensus/reservedRoots.js` to `src/consensus/reserved_roots.js` and repoints its three
requirers, one of which is `src/actions/issue/issuance_limits.js`: the whole diff of
`src/actions/issue/` over the range is that one require specifier.

**What moved: a file name outside the handler, and the require that names it.** No validity
rule, threshold, fee, field, format version or error string changed; the 53 reserved roots are
the same list read by its new path (`RESERVED_FUTURE_ROOTS: 53` before and after), and the
drift gate's LIST mirror and its fixture builder now spell that path, since the gate fails
closed on a file it cannot read.

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. `checks/issue.js`
mirrors the same rules against the same list.

### 2026-09-14 (fifth pass) - `dispenser` and `dispense` become directories, no flat file beside them

Baseline pins were the flat blobs `39a9c0ee` (`dispenser.js`) and `72ec1eca` (`dispense.js`),
re-read unchanged at `71f3d080`; the new pins are directory digests, hashed from the committed
indexer tree at `0e53e6c7` with its handlers clean, by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/` (never by hand), and each
recomputed independently with the `find | sort | shasum` pipeline above to the same value. Range
read: `git -C ../xchain-indexer log --name-status 71f3d080..HEAD -- src/actions/` (a log, so the
anchor-consistency check still finds exactly one review command), which is three commits and
touches no other mapped directory: `d1c2105c` splits DISPENSER into context, validate,
validate_format, fees, controller_guard and settle parts, `e2748a6f` splits DISPENSE into
context, pricing, pricing_paths and settle parts, and `0e53e6c7` moves both entries to
`<name>/index.js` and points every requirer at them.

**What moved: the file layout, and the naming of steps that were already inline.** The move
commit changes only require specifiers and comments in `src/` (the non-comment lines of its
diff are its 16 rewritten require lines and nothing else). The two split commits move the bodies whole;
the DISPENSE split names three deliberate edits to moved code, each so the split stays
behaviour-neutral: its two loop-body `continue` statements become `return` now that each body
is a function, the FIAT-not-active verdict and the non-FIAT guard read and write the per-row
object the three pricing paths now own, and the caps flag-day is reached through
`isDispenseCapsActive` on the handler. No validity rule, threshold, fee, field, format version
or error string changed.

Machine-verified. Both handlers were loaded through the loader's own `handler_wiring.js`
require at `4759f9eb`, at `e2748a6f` and at `0e53e6c7`, and their prototype surfaces compared
member by member (descriptor, value type, function name and arity): class name and
constructor arity are unchanged, no member is lost, DISPENSER gains 20 and DISPENSE 24 named
step methods, every one non-enumerable as a class method is, and the split and moved trees
are identical (`4759f9eb` is the parent the three commits landed on, and its two flat
handlers are the `71f3d080` blobs). The indexer unit tier reads the same 9585 titles at both
`4759f9eb` and `0e53e6c7` with no outcome moved by these commits (388 passing and 2 pending
across the 29 unit files that require or read either handler, either side), and consensus identity
is unmoved (`55891dfd` armed-map fingerprint, `26ba9cce` rules digest, 33 gates resolved, 0
absent).

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. `checks/dispenser.js`
mirrors the same rules, now spread over the parts of two directories rather than two files.

### 2026-09-14 (fourth pass) - nine handlers become directories, no flat file beside them

Baseline pins were the flat blobs at `a6300a2f`; the new pins are directory digests, hashed
from the committed indexer tree at `71f3d080` with its handlers clean, by
`node bin/preflight_handler_dirs.js <indexer> src/actions/<name>/` (never by hand). Range read:
`git -C ../xchain-indexer log --name-status 1f558d9e..HEAD -- src/actions/` (spelled as a log
rather than the diff command, so the anchor-consistency check still finds exactly one review
command, the one under **Pins taken at indexer commit**), which is the twelve commits that
split ISSUE, MINT, DESTROY, BATCH, SEND, AIRDROP, DIVIDEND, ORDER and SWAP into part files,
move each entry to `<name>/index.js`, and point every requirer at the directory. The range
starts at `1f558d9e` rather than at the older `a6300a2f`, because stack-3 landed in between
and 49 commits touch `src/actions/` across the wider span; `1f558d9e..HEAD` is exactly the
handler-split work and nothing else.

**What moved: the file layout, and in three handlers the naming of steps that were already
inline.** Each handler is now `src/actions/<name>/` with `index.js` and one part per behaviour,
and NO flat `<name>.js` remains, which is the shape this map requires of a directory row (a
flat file beside the directory is refused, since `require('./<name>')` would resolve it first).
No validity rule, threshold, fee, field, format version or error string changed.

Machine-verified, and re-run after the rebase against the landed tip. Both trees were wired
through `wireCoreHandlers` and `wireProtocolHandlers` onto the same stub loader, at
`1f558d9e` (the pre-split tip) and at `71f3d080`, and the registration itself compared
first: 50 handlers register, on the same property names, in the same order, either side.
Then every handler class had its whole prototype surface compared: name, arity, static keys,
and for each member its descriptor (enumerable, writable, configurable), value type,
function name and arity. 47 of the 50 are surface-identical, and no handler LOSES a member
or changes its class name or constructor arity. ISSUE, MINT, DESTROY, BATCH, ORDER and SWAP
are IDENTICAL, member for member and in the same order. SEND, AIRDROP and DIVIDEND gained named step methods
(their monolithic `parse` was cut into them): `constructor` and `parse` are unchanged, every
added member is non-enumerable exactly as a class method is, so no `for...in` or key walk over
an instance sees anything new. At the rebased tip the indexer unit tier runs 9774 passing,
12 pending, 0 failing, and consensus identity is byte-identical to the landed tip's
(`55891dfd` armed-map fingerprint, `26ba9cce` rules digest, 33 gates resolved, 0 absent):
moving a handler between a file and a directory moves no consensus byte.

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. The pre-flight
checks mirror each handler's validity rules, and this is a layout change: the rules are the
same text in a different file. The fee walk now reads every file of a directory handler, so
`createFeesObject` is still found for all twelve fee-charging actions.

### 2026-09-14 (third pass) - `dispense.js`, two comments follow the snake_case twin rename

Baseline pin was the `57e49dd0` blob (`d72fe8c8`), unchanged through `427a0b4c`; the new pin is
`72ec1eca`, hashed from the committed indexer tree at `a6300a2f` with its handlers clean. Range
read: the one commit `a6300a2f` over `src/actions/dispense.js`, whose parent `99ff4ecf` renames
the modules these comments name (spelled as a single commit rather than a range command so the
gate's anchor-consistency check still finds exactly one review command, the one under **Pins
taken at indexer commit**). 2 lines added and 2 removed, in two hunks.

**What moved: two file names inside comments, nothing executable.** One comment names the
table-lifecycle registry as `table_lifecycle.js` instead of `tableLifecycle.js`, and one names
the fills query module as `xchain_price_query.js` instead of `xchainPriceQuery.js`, following
the indexer's rename of those modules to snake_case. No require, validity rule, threshold,
field, format version or error string changed.

Machine-verified. `dispense.js`'s token stream (@babel/parser, comments and whitespace excluded,
token values compared as well as types) was taken at `427a0b4c` and at `a6300a2f`: 2731 tokens on
each side and a residue of 0. The comparator was falsified first on a scratch copy of the new
file: raising the first numeric literal (line 58) from 0 to 1 gave a residue of 1 at exactly
that token, so a zero residue is evidence and not a tool that cannot say no.

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. `checks/dispenser.js`
mirrors the DISPENSE validity rules, not the comments beside them. The refresh exists only so
the hash row follows the handler to its new bytes.

### 2026-09-14 (second pass) - `batch.js`, the probe refusal read through the action loader

Baseline pin was the `5bfa3a7b` blob (`1314812c`); the new pin is `3c6f8204`, hashed from the
committed indexer tree at `57e49dd0` with its handlers clean. Range read: the one commit
`57e49dd0` over `src/actions/batch.js`, whose parent is `ee3a3e05` (spelled as a single commit
rather than a range command so the gate's anchor-consistency check still finds exactly one
review command, the one under **Pins taken at indexer commit**). 5 lines added and 6 removed,
in two hunks.

**What moved: where `batch.js` reads one predicate, nothing it decides.** The module-level
wrapper `probeForbiddenSubAction(action)`, which called `require('./index.js')` at call time to
reach `isBatchProbeForbiddenSubAction`, is removed, and the probe-path guard inside the dispatch
loop now calls `this.actions.isBatchProbeForbiddenSubAction(action)` on the action loader
instance the handler is constructed with. That instance method, added to
`src/actions/index.js`, returns the same module function the wrapper reached, so the refusal is
the same predicate over the same dispatch tables; the change removes an action requiring its own
loader (the load-time cycle the wrapper existed to dodge). The wrapper's comment is restated to
say where the predicate now comes from. No validity rule, no threshold, no field, no format
version and no error string changed.

Machine-verified. `batch.js`'s acorn token stream (comments and whitespace excluded, token values
compared as well as types) was taken at `cf776e32` and at `57e49dd0` with NO normalisation: 2996
tokens before, 2982 after, and the residue is 24 tokens, exactly the two declared edits. 18 removed
tokens are the wrapper function (`function probeForbiddenSubAction(action){ return
require('./index.js').isBatchProbeForbiddenSubAction(action); }`), and at the guard the name
`probeForbiddenSubAction` becomes `this.actions.isBatchProbeForbiddenSubAction` (5 added, 1
removed). The comparator was falsified first on a scratch copy of the new tree, restored byte-exact
by SHA-256: changing the `this.commandLimit = 250` literal to 251 raised the residue to 26 at
exactly that number, so a residue confined to the declared edits is evidence and not a tool that
cannot say no.

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. `checks/batch.js`
mirrors the sub-command rules, not where the handler looks the probe refusal up, and the refusal
set is unchanged. The refresh exists only so the hash row follows the handler to its new bytes.

### 2026-09-14 - `send.js` + `destroy.js` + `issue.js` + `dispenser.js` + `order.js` + `batch.js`, comment labels rewritten

Baseline pin for each of the six was its `bbc1c67c` blob, which is the previous pin
unchanged (`2e49cb32`, `0be98487`, `8c2913f3`, `6d0a9599`, `d87d568a`, `14efa63c`); the new
pins, in table order, are `cd2d8c27`, `10e59bc0`, `60cb6cc8`, `39a9c0ee`, `4a5b7e59` and
`1314812c`, hashed from the committed indexer tree at `9c50f503` with its handlers clean, and
identical for all eleven handlers at the pushed tip `5bfa3a7b`.
Range read: the one commit `9c50f503` over `src/actions/`, whose parent is `bbc1c67c`
(spelled as a single commit rather than a range command so the gate's anchor-consistency
check still finds exactly one review command, the one under **Pins taken at indexer
commit**). 119 lines added and 118 removed across the six: `batch.js` 75/74, `issue.js`
39/39, `send.js` 2/2, and one line each in `destroy.js`, `dispenser.js` and `order.js`. The
other five mapped handlers are byte-identical across it.

**What moved: comment text only.** Internal design and review labels in handler comments
(decision, requirement, finding and acceptance-test tags, spec section and milestone
references, and the rule tags in `send.js`, `dispenser.js` and `order.js`) are replaced by
plain descriptions of the rule each one named, and a few sentences in the same comment
blocks that narrated how the code came to be are restated as what the code does. No
executable line, string literal, number, threshold, field, format version or error string
changed on any of the six.

Machine-verified. Each handler's acorn token stream (comments and whitespace excluded, token
values compared as well as types) was taken at `bbc1c67c` and at `9c50f503` with NO
normalisation, and the two are IDENTICAL: send 2788 tokens, destroy 1532, issue 5779,
dispenser 4755, order 3532, batch 2996. The comparator was falsified first on scratch copies
of the new tree, each restored byte-exact by SHA-256: flipping `packs.length > 0` to `>=` in
`send.js`, adding a space inside the `'invalid: VERSION (unknown)'` error string in
`dispenser.js`, and changing the `this.commandLimit = 250` literal in `batch.js` to 251 each
failed the comparison on exactly that file, at the token naming that operator, string or
number, so a zero is evidence and not a tool that cannot say no.

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. The refresh
exists only so the six hash rows follow the handlers to their new bytes.

### 2026-09-13 (third pass) - all eleven handlers, the M4 code-structure pass

Baseline pin for every row was the `2bd35c36` blob (`efa3cfb5`, `0b4c8890`, `9da46290`,
`99192fbf`, `3cd1dc72`, `b3a784ab`, `2edfeffb`, `9cbf5c44`, `64217726`, `41fc9777`,
`bd8a0885`); the new pins, in table order, are `2e49cb32`, `0be98487`, `4021fa16`,
`8c2913f3`, `6d0a9599`, `d72fe8c8`, `d87d568a`, `ff297dbe`, `ef52e390`, `3405fa19` and
`14efa63c`, hashed from the M4 indexer tree at `c6242000` with its handlers clean, and unchanged at
`6ee8615c`, whose one commit touches no mapped handler. Range
read: `git -C ../xchain-indexer diff origin/develop..HEAD -- src/actions/` restricted to
the eleven mapped files, with `origin/develop` at `2bd35c36` (spelled by name so the gate's
anchor-consistency check still finds exactly one review command, the one under **Pins
taken at indexer commit**). 38 lines added and 26 removed across the eleven, from five
commits: the file renames, the method renames, the logger rewrite, a test-file rename that
reached a comment, and a comment merge.

**What moved: three declared mechanical transformations, nothing else.** (1) A relative
`require` re-aimed at a renamed module: `dispenser.js` and `dispense.js` now read
`../chain/dispenser_divergence_metrics.js` for `../chain/dispenserDivergenceMetrics.js`.
(2) A private method losing its underscore: `dispenser.js` declares and calls
`logStaleFreshness` for `_logStaleFreshness`, a name no other file calls. (3) Every
`console.*` call rewritten onto the observability logger (`console.log(` becomes
`getLogger().info(` with the message text unchanged; 19 sites: five in `dispenser.js`,
three each in `order.js` and `swap.js`, one in each of the other eight), plus the one
`const { getLogger } = require('../observability/index.js');` import the rewrite inserts
per file. Every other changed line is inside a comment (`batch.js` names
`setActionParamHandler` and a snake_case test file; `swap.js` gains one comment line). No
validity rule, no threshold, no field, no format version and no error string changed on
any of the eleven.

Machine-verified, because a rename and a logging rewrite are exactly where a real change
could hide. Each handler's acorn token stream (comments and whitespace excluded, token
values compared as well as types) was taken at `2bd35c36`, normalised by those three
transformations as the M4 codemods' own maps declare them (the rename-files plan, the
rename-methods `renamed` list, and the console-to-logger level map with its per-file site
counts, which had to match) and by nothing else, then compared with the M4 tip. Residue is
ZERO on all eleven: send 2778 tokens, destroy 1522, mint 1844, issue 5769, dispenser
4745, dispense 2720, order 3522, swap 3252, airdrop 2309, dividend 1797, batch 2986, each
pair hashing to one value. The comparator was falsified first: flipping `packs.length > 0`
to `>=` in a scratch copy of the new `send.js` and adding a space inside the
`'invalid: VERSION (unknown)'` error string in `dispenser.js` each reported exactly one
residue token naming that operator or string, and restoring one un-rewritten
`console.log` reported 306, so a zero is evidence and not a tool that cannot say no.

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. The logger
calls are the status lines each handler prints after its verdict is already decided, and
the renamed method is the log-only freshness diagnostic; neither is an input to validity.
The refresh exists only so the hash rows follow the handlers to their new bytes.

### 2026-09-13 (second pass) - `send.js` + `airdrop.js`, the comment-merge commits

`send.js` moves from `22efd8bf` to `efa3cfb5`, `airdrop.js` from `49f1b498` to
`64217726`. Both pins were `e8ae831e` blobs, and each handler was touched exactly once
since, by `577c4966`, one of six `docs(...)` commits that merged the explanation back
onto comment lines an earlier scrub had rewritten. Those commits are on the pushed head
this pass re-anchors to, so both new pins are plain blobs of the anchor. Range read:
`git -C ../xchain-indexer diff e8ae831e..origin/develop -- src/actions/send.js
src/actions/airdrop.js` (spelled against `origin/develop` rather than against `HEAD` so
the gate's anchor-consistency check still finds exactly one review command, the one under
**Pins taken at indexer commit**).

**What moved: comment text, nothing executable.** Four hunks, three in `airdrop.js` and
one in `send.js`, and every changed line in all four is inside a comment. `airdrop.js`
restates why `recipients` and `approved` are Sets rather than arrays and what the
XCHAIN-mode fee debit below them is for; `send.js` restates the conditional-handoff
paragraph in the present tense and spells out that leg consolidation by (DESTINATION,
TICK) is what closes the split-into-many-small-sends bypass. No validity rule, no
threshold, no field, no format version and no error string changed on either handler, so
no `checks/` module owes a change.

Machine-verified as well as read, because "I read it and it was only comments" is the
claim this gate exists to distrust. Each handler's acorn token stream, which excludes
comments and whitespace by construction and compares token values as well as token types,
is identical across the change: `send.js` 2776 tokens before and after, `airdrop.js` 2307,
each pair hashing to one value. The comparison was itself falsified before it was trusted,
by flipping `packs.length > 0` to `>=` in a scratch copy of the new `send.js`: it reported
that operator as the first differing token, so an identical stream is evidence rather than
a tool that cannot say no. The indexer working tree was clean at the time, so the hashed
bytes are committed bytes and not a local edit.

### 2026-09-13 - `issue.js` + `dispenser.js` + `dispense.js` + `batch.js`, the M3 feature-directory move

Baseline pin for all four rows was the `e8ae831e` blob (`7c9ba429`, `9b66a86d`,
`52c8e9ff`, `212fcc13`); the new pins are `99192fbf`, `3cd1dc72`, `b3a784ab` and
`bd8a0885`. Range read: `git -C ../xchain-indexer diff origin/develop..HEAD -- src/actions/issue.js
src/actions/dispenser.js src/actions/dispense.js src/actions/batch.js` (`e8ae831e` was
`origin/develop` on the day this entry was written, and is an ancestor of the anchor now
in force; spelled by name here so the gate's anchor-consistency check still finds exactly
one review command, the one under **Pins taken at indexer commit**).

**What moved: nothing executable.** Every changed line in the four handlers is a
relative `require` re-aimed at a module that moved under a feature directory, or a
comment naming that module's old path. `issue.js` now reads `../consensus/reservedRoots.js`
and names `actions/execute/index.js`; `dispenser.js` and `dispense.js` read
`../chain/dispenserDivergenceMetrics.js`; `batch.js` reads `../consensus/fault_guard.js`
and reaches the loader as `./index.js` instead of `../actions.js`. Each pair resolves
to the same module as before. No validity rule, no threshold, no field, no format
version and no error string changed on any of the four.

**Direction: NEITHER, no admission boundary moves.** NO CLIENT CHECK MOVES. The
mirrored logic in `checks/issue.js`, `checks/dispenser.js` and `checks/batch.js` is
untouched and still mirrors the same rules; the refresh exists only so the hash rows
follow the handlers to their new bytes.

**Two seams the move did touch, both repaired in the same change set and not
client-visible.** The gate's own fee-quote leg read the loader at `src/actions.js`,
which is now `src/actions/index.js`; and `deriveFeeChargingActions` walked
`src/actions/` with a flat `*.js` readdir, which silently drops every handler that
became a directory. Both are fixed in `bin/check-preflight-drift.js`, the second so
that a dropped handler can never again read as "charges no fee": falsified by
restoring the flat walk, which reds the gate naming XBRIDGE as an SDK entry with no
indexer caller.

### 2026-09-13 - `dispenser.js` + `order.js` + `swap.js`, the EXPIRATION representability bound

Baseline pin for all three rows was the pushed `origin/develop` blob (`22634d97`,
`870a0a5f`, `1d9493a2`); the new pins are `ca0b1d13`, `3bfe764c` and `927a2773`.
Range read: `git -C ../xchain-indexer diff origin/develop..HEAD -- src/actions/dispenser.js
src/actions/order.js src/actions/swap.js`, which is 21 added lines and not one removed
or changed one: the same seven-line block in each handler, plus the two things it
reads, `exceedsUnsignedColumn` in `src/utility.js` and `config['INTEGER_FIELDS']` in
`src/config.js`. Nothing else in the three handlers moved, so this review covers the
whole of what the pins now carry.

**The rule.** An `EXPIRATION` outside `[0, 18446744073709551615]` (the field's
`INTEGER_FIELDS` entry, the BIGINT UNSIGNED ceiling) is `invalid: EXPIRATION (format)`.
The block sits immediately after the existing integer-format check and before every
format-gated rule, guarded by `isNull` alone, so it binds on the create and on the
format-2 edit alike, and skips format 1, which carries no such field. **Direction:
WIDENS rejection.** What it replaced was worse than a rejection rather than milder
than one: an otherwise valid payload normalized to a NULL expiration on the way to
storage, which is an escrow or a dispenser that never expires.

**The client owed a mirror, and it is an error.** `checks/trading.js` (ORDER, SWAP)
and `checks/dispenser.js` read `EXPIRATION` with no bound at all, so pre-flight
answered "valid" for a payload every node now refuses. Both modules gain
`checkExpirationRange`, raising `VALIDATOR_SEMANTICS` at severity error, which that
code certifies as local and therefore non-overridable. Error rather than warning
because the rule rides no activation table: unlike the dispenser-family and
amount-representability rules this map holds at warning, its verdict is identical on
every plane at every height, which is this map's standing test. The negative half is
refused even by a node that predates the bound, which reads a negative expiration as
`invalid: EXPIRATION (past)` further down the same handler; only the above-ceiling
half is new, and the transitional window for it is one fleet roll of a value no
honest composer produces.

**Exactly as wide as the handler, and no wider.** Three deliberate non-claims:

- The predicate is vendored whole into `preflight/numeric.js` as
  `exceedsUnsignedColumn`, including the part that reads like a defect and is not:
  it answers false for any spelling it cannot prove out of range, so a value the
  chain accepts today keeps its verdict and the mirror cannot become stricter than
  consensus.  
- The ceiling is a decimal digit STRING in `preflight/constants.js`
  (`EXPIRATION_MAX`), never a number. Through a double the largest storable
  expiration and the first unstorable one are the same value, so a numeric literal
  would refuse the largest legal expiration. The boundary pair is asserted in both
  directions, and the suite pins the collapse itself so the reason cannot be
  forgotten.  
- A non-numeric or fractional `EXPIRATION` is left alone here. The handler refuses it
  with the same error string one check earlier, but through `isNumeric`/`isInteger`,
  which this block does not mirror; claiming it here would be a verdict the
  predicate cannot prove. So is an expiration that is merely in the past: the tip it
  is measured against is server-side, which is what the existing `EXPIRY_IN_PAST`
  notice already says.

Pinned by `test/unit/preflight/expiration_representability.test.js` (33 cases): the
boundary pair at the predicate and through a full report, negative and zero, the
exponent branch, the unprovable family, and every action and format that carries the
field, create and edit, ORDER, SWAP and DISPENSER.

### 2026-09-12 (second pass) - `issue.js` re-read against the pushed `97e7ae1f`, and the caret TICK

The drift gate was red on a LOCAL run with `src/actions/issue.js` reading `3744f957`
against the pinned `75a86a10`, and the anchor reported unreachable. Both findings
have one cause and it is not a handler change: the sibling checkout sat on the
platform's twin lineage (local `develop` `85c61af7`, five commits that never reached
origin), while `97e7ae1f` had by then been pushed and IS `origin/develop`. Against
the pushed tree the map was, and is, exactly in sync: all eleven rows, the fee-quote
seam, `MAX_REFILLS`, `CANONICAL_CARET_ID`, `RESERVED_FUTURE_ROOTS` (53) and the three
gas schedules. So NO ROW MOVED and the anchor stands; the recipe for reproducing that
verdict is in the anchor note above.

**The paired review, done against the content that differs.** The whole difference
between the pinned blob and the local twin is three comment hunks in `issue.js`
(`git -C ../xchain-indexer diff origin/develop..HEAD -- src/actions/issue.js`): the
reserved-tick paragraph reworded from "an exact-case indexOf would let `ISSUE btc`
through" to "the check used to be an exact-case indexOf", the regtest-exemption
paragraph reworded the same way, and two internal tracker id tags the public scrub
strips.
Not one executable line differs, so no validity rule moved and no client twin is
owed. Every rule the first 2026-09-12 entry mirrored was re-checked against the
handler and stands: the case-folded reserved list (`issue.js:403`), the gas tick off
BTC (`issue.js:433`), the tick-namespace floor and the reserved roots
(`issue.js:472-483`) and the four format-7 field rules (`issue.js:828-888`), against
`checks/issue.js` `checkTickRules` / `checkBridgeOptIn` and, since row 19 of the
bridge build, `validator.js`'s own `LOCK_BRIDGE` / `BRIDGE_CHAINS` / `MIN_DEPTH`
rules. The other mapped handlers are byte-identical across both lineages.

**One client rule DID move, in the other direction: the caret TICK.** Re-reading the
handler for this review surfaced a place where the SDK was stricter than consensus.
`validateTickName` refused EVERY `^`-led ISSUE TICK on every format, and the handler
refuses no such thing: it validates a caret TICK as an id (`issue.js:349`, non-numeric
is `invalid: TICK (id)`; `issue.js:361`, a dot in the id is `invalid: TICK (caret
dot)`) and then resolves it through `getTickerId` exactly as it resolves a spelled-out
name, which is what `issue.js:848-853` says outright for format 7 and what
`issue.js:472-483` assumes when it exempts a caret from the four-character floor. The
SDK was therefore refusing edits the chain accepts, and `src/utils/tick_resolver.js` holds
`ISSUE.TICK` out of the compaction set for that reason alone.

The validator now judges a caret ISSUE TICK as a reference, GATED BY FORMAT, because
the chain's answer is format-dependent in exactly one place:

- every format: a non-numeric id, and a `.` inside the id. Both are refused before the
  handler branches, so both are refused here on every format. The caret-dot rule was
  previously argued as covered by the blanket refusal ("strictly stronger"); with the
  blanket gone it is mirrored directly, which is the stronger arrangement anyway.
- formats 6 and 7 only: the id must be canonical (`/^[1-9][0-9]*$/`, the vendored
  `CANONICAL_CARET_ID`). Resolution is canonical-only (`xchain-indexer/src/db/index_tables.js:375`
  hands only that form to SQL, and only for a row that exists), and those two formats
  refuse an unresolved tick outright (`issue.js:782` and `issue.js:828`, `invalid:
  TICK (unknown)`). Below the token-bridge activation format 7 is `VERSION (unknown)`
  instead, so the refusal holds on every plane at every height and an error here
  false-blocks nothing.
- formats 0 to 5: NOT refused, deliberately. The handler falls through to
  `createToken` there and the ISSUE lands valid (with a NULL ticker id, the defect the
  caret-dot rule closed one shape of), so a client error would refuse an action
  consensus accepts, the false-block invariant this validator's non-ISSUE ticker
  branch already declines to break.

`VERSION` is auto-selected downstream, so the gate recovers formats 7 and 6 from the
fields only they carry (`BRIDGE_CHAINS` / `MIN_DEPTH` / `LOCK_BRIDGE`, and the
controller fields); anything undecidable takes the permissive branch, which is the
safe direction. Pinned by `test/unit/issue_tick_ref.test.js` (21 cases, both directions
per format) plus the two amended cases in `test/unit/validator.test.js` and the ISSUE
cases in `test/unit/ticker_id_equivalence.test.js`. Pre-flight needed no change:
`checks/issue.js` already reads the RESOLVED name for the subasset rule and already
exempts a caret from the namespace floor. The explorer's own `getToken` must resolve
`^<id>` for the Tier-2 row lookup to see such a token at all; that is server-side and
outside this map.

### 2026-09-12 - `issue.js` + `destroy.js`, against indexer HEAD `97e7ae1f` (the bridge landing)

Baseline pin `62c8d7c7` for both. Range read:
`git -C ../xchain-indexer diff 62c8d7c7..97e7ae1f -- src/actions/issue.js src/actions/destroy.js`,
plus the three modules the diff adds (`token_bridge_activation.js`,
`token_policy_activation.js`, `tick_namespace_activation.js`) and `reservedRoots.js`.
(Since W4 of the activation registry, `tick_namespace_activation.js` is the registry row
`tick_namespace_activation.TICK_NAMESPACE_ACTIVATION` in `src/protocol_changes/gates_3.js`.)
This is the base bridge spec and the token bridge spec landing on the indexer side.
Both handlers owe client changes, and one constant does too: `XBRIDGE` joins
`FEE_CHARGING_ACTIONS`, because `xbridge.js` charges through `createFeesObject` on
the lock and burn legs a client composes (the settle legs are system-injected and
never reach pre-flight); the fee seam reported it missing, exactly the BET shape.

**Three activation tables, and which side of each the client stands on.**
`TOKEN_BRIDGE_ACTIVATION` (ISSUE format 7, XBRIDGE v3/v4) and
`TICK_NAMESPACE_ACTIVATION` (the four-character floor and the reserved roots) both
hold mainnet and testnet at the house sentinel (9999999999) with regtest at 0;
`TOKEN_POLICY_INHERITANCE_ACTIVATION` the same. So the rule every entry below turns
on is the one this map has applied since the leg-amount review: a rule that binds
on one plane and not another is a warning or a declaration, never an error, unless
its verdict is the same on EVERY plane at EVERY height. Several of this landing's
rules are exactly that, and those are mirrored as findings.

**`issue.js` - REAL changes, four client checks moved.**

1. *Reserved names, case-folded (unconditional).* `RESERVED_TICKS` (the coin roots
   plus the gas tick) was matched by exact-case `indexOf`; it is now matched against
   the UPPER-CASED tick, so `ISSUE btc` is refused where it was accepted. The regtest
   exemption narrows from the whole check to the gas tick alone, and `IS_GENESIS` is
   exempt (a system-injected path no broadcast carries). **Direction: WIDENS
   rejection**, on every plane and at every height (measured zero rows for every
   case variant, so no replayed verdict moves). `checks/issue.js` had no reserved
   check at all ("reserved-TICK tables are internal"). It gains one: a `TICK_FORMAT`
   warning (the code is not error-certified) for a reserved name, with the gas tick's
   exemption decided from the explorer's chain code (regtest) and the vendored GAS
   address (the source), and declared as `ISSUE_GAS_TICK` when no chain code is
   configured. A coin root needs no plane to be refused.

2. *The gas tick off BTC (unconditional).* `invalid: TICK (BTC-only)` was keyed on
   `NETWORK != regtest`; it is now refused off BTC from every source on every network,
   because off BTC the gas tick's supply is the shadow of an escrow only the bridge's
   settle leg may create. **Direction: WIDENS rejection** (regtest only; no off-BTC
   broadcast history exists elsewhere). Mirrored as a `TICK_FORMAT` warning keyed on
   the chain code, after the reserved check in the handler's order, so the warning
   names the verdict the chain gives first.

3. *Tick namespace (activation-keyed, creation-only).* At/above the flag-day a NEW
   top-level name shorter than four characters is `invalid: TICK (length)` and a name
   on `RESERVED_FUTURE_ROOTS` is `invalid: TICK (reserved)`, reserved winning when a
   name is both; an existing row is untouched (the handler probes for one first), a
   `^id` reference is never short, and a dotted child is measured on its own full
   length. **Direction: WIDENS rejection**, but only where armed, which is regtest.
   Mirrored the way the dispenser GIVE_AMOUNT rule is: a `TICK_FORMAT` warning that
   names the condition and the unarmed planes, raised only for a fresh create (the
   row lookup says so), declared as `ISSUE_TICK_NAMESPACE` when the lookup is down
   and the name is short or listed. The floor (`MIN_NEW_TOP_LEVEL_TICK_LENGTH`) and
   the 53 roots are vendored into `constants.js`. The floor lives in `issue.js` and
   so is under this row's hash; the roots live in `src/consensus/reservedRoots.js`, which NO
   mapped hash covers, so a change there moves the vendored list by hand until the
   drift gate grows a by-value seam for it (owed, noted in the constant's comment).

4. *ISSUE format 7, the bridge opt-in.* New format `VERSION|TICK|BRIDGE_CHAINS|
   MIN_DEPTH|LOCK_BRIDGE|MEMO`, admitted only at/above `TOKEN_BRIDGE_ACTIVATION` and
   otherwise `invalid: VERSION (unknown)`. Above it: an unknown tick is `TICK
   (unknown)` (format 7 edits, never creates); the RESOLVED name may not be dotted
   (`subassets are not bridgeable yet`, judged on the row's tick so `^id` cannot
   slip a subasset in); every `BRIDGE_CHAINS` entry, upper-cased and NOT trimmed,
   must be a chain coin other than this one, with `-` the sentinel for none and
   empty meaning unchanged; `MIN_DEPTH` is digits only; `LOCK_BRIDGE` joins the LOCK
   field list (0/1, cannot-unset). Every one of those refusals holds on every plane:
   below the activation the whole format is refused, above it each rule refuses on
   its own, so they are FINDINGS. The unknown tick is a `TOKEN_NOT_FOUND` error
   (network, overridable; universal skips ISSUE because format 0 creates, and this is
   the one format that cannot). `BRIDGE_CHAINS`, `MIN_DEPTH` and `LOCK_BRIDGE` are
   `VALIDATOR_SEMANTICS` errors (local), the class the static validator's own field
   rules land in; they run before the row lookup gate so a down explorer does not
   hide them. The subasset refusal is a `TICK_FORMAT` warning. The activation itself
   is declared as `ISSUE_BRIDGE_ACTIVATION`, since a client cannot read the height.

   Not mirrored, and declared as `ISSUE_BRIDGE_POLICY_EXCLUSION`: the `(locked)`
   refusals of a later `BRIDGE_CHAINS` / `MIN_DEPTH` edit under `LOCK_BRIDGE=1`, the
   opt-in refused on a token with a controller binding or an allow/block list
   (`policy-bound tokens are not bridgeable yet`, the list half lifting at policy
   inheritance behind an `XPOLICY_MAX_MEMBERS` ceiling), and the mirror rule that a
   bridgeable or bridged token cannot take a list or a binding on formats 0/5/6
   (`bridged tokens cannot be policy-bound yet`). All of them read row state
   (bindings, list membership, the lock, the `bridged` bit) the explorer's token
   document does not serve.

   Not client-visible: `IS_GENESIS` exemptions on every rule above (no broadcast
   carries the flag), and the fee-side comment edits. The owner gate is unchanged and
   already covers format 7.

**`destroy.js` - REAL change, one client check moved.** Two unconditional refusals
after the tick-exists check, on every leg: the gas tick off BTC is `invalid: TICK
(use XBRIDGE v1)` and a bridged copy `<ORIGIN>.<NAME>` (exactly two parts, a
non-empty name, a prefix that is a chain coin other than this one, per
`utility.parseBridgedTick`) is `invalid: TICK (use XBRIDGE v4)`. A burn here would
strand the escrow the supply shadows on the origin chain. **Direction: WIDENS
rejection**, on every plane and at every height (no such row can exist before the
bridge creates one, so no replayed verdict moves). `checks/send.js` (DESTROY) gains
both as `TICK_FORMAT` warnings keyed on the explorer's chain code, judged per leg,
and declared as `DESTROY_BRIDGE_SUPPLY` when no chain code is configured. SEND is
untouched on both sides.

**What the static validator now covers.** `src/config.js` `LOCK_FIELDS` lists
`LOCK_BRIDGE`, and `src/protocol/validator/field_rules_final.js` carries the format-7
`BRIDGE_CHAINS` and `MIN_DEPTH` field rules, so the pre-flight checks above are no
longer the only client-side judge of those fields. The `VALIDATOR_SEMANTICS` findings
here and there agree by construction (both call `isValidLockValue`).

Anchor moves to `97e7ae1f`. Tests: `test/unit/preflight/bridge_tick_rules.test.js`.

### 2026-09-11 (second pass) - `dispenser.js`, against indexer HEAD `62c8d7c7`

Baseline pin: the amount-representability content (`88f4efaf` plus `e3398122`).
Range read: `git -C ../xchain-indexer diff 88f4efaf..62c8d7c7 -- src/actions/dispenser.js`,
minus the one-token timestamp edits the entry below already reviewed.

**`dispenser.js` - REAL change, no client change owed.** One hunk, on the v0
create path's origin-standing exception. Where the handler asked the UTXO tracker
for the GET_ADDRESS's first appearance it now passes a `strictShape` flag,
resolved from `dispenser_freshness_shape_activation` on THIS chain's block index
(the tracker client has no block context, so the handler supplies the verdict).
At or after that flag-day a non-null answer that carries no numeric height
throws, the existing catch reads it as not fresh, and the exception is refused;
below it that answer is the legacy null, which grants the exception as before.
Nothing on the wire, no field, no error string and no ordering changed; the
outcome differs only when the tracker returns a shapeless row, which a client
cannot observe. `checks/dispenser.js` already declares
`DISPENSER_ORIGIN_STANDING` unverified because the origin-standing /
UTXO-freshness gate is server-side, and that declaration covers this change
exactly. Re-pinned; anchor moved to `62c8d7c7` in the same edit. `dispense.js`
and the nine rows below are byte-identical between `e3398122` and `62c8d7c7`
(the gate reported only this row).

### 2026-09-11 - nine handlers, against indexer HEAD `88f4efaf` plus its paired change

Baseline pin `d362079e` for all nine. One change, nine call sites, and the
answer is the same on every row: **no mirrored rejection ships, and one declared
aspect does.**

**What moved on the indexer side.** `utility.isValidAmountFormat(decimals,
amount)` gained an optional third parameter, the including block's consensus
timestamp, and a new module keyed to it. Supplying the timestamp opts the call
into an AMOUNT-REPRESENTABILITY rule: the amount text must be a plain unsigned
decimal numeral, digits with at most one point, whose significant integer part
fits the ledger aggregation's integer capacity. The defect it closes is that the
legacy body validates TEXT through `isNumeric`, which accepts the whole
JavaScript number grammar, so `5e-19` passed at 18 decimals (its "fraction" is
the four characters `e-19`, well inside 18) and the ledger then credited
`1e-18`, a different number from the one that was validated; `1e-1` passed on an
INDIVISIBLE tick and credited `0`; and a 43-digit integer passed and overflowed
the aggregation the supply sums cast to. Hex, binary, signed, trailing-space and
bare-point spellings went the same way. Leading zeros and trailing fractional
zeros stay valid, because they are exactly representable.

The nine drifted rows are `send.js`, `destroy.js`, `mint.js`, `issue.js`,
`dispenser.js`, `order.js`, `swap.js`, `airdrop.js` and `dividend.js`. On every
one of them the whole diff is the same one-token edit, the block's consensus
timestamp added as the third argument at 14 call sites (plus `dispenser.js`'s
fiat call, which forwards it through `isValidFiatFormat`). No predicate, no
error string, no field and no ordering changed on any row. `dispense.js` and
`batch.js` are untouched and keep their `d362079e` pins. Five handlers outside
the map take the same edit (`attest.js`, `bet.js`, `callback.js`, `deposit.js`,
`withdraw.js`); they are unmapped rows and no client check covers them.

**Direction: this NARROWS acceptance, never widens it.** The gate is an early
`return false` placed ahead of the untouched legacy body, so it can only reject
more. That makes the "byte-identical replay below the threshold" claim
mechanical rather than a review judgement, and it puts the client-side risk
squarely on the false-PASS side: a pre-flight that says valid for an amount the
chain now rejects.

**Nothing is mirrored as an error, and the activation table is why.** Mainnet
and testnet are BOTH on the unarmed house sentinel (9999999999, year 2286);
only regtest runs the rule from genesis. So on every plane a client broadcasts
to, the chain still accepts the whole non-numeral family, and a client that
rejected it would block a broadcast consensus would have taken. That is the
SDK-stricter-than-consensus false block this map's contract forbids, and
`src/protocol/validator.js` records this SDK shipping exactly that regression once
already. It is also the road the two entries below took for
`LEG_AMOUNT_CONSOLIDATION` and `GATED_HANDOFF_REF`, for the same reason: a
pre-flight cannot read the activation state of a block that does not exist yet.

**What IS owed is a declaration, on the three modules that judge amount
format.** `checks/mint.js` (mint AMOUNT), `checks/issue.js` (MAX_SUPPLY) and
`checks/dispenser.js` (the Format-0 create amounts) each call
`numeric.isValidAmountFormat` and each now files an `AMOUNT_REPRESENTABILITY`
unverified aspect naming the rule, the credited-number defect it closes, and
the unarmed planes. `checks/trading.js`, `checks/airdrop.js`,
`checks/dividend.js` and `checks/send.js` file nothing new: none of them does a
decimals-aware amount-format check, so none of them ever returned the verdict
this rule changes, and `checks/send.js` already declares the neighbouring
leg-amount rule. `checks/batch.js` has no amount-format logic at all.

`src/preflight/numeric.js` and `src/utils/utility.js` keep the LEGACY two-argument
rule verbatim and now say so in place, with the condition for changing that:
mirror the rule as a real rejection only once mainnet is armed, and only
alongside an activation source this SDK can actually read. Until then the
vendored copy is parity with the indexer's legacy path, which the indexer
preserves byte-for-byte below the threshold, so the cross-service parity suite
stays green by construction rather than by coincidence.

Anchor moves to `88f4efaf`; see the anchor note above for why the pins are that
head plus the paired change.

### 2026-09-09 - `batch.js` + `dispense.js`, against indexer HEAD `d362079e`

Neither owes anything: every change since `8778008d` is a comment. The
mainnet genesis arm (the 2026-09-09 ruling that armed the identity gates at
mainnet block 0) reworded the comments that described mainnet as unarmed.
`batch.js` now says the weight loosening applies on mainnet from block 0 rather
than "while the flag is unarmed on mainnet"; `dispense.js` now describes the
pre-`dispenser_give_amount_activation` zero-divisor and coerced-zero paths as
legacy-only history rather than live mainnet behaviour. Executable code is
byte-identical to the `8778008d` pins, verifiable with
`git -C ../xchain-indexer diff 8778008d..d362079e -- src/actions/batch.js
src/actions/dispense.js`. The client checks, the weight table and the
conformance vectors are unchanged: the arm moves activation values, not
validity rules, and the checks already model the armed rule as the only rule.

### 2026-09-08 (second pass) - `batch.js`, against indexer HEAD `8778008d`

`batch.js` owes nothing: the only change since `717e7abe` rewrites the two
comments about the format-4 (chunk-carrier) DEPLOY weight discount. They used to
justify the discount by "a carrier runs no constructor", which stopped being true
at `DEPLOY_DEFERRED_ASSEMBLY` (the carrier that completes a chunk group now runs
the constructor); they now name the real bound, the per-name cap of one `DEPLOY`
per batch, which `checkCommandCap` in `checks/batch.js` already mirrors. Executable
code is byte-identical to the `a505347a` pin, verifiable with
`git -C ../xchain-indexer diff 717e7abe..8778008d -- src/actions/batch.js`.
The client-side weight table and the conformance vectors are unchanged.

### 2026-09-08 - `batch.js`, against indexer HEAD `717e7abe`

`batch.js` owes nothing: the only change since `0d7074ad` is one comment line
above the VM action weights, which now cites the 2026-08-14 cost-measurement
report by name instead of by a repository path. Executable code is
byte-identical to the `a505347a` pin, verifiable with
`git -C ../xchain-indexer diff 0d7074ad..717e7abe -- src/actions/batch.js`.
The other four handlers that moved in the same range (`attest.js`,
`deploy.js`, `deploy_chunk.js`, `rollcall.js`) are not mapped rows.

### 2026-09-06 (second pass) - `send.js` + `dispense.js`, against indexer HEAD `0d7074ad`

Read `18954ab3..0d7074ad` over both handlers plus the two activation modules the
diff adds, `gated_handoff_ref_activation.js` and
`dispense_payment_tally_scale_activation.js` (since W4 of the activation registry:
the registry row `gated_handoff_ref_activation.GATED_HANDOFF_REF_ACTIVATION` in
`src/protocol_changes/gates_2.js`, and `src/actions/dispense/dispense_payment_tally_scale_gate.js`).
Both are flag-day gated with
mainnet on the unarmed house sentinel (9999999999) and testnet/regtest from
genesis, so both reviews turn on the same question the leg-amount entry below
turns on: what a client may assert when the rule binds on one plane and not on
another.

`send.js`: the gated-SEND handoff gate matched the sibling MESSAGE's DESTINATION
by raw wire compare. Siblings hold wire parameters with no address-reference
resolution, and MESSAGE.DESTINATION is compaction-eligible while SEND.DESTINATION
is multi-valued and never compacted, so a BATCH(SEND, MESSAGE) to an already-
indexed recipient spells the same address two ways and the gate recorded
`invalid: gated token transfer requires key handoff message` while the fee was
spent and the key envelope published. Above the flag day a caret-spelled sibling
destination resolves through `resolveAddressRefChecked` before the compare,
fail-closed on a rejected reference and on a value still caret-prefixed after
resolution.

**Direction: this NARROWS rejection**, the dangerous side. A correctly formed
gated transfer the chain rejected for spelling is now accepted, so any client
still predicting that rejection is a false block. `checks/send.js` predicts
nothing of the kind: the handoff has been a declared aspect
(`SEND_RESTRICTIONS`) since PC-29 made it conditional, never an error, and
`checks/batch.js` does not pair sub-commands at all. So no false block exists and
no error is owed.

**What IS owed is a declaration, because this SDK is the composer that triggers
the defect.** `addressRefFields.js` lists MESSAGE.DESTINATION as single-valued
with no `noCompact`, and the batch builder resolves sub-actions with compaction
on by default, so an SDK-composed gated handoff carries exactly the spelling that
pairs only where the flag day is armed. Mainnet is unarmed, so on the plane most
clients broadcast to, that transfer still fails and pre-flight still passes it.
`checks/send.js` gains `GATED_HANDOFF_REF`, an unverified aspect naming the
spelling-dependence and the unarmed plane. It stays a declaration for the reason
the entry below states: the pairing depends on the activation state of the block
that will carry the action, which pre-flight cannot read, and mirroring the wire
compare as an error would reject on testnet and regtest what those planes accept.
Nothing about the SDK's wire behaviour changes here: `addressRefFields.js` is
untouched on both sides and their byte-identical conformance test still holds.

`dispense.js`: the non-batch payment tally ran at a fixed 8 dp. `COIN_AMOUNT`
carries the SEND trigger's own amount, denominated in the sent tick, and a tick
may be issued with up to 18 decimals, so both ends of the tally rounded. Below
half a satoshi a charge rendered as zero, the pool never drained and every
dispenser behind the paid address filled off one payment; just above it a charge
rounded up and a sibling dispenser the buyer had paid for was refused. The tally
now runs at the tick's own scale (18) for a token-denominated, non-batch payment.
The BATCH pool and native-coin triggers stay at 8 dp, and the row's rendered cost
keeps the legacy 8 dp width wherever that width is exact.

**Direction: BOTH, and neither reaches the client.** The over-issuance half
widens rejection (extra fills that settled are refused) and the over-charge half
narrows it (a refused sibling now settles), which is why it is gated at all. But
`checks/dispenser.js` cannot see either: pre-flight is handed an action string
naming one dispenser, and `COIN_AMOUNT` appears nowhere in `src/preflight/` because
the payment is a transaction output that does not exist yet. The three checks
DISPENSE does run (dispenser exists, resolved state is open, give-remaining covers
one fill) all read the GIVE side, which this change does not touch, and the
stored-price warning is a warning. **Nothing is owed**: the standing
`DISPENSE_SETTLEMENT_MATCH` declaration already covers settlement pricing, and it
gains a stanza naming the tally scale so the rationale stays current.

Anchor moves to `0d7074ad`.

### 2026-09-06 - `send.js` + `destroy.js` + `batch.js`, against indexer HEAD `18954ab3`

`batch.js` owes nothing: the only change is a documentation path in a comment,
`TOKEN_GATED_CONTENT.md` to `token-gated-content.md`. Executable code is
byte-identical to the `334d8117` pin.

`send.js` and `destroy.js` both gain the leg-amount consolidation rule behind
`consolidation_leg_amount_activation.js` (since W4 of the activation registry, the
registry row `consolidation_leg_amount_activation.CONSOLIDATION_LEG_AMOUNT_ACTIVATION` in
`src/protocol_changes/gates_1.js`). Above its flag-day a leg whose RAW
amount fails `isValidAmountFormat` for its tick is held out of the merge on its
own key, so it reaches the handler's existing per-leg check instead of being
summed into a total that passes. Two 0.5 legs of a 0-decimals token merged to
`1` and settled while either leg alone was rejected. Both key shapes are
prefixed above the threshold (`k` for a merge key, `i` for a held-out leg), so a
DESTINATION chosen to spell a held-out leg's key cannot collide with one, and
prefixing uniformly leaves insertion order and the emitted record order
unchanged.

This one IS client-visible, and it widens rejection rather than narrowing it,
which is the direction that can strand a client mid-broadcast. `checks/send.js`
covers SEND and DESTROY and does no decimals-aware per-leg format check today:
`numeric.isValidAmountFormat` is called from `mint.js`, `issue.js` and
`dispenser.js` and from nowhere in this module. So above the threshold the
client would have predicted acceptance for a send the chain now rejects.

**`checks/send.js` gains a declared-unverified aspect, not a mirrored error**,
and the distinction is the whole review. Predicting the rule needs the tick's
DECIMALS *and* the activation state at the block that will carry the action.
Mainnet sits on the UNARMED house sentinel (9999999999, year 2286) while testnet
and regtest run from genesis, so a check that raised the error unconditionally
would reject on mainnet what mainnet still accepts. That is the false-block this
module's contract forbids, and `validator.js:396-404` records the SDK shipping
exactly that regression once already. `LEG_AMOUNT_CONSOLIDATION` names the
conditional instead, the same road the PC-29 gated-key handoff took.

Re-mirror this as a real error only when the operator arms mainnet, and only
alongside a decimals lookup and an activation source the SDK can actually read.

Anchor moves to `18954ab3`.

### 2026-09-04 - `dispenser.js` + `dispense.js` + `issue.js`, against indexer HEAD `334d8117`

Baseline pin `af901c3b` for all three. One activation, two enforcement points,
and one comment-only row.

**`dispenser.js` - REAL change, client mirror added.** Two Format-0 create
rules, both gated on `dispenser_amount_positivity_activation` (testnet and
regtest from genesis, mainnet on the unarmed sentinel): a native-coin-priced
`GET_AMOUNT` (empty `GET_TICK`) is now checked with `isValidAmountFormat`
against `COIN_DECIMALS`, where the only format check before was a conjunct on
`getTokenInfo` that an empty `GET_TICK` never loads, and a `GET_AMOUNT` on a
dispenser naming neither `FIAT_CODE` nor `ORACLE_ADDRESS` must be strictly
positive. Both are client-visible rejections (`invalid: GET_AMOUNT (format)`,
`invalid: GET_AMOUNT (must be positive)`) on inputs the client holds in full, so
`checks/dispenser.js` now mirrors them: `AMOUNT_FORMAT_INVALID` when the
self-priced native-coin amount fails the coin's decimals (read from the
vendored coin registry, never a literal), `AMOUNT_NOT_POSITIVE` when a
self-priced `GET_AMOUNT` is absent, non-numeric or not greater than zero. Both
are WARNINGS, on the same reasoning as the `GIVE_AMOUNT` rule beside them: the
handler reads the block's consensus time and pre-flight has none. FIAT and
oracle dispensers are untouched, as in the handler.

**`dispense.js` - REAL change, client mirror added.** The settlement gate that
read `multiplier == 0` now reads `!bcgt(multiplier, '0')` above the same
activation, so a NEGATIVE fill count (a dust payment divided by a negative
stored price) is rejected instead of settling valid with every downstream
guard skipped; and the non-FIAT divide is wrapped so a `GET_AMOUNT` that
`bcdiv` cannot parse rejects as `invalid: GET_AMOUNT (format)` instead of
throwing into the block loop (ungated, because the behaviour it replaces is
"no node commits this block"). `checks/dispenser.js` `checkDispense` now warns
`AMOUNT_NOT_POSITIVE` when the resolved dispenser is self-priced and its stored
`get_amount` is non-numeric or not positive, since every dispense against it
fails after the native coin moves. The FIAT and oracle producers of the count
are not predictable client-side and stay declared as before.

**`issue.js` - comment-only, re-pinned.** The diff is four lines of the
parameter docblock: `ACTION_CLASS` is documented as validated against
`CONTROLLER_BINDABLE_CLASSES` with `all` named as the bindable, never-routable
catch-all. Executable code is byte-identical to the `af901c3b` pin.

Anchor moves to `334d8117`.

### 2026-09-03 - `batch.js`, against indexer HEAD `af901c3b`

No client check moves. The handler now reports a guard-inert controller refusal
inside a probed BATCH as UNJUDGED, `status: null` with a `refused` note naming
the controller, where it previously passed the raw
`invalid: FEE_QUOTE_CONTROLLER_UNSUPPORTED` status through. Every consumer reads
a non-empty status as a rejection, so the old shape manufactured a false
negative: a SEND that pre-flighted guard-inert and landed valid on its own
reported "will fail" as a batch sub-command.

`checks/batch.js` needs nothing, because this is a third producer of a shape the
client already consumes rather than a new contract. `src/preflight/index.js`
documents unjudged as "`status === null`, with or without a `refused` note" and
falls back to a generic sentence when the note is absent, and `tier1.js` already
parses `refused` defensively. The VM sub-action refusal and the settlement case
take the same road.

Anchor moves to `af901c3b`.

### 2026-08-29 - `dividend.js` + `batch.js`, against indexer HEAD `c49b9710`

No mirror is owed and no client check moves: both handlers drifted by hash
without changing any verdict a client pre-flight can predict. Anchor moves to
`c49b9710`.

`dividend.js` holds `ALLOW_LIST` and `BLOCK_LIST` as `Set`s instead of arrays,
so the per-holder membership probe in the holder loop is an O(1) hash lookup
rather than a scan of the whole list. The predicate is the same predicate:
`allowList.length && !allowList.includes(a)` became
`allowList.size && !allowList.has(a)`, and the emptiness leg still gates the
check, so a configured-but-empty `ALLOW_LIST` keeps admitting everyone exactly
as before. No input class changes verdict, and `checks/dividend.js` never
mirrored the list contents anyway.

`batch.js` stops swallowing INFRASTRUCTURE faults in the gas-affordability
probe. The probe is a DB read (`indexerDb.getTokenInfo`), so a deadlock (1213),
a lock-wait timeout (1205) or a killed connection landed in the same catch as a
deterministic failure and returned `null`; `null` short-circuits
`isGasProvablyUnaffordable` to false, so a faulted node wrote STATUS `valid`
and dispatched every sub-command while a healthy peer wrote one
`invalid: GAS (insufficient)` - a fork committed into the block. The catch now
calls `rethrowIfInfraFault(e)` first, which propagates exactly that class and
nothing else, so the block rolls back and retries. Deterministic failures still
return `null` unchanged.

That is a NODE-side consistency fix on a path the client cannot reach: a client
pre-flight has no DB, so it has no infrastructure-fault class to mirror, and
every deterministic verdict `checks/batch.js` predicts is byte-for-byte what it
predicted before. The fix came out of the 2026-08-29 review round as finding
#6160.

### 2026-08-25 - `dispenser.js` + `dispense.js`, against indexer HEAD `2b65e8a4`

**`dispenser.js` - REAL change, no client change owed.** Baseline pin
`2d9cbbbf`. A format-0 DISPENSER carrying an ORACLE_ADDRESS now resolves an
effective oracle price and refuses the create when there is none, via
`util.requireEffectiveOraclePrice(BLOCK_TIME, {ORACLE_ADDRESS, GIVE_COIN,
GIVE_TICK, FIAT_CODE}, indexerDb)`. This is a validity TIGHTENING and a new
client-visible rejection, double-gated on `isDispenserOraclePriceActive` and the
`FIAT_DISPENSER_PRICING` protocol change, so below either gate the old
acceptances are reproduced exactly.

No mirror is owed, and none is possible: the predicate reads the indexer's own
oracle feed state at BLOCK_TIME through `indexerDb`, which no client holds. The
pre-flight has never predicted this input class either - `src/preflight/`
references ORACLE_ADDRESS only for the oracle FEE output (`noteOracleFee`) and
contains no `FIAT_CODE` or oracle-price reference at all, so `checks/dispenser.js`
returned no verdict here before the change and returns none after it. Same shape
as the 2026-08-15 saturating-divide entry: a client cannot pre-check a condition
whose inputs live only on the indexer.

The second edit is `_logStaleFreshness`, a try/catch-wrapped console.log of
utxo-tracker sync state on a first-seen miss. No verdict reads it.

**`dispense.js` - comment-only, re-pinned.** The diff is entirely prose: it
corrects a claim that the two divide-by-zero guards were for OWNERSHIP
dispensers. They are not - `getDispenserInfo` virtualizes an ownership
dispenser's GIVE_AMOUNT to '1', so both guarded paths DO run for one, and the
real case is a BALANCE dispenser created below `dispenser_give_amount_activation`
with an empty or '0' GIVE_AMOUNT. Executable code is byte-identical.

### 2026-08-23 - `issue.js`: inherited mint windows exempted from the recency checks

**`issue.js` - REAL change, no client change owed.** Baseline pin
`2ca8734f`. The handler fills fields the issuance left unset from the
existing token record before validating, so the `MINT_START_BLOCK` and
`MINT_STOP_BLOCK` recency checks were being applied to INHERITED values.
Once a token's mint window opened, the inherited start block was
necessarily in the past and every later issuance was refused with
`invalid: MINT_START_BLOCK < BLOCK_INDEX`, so the token could never be
re-parameterized again; `MINT_STOP_BLOCK` carried the identical defect
once the window closed. Both checks now read the pre-merge wire values,
so an inherited window is exempt while an explicitly restated past value
is still refused, and the stop-before-start cross-check still compares
the merged (effective) window.

This is a validity LOOSENING, so it is gated on
`ISSUE_INHERITED_MINT_WINDOW` (mainnet unarmed, testnet armed at a future
instant, regtest genesis-on) and below the activation the old rejections
are reproduced exactly, which is what keeps from-genesis replay
byte-identical.

No mirror is owed because the client pre-flight has never predicted the
mint window at all: `src/preflight/` contains no `MINT_START_BLOCK` or
`MINT_STOP_BLOCK` reference, so `checks/issue.js` returned no verdict on
this input class before the change and returns none after it. The
loosening can therefore only turn a chain-side rejection into an
acceptance, which no client check contradicts. Anchor moves to
`2d9cbbbf`.

### 2026-08-20 - `batch.js`: fee-budget priceability widened to the arbiter's D10 scope

No handler moved and no pin moves: the arbiter's D10 pricing
(`nominalDurationFee`, `nominalExecuteFee` and their
`isGasProvablyUnaffordable` wiring) already sits inside the pinned `batch.js`
content. This entry records the paired CLIENT move that was still owed.
`checks/batch.js` priced only new-tick ISSUE into its batch fee budget; it now
also prices an ORDER / SWAP / DISPENSER format-0 create from the wire's own
EXPIRATION (the arbiter's arithmetic: day count rounded to nearest, the
unified free window, per-day gas at GAS_PRICE) and an EXECUTE at its
VM_EXECUTE_BASE acceptance floor, with the arbiter's gas-token probe mirrored
through the token lookup.

The one deliberate divergence is graded rather than hidden: the arbiter
evaluates a duration fee at the confirming block's BLOCK_TIME and the client
only has the wall clock, so a client duration quote can OVERSTATE a
later-confirming create. Quotes therefore carry a lower-bound grade: the
EXECUTE floor and ISSUE schedule prices are collapse-grade and may feed the
whole-batch ERROR, while duration quotes feed the batch-total WARNING only
and can never collapse the batch, which keeps the mirror on the permitted
side of its doctrine (it may accept what the chain rejects, never the
reverse). MINT and XEXEC stay pinned OUT of pricing (MINT's real cost is
contract code no param reveals; XEXEC is system-injected and fee-less), and
`test/unit/preflight/batch.test.js` pins both refusals plus a positive
pricing vector for each widened class.

### 2026-08-20 - `batch.js`: chunk-carrier DEPLOY weight discount, mirrored

One row. `git log 1a4b78a4..HEAD -- src/actions/batch.js` returns exactly
one commit (`188554e5`), and the diff was read whole: `subCommandWeight`
now returns the default weight of 1 for a DEPLOY whose format byte, read
with the same `util.getFormatVersion(params[0])` call the dispatcher uses,
is 4 (the chunk carrier, which runs no constructor); anything unparseable
falls through to the full VM weight of 30. `commandWeights` and
`weightBudget` are untouched, so the tables stay byte-equal.

Client side, mirrored in the same change set: `src/protocol/batch_limits.js`
`subCommandWeight` carries the identical discount through a faithful
`formatVersion` mirror of the arbiter's derivation, and
`test/unit/batch_limits_conformance.test.js` now drives weight vectors
(defaults, VM 30, fan-out 25, the format-4 discount, and the budget
boundary) through BOTH this mirror and the sibling handler's own
`subCommandWeight`/`batchWeight`/`parse()`. The compose-side
`actionWeight` deliberately keeps DEPLOY at 30: the builder weighs queued
NAMES before any wire format exists, and the arbiter's own fallback for an
unreadable format is the full weight. Anchor moves to `188554e5`.

### 2026-08-17 - comment-only hygiene pass; three rows re-pinned, nothing owed

`issue.js`, `dispense.js` and `batch.js` re-hashed after the repo-wide
comment hygiene pass (internal work-tracking references removed from
comments). Every diff was read AND machine-verified comment-only: the
token stream of each handler is byte-identical to its previous pin once
comments are stripped, so no validity logic moved and no `checks/` module
owes a change. Anchor moves to `1a4b78a4`, the commit carrying that pass.

### 2026-08-16 - the BUILDER's weight posture is REVERSED

No handler moved. What moved is this file's own 2026-08-15 (fifth pass)
answer, and it is recorded here rather than edited out of that entry so the
reversal is visible where the reasoning lives.

That entry answered the posture question with "WARNING, not refusal" for BOTH
compose-side sites. **For `batch_builder.js` that answer is now overturned: the
builder REFUSES an over-budget batch**, in the arbiter's own position (after
the count pre-filter, before the per-ACTION cap loop), with the arbiter's own
arithmetic. The reason the earlier answer gave is real but it does not decide
this site:

- The false-block risk it names applies to a batch composed FOR mainnet while
  `BATCH_COST_WEIGHTING` is unarmed there. It is the same risk the 250-command
  cap beside it carried under `BATCH_ISSUANCE_LIMITS`, and this builder has
  always refused on that one, because a composer can shrink a batch while a
  chain rejection costs a broadcast.
- The two DECODE-side sites keep the warning, and that split is the point
  rather than an inconsistency: they describe a batch someone else already
  composed and can only report, while the builder is the one site that can
  still fix the shape before it is signed.

`validator.js` is UNCHANGED and still carries no weight rule at all: it
validates a finished BATCH command string, which is the decode side of the
split above. The weight arithmetic itself lives once, in
`batch_limits.js` (`actionWeight`, which `subCommandWeight` now calls), so the
compose and decode sites cannot come to weigh an action two ways. Pinned by
`test/unit/batch_builder_cost_weight.test.js`, whose arbiter half drives the same
vectors through the real `xchain-indexer` Batch handler.

### 2026-08-15 - nine handlers, `9d15127..58ab8e9`

Eight of the nine are the SAME one-line edit and change no validity logic
at all: the amount interpolated into each handler's `console.log` status
line is now wrapped in `util.logAmount()`. Amounts render exponentially
below 1e-7 once `setNumberFormats` has replaced them with a bignumber, so
a valid `0.00000003` printed as `3e-8` in the indexer log. `logAmount`
rewrites only values that already render that way. Nothing a client can
observe, submit or pre-check moves.

- **`send.js` - no client change.** Log-line rendering only.
- **`destroy.js` - no client change.** Log-line rendering only.
- **`mint.js` - no client change.** Log-line rendering only.
- **`dispenser.js` - no client change.** Log-line rendering only.
- **`order.js` - no client change.** Log-line rendering only.
- **`swap.js` - no client change.** Log-line rendering only.
- **`airdrop.js` - no client change.** Log-line rendering only.
- **`dividend.js` - no client change.** Log-line rendering only.
- **`dispense.js` - no client change, but NOT log-only; read this one.**
  Carries two edits from the earlier AML round beside the log wrap.
  (1) The fill-count divide now uses `bcfloorSaturating` instead of
  `bcfloor`. A dispenser priced at 1e-18 could drive
  `available / GET_AMOUNT` past 2^53-1, and the throw escaped `parse()`
  into the block loop, which rolled back and retried the same block
  forever. Saturating cannot change any client-predictable verdict: on
  every input that does not overflow the two helpers agree, and the
  behaviour it replaces on inputs that do is "no node commits this block
  at all", so no committed history can contain one. The `GIVE_REMAINING`
  clamp still bounds the result to real capacity. Nothing for
  `checks/dispenser.js` to mirror - a client cannot pre-check a condition
  whose old outcome was a wedged chain.
  (2) A local `data` shadowing `parse()`'s transaction object was renamed
  to `cdata`. Internal.

Separately, `LIST` gained a `MEMO` field in place on formats v0/v1 in
`58ab8e9`, positioned BEFORE the variadic `ITEM` tail. `list.js` is not in
this table - LIST is a `checks/misc.js` unverified-only action ("per-item
validity is recorded per-item on-chain, never a reject"), which the MEMO
addition does not change. Its client-side safety is the default-deny
`checkDelimiters` guard, which already covers every field and is now
pinned for MEMO specifically by `test/unit/validator.test.js`.

### 2026-08-15 (sixth pass) - `dispense.js`, against indexer HEAD `07aaf8e`

One row, drifted by the 2026-08-15 xchain-platform review round (findings #4891
and #4894). The sibling `git status --short src/actions/` is empty and the
recorded hash equals the HEAD blob, so this is committed content and not a
working-tree artifact.

- **`dispense.js` - REAL change, NO client change owed.** Two edits, reviewed
  separately because only one of them can move a verdict.
  - **#4894 is a rename with no behaviour.** The synthetic DISPENSER_CLOSE
    payload built in the empty-close branch was a local named `data`, which
    shadowed `parse()`'s own transaction object for the rest of the block; it is
    now `cdata`, matching the MAX_DISPENSES branch below it, which already named
    it that way for the same reason. Same keys, same values, same
    `processAction` call. Nothing to mirror.
  - **#4891 replaces `bcfloor` with `bcfloorSaturating` on the non-FIAT
    multiplier, and the case it changes was never a verdict.** The two helpers
    agree on every input that does not overflow. On inputs that do, the OLD
    behaviour was a throw that fires before any status is recorded, escapes
    `parse()` into the block loop, and makes that loop roll back and retry the
    same block forever, so every indexer on the chain wedges rather than
    committing a block. Reachable for the price of two transactions: `GET_AMOUNT`
    is validated only against `GET_TICK`'s DECIMALS, a tick may be issued with up
    to 18 decimals, and a dispenser priced at 1e-18 triggered by a token SEND of
    ~0.01 drives `available / GET_AMOUNT` past 2^53-1. Because no node could
    commit such a block, no committed history contains one, and the client's
    pre-flight has nothing to predict differently: a valid dispense stays valid,
    an invalid one stays invalid, and the changed input class previously produced
    no verdict at all. The `GIVE_REMAINING` clamp already bounds the saturated
    count to the dispenser's real capacity. `checks/dispenser.js` prices no
    dispense (the 2026-07-26 entry's standing verdict) and mirrors no multiplier,
    so there is nothing client-side that could drift with it.

### 2026-08-15 (fifth pass) - `batch.js` and `issue.js`, against indexer HEAD `9d15127`

Two rows, and they end differently: one BUILDS the mirror the fourth pass
deferred, the other records a reviewed no-op. The sibling `status --short
src/actions/` is empty, so both recorded hashes are committed HEAD content.

**`batch.js` - the deferred mirror is now BUILT (row 11).** The fourth pass
deferred it on one stated condition: the weight table was mid-construction, with
DEPLOY's weight and the ratified EXECUTE/XEXEC weight still unwired in the
arbiter. Both landed (DEPLOY, EXECUTE and XEXEC at 30, budget 250), so the
condition is met and the mirror follows where that entry said it would:

- `batch_limits.js` gains `BATCH_WEIGHT_BUDGET`, `BATCH_COMMAND_WEIGHTS`,
  `subCommandWeight` and `batchWeight` as the single source, byte-equal to the
  arbiter's `weightBudget` and `commandWeights`.
- `decoder/parse.js` and `preflight/checks/batch.js` weigh a batch that already
  fits the count, in that order, which is the arbiter's own ordering and is
  sound because every weight is an integer >= 1.
- The weight overflow sits in the SAME else-chain as the count cap, so it
  suppresses per-action findings exactly as the on-chain budget check does by
  rejecting the whole batch before any per-action count is taken.

**The posture question that entry raised is answered: WARNING, not refusal.**
`batch_builder.js` and `validator.js` are deliberately NOT given a weight
refusal. `BATCH_COST_WEIGHTING` is live on testnet and regtest from genesis and
UNARMED on mainnet, and a client has no chain height to tell them apart, so a
refusal would false-block legal mainnet work - the direction this module's
doctrine forbids. Pre-flight's existing warning shape is followed instead, and a
test asserts the severity so a later tightening cannot pass quietly.

**`issue.js` - reviewed, NO client move owed.** The change is
`EMISSION_ISSUANCE_LIMITS`: a per-transaction `ISSUANCE_LIMIT_LEDGER` counting
TOP-LEVEL issuances against a limit of 1. It is initialized in `actions.js` for
every action rather than only the VM paths, so reachability had to be checked
rather than assumed, and the conclusion is that its client-composable surface is
already mirrored:

- A wire transaction carries one ISSUE, which is one top-level issuance.
- A BATCH carrying two top-level ISSUEs is already refused by the per-action
  `ISSUE: 1` cap this module has always mirrored, so the new rule is redundant
  there rather than new.
- Its actual reach is VM-EMITTED issuances (`execute.js`, `deploy.js` and
  `xexec.js` thread the same ledger object, so nested executions share one
  tally), which a client cannot compose. XEXEC is not client-composable at all,
  which is the neighbouring finding this module already documents.
- The arbiter's `isTopLevelIssuance` treats a caret TICK as top-level even when
  it contains a dot. That is the same rule this module already states in its
  header and pins by conformance vector, so the classification agrees.

### 2026-08-14 (fourth pass) - `batch.js`, against indexer HEAD `a4ce1fc`

One row. `git log b460999..HEAD -- src/actions/batch.js` returns exactly two
commits, `013c206` ("bound a BATCH by a weighted cost budget instead of a command
count") and `d627a4b` ("weigh fan-out actions flat, with no read in the cap
scan"), and the sibling `status --short src/actions/` is empty, so the recorded
hash is committed HEAD content and the review range is exact.

**This one DOES owe a client move, and the move is deliberately not made here.**
That is a different outcome from every entry below it, so it is stated plainly
rather than left to be inferred from a refreshed hash.

- **What changed.** A new flag day, `BATCH_COST_WEIGHTING`, replaces the flat
  250-command cap with a budget over per-action COST WEIGHTS. Budget is 250 and
  the default weight is 1, so an ordinary batch is decided arithmetically
  identically to today, including the error string, which stays
  `invalid: COMMAND (limit)`. The count check survives as a pre-filter, which is
  sound because every weight is an integer >= 1. Two weights are assigned so far:
  `AIRDROP` and `DIVIDEND` at 25 each, flat rather than `1 + recipients`, because
  the recipient count is not on the wire and an exact count would need an as-of
  read per sub-command inside the very scan the budget exists to keep cheap.

- **Why it is client-visible.** Ten AIRDROPs weigh 250 and fit; eleven weigh 275
  and the whole batch rejects, where eleven sub-commands passed before. A client
  composing fan-out batches can now be refused on weight while it is still far
  under the command cap, and `checkCommandCap` in `checks/batch.js` cannot see
  that, because it counts commands.

- **Why the mirror is NOT built in this pass.** Two reasons, and the second is
  the decisive one:
  1. `BATCH_COST_WEIGHTING` is UNARMED on mainnet, on the house sentinel
     `9999999999` (year 2286), with no scheduled instant. Testnet and regtest
     activate at genesis, so the rule is live there and inert on mainnet.
  2. **The weight table is incomplete and known to be about to change.** Two
     weight classes are still unwired in the arbiter itself: DEPLOY's weight and
     the ratified EXECUTE/XEXEC weight. Mirroring the table today would pin a
     client to a table that is mid-construction, and every class added afterwards
     would re-break the mirror and this gate together. The client mirror is
     sequenced deliberately AFTER those classes land, not before.

  So this refresh records a REVIEWED DEFERRAL, not an assertion that nothing is
  owed. The distinction matters because a silent re-pin here would be exactly the
  failure this gate exists to prevent.

- **What the deferral costs, stated rather than discovered.** Until row 11 lands,
  a client composing an over-budget fan-out batch for testnet or regtest gets no
  client-side warning and learns from the chain's rejection. On mainnet it costs
  nothing, because the flag is unarmed there. That is the survivable direction
  this module already declares for its MINT approximation: the mirror may accept
  a batch the chain rejects, never the reverse.

- **What must happen before the mirror is built.** The remaining weight classes
  land in the arbiter, THEN `batch_limits.js` gains the budget and the weight table
  as its single source, and the four other `BATCH_COMMAND_LIMIT` sites follow it
  (`batch_builder.js`, `validator.js`, `decoder/parse.js`,
  `preflight/checks/batch.js`). Note the posture question that work has to answer
  and this entry does not: `batchBuilder` and `validator` REFUSE on the command
  cap, and a refusal on a weight that is unarmed on mainnet would false-block
  legal mainnet work, which is the direction this module's own doctrine forbids
  (see the MINT approximation note above: the mirror may accept what the chain
  rejects, never the reverse). Pre-flight's existing WARNING shape is the
  precedent to follow.

### 2026-08-13 (third pass) - `batch.js` + `dispenser.js`, against indexer HEAD `b460999`

Two rows, one cause, and this time the cause is a single reviewable commit
rather than a repo-wide scrub: `b460999` ("pre-flight a batch per sub-command,
without opening the VM"). `git log 22f0f31..HEAD -- src/actions/batch.js
src/actions/dispenser.js` returns that commit and nothing else, and the sibling
checkout's `status --short src/actions/` is empty, so the hashes recorded above
are committed HEAD content and the review range is exact.

Both diffs are gated on `data['FEE_PROBE']`, which `actions.js` sets only on the
synthetic transaction the read-only quote surfaces build and never on a decoded
one. **So neither row moves a consensus verdict, and the client checks in
`checks/batch.js` and `checks/dispenser.js` owe nothing.** That is the same
shape as the 2026-07-26 `dispenser.js FEE_PROBE oracle fee` entry above, and it
is deliberately NOT the end of the review, because this change did something the
earlier probe-path changes did not: it created a response field the client had
no reading for.

- **`batch.js` - no Tier-2 change, but a new Tier-1 CONTRACT.** The diff seeds
  two probe-local collectors above the `baseKeys` snapshot (`PROBE_SUB_VERDICTS`,
  `PROBE_ORACLE_FEES`), refuses VM-reaching sub-actions immediately above the
  dispatch, clears `STATUS` before each dispatched sub-command so a handler that
  records none reports `null` instead of inheriting its predecessor's, and
  restores the BATCH's own `status` after the loop. Nothing there is a validity
  rule `checks/batch.js` mirrors: the command cap, the dotted-child exemption
  and the gas-budget projection are all untouched, and the batch-level verdict a
  client can compute is unchanged.
  **What DID change is what the endpoint answers, and it needed a client
  change:** `/preflight` now returns `subCommands` (each sub-command's own
  verdict, in list order) and, on refusal, `deniedSubAction`. The last line of
  the handler is the reason that matters - `data['STATUS'] = status` restores the
  BATCH's structural verdict, so the outer `valid` is TRUE for a batch whose
  commands the same response reports as invalid. Driven against the live BTC
  regtest indexer running this commit, 2026-08-13, blockIndex 14513:
  `BATCH|0|SEND|0|NOSUCHTOKENXYZ|1|<addr>` answers `valid:true, status:"valid"`
  with `subCommands:[{status:"invalid: TICK (unknown)"}]`. Reading only the outer
  field would have shown a network approval for a batch that does nothing, and
  would additionally have demoted every Tier-2 finding on it to info. That is
  what `TIER1_SUBCOMMAND_PREFLIGHT` and the per-sub-command precedence rule in
  `preflight/index.js` exist for; see `test/unit/preflight/batch_tier1.test.js`.

- **`dispenser.js` - no client change, and the declared gap is unchanged.** The
  diff adds one probe-only block: when a Mode B DISPENSER's oracle fee is owed
  and above dust, it accumulates the amount into `PROBE_ORACLE_FEES` keyed by
  oracle address. It writes a probe-local object, never `BATCH_VALUE_LEDGER`,
  and it is inside the existing `if(data['FEE_PROBE'] ...)` shape rather than a
  new branch on the settlement path. `checks/dispenser.js` still cannot see
  outputs, so `DISPENSER_ORACLE_FEE` stays the declared-unverified gap it has
  been since 2026-07-26 - the client gained no ability to CHECK the fee.
  What it gained is the arbiter's own arithmetic for it: `oracleFeesOwed` is a
  DISCLOSURE, not a verdict (the probe carries no outputs, so it reports the
  total owed per oracle rather than judging an output set it does not have), and
  Tier 1 now surfaces it as `DRYRUN_ORACLE_FEES_OWED` info. Deliberately info
  and not an error: turning a disclosure into a verdict is exactly the
  false-block this severity model refuses, and the number is optimistic by
  construction on the arbiter's side too (it is a per-oracle SUM offered so a
  composer can size the outputs, not a claim that any output exists).

### 2026-08-13 (second pass) - all eleven rows, against indexer HEAD `22f0f31`

The entry below refreshed ONE row and left ten deliberately red, because the
baseline those ten were pinned at had not been established. This pass
establishes it and closes them. Every recorded hash was located as a concrete
BLOB in the sibling checkout's object store (six of the eleven are unreachable
objects, left behind when that repo's history was rewritten, which is why
`git log` could not find them and why a commit range alone would have been the
wrong tool), and each handler was diffed BLOB to HEAD and read end to end.
Verified against COMMITTED state: every recorded hash below equals the sibling
checkout's HEAD AND its working tree, with `git -C xchain-indexer status
--short src/actions/` carrying nothing mapped. `22f0f31` was `origin/master`
during the review; a local commit landed underneath it while this was being
written (`7259826`, batched COINPAY quoting) and touches `coinpay.js` only,
which is not a mapped row, so the pins are unchanged by it.

The dominant cause across the set is `758fc1d` ("style: comment cleanup,
internal-reference scrub, and changelog tidy"), which stripped internal issue
ids and section-banner comments from every handler in the repo ahead of the
public release. It moved eight of these eleven hashes and NOT ONE executable
line in them. That is worth naming rather than waving at: a scrub that touches
every mapped file at once is exactly the shape that tempts a blind re-pin, and
it is also the shape under which a real change rides in unnoticed. Three rows
did carry real change, and they are separated out below.

- **`send.js` - no client change.** Baseline blob `f84ce594` (`3808773`).
  Scrub only: banner and narration comments deleted, the PC-29 conditional-handoff
  box comment reflowed to line comments with its content intact, trailing newline
  restored. No condition, threshold, precedence or rejection string moved.
- **`destroy.js` - no client change.** Baseline blob `f144f038` (`db6ce39`,
  2026-06-20, the oldest pin in the table). Comment deletions only; zero
  executable lines differ across nearly two months.
- **`mint.js` - no client change.** Baseline blob `ed5d916e` (the 2026-08-12
  pin). Scrub only. Specifically, the `UNCAPPED_MAX_SUPPLY_ZERO` block that the
  2026-08-12 entry changed `checks/mint.js` for is byte-identical here; only its
  comment lost an issue id, so that entry's verdict stands unrevisited.
- **`issue.js` - REAL change, no client change owed.** Baseline blob
  `ace76608`; `fe3bac7` + `b090671` on top of the scrub. Two additions, both
  gated on `BATCH_ISSUANCE_LIMITS`. (1) A new rejection,
  `invalid: TICK (caret dot)`: the handler's own caret guard is `isNumeric`,
  which is parseFloat-based, so `^12.5` read as a number and landed a valid ISSUE
  with a NULL ticker id. Client-visible, and no mirror is owed because
  `validator.validateTickName` refuses EVERY `^`-led ISSUE TICK, which is
  strictly stronger than the caret-dot subset. That argument is the load-bearing
  one on this row and it was previously only prose, so it is now PINNED by
  `test/unit/validator.test.js` ("rejects a caret ISSUE TICK whose tail contains
  a dot"): if the SDK ever narrows to match the chain's rule literally, the claim
  fails loudly instead of silently. **[SUPERSEDED 2026-09-12, second entry above:
  the SDK did narrow, because the blanket refusal was stricter than consensus. The
  caret-dot rule is now mirrored DIRECTLY on every format and the pinning test
  still holds it; only the "strictly stronger" justification is retired.]** (2) `gatedGetTokenInfo` suppresses interning
  an unseen tick into `index_tickers` once `error` is already set. The value
  handed back is unchanged by construction (a not-yet-interned tick reads back as
  unknown either way), so it is a database side effect with no wire-visible
  verdict and nothing to mirror.
- **`dispenser.js` - no client change.** Baseline blob `5e9c791b` (the
  2026-08-12 pin). `758fc1d` plus `cb3e3cd`, whose hunk here is a comment. The
  `GIVE_ESCROW`-on-ownership-dispenser rejection and the `MAX_REFILLS` cap that
  the 2026-07-26 and 2026-08-12 entries mirrored are byte-identical.
- **`dispense.js` - REAL change, no client change owed.** Baseline blob
  `b1eef653` (`ef66d9e`, 2026-07-26), so this row had never advanced past the
  `DISPENSER_ORACLE_PER_TOKEN_PRICE` work the 2026-07-26 entry already reviewed;
  that verdict (settlement pricing, and the client does not price dispenses)
  is unchanged. New on top, from `fe3bac7` and `65d57b4` and gated on
  `BATCH_ISSUANCE_LIMITS`: a running consumed-value tally so one payment settles
  a bounded number of FILLS instead of buying a full multiplier against every
  dispenser it reaches, inside a batch and (65d57b4) outside one, where several
  open dispensers can sit behind a single paid address. It creates reachable
  rejections on a LATER dispenser in that loop and it rewrites the dispense row's
  `GET_AMOUNT` to the attributed cost rather than the whole payment. Neither is
  checkable at Tier 2, and the reason is structural rather than awkward: the
  tally is keyed on `COIN_AMOUNT` and on the SET of open dispensers behind the
  paid address, while pre-flight is handed an action string naming one dispenser
  BEFORE any transaction, and therefore any payment value, exists. It lands
  inside the standing `DISPENSE_SETTLEMENT_MATCH` unverified, whose rationale
  comment in `checks/dispenser.js` now names it, the same treatment the
  2026-08-08 entry gave `DISPENSER_ORACLE_FEE`. The record half has no client
  consumer either: `resolveGiveRemaining` reads the GIVE-token side, and nothing
  in `preflight/` reads a dispense `get_amount`.
- **`order.js` - no client change.** Baseline blob `7637c2b2`. Scrub only,
  including one comment that traded an internal defect number for the reason it
  stood for (BigNumber negation, not JS unary minus). No verdict moved.
- **`swap.js` - no client change.** Baseline blob `c5242908`. Scrub only, plus
  a restored trailing newline.
- **`airdrop.js` - no client change.** Baseline blob `77904a45` (the
  2026-08-12 pin). Scrub only: the Set-backed allow/block membership that the
  2026-08-10 and 2026-08-12 entries reviewed is byte-identical, its comment
  merely shortened.
- **`dividend.js` - no client change.** Baseline blob `6142ac8c` (`ef66d9e`,
  2026-07-26). Comment deletions and one doubled `// //` marker fixed.
- **`batch.js` - client check ALREADY MOVED, and driven.** Baseline blob
  `312a1fef` (`60683a0`), so this row is only three commits stale and all three
  are client-visible. `581aea1` adds a GATED per-action cap of one DEPLOY per
  batch (kept in a second table so DEPLOY stays uncapped below the flag, as it
  always was) and re-reads MINT's existing 1 as one per DISTINCT TOKEN rather
  than one per batch, keyed on the RESOLVED ticker id. `bdbdc1d` DECLARES the
  precedence among per-action caps: the error names the action whose first
  sub-command appears earliest in the command LIST, taken from the list rather
  than from a tally's key enumeration. All three are already mirrored in
  `src/protocol/batch_limits.js` (`BATCH_GATED_ACTION_LIMITS`, `maxMintsPerDistinctTick`,
  `limitKeysInListOrder`) by the paired client-parity work, including the two
  divergences a string-keyed client cannot close (the caret alias, reported as
  approximate; unresolvable ticks, declared). Not taken on trust:
  `test/unit/batch_limits_conformance.test.js` drives the REAL arbiter out of the
  sibling checkout over one shared vector set and compares classification, count,
  precedence and whole-batch verdict against the mirror, and it is green at this
  HEAD.

Net: one test added and one rationale comment widened. No client check's LOGIC
moved in this pass, which is the outcome eight comment-only diffs and three
gated tightenings should produce - but it is the outcome only because it was
checked per handler, which is the whole point of the entry.

### 2026-08-13 - `batch.js` only (BATCH issuance limits), and why the rest stays red

> Superseded by the entry above: the ten rows this entry left deliberately red
> have since been ground-truthed against indexer HEAD `22f0f31` and refreshed.
> Its reasoning for leaving them red at the time still stands, and its
> `batch.js` review remains the record for that row's earlier state.


The gate is red across ELEVEN handlers, fleet-wide and for unrelated reasons.
This entry refreshes exactly ONE row, `checks/batch.js`,
because that is the only handler whose diff was read end to end and whose client
mirror moved with it. The other ten rows are deliberately left red: their
recorded hashes predate a baseline this review did not establish, and refreshing
a row nobody read is the failure this log exists to prevent.

Read: `src/actions/batch.js` at `105dfbf` (the BATCH_ISSUANCE_LIMITS work,
`74c6780` + `d71c851` + `105dfbf`). Four client-visible rules, all now mirrored
through one shared client copy of the scan, `src/protocol/batch_limits.js`:

- **Dotted-TICK exemption.** At most one TOP-LEVEL (undotted) ISSUE per BATCH,
  plus any number of children. A caret TICK is never exempt even when it
  contains a dot. Classification reads params[1] of the NORMALIZED sub-command,
  so a legacy no-VERSION command classifies off the same TICK the executor sees.
  Mirrored in `batch_builder.js`, `validator.js` and `decoder/parse.js`.
- **250-command cap, checked FIRST.** The count is the raw `';'`-split list with
  empty elements included, and its precedence is pinned: a batch breaking the cap
  AND the ISSUE limit reports the cap. Mirrored at all four sites. Pre-flight
  raises it as a WARNING, not an error: the rule arrives with a flag-day, the
  client has no height, and an over-cap batch is still accepted where the flag
  has not armed.
- **Case sensitivity.** The arbiter matches action names case-sensitively and
  kills `issue|0|A;issue|0|B` on the activation scan, not the ISSUE limit. The
  mirror classifies before any upper-casing for exactly that reason.
- **Aggregate gas pre-check** (`isGasProvablyUnaffordable`, `invalid: GAS
  (insufficient)`). Mirrored in `checks/batch.js` as an ERROR, on the arbiter's
  own predicate: the MINIMUM, never the sum, and only when EVERY sub-command is
  a positively-priced new-tick ISSUE. Gas is billed greedily in list order, so a
  source with gas for K of N lands K commands; a sum-based rejection would refuse
  a transaction the chain accepts. The partially-funded case is a warning naming
  K. Scope bail-outs mirrored: any non-ISSUE command, a caret TICK, the gas tick
  itself, an existing TICK (a re-issue is free), and the native/rejected fee
  modes all disable the collapse verdict.

Also read but NOT re-pinned: `src/actions/issue.js`, which gained the caret-dot
TICK rejection and the intern gating in the same train. No client change is owed
and none was made: the SDK validator already refuses ANY `^`-led TICK on ISSUE
(`validateTickName`), which is strictly stronger than the caret-dot rule, and
the intern gating is a database side effect with no wire-visible verdict. Its row
keeps its stale hash rather than gaining a refresh this review did not earn.
**[SUPERSEDED 2026-09-12, second entry above. "Strictly stronger" was also
strictly stricter than consensus: the handler resolves a caret TICK on every
ISSUE format, so the blanket refusal was blocking edits the chain accepts. The
caret-dot rule is mirrored directly now; the intern-gating verdict stands.]**

Conformance for all of the above is `test/unit/batch_limits_conformance.test.js`,
which drives the REAL arbiter from the sibling checkout over a shared vector set
and compares classification, count and whole-batch verdict.

### 2026-08-08 - nine handlers, mostly one rule

The gate's second real firing, and it had been red on master for two weeks
unread. Cause is in the wiring, not the map: the gate ran only in CI, so a
local `npm test` never showed it, and it is now step one of `npm run ci`
(still skipping clean when there is no sibling checkout). Verified against
COMMITTED state on both sides before anything was refreshed.

Nine handlers, one dominant rule. **Caret-ref strict activation** turns
an unresolvable wire `^<id>` address reference into a hard
`invalid: <FIELD> (unresolvable ^id)` at/after each chain's flag-day
(`caret_ref_strict_activation.js`, since W4 of the activation registry
`src/db/database/caret_ref_strict_gate.js`; regtest armed from genesis, mainnet on a
later flag-day train). It lands on `mint.js` DESTINATION, `issue.js` TRANSFER and
TRANSFER_SUPPLY, `order.js` and `swap.js` GET_ADDRESS, and `dispenser.js`
GET_ADDRESS and ORACLE_ADDRESS. Client-visible, and partly client-decidable,
so it is mirrored as a new universal check (`preflight/universal.js`,
`CARET_REF_UNRESOLVABLE`):

- A **non-canonical** id (`^0`, `^007`, `^abc`, bare `^`) fails the indexer's
  own `CANONICAL_CARET_ID` and can never resolve on any node, so the client
  knows the verdict with no lookup and says so.
- A **dangling but well-formed** id is the same rejection with no local
  evidence: the explorer maps address -> id and nothing maps the inverse, so
  it is declared unverified rather than guessed at.
- **Exception, on the `noCompact` fields only.** A well-formed id on
  DISPENSER.GET_ADDRESS or DISPENSER.ORACLE_ADDRESS is decidable after all and
  is reported rather than declared unverified, because the DECODER refuses the
  reference whatever it points at: its address ids are a different
  AUTO_INCREMENT sequence, so a compacted GET_ADDRESS registers no dispenser
  (`XChainDecoder.js`) and a compacted ORACLE_ADDRESS captures no oracle-fee
  output, leaving the create rejected after the fee is spent
  (`oracleFeeOutput.js`). The field set is DERIVED from the `noCompact` specs in
  `addressRefFields.js`, and the branch is per-ACTION, so ORDER/SWAP GET_ADDRESS
  keeps the unverified verdict. Still a warning, and the validator stays silent:
  the chain itself accepts the transaction.
- **Warning, never an error**, including the decidable half. Three call sites
  had no follow-up format check before this activation (DISPENSER.ORACLE_ADDRESS on a
  non-oracle dispenser, ISSUE.TRANSFER/TRANSFER_SUPPLY on the genesis path,
  DEPLOY.SLASH_DESTINATION below its own flag-day), so those actions are still
  ACCEPTED below the activation height, and pre-flight has no chain height to
  gate on. A hard client error would false-block them.
- The scoped field set is DERIVED from the shared `addressRefFields.js`
  consensus map (single-value, non-type-gated), not listed again. That
  derivation is exact today, and the two excluded shapes are excluded for
  reasons that also make them wrong to flag: SEND.DESTINATION is `multi` and
  `send.js` is the one address-bearing handler that never resolves at all,
  and LIST.ITEM holds an address only when the list TYPE says so.

The rest, none of which moves a client check:

- **`send.js` conditional gated handoff (PC-29).** A gated pack now
  compels a key-handoff MESSAGE only when the recipient's POST-SEND balance
  reaches the pack threshold, instead of every send of a gated tick requiring
  one. Deciding it needs the destination's pre-send balance at
  (BLOCK_INDEX, ACTION_INDEX) and the tick's pack thresholds, neither
  reachable from an action string, and it strictly NARROWS an existing
  rejection. The `SEND_RESTRICTIONS` declaration now names it as conditional.
- **`issue.js` LOCK_NULL_PRIOR_UNSET.** An absent/NULL prior lock
  reads as unset rather than falling through to "locked", resolved once per
  action so the gate cannot differ field to field. Another narrowing, already
  inside `ISSUE_LOCK_RATCHETS`.
- **`dispenser.js` FEE_PROBE oracle fee.** Changes the DRY-RUN half
  only: a read-only quote has no outputs, so the output half of
  `validateOracleFee` could only ever fail there while demanding the amount
  the refused quote existed to compute. Tier 1 now answers for a Mode B
  dispenser instead of refusing. Tier 2 still cannot see outputs, so
  `DISPENSER_ORACLE_FEE` stays the declared gap; its rationale comment records
  what changed underneath it.
- **`getList(..., BLOCK_INDEX)` list-edit resolution** in
  `dividend.js`, `airdrop.js` and `dispense.js`: list membership resolves at
  the processing block instead of live. Membership was already server-side and
  declared unverified on all three; no verdict the client can see moves.
- **`mint.js` / `issue.js` / `order.js` / `swap.js` / `dividend.js` residue:**
  per-tick memoization of `isActionAllowed`, destination-balance batching, and
  comment trims. No verdicts.
- **`airdrop.js`:** comment trims plus the controller-guard reserve ordering,
  both already covered by `AIRDROP_TOTAL_VS_BALANCE`. No verdicts.

### 2026-08-08 - what the gate covers, stated honestly

The hash rows above cover per-handler files under `src/actions/` only. On top
of them `bin/check-preflight-drift.js` now compares four things by VALUE:

- `FEE_QUOTE_DENYLIST` == `TIER1_DENYLIST`
- `FEE_QUOTE_STATIC` is a subset of `TIER1_DENYLIST`
- no action is both indexer-`FEE_QUOTE_EXEMPT` and SDK-`FEE_CHARGING_ACTIONS`
  (the omission that let BET ship with no forfeiture disclosure)
- `GAS_SCHEDULE` agrees between `xchain-indexer/src/coins/<C>.js` and this
  SDK's own copy, for BTC/LTC/DOGE

NOT covered, deliberately: that every indexer handler calling
`createFeesObject` appears in `FEE_CHARGING_ACTIONS` (that set is a call-site
property, not a literal, so it needs an AST walk); `classifyFeeQuoteAction`'s
normalize/deny-before-exempt ordering; and `_staticProtocolFee`'s arithmetic.
Gating those means hashing a function body, which is the anchor-scoped hashing
this file's own rationale rejects for financial logic.

> Partly superseded by the 2026-08-11 entry below: the `createFeesObject`
> coverage direction is now checked, and it needed a file-level call-site walk
> rather than the function-body hash this paragraph assumed. `_staticProtocolFee`'s
> arithmetic is bound too, though the conclusion here holds for it: gating it from
> this gate would need a body hash, so it is bound in the indexer instead, by a
> parity test over the one helper all four fee sites now call.

### 2026-07-26 - `dispenser.js` (`aac9038`..HEAD), `dispense.js` (`bbaaeeb`..HEAD)

First real firing of this gate. It went red because it was never wired into
either repo's CI, so four handlers had moved since the map was written; two
of those (`airdrop.js`, `dividend.js`) turned out to match HEAD and were
reporting only an uncommitted sibling worktree, and their hashes are
unchanged here.

`dispenser.js`, changes with a client-visible verdict:

- **Oracle usage fee on open and refill.** New rejection: a Mode B
  dispenser (one naming an `ORACLE_ADDRESS`) must pay the oracle operator a
  native-coin output sized from the escrow this action adds, and the handler
  rejects when it is missing or below the tolerance band. Tier 2 cannot check
  it *in principle* - the rule is about transaction OUTPUTS and pre-flight is
  handed an action string - so `checks/dispenser.js` now declares
  `DISPENSER_ORACLE_FEE` unverified on both the v0 open and the v2 refill.
  The enforcing layer is the wallet at compose time
  (`core/src/sdk/oracleFeePreflight.js`), which hard-refuses an unquotable
  Mode B dispenser.
- **MAX_REFILLS cap.** New rejection: the 6th format-2 edit that
  tops up `GIVE_ESCROW`. Mirrored as a `DISPENSER_MAX_REFILLS` **warning**
  (client cannot see whether the flag-day gate is live for the landing
  block, so an error could false-block a legal refill), counted from
  `getDispenserEdits` with the same `give_escrow > 0` predicate as
  `db.getDispenserRefillCount`.
- **Freshness causality flag-day.** Changes how origin freshness is
  decided (indexer-local chain state instead of the utxo-tracker), not
  whether. Already covered by the existing `DISPENSER_ORIGIN_STANDING`
  unverified; no client change.
- **Expiration-edit divergence counter.** Observability only; no verdict.

`dispense.js`, changes with a client-visible verdict:

- **`FIAT_DISPENSER_PRICING` gate.** New `invalid: FIAT dispenser pricing not
  active` rejection, but the flag is genesis-active on every network, so the
  branch is unreachable in practice. No client change.
- **Multiplier clamp replacing the decrement loop.** Identical by
  construction (the loop's fixed point is `min(multiplier, floor(remaining /
  give_amount))`); a performance fix. No client change.
- **`DISPENSER_CLOSE_PER_UNIT` flag-day.** Auto-close now triggers
  when remaining cannot cover ONE unit rather than the triggering dispense's
  aggregate. The client's `DISPENSER_EMPTY` check already compared against
  the per-unit `give_amount`, so it agrees with the post-flag-day rule.
- **MAX_DISPENSES auto-close.** Emits a real `DISPENSER_CLOSE`, so
  `resolveDispenserState` resolves such a dispenser `closed` off the existing
  close stream regardless of the new `max_dispenses_reached` status string.
  No client change.
- **Validator pair keyed on `GET_COIN`.** Settlement pricing detail; the
  client does not price dispenses. No client change.
- **`DISPENSER_ORACLE_PER_TOKEN_PRICE` flag-day.** Mode B (a dispenser naming
  an `ORACLE_ADDRESS`) now divides the affordable token count by `GIVE_AMOUNT`
  to get whole fills, so a PRICE v1 quote is the price of one TOKEN rather
  than of one whole fill. Settlement pricing again, and the client does not
  price dispenses, so no new verdict: preflight cannot know the landing
  block's oracle price in any case. It DOES change what a buyer owes by a
  factor of `GIVE_AMOUNT`, so any surface that quotes a Mode B price to a
  human must multiply the quote by `GIVE_AMOUNT` to state a fill price (the
  wallet's `DispenserDetail` buy panel does).

Reviewing the refill mechanics also surfaced a pre-existing client defect
that had nothing to do with these diffs: `resolveGiveRemaining` rebuilt
give-remaining as `opening escrow - dispenses`, ignoring refills, which
under-reports a refilled dispenser and raises a false `DISPENSER_EMPTY`
error on a DISPENSE - an action that moves native coin and that Tier 1
cannot cover. It now prefers the explorer's live `state.give_remaining`
(escrow + refills - dispenses) and, on the fallback path, adds refills back
in; when the edit stream is unreachable it reports unverified rather than a
number it knows is low.

### 2026-08-10 - AIRDROP recipient membership became set-backed

`src/actions/airdrop.js` changed and the gate correctly demanded a paired
review. The diff converts `recipients` and `approved` from arrays to `Set`s and
switches three `.length` reads to `.size`, because membership was tested with
`Array.indexOf` per recipient on the synchronous per-block path for a list the
indexer's own mapper comments as carrying thousands of addresses.

No verdict the client can see moves, and the reasons are specific rather than
"it is only a refactor":

- Membership resolution here is server-side and already declared unverified,
  the same standing this file records for the `getList(..., BLOCK_INDEX)`
  list-edit resolution change across `dividend.js`, `airdrop.js` and `dispense.js`.
- The counts feeding `AIRDROP_TOTAL_VS_BALANCE` are unchanged. `recipients` is
  reassigned to the deduped `approved` before any length read, so DEBIT and both
  fee branches already saw a deduped count; a `Set` yields the identical count.
- Credit ordering is unchanged, which matters because this is a consensus path.
  A `Set` was chosen over the object-keyed idiom `dividend.js` uses precisely
  because `Set` guarantees insertion order.

Not covered by this entry, and deliberately left alone by the fixing lane: the
same loop still does `recipientAllowList.includes` and `recipientBlockList.includes`
per recipient, the same O(n x m) shape. That gap is tracked separately and, when
fixed, will move this hash again and need its own line here, but it is the same
argument: server-side membership, already unverified.

### 2026-08-11 - three proxies replaced by the value they stood in for

No handler moved. One shared cause: a mapped handler hash was standing in for
something it structurally cannot cover (a value read by symbol, a set that is not a
literal, an arithmetic expression), so each is now bound to its authoritative source
instead. The first two are gate legs; the third is bound in the indexer, because the
thing it stands in for cannot be read from outside that repo.

- **Fee-charging coverage is bidirectional.** `checkFeeQuoteSeam` now
  derives the fee-charging set by walking `xchain-indexer/src/actions/*.js` for
  `createFeesObject` callers, unions the gas-priced `DEPLOY`/`EXECUTE` pair, and
  asserts set-equality against `FEE_CHARGING_ACTIONS`. Only the exempt-contradiction
  direction was bound before, which is the direction BET's omission did NOT trip.
  The 2026-08-08 entry declined this on the grounds that it needs an AST
  walk and therefore a function-body hash; that was wrong on both counts. Charging
  a fee is a per-FILE property here (a handler either calls the helper or does
  not), and the gate already reads every one of those files, so a comment-stripped
  text walk answers it exactly. An empty walk fails CLOSED, and the basename ->
  action mapping holds for all nine current callers (airdrop, bet, callback,
  dispenser, dividend, issue, order, swap, sweep); a future handler whose basename
  is not its action name surfaces as a named CI red, not as silent drift.
- **`MAX_REFILLS` is compared by value.** The SDK comment claimed the
  `src/actions/dispenser.js` hash caught a change to the refill cap. It does not:
  the cap is `config['MAX_REFILLS']` in `xchain-indexer/src/config.js` and the
  handler only reads it by symbol, so the cap can move with every mapped hash
  unchanged. New `checkConfigConstants` leg compares the two literals by value and
  fails closed if either cannot be read exactly once; the false comment in
  `src/preflight/constants.js` now names the real source and the real check.

- **Static VM fee arithmetic is bound on the indexer side.**
  `_staticProtocolFee` reproduced, by inspection only, the acceptance arithmetic of
  `deploy.js` / `deploy_chunk.js` / `execute.js`, and none of those three is a mapped
  row here. A term added to one and not the others would have quoted a client a
  native output the handler then refuses. Fixed where the arithmetic lives rather
  than here: the four sites now call one pure `util.vmGasCost(schedule, family,
  bytes)`, and `xchain-indexer/test/unit/vm_gas_parity.test.js` drives the static quote
  and the handler-side call from identical DEPLOY v0/v1, v2/v3, v4 and EXECUTE
  fixtures, then scans all four sources so no site can re-inline a `VM_` gas key.
  Deliberately NOT a gate leg: nothing this gate reads from the outside proves two
  arithmetic expressions agree, and hashing those three handler bodies is the
  anchor-scoped hashing this file's own rationale rejects for financial logic.

Still NOT covered, and unchanged by this entry: `classifyFeeQuoteAction`'s
normalize/deny-before-exempt ordering.

### 2026-08-12 - `mint.js`, `issue.js`, `dispenser.js`, `airdrop.js`

Four rows moved at once, by two indexer commits, and the four verdicts differ.
Recorded per handler rather than as one refresh, because "the gate went red and
the hashes were updated" is exactly the non-review this file exists to prevent.

- **`mint.js` - client check CHANGED.** The handler now skips the
  MAX_SUPPLY ceiling when no positive cap is declared, gated on
  `UNCAPPED_MAX_SUPPLY_ZERO`: MAX_SUPPLY is stored as 0 when an ISSUE omits it and
  0 is the UNCAPPED sentinel, so the old comparison made an uncapped token
  unmintable. `checks/mint.js` had the mirror-image defect and it was live, not
  theoretical: `tokenField` returns STRINGS and `'0'` is truthy, so the headroom
  path ran with maxSupply=0, computed a NEGATIVE headroom, and raised
  SUPPLY_EXCEEDED (a certified error-capable, network-class code) on every mint of
  an uncapped token. At/after the flag-day that is a false block of a valid action,
  which spec §4.2 forbids. Now guarded with `numeric.isPositive`, the same shape the
  MAX_MINT cap two lines above already used, and the uncapped case is DECLARED
  unverified rather than dropped, because below the flag-day the handler still
  rejects and pre-flight has no height to tell the eras apart.
- **`issue.js` - no client change needed.** The same exemption lands on
  three cross-checks (MINT_SUPPLY > MAX_SUPPLY, the cumulative MINT_SUPPLY cap, and
  MINT_ADDRESS_MAX > MAX_SUPPLY). `checks/issue.js` mirrors NONE of the three: it
  carries only the MAX_SUPPLY amount-format check and the NOT_OWNER guard. A
  loosening with no client counterpart cannot false-block, so the correct paired
  action is this note. If any of those three is ever mirrored client-side, the
  uncapped exemption has to come with it.
- **`dispenser.js` - client check ADDED.** A new client-visible
  rejection: a format-2 edit of an ownership dispenser that supplies GIVE_ESCROW is
  `invalid: GIVE_ESCROW (must be empty when GIVE_OWNERSHIP=1)`, gated with the
  dispenser-family cohort. The create-time half of this rule was already in
  `validator.js`, but that path is authoring-only and guarded on an EMPTY
  DISPENSER_ACTION_INDEX; an edit targets the dispenser by index and never restates
  GIVE_OWNERSHIP, so only a state lookup can see it. Added to `checks/dispenser.js`
  as DISPENSER_OWNERSHIP_ESCROW, ahead of the refill early-return because the
  handler guards with `isNull` and not `isPositive`, so a supplied zero still
  trips it while the refill path ignores it. WARNING, never an error, for the
  activation reason above. This row was already stale before this review: the
  pin matched `94f1a8f~1`, so the SDK lane had been unpushable independently.
- **`airdrop.js` - no client change needed.** Allow/block membership
  moved from array `includes` to `Set.has`, which the 2026-08-08 entry at the top of
  this file predicted would move this hash. The handler's own comment states the
  approved set is unchanged, and the diff bears that out: same `recipients`
  iteration, same insertion order, an empty list stays truthy as a Set exactly as it
  was as an array. Performance only, no verdict moves, nothing to mirror.

### 2026-10-07 - BET format 4 membership-list edits

BET v4 adds one client-authorable state transition:
`VERSION|FEED_ACTION_INDEX|ALLOW_LIST|BLOCK_LIST|MEMO`. The SDK can certify the
wire format, the numeric feed reference, the three-way list-reference spelling
(empty retains, zero detaches, positive replaces), the no-op rule, and the case
where both supplied positive references are the same. Those checks now live in
the BET composer and validator, and the signing description makes clear that an
edit applies only to future bets.

Activation height, market ownership, open status, referenced-list existence and
type, and equality against a retained current reference all require indexed
state. They remain indexer-owned and cannot become SDK errors without a server
dry-run carrying that state.

### 2026-10-10 - exact integer wire fields (dispenser, order, swap)

Indexer `be3a5277b` adds one gated rule to `src/actions/dispenser/validate_format.js`,
`src/actions/order/validate.js` and `src/actions/swap/validate.js`: once
`EXACT_INTEGER_WIRE_FIELDS` is active, `EXPIRATION`, `ALLOW_LIST`, `BLOCK_LIST` and the
action-index field must be exact integers when present, else `invalid: <FIELD> (format)`.
The gate ships unarmed on every network, so no verdict moves today and nothing is
mirrored yet. When the gate is armed, the matching `checks/` modules should reject the
same non-integer values; that is a client change to make with the arming, not before.
All three hashes re-pinned at indexer `090a25136`; the trunk before `be3a5277b` was
clean against the previous pins.

### 2026-11-29 - AIRDROP dry-run native fee probe legs

Indexer `3abcef85b` changes `src/actions/airdrop/fees.js` and `legs.js` for review-round finding
20613. A read-only `DRY_RUN` that takes BTC's XCHAIN-balance fee fallback now records the
native leg it would owe in `PROBE_NATIVE_FEE_LEGS`, and the tally eligibility test moves
into `airdropNativeFeeTallyEligible` with the same `!inBatch && active` rule. No
validity rule and no verdict moves, so no `checks/` module changes. **Direction:
NEUTRAL.** The `airdrop` pin moves from `188c409e` to `c3b5f928`.

### 2026-12-21 - Shared guard fee balance accounting

The paired indexer working-tree change adds
`guard_gas_single_view_activation.GUARD_GAS_SINGLE_VIEW_ACTIVATION` to SEND and
DESTROY. Amount checks and guard fees share the running balance after activation.
Mainnet and testnet remain UNARMED; regtest activates at height 0. The client
does not execute controller guards or predict their gas, so its amount checks
remain unchanged and the authoritative probe supplies the guard verdict.
The SEND and DESTROY directory pins above include this paired change.

### 2026-12-21 - ISSUE refuses DECIMALS text with no stored integer

The paired indexer working-tree change adds `validateStoredDecimals` to
`src/actions/issue/edit_rules.js` as the last ISSUE verdict, on every network and at every
height. DECIMALS text whose stored conversion is not an integer is refused as
`invalid: DECIMALS (format)`; every earlier rejection keeps its status. The SDK field
validator already refuses `.1` through `.9` as non-integers. It still accepts `.0`, whose
numeric value is zero, so the authoritative probe supplies that one verdict. No `checks/`
module changes. **Direction: the client may pass `.0`, never the reverse.** The `issue` pin
moves from `0cb0661e` to `fc86986c`.

### 2026-12-21 - DIVIDEND and CALLBACK payout-source list policy

At `source_payout_list_policy_activation.SOURCE_PAYOUT_LIST_POLICY_ACTIVATION`, the indexer
applies the payout token's allow and block lists to the source it debits. DIVIDEND checks
`DIVIDEND_TICK`, and CALLBACK checks `CALLBACK_TICK`; either action records
`invalid: SOURCE (not authorized)` when the source is disallowed. The gate is unarmed on
mainnet and testnet and active from regtest genesis, so no public-network client verdict moves.
The SDK has no indexed list-membership state and leaves this rule to server preflight.

### 2026-12-21 - SWAP refuses an empty or zero same-chain ask

At `swap_positive_balance_amounts_activation.SWAP_POSITIVE_BALANCE_AMOUNTS_ACTIVATION`
(gates_8.js; every mainnet and testnet key UNARMED, regtest 0), `swap/validate.js`
`validateFormats` refuses a same-chain create whose balance GET_AMOUNT is empty or zero as
`invalid: GET_AMOUNT (must be positive)`. Ownership GET sides and cross-chain creates are not
judged. The row is mirrored as `ACTIVATION_MIRRORS.SWAP_POSITIVE_BALANCE_AMOUNTS`, so this gate
binds it by value, and `checks/trading.js` raises the refusal as an error where it is active. The
matching half of the rule sits in `swap_match/`, outside every mapped row, and judges offers
already stored, so it has no client check. CLIENT CHECK MOVES.

**Direction: TIGHTENS** on regtest only; no mainnet or testnet verdict moves.

### 2026-12-27 - new cross-chain transfers close on public networks

At `cross_chain_transfers_closed_activation.CROSS_CHAIN_TRANSFERS_CLOSED_ACTIVATION`, XBRIDGE
formats 0 and 3 are refused as `invalid: XBRIDGE (new cross-chain transfers closed)`. The public
height row matches the cross-chain offer closure, while regtest stays open. Formats 1 and 4 remain
open so locked value can return home. `checks/xbridge.js` mirrors the refusal for direct actions and
BATCH members without another network read. This entry was checked by its author. **Client check moves.**

### 2026-12-26 - release-state review of fifteen drifted handlers

The recorded hashes were reproduced exactly from committed indexer state `84648c582`. The new
hashes below are from the staged merged release state in the release comparison checkout. Every
mapped file and directory was diffed between those two states before any pin moved.

- **SEND:** contract-policy list reads select the bounded point-membership query, GAS reuses the
  already-read balance snapshot, and stored leg ordinals pass through the shared integer helper.
  Contract SEND is refused before policy reads at the work-limit gate; wallet membership and every
  status, text and fee are unchanged. **SDK still right; no check moves.**
- **DESTROY and MINT:** metadata-only token reads skip supply aggregation and contract-policy list
  reads select point membership. The policy answer is the same and the SDK leaves indexed policy
  and controller execution to the server. **SDK still right; no check moves.**
- **ISSUE:** controller binds now refuse an unsigned-64 overflow as `invalid: CONTROLLER (format)`,
  apply the bounded contract-load check, and guard supply rounding from hostile DECIMALS values.
  The SDK now bounds CONTROLLER at unsigned-64; its DECIMALS rule was already tighter, while the
  load decision needs indexed contract state. **Client check moves in the validator.**
- **DISPENSER:** only contract-policy point membership changes. Wallet policy answers are unchanged
  and contract state stays authoritative. **SDK still right; no check moves.**
- **DISPENSE:** the final handler reads candidates once in stored order and loads details in
  100-row batches without skipping later affordable rows. User payments remain unlimited and
  serve every candidate their value can fund. Contract payments are charged for every raw
  candidate before detail pricing and are bounded by contract work. Settlement pricing, status
  text and below-activation behavior remain unchanged. `checks/dispenser.js` now discloses this
  payment-wide behavior instead of describing one named dispenser only. **Client text moves.**
- **ORDER and SWAP:** contract-policy point membership is neutral. Both now refuse a cross-chain
  GET_AMOUNT wider than its 250-character column, and new cross-chain creates close at mainnet
  heights BTC 982272, LTC 3238988 and DOGE 6520420 with `invalid: GET_COIN (cross-chain not enabled)`.
  Testnet closes at BTC 169121, LTC 5206175 and DOGE 68219171 with the same text.
  `checks/trading.js` and the activation row now mirror both networks. **Client checks move.**
- **AIRDROP, DIVIDEND, BATCH, DEPOSIT, WITHDRAW and STAKE:** every mapped change is a
  metadata-only token lookup opting out of supply aggregation. Token existence, decimals,
  balances, fees, statuses and text are unchanged. **SDK still right; no check moves.**
- **BET:** metadata reads skip supply, DETAILS depth stops walking once refusal is known, and an
  outcome with an own `toString` key is refused instead of throwing. The SDK now uses the same
  non-throwing JSON text reader. **Client validator moves.**

Pin moves: `send` `40a0b915` to `140e0154`; `destroy` `405fa731` to `d86b2b4a`; `mint`
`f82964a8` to `baa8659a`; `issue` `f5ddcd31` to `8e6cfbca`; `dispenser` `8f0ae234` to
`f4d939ff`; `order` `ede75545` to `26e7d1f7`; `swap` `102e93e8` to `1a76e412`; `airdrop`
`41398b43` to `57474ac1`; `dividend` `59833cf5` to `25b17bd0`; `batch` `fd04c651` to
`2cf11c7c`; `deposit` `0337e430` to `adaed679`; `withdraw` `cdc2c3cf` to `a367b284`;
`stake` `56f09b8e` to `3cf4a6f6`; and `bet` `8cca0cb6` to `a1710666`.

The final `dispense` pin moves from `7fbd821e` to `2926178f`.

In the review-log form used by the pin-chain guard, the `dispenser` pin moves from `8f0ae234` to `f4d939ff`.

**DEPLOY follow-up complete:** the final static quote is authoritative for its source gas,
constructor payment ranges and bounded load verdict. It returns the ledger refusal text
`invalid: CODE_ENCODING (contract needs more than 250000 gas to load)` and returns transient
load-probe failures as `valid:false`, `busy:true`, `retryable:true`, with `retryAfterMs` and no fee
amount. Controller bindings use the separate 200000-gas guard ceiling and return
`invalid: CONTROLLER (contract needs more than 200000 gas to load)`. The SDK quote path preserves
the indexer's final answer and never derives these amounts. Before a chunked workflow publishes
its first carrier, it asks the indexer about the complete inline source and blocks on the same
refusal or final busy answer. DEPLOY has no handler hash row here, so no pin moves.

### 2026-12-24 - v1.0.13 public-network gate arming

The v1.0.13 release arms the previously pending protocol gates on the supported public chains,
apart from the operator-held gates listed below.
Height gates activate on mainnet at BTC 982272, LTC 3238988 and DOGE 6520420, and on testnet at
BTC 169121, LTC 5206175 and DOGE 68219171. Time gates and the
`ADDRESS_CONTROLLER_FULL_CONTROL`, `GATEWAY_OWN_KEY` and `ATTEST_REQUEST_BYTES` instants activate
at 1798632000 on mainnet and 1798520400 on testnet. `LAUNCH_VALIDATOR_SET_LIFT_HEIGHT` stays
unarmed on mainnet and keeps its existing testnet values, leaving only the five launch validators
and no lift date. `ATTEST_CHAIN_RESPONSE_ACTIVATION` stays unarmed on mainnet and remains armed only
on BTC testnet at 166300. `ANCHOR_STABLE_DUE_ACTIVATION` and
`ANCHOR_SUPERSESSION_MARKER_ACTIVATION` stay unarmed on both public networks. The hub-only
`PROVISIONAL_BUNDLE_FLOOR_ACTIVATION` also stays unarmed on both public networks.

The SDK activation mirrors for `SEND_REQUIRED_FIELDS`, `SWAP_POSITIVE_BALANCE_AMOUNTS`,
`VOTE_DECIDE_HORIZON`, `VM_ALLOCATION_METER` and `VM_METERED_SIZE_LIMIT` carry those exact public
heights. Their bare `mainnet` and `testnet` entries remain `UNARMED` only as fail-closed fallbacks
when the SDK cannot identify the chain coin. The earlier entries describing these gates as
regtest-only are historical and are superseded by this release map. CLIENT CHECKS MOVE at each
chain's boundary.

### 2026-12-21 - SOURCE's own address controller approves every outflow

At `ADDRESS_CONTROLLER_FULL_CONTROL` (mainnet and testnet UNARMED, regtest 0), the `destroy`,
`mint`, `issue`, `dispenser`, `order`, `swap`, `airdrop`, `dividend`, `stake` and `bet` handlers
ask the controller bound to SOURCE after the token's own controller. A denial records
`invalid: ` plus the guard's reason, an unfunded guard records `invalid: insufficient funds
(guard gas)`, and an approval bills the metered gas beside the token guard's fee. The verdict comes
from a contract run over indexed state, which the SDK does not hold, so the authoritative probe
reports it. No `checks/` module changes, and below the gate every handler runs as before.

### 2026-12-21 - one offer holds a token's ownership escrow

At `ownership_escrow_holder_activation.OWNERSHIP_ESCROW_HOLDER_ACTIVATION` (every mainnet and
testnet key UNARMED, regtest 0), an `order` or `swap` cancel releases the ownership escrow only
when that offer holds it, and `dispense` refuses a dispenser that does not hold it as
`invalid: ownership escrow holder`. Holder state is indexed state, so there is no client check.

### 2026-12-21 - a BATCH dry-run judges a multipart FILE by the batch rule

`batch/probe.js` asks the batch multipart validator for the next verdict when a FILE part arrives
without bytes, and otherwise reports the payload as not judged. It changes the dry-run report only,
never a settled BATCH. No `checks/` module changes.

### 2026-12-22 - DESTROY refuses an unparseable GAS amount before its guards

`destroy/controller_guard.js` tests a GAS leg's AMOUNT with `bcparses` before the single-view debit
and the address guard's sums, and records `invalid: AMOUNT (format)` where the raw helpers would
have thrown. Both branches sit behind gates that are UNARMED on mainnet and testnet, and every
amount that parses keeps its verdict and fee. `checks/send.js` already refuses such an amount.
NO CLIENT CHECK MOVES.

Pin moves:

- the `destroy` pin moves from `22f23217` to `405fa731`
- the `mint` pin moves from `d2814219` to `f82964a8`
- the `issue` pin moves from `fc86986c` to `f5ddcd31`
- the `dispenser` pin moves from `6d6f8474` to `8f0ae234`
- the `dispense` pin moves from `117f45b4` to `7fbd821e`
- the `order` pin moves from `c80b3760` to `ede75545`
- the `swap` pin moves from `8ec89e36` to `102e93e8`
- the `airdrop` pin moves from `ac503ce7` to `41398b43`
- the `dividend` pin moves from `77676efb` to `59833cf5`
- the `batch` pin moves from `5f4d0b3a` to `fd04c651`
- the `stake` pin moves from `9d5ddf7b` to `56f09b8e`
- the `bet` pin moves from `5c84e8b9` to `8cca0cb6`

### 2026-12-22 - VOTE limits how far ahead an early-closing poll may end

At `vote_decide_horizon_activation.VOTE_DECIDE_HORIZON_ACTIVATION` (gates_8.js; every mainnet and
testnet key UNARMED, regtest 0), `vote/validate.js` `validateCreateDecideHorizon` refuses a VOTE v0
that sets DECIDE_THRESHOLD when END_BLOCK is more than `MAX_DECIDE_POLL_BLOCKS` past the creation
block, as `invalid: END_BLOCK (more than <limit> blocks ahead with DECIDE_THRESHOLD)`. The limits
are 12960 blocks on BTC, 51840 on LTC and 129600 on DOGE. `vote/` sits outside every mapped row, so
no pin moves. The row is mirrored as `ACTIVATION_MIRRORS.VOTE_DECIDE_HORIZON`, so this gate binds it
by value, and `checks/misc.js` raises the refusal as an error where it is active. CLIENT CHECK MOVES.

**Direction: TIGHTENS** on regtest only; no mainnet or testnet verdict moves.

### 2026-12-31: fee-lane handler review

Reviewed the handler changes of the January indexer update and renewed each digest
with `bin/preflight_handler_dirs.js`.

- SEND: guard-gas burn credits change ledger bookkeeping; the server judges guards, so no SDK rule is needed.
- ISSUE: the server refuses new names containing XCHAIN from its activation height while preserving existing tokens; its reserved-name verdict already reaches the SDK, so no SDK rule is needed.
- AIRDROP: guard balances reserve the protocol fee before guard gas; the server owns guard execution, so no SDK rule is needed.
- DIVIDEND: guard balances reserve the protocol fee before guard gas; the server owns guard execution, so no SDK rule is needed.
- BATCH: the server checks XCHAIN presence before its fee budget; the server owns that chain state, so no SDK rule is needed.
