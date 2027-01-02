# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased] - proposed 1.1.0

- Label unpriced fee outputs as built amounts and clarify default preflight requests, refusals and report timing in the migration guide.
- Refuse proven positive XCHAIN fees on a closed schedule across raw builds, batches, estimates and submissions, including with preflight disabled.
- Run contract preflight by default and report indexed-state refusals as `PREFLIGHT_FAIL`.
- Support off, warn and block aliases while retaining SDK-wide off/warn local halt checks and null direct skipped results.
- Share a three-second added-read budget, make one abortable fee-due quote without retry, and cache schedules for five seconds across parallel builds.
- Return frozen `preflight` reports that disclose closed payment, unknown pricing, constructor bounds and both mismatched fee amounts.
- Preserve BigInt arithmetic in browser bundles.
- Require `ws` 8.23.4 or later, which repairs four denial-of-service advisories.
- Document every compatibility case in [Changing from 1.0.14](docs/changing_from_1_0_14.md).

## [1.0.14] - 2026-12-30

### Fixed

- Messages can be encrypted and opened in engines whose crypto library has no secp256k1, such as Electron.

## [1.0.13] - 2026-12-28

### Changed

- A contract publish stops before the first payment when the fee quote is refused or the server is busy.
- The check before signing reports new orders and swaps between two chains as closed from the release heights.
- Armed ATTEST_CHAIN_RESPONSE_END on BTC:testnet at 169121.
- Armed METERED_SIZE_LIMIT_ACTIVATION on BTC:mainnet at 982272.
- Armed METERED_SIZE_LIMIT_ACTIVATION on LTC:mainnet at 3238988.
- Armed METERED_SIZE_LIMIT_ACTIVATION on DOGE:mainnet at 6520420.
- Armed METERED_SIZE_LIMIT_ACTIVATION on BTC:testnet at 169121.
- Armed METERED_SIZE_LIMIT_ACTIVATION on LTC:testnet at 5206175.
- Armed METERED_SIZE_LIMIT_ACTIVATION on DOGE:testnet at 68219171.
- Armed VM_ALLOCATION_METER_ACTIVATION on BTC:mainnet at 982272.
- Armed VM_ALLOCATION_METER_ACTIVATION on LTC:mainnet at 3238988.
- Armed VM_ALLOCATION_METER_ACTIVATION on DOGE:mainnet at 6520420.
- Armed VM_ALLOCATION_METER_ACTIVATION on BTC:testnet at 169121.
- Armed VM_ALLOCATION_METER_ACTIVATION on LTC:testnet at 5206175.
- Armed VM_ALLOCATION_METER_ACTIVATION on DOGE:testnet at 68219171.
- Armed VM_NATIVE_DEPTH_ACTIVATION on BTC:mainnet at 982272.
- Armed VM_NATIVE_DEPTH_ACTIVATION on LTC:mainnet at 3238988.
- Armed VM_NATIVE_DEPTH_ACTIVATION on DOGE:mainnet at 6520420.
- Armed VM_NATIVE_DEPTH_ACTIVATION on BTC:testnet at 169121.
- Armed VM_NATIVE_DEPTH_ACTIVATION on LTC:testnet at 5206175.
- Armed VM_NATIVE_DEPTH_ACTIVATION on DOGE:testnet at 68219171.
- Armed ATOMIC_FEE_RATE_POLICY_ACTIVATION on BTC:mainnet at 982272.
- Armed ATOMIC_FEE_RATE_POLICY_ACTIVATION on LTC:mainnet at 3238988.
- Armed ATOMIC_FEE_RATE_POLICY_ACTIVATION on DOGE:mainnet at 6520420.
- Armed ATOMIC_FEE_RATE_POLICY_ACTIVATION on BTC:testnet at 169121.
- Armed ATOMIC_FEE_RATE_POLICY_ACTIVATION on LTC:testnet at 5206175.
- Armed ATOMIC_FEE_RATE_POLICY_ACTIVATION on DOGE:testnet at 68219171.
- Armed CHUNK_REVEAL_POLICY_ACTIVATION on BTC:mainnet at 982272.
- Armed CHUNK_REVEAL_POLICY_ACTIVATION on LTC:mainnet at 3238988.
- Armed CHUNK_REVEAL_POLICY_ACTIVATION on DOGE:mainnet at 6520420.
- Armed CHUNK_REVEAL_POLICY_ACTIVATION on BTC:testnet at 169121.
- Armed CHUNK_REVEAL_POLICY_ACTIVATION on LTC:testnet at 5206175.
- Armed CHUNK_REVEAL_POLICY_ACTIVATION on DOGE:testnet at 68219171.
- Armed CPFP_DESCRIPTOR_PARITY_ACTIVATION on BTC:mainnet at 982272.
- Armed CPFP_DESCRIPTOR_PARITY_ACTIVATION on LTC:mainnet at 3238988.
- Armed CPFP_DESCRIPTOR_PARITY_ACTIVATION on DOGE:mainnet at 6520420.
- Armed CPFP_DESCRIPTOR_PARITY_ACTIVATION on BTC:testnet at 169121.
- Armed CPFP_DESCRIPTOR_PARITY_ACTIVATION on LTC:testnet at 5206175.
- Armed CPFP_DESCRIPTOR_PARITY_ACTIVATION on DOGE:testnet at 68219171.

### Fixed

- Resolve pre-flight fee and activation checks from the network stored on real SDK instances.
- Keep the default compression input cap when `maxInputBytes` is unusable.
- Patch the `bip174` copy loaded by the bitcoinjs-lib 6 fallback.
- Refuse a known consumed chunked-deploy group before broadcasting paid carriers.
- Report the public-network closure of new cross-chain transfers while leaving return transfers open.

## [1.0.10] - 2026-12-22

### Changed

- Move the mainnet anchor row-root activation heights earlier so single-transaction anchors switch on sooner.

## [1.0.9] - 2026-12-21

### Added

- Verifies anchored archive row proofs against the row-root commitment.
- Declares the explorer status hub_source, hub_price and health fields.

### Changed

- Set the anchor row-root activation heights for the 1.0.9 roll.
- Pre-flight SEND and BATCH handlers read own-keyed TICK and DESTINATION tables.

## [1.0.6] - 2026-12-19

### Changed

- Mirror the indexer recipient-limit removal in preflight checks.

### Fixed

- Hard-stop preflight when a SEND destination has an invalid format.

## [1.0.5] - 2026-12-17

### Added

- Carrier binding reads canonical multisign action carriers from a PSBT and refuses ambiguous or mixed ones.
- Carrier binding accepts PSBTs in base64 as well as hex.

### Changed

- Bitcoin chain-era attestation responses are unarmed on mainnet in the shared gate registry.

## [1.0.4] - 2026-12-15

### Changed

- The vendored coin files carry the BTC 980,200 and DOGE 6,498,500 mainnet genesis and its hashes.

### Fixed

- Pre-flight activation warnings name only the activation for the chain being acted on.
- Pre-flight hard-blocks indexer refusals that no later block or state change can lift.

## [1.0.3] - 2026-12-14

### Changed

- Pre-flight mirrors the indexer's SEND required-field refusals.
- The pre-flight price handler follows the PRICE batch hub push admission row.

## [1.0.2] - 2026-12-10

### Changed

- The airdrop recipient cap is exported on the activation constant surface and pinned by value to the indexer gate.
- Contract templates are re-embedded after validation and escrow documentation fixes.
- Re-embedded the escrow contract template from xchain-contracts.

### Fixed

- Preflight coalescing uses sorted type-tagged reservation identities instead of ambiguous delimiter joins.
- MCP compose preserves raw-key funding through SDK address resolution, and balance filters require query and type together.
- The MCP lock resolves the published SDK version and the parity guard checks both declared and resolved lock versions.

## [1.0.1] - 2026-12-06

### Fixed
- The bitcoinjs-lib 6 fallback loads its bip174 converters through the bip174-v2 alias.
- cross-spawn is overridden to its patched 7.1.2 release.
- The mainnet prelaunch seed-source allowlist admits the operator's exchange addresses.

## [1.0.0] - 2026-12-05

### Added
- The prelaunch address list and the mainnet validator set are filled in.
- Prelaunch validator and seed sources are admitted on mainnet.
- The SDK consensus gate canon is armed, with the SPV sub-trees on mainnet.
- Mainnet gates sit above genesis and at their dependency heights.
- Pre-flight refusals move onto the gates armed for this release.
- Multipart file publishing is armed on mainnet.

### Changed
- Pre-flight handler hashes are re-pinned after the indexer review.
- Contract templates are re-embedded.
- SDK and MCP production trees are audited in CI.
- Metadata export flows are resolved.

### Fixed
- The SDK falls back to the explorer exact EXECUTE fee quote when the public quote refuses it.
- The native fee oracle fallback is scoped to Bitcoin, and stale native quotes fall back to XCHAIN.
- XBRIDGE ticker wire shapes are preserved.
- Pre-flight timeouts are validated and stale token absences stay unverified.
- Invalid file assembly waits are rejected immediately.
- Wildcard WebSocket delivery works per frame.
- MCP submit errors and optional gates are reported accurately.
- Vite production builds no longer stop on internal paths of the bitcoinjs-lib 6 fallback.
- Contract metering preserves a contract's own function source under the ToNumber meter.

### Security
- Recipients, tickers and fees are checked against caller intent before signing.
- Inflate output is capped and redirects stay on the configured agents.
- Encoder credentials stay off a discovered hub's endpoints.
- Co-signer allowed outputs admit only self-attributing scripts.
- Malformed WebSocket envelopes are contained in the client instead of crashing the host.
- Pre-flight reports are deep-frozen.
- Anchor checkpoints are bound to the requested network and multi-input change to caller-owned scripts.
- Validators sign a KEY_PROOF with their own signing key for STAKE and DELEGATE, and non-canonical proofs are refused.
- Contract metering charges string-to-number coercions according to input size.

## [0.28.2] - 2026-11-25

### Added
- Added wallet login challenges, login address proofs and BIP-322 simple Taproot message signing.
- Added wallet action request helpers, an in-memory wallet callback store and a lightweight auth entry point.

### Changed
- Made the connect codec an optional peer dependency that loads lazily.
- Synced the embedded contract templates with xchain-contracts.

### Fixed
- Bounded deep regular expression literals that follow `await` in deploy lint, matching the indexer.
- Serialized an array VOTE callbackParams as a JSON array.
- Ordered multipart resume action indexes numerically and failed a file wait at once on an invalid action index.

### Added
- Added BIP-322 simple message signing and verification for taproot addresses through the `format: 'bip322-simple'` option of `sdk.auth.signMessage`.
- Added `sdk.auth.verifyLogin` to check a wallet login and every shared address in its own format within a 60 minute window without throwing.
- Added `sdk.auth.holdsAtLeast` to compare a proven address's token balance with a minimum.
- Added `sdk.auth.receiveCallback` with a single-use nonce store for wallet request callbacks.
- Added TypeScript declarations for these auth methods in `index.d.ts`.
- Added `sdk.connect.signAction` to build a validated wallet action request and link.

### Security
- Applied the partial PSBT fee ceiling before classical multisig signatures are released.
- Bound co-signer envelope decoding to validated envelope context instead of PSBT leaf metadata.
- Authorized two-transaction custom outputs only on the transaction leg that emits them.

## [0.28.0] - 2026-11-22

### Added
- Added resumable multipart FILE publishing for up to 65,535 parts with confirmed funding waves and gated manifests.
- Added multipart planning, assembly reads, progress events and two-step Taproot envelope recovery support.

### Changed
- Mirrored the testnet ORDER_GET_ADDRESS_COIN and LINT_REGEX_GROUP_DEPTH rules in preflight and deploy linting, with mainnet unarmed.
- Attached required native-coin fee outputs through the shared submit path for Litecoin and Dogecoin.
- Signed and verified Bitcoin messages in the SDK itself instead of through an external package.

### Fixed
- Hardened helper API JSON-RPC validation, error codes and rate-limit accounting for malformed requests.
- Made preflight timeouts, coalescing, stale balance handling and halt-class findings fail closed consistently.
- Preserved spent-input and change metadata after post-broadcast failures and stabilized WebSocket reconnect catch-up.
- Refused prefixed, hexadecimal, binary and octal integer literals and over-wide values in preflight and checked address checksums.

### Security
- Updated vulnerable dependencies, including bitcoinjs-lib, hono, qs, pbkdf2, serialize-javascript, follow-redirects and body-parser.

### Fixed
- Attached required native-coin fee outputs in the shared action submission path, covering direct submits and all workflow helpers.

## [0.27.0] - 2026-11-01

### Added
- Added checkpoint supersession verification and reporting for light clients, and archive validator set checks on fold wrappers.

### Changed
- Armed this release's testnet gates and mirrored the same-token offer refusal in pre-flight.
- Moved the Node pin to the pinned Node 22 patch.
- Armed ARCHIVE_ROLLCALL_PRESENCE_ACTIVATION on BTC:testnet at 158557.
- Armed ARCHIVE_ROLLCALL_PRESENCE_ACTIVATION on LTC:testnet at 4949697.
- Armed ARCHIVE_ROLLCALL_PRESENCE_ACTIVATION on DOGE:testnet at 68035864.
- Armed CHECKPOINT_SUPERSEDE_ACTIVATION on BTC:testnet at 158557.
- Armed CHECKPOINT_SUPERSEDE_ACTIVATION on LTC:testnet at 4949697.
- Armed CHECKPOINT_SUPERSEDE_ACTIVATION on DOGE:testnet at 68035864.
- Armed ADMIT_CHAIN_MARGIN_ACTIVATION on LTC:testnet at 4949697.

### Fixed
- Stopped mutating uint8array-tools exports and guarded their aliases.
- Pre-flight checks for batches, fees, numeric fields and halted chains were tightened to match the validators.
- Airdrop leg limits and PSBT signing checks were corrected, and MuSig2 co-signing validates its inputs more strictly.
- Light-client checkpoint, quorum and validator-set following were hardened, and hub config sync and decoder parsing handle bad data safely.

### Fixed
- Bound chunk spend gates and Taproot envelope commits to the caller key before signing.
- Awaited hub discovery before explorer search and gated-file fetch requests.
- Ignored empty or invalid hub validator lists when deciding whether regtest needs a hub.

## [0.26.2] - 2026-10-21

### Changed
- Released with the testnet arming patch; this component carries no code change.

## [0.26.1] - 2026-10-21

### Changed
- Upgraded the bitcoin signing stack to bitcoinjs-lib 7.
- Sent long getFeeQuote queries as POST.
- Weighed a BATCH AIRDROP per leg at the leg-weight gate height.

### Added
- Warned on unresolved caret ISSUE ticks before the rule arms.
- Declared the explorer status list_any_coin_items map.

### Fixed
- Accepted plain Uint8Array bytes from bitcoinjs-lib 7 in the co-signer, carrier and decoder checks.
- Raised follow-redirects to its patched release for two new advisories.

## [0.26.0] - 2026-10-20

### Changed
- Upgraded the Noble signing dependencies to version 2.
- Registered the dispenser and bet edit events on the address channel.
- Corrected the regtest defaults and re-synced the contract templates.

### Fixed
- Fixed VOTE decimal sums and the BET format docs.

## [0.25.0] - 2026-10-18

### Added
- Pinned the TBTC, TLTC and TDOGE testnet launch trust roots from the live explorer.
- Added regtest arming for the chunk reassembly parent status rule and read the unstake journal arming lever through the sdk env view.

### Changed
- Carried the anchor checkpoint sequence and unstake row journal gate rows and retired the copied price, archive, index map and relay gates.
- Repinned the send, airdrop, dispenser, order and swap handlers after the gate retirements and the native fee tally change.

### Fixed
- Resynced the vendored lint-core scope analysis with xchain-vm and the embedded crowdsale template.

### Removed
- Stopped exporting patternDeclares from the vendored contract lint-core scope analysis.

## [0.24.0] - 2026-10-17

### Added
- Carried the remote token pin, bridged policy, fiat dispenser, token supply and execute fee cap rules, each behind a gate.
- Matched pre-flight to the indexer on resolved tick balances, cancelling dispensers and armed amount rules.

### Changed
- Built and checked the phase-two reveal before broadcasting phase one, and bound TAPROOT raw data before broadcast.
- Computed describe warnings, fee percentages and the light-client stake total with exact decimals.
- Paced websocket client sends under the server rate and retried dropped subscribes and catch-ups.
- Armed ORDER_MATCH_PRICE_CROSS_ACTIVATION on BTC:testnet at 156908.
- Armed ORDER_MATCH_PRICE_CROSS_ACTIVATION on LTC:testnet at 4927400.
- Armed ORDER_MATCH_PRICE_CROSS_ACTIVATION on DOGE:testnet at 68005165.
- Armed REMOTE_TOKEN_ADMISSION_ACTIVATION on BTC:testnet at 156908.
- Armed REMOTE_TOKEN_ADMISSION_ACTIVATION on LTC:testnet at 4927400.
- Armed REMOTE_TOKEN_ADMISSION_ACTIVATION on DOGE:testnet at 68005165.

### Fixed
- Refused mainnet submissions before launch and VOTE amounts with a nonzero digit past eight decimal places.

### Security
- Bumped fast-uri, ip-address, proxy-addr, shell-quote and brace-expansion to resolve security advisories.

### Changed
- Re-embedded the vesting template and safe-transfer pattern with exact positive-payout guards.
- Re-embedded the crowdsale 1.4.0 template with `burnUnsold` support for finalized inventory.
- `estimateFees withholds an envelope commit`, returning `psbt: null` and `signable: false` with the reason `ENVELOPE_PAIR_SIGN_VIA_SUBMIT_ACTION`, because the commit is safe to sign only together with its reveal through `submitAction`.
- The raw encoder client `estimateFee` passes the envelope answer through unchecked.

### Fixed
- `submitAction` now authorizes the hub `feeQuote` protocol-fee output in its reconcile gate, capped at the quoted address and amount, so a quoted submit no longer fails `UNRECONCILED_OUTPUT`. For P2SH and P2WSH two-phase encodings the output is not authorized on the funding phase.
- Corrected the 0.23.0 note on encoder -32603 handling: the encoder client retries no encoder JSON-RPC body error, -32603 included, because such errors mix node outages with node rejections and are treated as final.

## [0.23.0] - 2026-10-11

### Added
- Added BET feed list edit support and exposed it through format discovery.
- Added mirror admission margin gate rows and read the native fee mode from the coin registry.
- Emitted a not_replayed event when a catch-up completes with lifecycle types it could not replay.

### Changed
- Retried encoder -32603 body errors only when safe and respected RPC safety in encoder retries.
- Scoped submitAction commit signing to the supplied utxos.
- Armed ANCHOR_EMPTY_FOLD_REJECT_ACTIVATION on BTC:testnet at 156230.
- Armed ANCHOR_EMPTY_FOLD_REJECT_ACTIVATION on LTC:testnet at 4912984.
- Armed ANCHOR_EMPTY_FOLD_REJECT_ACTIVATION on DOGE:testnet at 67989993.
- Armed COOLDOWN_MATURITY_ESCROW_REVERSAL_ACTIVATION on BTC:testnet at 156230.
- Armed COOLDOWN_MATURITY_ESCROW_REVERSAL_ACTIVATION on LTC:testnet at 4912984.
- Armed COOLDOWN_MATURITY_ESCROW_REVERSAL_ACTIVATION on DOGE:testnet at 67989993.
- Armed DISPENSER_REFILL_POLICY_ACTIVATION on BTC:testnet at 156230.
- Armed DISPENSER_REFILL_POLICY_ACTIVATION on LTC:testnet at 4912984.
- Armed DISPENSER_REFILL_POLICY_ACTIVATION on DOGE:testnet at 67989993.
- Armed ATTEST_RELAY_RESPONSE_DEADLINE_ACTIVATION on BTC:testnet at 1791804379.
- Armed ATTEST_RELAY_RESPONSE_DEADLINE_ACTIVATION on LTC:testnet at 1791804379.
- Armed ATTEST_RELAY_RESPONSE_DEADLINE_ACTIVATION on DOGE:testnet at 1791804379.
- Armed BRIDGE_ROW_FIELDS_TERMINAL_ACTIVATION on BTC:testnet at 156230.
- Armed BRIDGE_ROW_FIELDS_TERMINAL_ACTIVATION on LTC:testnet at 4912984.
- Armed BRIDGE_ROW_FIELDS_TERMINAL_ACTIVATION on DOGE:testnet at 67989993.
- Armed ADMIT_CHAIN_MARGIN_ACTIVATION on DOGE:testnet at 67989993.
- Armed ATTEST_BATCH_HEAD_STATE_HASH_ACTIVATION on BTC:testnet at 156230.
- Armed ATTEST_BATCH_HEAD_STATE_HASH_ACTIVATION on LTC:testnet at 4912984.
- Armed ATTEST_BATCH_HEAD_STATE_HASH_ACTIVATION on DOGE:testnet at 67989993.

### Fixed
- Bound contract waiters to explorer rows and attached the native fee output to every deployContract on LTC and DOGE.
- Refused segwit and taproot multisig derivation on networks without segwit.
- Advanced the websocket catch-up cursor only on NEW_ACTION and CATCH_UP_COMPLETE.

### Changed
- `CoSigner` now refuses an explicit `SIGHASH_ALL` and signs only `SIGHASH_DEFAULT`, because the bare 64-byte key-path signature cannot carry the sighash flag byte, superseding the 0.10.0 note that ALL is accepted.

### Fixed
- Fee estimates now expose exact decimal-string satoshi totals and a `feeError` when missing input values or outputs above inputs make the fee indeterminate, instead of returning a misleading numeric fee.
- `estimateFees` now runs `reconcileEncoded` before returning its directly signable PSBT and withholds an envelope reveal leg that it cannot independently reconcile.
- `submitAction` default-path signing now signs only caller-supplied UTXOs and refuses encoder-added unsigned inputs.
- Agent sessions with `allowedDestinations` now keep MINT, MESSAGE and SWEEP destinations as full addresses so co-signer policy can match them.

## [0.22.4] - 2026-10-05

### Changed
- Synced the gate registry shared rows with the indexer canonical copy.

## [0.22.0] - 2026-10-04

### Changed
- Made MuSig2 agent session tests hermetic and split them into focused suites.
- Armed ORACLE_ROUND_TIME_ACTIVATION on BTC:testnet at 155158.
- Armed ORACLE_ROUND_TIME_ACTIVATION on LTC:testnet at 4907593.
- Armed ORACLE_ROUND_TIME_ACTIVATION on DOGE:testnet at 67966647.

## [0.21.3] - 2026-10-03

### Added
- Added light-client parsing and canonical ordering for folded anchor bundles.
- Exposed transaction block lookup through the encoder client.
- Added coin-qualified LIST tickers, ticker list compaction and bounded LIST activation reads.
- Added LIST formats and validation for list names and descriptions.

### Changed
- Documented controller custody routing in SDK preflight checks.
- Armed ANCHOR_BUNDLE_ORDER_ACTIVATION on BTC:testnet at 155001.
- Armed ANCHOR_BUNDLE_ORDER_ACTIVATION on LTC:testnet at 4906040.
- Armed ANCHOR_BUNDLE_ORDER_ACTIVATION on DOGE:testnet at 67962387.
- Armed PRICE_V1_CANONICAL_ACTIVATION on BTC:testnet at 1791061097.
- Armed PRICE_V1_CANONICAL_ACTIVATION on LTC:testnet at 1791061097.
- Armed PRICE_V1_CANONICAL_ACTIVATION on DOGE:testnet at 1791061097.
- Armed STAKE_WEIGHT_COLLATION_ACTIVATION on BTC:testnet at 155001.
- Armed STAKE_WEIGHT_COLLATION_ACTIVATION on LTC:testnet at 4906040.
- Armed STAKE_WEIGHT_COLLATION_ACTIVATION on DOGE:testnet at 67962387.
- Armed ANCHOR_FOLD_ACTIVATION on BTC:testnet at 155001.
- Armed ANCHOR_FOLD_ACTIVATION on LTC:testnet at 4906040.
- Armed ANCHOR_FOLD_ACTIVATION on DOGE:testnet at 67962387.
- Armed ARCHIVE_SECTION_VERDICT_STATE_HASH_ACTIVATION on BTC:testnet at 155001.
- Armed ARCHIVE_SECTION_VERDICT_STATE_HASH_ACTIVATION on LTC:testnet at 4906040.
- Armed ARCHIVE_SECTION_VERDICT_STATE_HASH_ACTIVATION on DOGE:testnet at 67962387.
- Armed LIST_META_ACTIVATION on BTC:testnet at 155001.
- Armed LIST_META_ACTIVATION on LTC:testnet at 4906040.
- Armed LIST_META_ACTIVATION on DOGE:testnet at 67962387.

### Fixed
- Restored separate token activation sentinels for each testnet chain.

## [0.21.1] - 2026-10-01

### Added
- Added light-client parsing and canonical ordering for folded anchor bundles.
- Exposed transaction block lookup through the encoder client.
- Added coin-qualified LIST tickers, ticker list compaction and bounded LIST activation reads.

### Changed
- Documented controller custody routing in SDK preflight checks.
- Armed the testnet release train at BTC 154566.
- Armed testnet mirror admission producers at BTC 154234, LTC 4903068 and DOGE 67936053.
- Armed testnet mirror admission consumers at BTC 154291, LTC 4903291 and DOGE 67936888.
- Armed the testnet anchor attestation barrier at BTC 154291.
- Armed testnet token bridges at BTC 154567, LTC 4903068 and DOGE 67951140.
- Armed testnet token policy inheritance at BTC 154567, LTC 4903068 and DOGE 67951140.

### Fixed
- Restored separate token activation sentinels for each testnet chain.

## [0.21.0] - 2026-09-29

### Added
- Added light-client parsing and canonical ordering for folded anchor bundles.
- Exposed transaction block lookup through the encoder client.

### Changed
- Documented controller custody routing in SDK preflight checks.
- Armed the testnet release train at BTC 154566.
- Armed testnet mirror admission producers at BTC 154567, LTC 4903068 and DOGE 67951140.
- Armed testnet mirror admission consumers at BTC 154614, LTC 4903291 and DOGE 67952082.
- Armed the testnet anchor attestation barrier at BTC 154614.
- Armed testnet token bridges at BTC 154567, LTC 4903068 and DOGE 67951140.
- Armed testnet token policy inheritance at BTC 154567, LTC 4903068 and DOGE 67951140.

### Fixed
- Restored separate token activation sentinels for each testnet chain.

## [0.20.1] - 2026-09-23

### Fixed
- Re-slid BTC and DOGE testnet activations with LTC inert, added exact BET and Coinpay arithmetic, and emitted TIS v1.1.1 NFT documents.


## [0.20.0] - 2026-09-17

### Added
- `README.md` documents the `src/api` submodule's `createApp` and `startApi` exports, and `index.d.ts` types both.

### Changed
- The vendored registry includes mirror-admission and anchor-attestation barrier rows.
- Activation modules and preflight pins follow the consolidated consensus layout.

## [0.19.0] - 2026-09-16

### Added
- XBRIDGE encoding and a bridge builder method.
- The ISSUE format 7 bridge field rules and the reserved-roots list are mirrored by value.
- XBRIDGE is priced and the bridge-era ISSUE and DESTROY pre-flight rules are predicted.
- Plain-English descriptions for every XBRIDGE version, bounded by the cosigner value policy.
- A caret ticker reference is compacted on the ISSUE edit formats only, never on a create.

### Changed
- Audited transitive packages move to their patched releases (lockfile only).
- Restructured under the platform code-structure standard (feature directories, snake_case files, split test suites, restored comments); consensus identity byte-identical and pinned.

### Fixed
- Address-list items validate against the configured network's coins instead of length alone.
- A caret ticker reference is accepted on every ISSUE format the way consensus resolves it.

## [0.18.0] - 2026-09-11

### Added
- `index.d.ts` now declares the low-level WebSocket client and the `sdk.ws` member, so TypeScript callers can use the raw subscribe/on surface.
- Preflight rejects an amount the ledger would not credit as written (exponential, hex, signed or over-wide spellings) for ISSUE, MINT and DISPENSER; the check is advisory and the indexer stays the authority.

### Changed
- `sync-templates` gains a `--check` drift guard, the action-roundtrip golden generator is CLI-only so `test:all` no longer rewrites it, and the unused `batchLimits` helpers are dropped.

### Fixed
- `AttestationHelpers.llm()` rejects a non-string `opts.system` instead of serializing it as `[object Object]`.
- `HubConnector` cross-checks the coin consensus hashes the hub serves on `getallconfigs` against the bundled coin files and logs any coin that disagrees.
- The Docker image no longer tries to bake a `.env` file, so the build succeeds on the legacy builder and configuration reaches the container as environment only.

## [0.17.0] - 2026-09-10

### Added
- `findToken(tick)` and `tokenExists(tick)` answer a missing ticker as `null`/`false` instead of throwing on the explorer's 404, and unwrap the token record from its `info` envelope; `getToken()` keeps its raw nested shape and is now documented as such.
- Every deploy path now refuses a contract that exports no conforming `meta` before the action is composed, with the chain's own verdict string, and `sdk.contracts.getExportedMeta()` exposes the same static read.
- The vendored contract transform and deploy linter carry the rest-pattern metering rule and the `banned-rest` positions, so the author-facing linter and the chain agree on what deploys.

### Changed
- The vendored mainnet activation twin is armed at genesis under the 2026-09-09 ruling.

### Fixed
- The x402 challenge MAC is compared with the shared constant-time comparator.
- The encoder's written compression bytes are carried through the encoder and lifecycle manager, so the confirm string matches what the PSBT actually holds.

## [0.16.0] - 2026-09-08

### Added
- `getBalancesBatch(addresses)` and `getCoinpayObligationsBatch(addresses)` read up to 20 addresses in one explorer request each, so a wallet poll costs one request per chain instead of two per address.
- `SDKRateLimitedError` (code `RATE_LIMITED`) is thrown for an HTTP 429 that survives the retry, carrying `service`, `status` and the server's `retryAfterSeconds`.

### Changed
- The pre-flight indexer map re-pins `batch.js` after its chunk-carrier weight comment was rewritten for deferred chunked assembly; no client behaviour changes.
- A 429 retry honours `Retry-After` (or `RateLimit-Reset`) up to `retryAfterMaxDelay` (60 s) instead of the backoff cap, and is retried once (`maxRateLimitRetries`); 5xx backoff still caps at `maxDelay`.

## [0.15.3] - 2026-09-08

### Added
- The deploy workflow resolves a chunked contract through the explorer's reported contract index, so a group completed by a later carrier still resolves.

## [0.15.1] - 2026-09-07

### Added
- `sdk.freshness()` and `sdk.assertFresh()` read the explorer's tip-freshness marker, and `submitAction({ strictFreshness })` refuses to build on a stale tip.

## [0.15.0] - 2026-09-07

### Added
- `sdk.waitForContractState()`, `sdk.waitForContractBalance()` and the bound `contract.waitForState()` / `contract.waitForBalance()` wait on a contract's own state instead of on transaction confirmation.
- `submitAction({ awaitContract })` gates a contract action on that state before returning, so a deposit cannot be settled before the indexer has executed it.
- `sdk.onXcall(callId, cb)` follows one cross-chain call's completion, expiry and initial snapshot.
- An `encoderApiKey` option (with an `ENCODER_API_KEY` env fallback) sends `x-api-key`, so the SDK can reach an xchain-encoder whose operator set `API_KEY`.

### Fixed
- `onAddress` delivers the XCALL_COMPLETED and XCALL_EXPIRED frames the explorer routes to an address instead of dropping them.
- A MuSig2 `sessionId` is single-use: every repeat is refused, so one secret nonce can no longer be re-issued and spent in two signing sessions.
- A malformed `SDK_API_RATE_LIMIT` such as `0junk` or `0.5` falls back to the 300-request default and warns at startup instead of silently disabling the helper API's rate limiter; an exact `0` is still the only off switch.
- The 64-bit value validator rejects `-0.5` and `+/-Infinity` with stock bitcoinjs-lib's own error strings instead of a fractional-component message or a native BigInt conversion error.

### Fixed
- An explicit unconfirmed policy is honoured and hand-picked inputs are completed.
- A submit change output is registered so consecutive session submits chain.
- Preflight no longer files actions with nothing to verify under "Could not verify"; the batch handler is re-pinned and the indexer map re-anchored.

### Changed
- DEPOSIT, EXECUTE and WITHDRAW default to `strictStatus`, refusing to resolve on an action row the indexer has not yet written a status for.
- The light client fetches an explorer validator set once per checkpoint height per session instead of once per proof.
- The stripped-globals module is vendored from the VM and guarded against drift.
- The vendored coin registry is resynced from the hub.
- Three dependency floors move off advisory ranges disclosed against the shipped tree, with hono gaining a floor it did not have.
- The x402 challenge verifier compares MACs with the SDK's shared constant-time token comparison, so a truncated MAC no longer short-circuits on operand length.

## [0.12.0] - 2026-08-30

### Added
- The light client reads the checkpoint bundle on version 0.
- An unconfirmed-transaction subscription surface, with refcounted subscriptions.

### Fixed
- Both published packages carry one version, and the dependency range says so.
- The anchored-checkpoint path resolves its validator set through the trust ladder.
- A subscription teardown releases the subscription it opened.
- TRANSFER_SUPPLY is an address, and the confirm screen says so.

### Changed
- Price batches are version 0, and the per-round wire is retired.
- The vendored action manifest carries the roll call.

## [0.12.0] - 2026-08-28

### Changed
- `light.parseAnchorV7(wire)` and `light.anchorBundleSection(bundle, chain)` read the new ANCHOR v7 checkpoint bundle, one anchor per network carrying every chain's checkpoint as a section.
- `light.fetchAnchoredCheckpoint` accepts only version 7 rows now that the per-chain anchor versions are retired.

### Removed
- `light.parseAnchorV3`; the per-chain ANCHOR v3/v5 wire no longer exists.

## [0.11.1] - 2026-08-28

Out-of-band patch on the 0.11 line, published from `develop` ahead of the next release train so the wallet can read unconfirmed transactions.

### Added
- `sdk.getUnconfirmed(address)` returns the unconfirmed actions touching an address, with the explorer's field names and any matched `destinations`.
- `sdk.onMempoolAction(address, cb)` subscribes to unconfirmed actions for an address.
- `MEMPOOL_ACTION` and `MEMPOOL_REMOVED` are delivered by `sdk.onAddress()`, which previously received and silently dropped them.
- The `XORACLEB` engine tag for batch price canonicals.

### Changed
- `onAddress` and `onMempoolAction` share one refcounted address-channel subscription, so two subscribers no longer double-replay on reconnect or tear each other down.
- The PRICE batch is version 0 and the per-round wire is removed, which is a breaking wire change taken deliberately while pre-launch.

### Fixed
- Every `on*` teardown now releases the subscription it actually opened; eight of twelve dropped a `types` filter or a `snapshot` request and released a different one.
- `ISSUE` treats `TRANSFER_SUPPLY` as an address, and the confirm screen says so.

## [0.11.0] - 2026-08-25

### Added
- `sdk.onBetFeed(feedActionIndex, cb)` follows one betting market's live bets, latch, resolve, cancel and expiry.
- `sdk.onAttestation(cb)` subscribes to the global attestation stream (request and response phases).

### Changed
- Updated the BTC mainnet validator reward pool address.
- Re-pinned the BTC, LTC and DOGE testnet genesis start blocks and consensus hashes to a fresh testnet genesis just under the live chain tip.

### Fixed
- `sdk.onAddress()` now delivers the nine later lifecycle events the explorer routes to an address channel, which it previously received and silently dropped.
- A submit whose indexing wait expires now reports that the transaction was broadcast and is awaiting a block, rather than presenting it as a failed action.
- The contract linter now warns when code reads a global the sandbox strips (`Date`, `fetch`, `structuredClone`, and other timers/globals), which previously linted clean and threw at runtime.

## [0.10.0] - 2026-08-13

Renumbered from an unpublished in-repo 2.0.3 cut before first publish: the SDK joins the platform version stream at this release, and the 2.x versions on npm are deprecated in its favor.

### Added
- `buildLlmEnvelope` rejects a temperature outside [0, 2] instead of deferring the failure to the hub.
- Pre-flight warns on a non-canonical `^<id>` address reference and marks a well-formed one unverified.
- `npm run ci` now runs the pre-flight drift gate, which still skips clean without a sibling indexer checkout.
- `verifyBalanceProof`, `verifyLockedBalanceProof` and `verifyContractStateProof` take an optional expected identity and refuse a valid proof that answers a different key.
- `verifyLockedBalance` gives consumers a locked-balance network path that binds the served proof to the quorum-signed checkpoint, mirroring `verifyBalance`.
- Taproot envelopes work on 2-of-3 co-signer accounts, so a commit output keeps its two-of-three property.
- `CoSignerClient` accepts `recoveryPublicKey` and derives the 2-of-3 tap tree itself, cross-checking any supplied `tweaks`.
- Armed the three BTC-anchored activation copies (checkpoint commitment, EQUIV header, stake-weighted quorum) at BTC 961000, in lockstep with the indexer and hub twins.
- `ContractUtils.parseAbi(source)` reads the optional contract `abi` display-metadata block and fails closed on bad input.
- Escrow, vesting and crowdsale templates declare `abi` blocks with method summaries and `view` flags.
- The hub connector takes a `hubApiKey` option (env fallback `HUB_API_KEY`) for `getallconfigs` against keyed hubs.
- `npm run release:npm-check` fails while the npm registry serves a version other than the repo's, for the SDK and the MCP server.
- A registry sync check that keeps the bundled coin registry level with the hub's canonical copy.
- Armed the contract state sub-root from genesis on every testnet, byte-identical to the indexer twin.
- Pre-flight prices duration creates and the EXECUTE floor into the batch fee budget.

### Changed
- **BREAKING** `AgentSession` now requires a spend ceiling and a stable `submitOpts.idempotencyKey`, and adds an operator kill switch; `allowUnbounded` / `allowUnkeyedSubmits` opt back out.
- **BREAKING** `X402Client` is fail-closed on spend: omitting `maxAmount` applies a default per-payment ceiling, and unbounded spending is an explicit opt-in.
- **BREAKING** `X402Client.fetchUrl` no longer double-pays on retry; it throws `X402_PAYMENT_AMBIGUOUS` with a resume handle instead.
- `verifyBalance` now passes the requested identity through the verifier's `expected` binding, so a proof echoing a different address or tick is refused as `REQUESTED_IDENTITY_MISMATCH`.
- `verifyLockedBalanceProof` gates escrow-leaf arming on a caller-supplied trusted height instead of the server-authored `proof.height`, and refuses a proof relabelled off it as `PROOF_HEIGHT_MISMATCH`.
- Re-vendored `lint-core.js` and `metering.js` byte-identical to the canonical xchain-vm copies.
- Re-embedded the crowdsale template via `sync:templates`, picking up the xchain-contracts `saleDecimals` validation.
- Address-ref compaction is action-aware via `SDK_COMPACTABLE_BY_ACTION`, so a field can be compacted for one action and emitted in full for another.
- The static batch validator applies the weighted budget the chain actually charges instead of counting commands, and learns the chunk-carrier DEPLOY discount, matching the builder, the decoder mirror and pre-flight.
- `bip174` is a declared dependency pinned at 2.1.1 rather than a deep require.

### Deprecated
- Calling `verifyBalanceProof`, `verifyLockedBalanceProof` or `verifyContractStateProof` without the `expected` identity argument; it becomes required at the next major version.
- Calling `verifyLockedBalanceProof` without a `trustedHeight`; meanwhile it gates at height 0, which refuses every chain armed mid-chain, and it becomes required at the next major version.

### Removed
- The `statuses` WebSocket filter is gone from `onAction`, `onAddress` and `onOrderMatch`, because no explorer channel populated it.

### Fixed
- `CORS_ORIGIN` is a comma-separated allowlist rather than an echo of every request origin.
- An envelope reveal signs the leaf's untweaked aggregate explicitly, fixing a wrong-key signature on tweaked accounts.
- BigInt satoshi values serialize as quoted decimal strings, matching what the encoder parses.
- `buildRecoverySpend` reconciles inputs and outputs in exact u64, so an account above 2^53 satoshi cannot defeat its anti-burn guard.
- `reconcileEncoded` parses the caller's `maxFeeSats` cap in exact u64, so a cap above 2^53 no longer false-denies an honest fee.
- Explicit action versions run the serializer no-data-loss check instead of bypassing it.
- Structurally corrupt velocity-window rows fail closed on load rather than reopening spend limits.
- Stake-weighted quorum rejects a validator entry with a missing or non-numeric weight instead of lowering the denominator.
- Hardware-signing decomposition handles values above 2^53 without rounding.
- `FEE_CHARGING_ACTIONS` includes BET, restoring its `NATIVE_FEE_FORFEIT` warning.
- The WebSocket ticks subscription filter no longer silently no-ops on the actions channel.
- `getContracts` and both `getExecutions` declarations return a list envelope, matching what Explorer emits.
- The pre-flight drift gate covers fee classification and VM gas inputs.
- Corrected a protocol-constants header that described a cross-repo tripwire which does not exist.
- `Utility.withForcedVersion` strips every spelling of the version and throws on a mismatch, closing a silent misroute of staked assets.
- Weighted checkpoint verification requires a valid weight and non-blank source on every validator entry.
- A checkpoint missing its commitment roots after activation is rejected rather than verified against the legacy preimage.
- Co-signer output caps compare as exact u64, so an output one satoshi above a cap larger than 2^53 is no longer approved.
- Delegated dispenser opens serialize the full `GET_ADDRESS` instead of its `^<id>` reference form, so the dispenser is keyed on the real operating address and actually dispenses.
- The hub-config delta consumer refuses a regressed watermark and drops its cursor on endpoint failover, so a hub restored from a snapshot no longer leaves lost-window config served as fresh forever.
- The BigInt fee wrapper no longer re-throws on a primed cache value of zero.
- The u64 reader contract matches the decoder's sibling.
- WebSocket convenience handlers are scoped to the entity they registered for.
- The pre-flight fee floor is exact, and wire indices stay BigInt-exact.
- Review-round hardening: sub-root slot pinning in `verifyBalanceProof`, opt-in submit idempotency, fail-closed co-signer sidecar auth, compiled-push OP_RETURN pre-flight, network-aware oversize suggestions, an attestation SSRF gate, and derivation tests.

### Security
- MuSig2 key aggregation rejects a repeated participant key, which previously collapsed the policy threshold to one signer.
- `verifyAnchoredCheckpoint` requires the committed roots to sit inside the signed canonical, closing an attacker-chosen SPV root bypass.
- `submitAction` reconciles every encoder-authored PSBT against the submitted intent before signing, blocking fund redirection and fee burn.
- `generateNonce` refuses to reuse a `sessionId` under different signing inputs, which previously disclosed the private key.
- `CoSigner`, `CoSignerClient` and `MuSig2AgentSession` require exactly the two-key pair they can sign for, so no unspendable aggregate address can be funded.
- `CoSigner` rejects any BIP341 `sighashType` other than `SIGHASH_DEFAULT` and `SIGHASH_ALL`, closing a drain-transaction bypass of the output gate.
- The rate limiter buckets on a validated token, so a flood of rotating bearer tokens no longer escapes the cap.

## [2.0.2] - 2026-08-02

### Fixed
- Browser and mobile bundles no longer reach for a Node filesystem, so the regtest node sidecar is skipped when absent instead of throwing.
- Taproot envelope reveals complete the commit/reveal pair rather than stranding the commit, and a failed reveal carries its recovery record out.

## [2.0.1] - 2026-08-01

### Changed
- README updated for the npm registry release: install section, `@dankest-llc/xchain-sdk` imports, and an npm version badge.

## [1.14.1] - 2026-07-16

### Fixed
- Light-client checkpoint verification re-applies the source-deduped stake-weighted quorum, restoring the blank-source fail-closed guard.
- Encoder and hub connector port defaults corrected to the servers' real binds (3003 and 10000).
- The co-signer wildcard per-tick window cap now binds when the action carries no tick.

## [1.14.0] - 2026-06-20

### Fixed
- The `onX()` subscription helpers subscribe detached and warn, so an unconfirmed subscription no longer terminates the host process.
- `verifyCheckpoint` applies the stake-weighted quorum predicate when weighting is active and fails closed when no weight or source is supplied.
- Corrected the Litecoin `dustThreshold` from 546 to 5460 litoshis on all three Litecoin networks.
- Encrypted `messaging.send()` no longer throws `NO_MATCHING_FORMAT`, and `getMessages()` infers ECIES when an encrypted body carries no method field.

### Security
- The optional SDK helper API requires `Authorization: Bearer <SDK_API_KEY>` on every method except `ping` and defaults CORS to `origin: false`.

### Changed
- Pinned `bitcoinjs-lib` 6.1.7 and `ecpair` 2.1.0 to exact versions and marked the package private at the time.
- Pinned `mathjs` to exact version 15.2.0 so bignumber arithmetic is identical across services.
- Bumped the `nock` devDependency to `^14.0.0` to align the test toolchain.
- Documented the `getStatus()` response fields `decoder_tip` and `decoder_lag_blocks`.
- Documented that `callbackParams` elements always reach contract callbacks as strings.
- `suggestGasLimit()` counts C-style `for` loops an extra time to match the VM's double charge on the update expression.
- `getAllConfig()` polls incrementally by echoing the hub's watermark and merging the delta, falling back to a full fetch on older hubs.
- `_deriveCoinPrefix()` delegates to `endpoints.coinPrefix()` as a single source of truth, with unchanged behavior.

### Fixed
- The keep-alive connection pool now selects `https.Agent` or `http.Agent` by scheme.
- Corrected the README quick-start example, which used a bare host that resolved to a broken URL.
- Updated a stale `get_actions` count assertion in the smoke suite.
- `createTx()` forwards the optional `feeQuote` parameter, which was previously discarded and silently omitted the protocol-fee output.
- The hub connector starts each call at the last-good endpoint instead of always trying endpoints in fixed order.

### Added
- `ExplorerClient` wrappers for the remaining REST endpoints, including dispenser, order and swap lifecycle queries, `getPrices`, `getPriceSnapshots`, `getMempool` and `getNetwork`.
- An `.env.example` template listing the SDK's environment variables with safe regtest defaults.
- Public-host defaults with zero-config hub discovery, so constructing the SDK with only a `network` targets the public encoder, hub and explorer.
- Unit coverage for endpoint resolution, lazy hub overlay and the downgrade guard.

### Changed
- Expanded the `getStatus()` type doc to describe its actual response shape.
- Committed `package-lock.json` and switched the Docker image to `npm ci` so installs resolve a byte-identical dependency tree.

### Removed
- Dropped the unused wall-clock `getCurrentTime()` helper; expirations derive from `block_time` instead.

### Security
- `extractServiceEndpoints()` refuses to replace an `https` base with a non-`https` hub-discovered endpoint unless `allowInsecureEndpoints` is set.
- Pinned `diff` to `^8.0.4` to remediate GHSA-73rr-hh4g-fpgx without a breaking `mocha` downgrade.

## [1.13.2] - 2026-05-28

### Security
- Pinned `serialize-javascript` to `^7.0.5`, remediating GHSA-5c6j-r48x-rmvq and GHSA-qj8w-gfj5-8c6v in a transitive dev dependency.

## [1.13.1] - 2026-05-28

### Security
- Pinned `qs` to `^6.15.2`, remediating GHSA-q8mj-m7cp-5q26.

## [1.13.0] - 2026-04-24

### Added

- `WalletUtils.signMultisigPsbt(psbtHex, wif)` signs every input of a PSBT without finalizing, so cosigners can sign independently before a threshold merge.
- `WalletUtils.finalizeMultisigPsbt(psbtHex)` finalizes a PSBT whose inputs have reached their signature threshold and returns broadcastable tx hex, txid and the finalized PSBT.

### Developer notes

- Both methods wrap bitcoinjs-lib's `signAllInputs` and `finalizeAllInputs` to support the sign, merge, then finalize workflow of N-of-M multisig.
- Taproot MuSig2 still goes through `WalletUtils.signEcdsa` plus `sdk.musig2.*` aggregation, which needs no PSBT-level partial-sig stacking.
- The release is purely additive; `signPsbt` is unchanged.

## [1.12.0] - 2026-04-24

### Added

- `WalletUtils.signEcdsa(msgHash, secretKey)` produces a DER-encoded ECDSA signature over a 32-byte sighash, following BIP-66 with no sighash flag byte appended.

### Developer notes

- The release is purely additive and adds no new package; existing signing paths are unchanged.
- The compact-to-DER converter is a small inline implementation, avoiding a full transaction-library import for a one-call primitive.

## [1.11.0] - 2026-04-24

### Added
- `XChainWallet.deriveMultisigAddress({ scriptTemplate, scheme, network? })` derives a multisig address for the p2sh-multisig, p2wsh-multisig and taproot-musig2 templates.
- `XChainSDK.deriveMultisigAddress(params)` convenience passthrough.

### Developer notes
- The method is render-only and pure, so the signing, encoder and explorer surfaces are unchanged.
- `scriptTemplate` is the source of truth; the `network` parameter only selects the bech32 prefix and address-version bytes.
- Using `pubkey` rather than `internalPubkey` on `p2tr` is intentional, since a MuSig2 aggregate is already the final output key.

## [1.10.0] - 2026-04-24

### Added
- `MuSig2` exposes BIP327 primitives (`aggregateKeys`, `sortKeys`, `generateNonce`, `aggregateNonces`, `startSession`, `partialSign`, `verifyPartial`, `aggregateSignatures`) whose output verifies as a single BIP340 Schnorr signature.
- Every `XChainSDK` instance carries a shared `MuSig2` instance at `sdk.musig2`, available without a network.
- `ExplorerClient` gained `getStakes`, `getDelegations`, `getValidators` and `getValidatorRewards`, with matching `XChainSDK` passthroughs.
- `SDKMuSigError` wraps MuSig2 failures with eight machine-readable codes.
- New unit coverage for MuSig2 roundtrips and the four staking endpoints.

### Developer notes
- The release is purely additive and changes no existing method signature.
- Dependencies `@brandonblack/musig`, `@noble/curves` and `@noble/hashes` are pinned exactly.
- The staking getters land here because the wallet's staking dashboards need them.

## [1.9.1] - 2026-04-24

### Added
- `ExplorerClient.getCoinpays(query, type, opts)` queries COINPAY records by block or address.
- `ExplorerClient.getCoinpayExpires(query, type, opts)` queries COINPAY expirations.
- `ExplorerClient.getCoinpayObligations(query, type, opts)` returns obligations with status, payer, payee, amount and expiration.
- `XChainSDK.getCoinpays`, `getCoinpayExpires` and `getCoinpayObligations` convenience passthroughs.

### Developer notes
- The release is purely additive and fills in client methods for endpoints the explorer already served.

## [1.9.0] - 2026-04-23

### Added
- `WalletUtils.decomposePsbt(psbtHex)` returns a normalized, vendor-agnostic view of a PSBT including per-input script type, sighash type, address, value and previous-tx info.
- `WalletUtils.txidOf(txHex)` computes the display-order txid of a signed raw transaction for both legacy and segwit serializations.
- An internal `classifyScript` helper disambiguates nested-segwit types from raw opcode bytes.
- An internal `serializePrevTx` helper converts a transaction into the shape hardware signers expect.
- `XChainSDK.decomposePsbt(psbtHex)` and `XChainSDK.txidOf(txHex)` convenience passthroughs.
- New unit coverage for `decomposePsbt` across P2WPKH, P2PKH, nested segwit and multi-input cases.

### Developer notes
- Both methods are net-new and `signPsbt` behavior is unchanged, so the version bump is minor.
- Hardware signer integration consumes these through dependency injection, keeping bitcoinjs-lib out of the wallet core's dependency graph.

## [1.8.1] - 2026-04-23

### Fixed
- Coin-paid dispenser creates are no longer rejected for a missing `GET_TICK`; the required set narrowed and a cross-field check now requires either `GET_TICK` or `GET_COIN`.

### Added
- Validator coverage for coin-paid and token-paid dispenser creates and for the new cross-field requirement.

## [1.8.0] - 2026-04-07

### Added
- Staking actions STAKE, UNSTAKE, DELEGATE, REVOKE_DELEGATION and CLAIM_REWARDS, with formats, validation and convenience methods.
- `sdk.submitAction()` runs the full encode, sign, broadcast and wait pipeline in one call, including automatic P2SH two-phase handling.
- `sdk.session(wif)` returns a bound wallet object so a WIF and pubkey need not be passed into every call.
- `sdk.estimateFees()` performs a dry-run fee calculation and returns a reusable PSBT to avoid double-encoding.
- `UTXOCache` tracks UTXOs with speculative change outputs, preventing double-spends on rapid sequential transactions.
- `sdk.waitForAction(txid)` resolves over a WebSocket and polling hybrid when the indexer processes a transaction.
- `sdk.workflows` provides high-level multi-step recipes such as `issueAndDistribute`, `createDispenser` and `stakeAndDelegate`.
- `CrossChainHelper` coordinates actions across multiple SDK instances.
- `npm run repl` drops into a Node REPL with a pre-configured SDK and custom commands.
- `SDKActionError` covers lifecycle failures such as confirmation timeout and indexer rejection.
- Encoder errors now carry structured indexer rejection data in `details.context`.
- TypeScript definitions and new exports for `WalletSession`, `CrossChainHelper`, `UTXOCache`, `startREPL`, `SDKActionError` and `SDKMessagingError`.

## [1.7.0] - 2026-04-07

### Added
- A `COIN` field in every MESSAGE format enables sending messages to any address on any supported chain.
- `MessagingUtils.getAllMessages()` queries multiple explorers in parallel and merges the results.
- `getAllMessagesForAddress()` on `XChainSDK` queries every chain on the configured network tier.
- Validator support for the `COIN` field, which must be BTC, LTC or DOGE.
- Message objects returned by `getMessages()` and `getAllMessages()` carry `coin` and `chain`.

### Changed
- MESSAGE format strings became `VERSION|COIN|DESTINATION|...`.
- `MessagingUtils.send()` requires a `coin` parameter.
- `COIN` is a required MESSAGE field in the validator.

## [1.6.0] - 2026-04-07

### Added
- `MessagingUtils` provides ECIES, ECDH and AES pre-shared-key encryption plus high-level `send()` and `getMessages()` helpers.
- `SDKMessagingError` error class.
- `ExplorerClient.getPublicKey()` resolves an address to its public key.
- `sdk.messaging` plus `sendMessage()`, `getPublicKey()` and `getMessagesForAddress()` convenience methods.

### Changed
- `ENCRYPTION_METHOD` validation accepts 1 (ECIES), 2 (ECDH) and 3 (AES).

## [1.5.0] - 2026-04-07

### Added
- A network parameter registry covering all nine supported BTC, LTC and DOGE networks.
- `AuthUtils` provides challenge-response wallet ownership verification with support for custom messages.
- `WalletUtils` provides key management, address derivation and validation, PSBT signing, broadcasting and UTXO queries.
- `SDKWalletError` and `SDKAuthError` error classes.
- `broadcastTx()` and `getUTXOs()` RPC methods on `EncoderClient`.
- `sdk.wallet` and `sdk.auth` sub-objects with convenience passthroughs on `XChainSDK`.
- TypeScript definitions for the new wallet and auth surfaces.
- New runtime dependencies: bitcoinjs-lib, bitcoinjs-message, ecpair and @bitcoinerlab/secp256k1.
- Unit suites for networks, auth and wallet.

## [1.4.3] - 2026-04-06

### Changed
- Moved the coverage badge to its own line in the README.

## [1.4.2] - 2026-04-05

### Changed
- Reorganized the flat `test/` directory into subdirectories by test type.
- Added dedicated npm scripts for the smoke, integration, boundary, fuzz and chaos suites.
- `npm test` now runs only the unit suite with a 5s timeout.

## [1.4.1] - 2026-04-05

### Fixed
- Corrected broken documentation links in the README.

## [1.4.0] - 2026-04-03

### Added
- A real-time WebSocket client for streaming events from the explorer.
- Connection management with automatic reconnection and exponential backoff.
- Promise-based subscribe and unsubscribe correlated by request id.
- An event dispatch system with `on`, `off`, `once` and wildcard support.
- Automatic catch-up on reconnect via `since_action_index`.
- WebSocket lifecycle hooks for connect, disconnect, message and reconnect.
- Convenience subscription methods on `XChainSDK` for blocks, actions, addresses, tokens, markets, dispensers, coinpay requirements, order matches and network stats.
- Every convenience method returns an unsubscribe function for clean teardown.
- `connectWs()` and `disconnectWs()` methods on `XChainSDK`.
- `websocketUrl` and `websocketPort` constructor options, falling back to the explorer settings.
- The WebSocket client auto-initializes when an explorer URL is configured, and `sdk.stop()` disconnects it.
- New WebSocket tests running against an in-process mock server.

## [1.3.0] - 2026-04-03

### Added
- VM smart contract support: DEPLOY, EXECUTE, DEPOSIT and WITHDRAW actions with formats, validation and convenience methods.
- Rest-field (`...PARAMS`) support in `FormatSelector` for variable-length pipe-delimited parameters.
- DEPLOY auto hex-encodes a raw `code` parameter into the `CODE_ENCODING` field.
- `SDKContractError` error class.
- `ContractUtils` provides hex encode/decode, syntax validation, float detection, size checks and gas estimation.
- `ContractClient` binds an action index to `call()`, `deposit()`, `withdraw()` and explorer query methods.
- Eight explorer contract query methods covering contracts, state, balance, executions, deposits and withdrawals.
- `BatchBuilder` support for EXECUTE, DEPOSIT and WITHDRAW.
- TypeScript definitions and new unit coverage for the contract surface.

### Changed
- Updated the action count from 20 to 24 across the suite.
- Updated the explorer public method count from 40 to 48.
- The validator rejects DEPLOY inside a BATCH.

## [1.2.0] - 2026-04-02

### Added
- COINPAY action format, validation and the `sdk.coinpay()` convenience method for native coin DEX payment settlement.
- A COINPAY round-trip test.

### Changed
- ORDER validation allows a null or empty `GIVE_TICK` or `GET_TICK` for native coin pairs, while still requiring at least one.
- Updated the action count from 19 to 20 across the suite.

## [1.1.1] - 2026-03-31

### Changed

- Centered the badge layout in the README.
- Replaced blockchain-specific references with "XChain Platform" in the README description.
- Updated documentation links to full GitHub URLs.

## [1.1.0] - 2026-03-31

### Added

- A core action engine whose `createAction()` pipeline normalizes input, validates fields, selects a format version and serializes to a pipe-delimited ACTION string.
- A format selector that automatically picks the smallest format version fitting the provided fields.
- A validator covering per-action input rules for all 19 ACTION types.
- Pre-flight encoding validation that catches impossible encoding choices before calling the encoder.
- An explorer client wrapping all 40 REST endpoints with automatic coin prefix derivation, pagination and typed errors.
- An encoder client wrapping the `create_tx` JSON-RPC method plus a `spendP2sh()` helper for two-phase transactions.
- A hub connector providing automatic service discovery with configurable polling and change detection.
- A config resolution chain ordering constructor options above hub discovery, environment variables and defaults.
- A JSON-RPC API server exposing SDK functionality over HTTP via `npm run api`.
- Convenience action methods such as `sdk.send()`, `sdk.issue()` and `sdk.mint()`, plus `sdk.transfer()` as an alias.
- A fluent batch builder that composes BATCH actions with constraint enforcement and sub-action validation.
- Retry with exponential backoff, jitter and `Retry-After` support for transient network errors.
- Optional `onRequest`, `onResponse`, `onError` and `onRetry` hooks for monitoring network calls.
- Configurable HTTP agent options for explorer and encoder connection pooling.
- Seven typed error classes with machine-readable codes and contextual details.
- Introspection helpers `getActions()`, `getActionFormats()`, `getActionFields()` and `validateAction()`.
- An `index.js` module entry point exporting the SDK, batch builder and error classes.
- TypeScript definitions in `index.d.ts` for IDE autocomplete and type checking.
- A Browserify and Babel browser bundle build pipeline.
- A test suite spanning unit, boundary, fuzz, chaos, round-trip and smoke tests.
