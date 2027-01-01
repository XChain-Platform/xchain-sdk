<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->
<!-- Copyright © 2025-2026 Dankest, LLC -->

# XChain Platform - Software Developer Kit (SDK)

<p align="center">
  <img src="https://img.shields.io/npm/v/%40dankest-llc%2Fxchain-sdk" alt="npm version">
  <img src="https://img.shields.io/badge/tests-8%2C143%2B%20passing-brightgreen" alt="Tests">
  <img src="https://img.shields.io/badge/node-%3E%3D22-green" alt="Node">
  <img src="https://img.shields.io/badge/license-AGPL--3.0--or--later-blue" alt="License">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/coverage-unit%20%7C%20integration%20%7C%20boundary%20%7C%20fuzz%20%7C%20chaos%20%7C%20smoke%20%7C%20security%20%7C%20regression%20%7C%20performance-brightgreen" alt="Coverage">
</p>

Developer-facing SDK for the [XChain Platform](https://xchain.io/): generate XChain transactions and query blockchain data.

Paid builds check the payment mode derived from their outputs for ISSUE, ORDER, LIST, contracts and other priced actions, including raw `createAction`, `encodeTx` and `batch().build`. A schedule that closes XCHAIN plus a proven positive fee refuses an output-free build with `XCHAIN_FEE_NOT_ACCEPTED`, even with `preflight: false`; supply the native output before building. Unknown pricing can continue with a notice that payment is closed. Free actions are not described as paid, and a mismatched output notice names both the built and required amounts.

Contract builds run preflight by default and can throw `PREFLIGHT_FAIL`, including batches that use a token not yet indexed. Reports disclose fee amounts, constructor bounds and unresolved checks; an unjudged contract warns. Use `false`/`off` to skip full preflight, `warn`/`report` to review findings, `block`/`enforce`/`true` to throw on failure, or `local` for local preflight checks. Direct skipped preflight calls return `null`; SDK-wide `off`/`warn` retain the local halt-field gate. Builds can return a frozen `preflight` result field. Browser bundles preserve BigInt arithmetic.

Added schedule, fee-due quote and build preflight reads share a 2.9-second budget; quotes are abortable and have no retry. One schedule per SDK chain and explorer route is shared and remembered for five seconds, including unavailable answers; ten parallel builds ask once. A free SEND with `payFeeInNativeCoin: false` needs none of these reads. Existing native sizing and encoder calls keep their timeouts. Pass `feeOutputs` in decimal coin units to direct `sdk.preflight` calls and name `feeMode` for servers that require it. Defaults stay XCHAIN on BTC and native coin on LTC/DOGE. Read [Changing from 1.0.14](docs/changing_from_1_0_14.md) for every compatibility case and the application response; the proposed release is 1.1.0.

## Features

- **32 ACTION types**: `sdk.send()`, `sdk.issue()`, `sdk.mint()`, `sdk.stake()`, and 28 more convenience methods
- **Transaction lifecycle**: `sdk.submitAction()` handles the full encode -> sign -> broadcast -> wait pipeline in one call
- **Wallet sessions**: `sdk.session(wif)` bundles address/key/UTXO state for repeated actions from one address
- **Fee estimation**: `sdk.estimateFees()` returns fee info without signing or broadcasting
- **UTXO chaining**: in-memory UTXO cache prevents double-spend on rapid sequential transactions
- **Workflow recipes**: `sdk.issueAndDistribute()`, `sdk.deployAndFund()`, `sdk.stakeAndDelegate()`, and more
- **Cross-chain helpers**: coordinate swaps and parallel actions across BTC, LTC, and DOGE SDK instances
- **Event-driven confirmation**: `sdk.waitForAction(txid)` resolves when the indexer processes a transaction
- **Contract settle gate**: `sdk.waitForContractState(index, { key: 'status', equals: 'FUNDED' })` and `sdk.waitForContractBalance(index, tick, { minQuantity })` wait on the contract's own state, which is the only signal that cannot race the indexer; `submitAction({ awaitContract: {...} })` runs the same gate inline, so a deposit does not hand control back before the contract has been credited
- **Interactive REPL**: `npm run repl` drops into a live session with a pre-configured SDK instance
- **Automatic format selection**: picks the smallest encoding format for every action
- **PSBT generation**: integrates with xchain-encoder to produce unsigned transactions
- **115+ explorer query methods**: balances, tokens, transactions, markets, history, contracts
- **Batch builder**: fluent API: `await sdk.batch().send({...}).mint({...}).build()` (`build()` is async)
- **Real-time events**: WebSocket streaming with automatic reconnection and catch-up via `onBlock()`, `onAction()`, `onAddress()`, `onToken()`, `onMarket()`, `onDispenser()`, `onBetFeed()`, `onXcall()`, `onAttestation()`, and more; `sdk.ws` exposes the low-level client (`subscribe()`, `on()`, `listSubscriptions()`, ...) directly
- **Encrypted messaging**: ECIES, ECDH, and AES encryption for MESSAGE actions; `messaging.send()` accepts a `Buffer` payload and `getMessages()` exposes `msg.bytes` for binary ECIES
- **Token-gated file publishing**: `sdk.gatedFile.encryptFileBytes()` and `sdk.gatedFile.encryptPack()` produce AES-256-GCM ciphertext + key for gated FILE content (format 0); key handoff uses a compact 33-byte binary payload via `serializeKeyPayload()` / `parseKeyPayload()` (sent through ECIES in binary mode). See the Token-Gated Content protocol page.
- **Attestation envelope helpers**: `AttestationHelpers.llm({...})` builds the JSON envelope a VM contract passes to `xchain.attestation.request(...)` with provider_id `'llm'`; `AttestationHelpers.httpGet({url})` validates the URL and returns the payload string for `'http_get'`; `AttestationHelpers.requestOptions({redundancy, deadlineBlocks})` builds the gateway options object. By design these are envelope builders only: there is no user-submittable ATTEST action. ATTEST v0 (request) and v1 (response) are VM-emitted: a contract calls `xchain.attestation.request(...)` and validators emit the on-chain attestation. So the SDK helps you shape the request a contract makes, and you read the results via `getAttestations()`. It does not (and cannot) encode an ATTEST action directly, the same way XCALL is VM-emission-only.
- **Token-ownership trading helpers**: `ORDER`/`SWAP`/`DISPENSER` v0 carry `GIVE_OWNERSHIP` / `GET_OWNERSHIP` flags; `SWEEP` carries independent `ORDERS` / `SWAPS` / `DISPENSERS` flags (was a single `ESCROWS` flag)
- **HTTP 402 payments**: `X402Client` and `X402Gateway` implement an XChain-native, x402-shaped pay-per-call flow over on-chain SEND actions, with `xchain-send` (pay-per-call), `xchain-dispenser` (hold-to-access), and `xchain-deposit` (metered spend ledger) schemes; the client pays only ticks given a per-tick `maxAmount` ceiling and refuses every offer when none is set. See [x402 Payments](https://github.com/XChain-Platform/xchain-documentation/blob/master/protocol/x402-payments.md)
- **Contract-targeted staking**: `session.stakeToContract({ amount, signingPubkey, targetContractIndex, tick }, enc, opts, STAKER_SIGNING_SEED_HEX)`, `session.unstakeFromContract({...})`, and `session.delegateForContract({ newSigningPubkey, targetContractIndex, tick }, enc, opts, NEW_STAKER_SIGNING_SEED_HEX)` emit STAKE v3 / UNSTAKE v1 / DELEGATE v1 against a smart contract deployed via DEPLOY v1 (with `COOLDOWN_BLOCKS` + `SLASH_DESTINATION`). The final argument is the Ed25519 seed matching the signing public key carried by that action. High-level recipes: `sdk.deployStakeableContract()` and `sdk.stakeToContractAndDelegate()`
- **NFT helpers**: `sdk.nft.unique()`, `sdk.nft.edition()`, `sdk.nft.collectionItem()`, `sdk.nft.attachContentParams()`, and `sdk.nft.isNft()` for building the NFT pattern (ISSUE with DECIMALS=0 + LOCK_MAX_SUPPLY=1) plus high-level `sdk.issueNft()`, `sdk.issueNftEdition()`, `sdk.issueCollectionItem()`, and `sdk.attachContent()` submit recipes
- **Project registry helpers**: `sdk.project.rosterParams()` and `sdk.project.rosterEditParams()` build LIST actions for owner-attested token rosters; `sdk.setRoster()` runs LIST then LINK and waits for the indexer
- **Ticker compaction**: emits compact `^id` references only when a local `tickIds` pin and the explorer response agree; otherwise the ticker name stays on the wire
- **MCP server**: `npx xchain-mcp` exposes all explorer query tools as Model Context Protocol tools for AI agent use
- **Wallet & auth**: key management, PSBT signing, challenge-response verification
- **Wallet request authoring**: `sdk.connect.signAction()` returns a validated request object and its wallet link for servers and agents
- **Smart contracts**: deploy, execute, deposit, withdraw via xchain-vm integration
- **Contract identity pre-flight**: a deployed contract must export `meta: { name, description, version }` (`CONTRACT_META_REQUIRED`). `sdk.deploy()`, `session.deploy()`, `session.deployChunk()`, `sdk.deployAndFund()` and `sdk.deployStakeableContract()` read it statically before the action is composed and refuse with the chain's own verdict string, so a contract the indexer will reject never costs a fee. `sdk.contracts.getExportedMeta(source)` exposes the same read
- **Hub discovery**: auto-resolves service endpoints from xchain-hub
- **Retry with backoff**: handles HTTP 429/503/504 and retries a 502 when the gateway sends no JSON verdict or the verdict says `retryable: true`; a bare explorer `UPSTREAM_ERROR` verdict is final. Respects `Retry-After` headers
- **Request hooks**: `onRequest`, `onResponse`, `onError`, `onRetry` callbacks
- **TypeScript definitions**: full `.d.ts` for IDE autocomplete
- **Browser bundle**: Browserify build for client-side use

## Documentation

Full SDK developer guide is published at [docs.xchain.io/components/sdk](https://docs.xchain.io/components/sdk/):

| Document | Description |
|---|---|
| [README](https://docs.xchain.io/components/sdk/) | Overview, installation, usage modes |
| [Configuration](https://docs.xchain.io/components/sdk/configuration) | Constructor options, env vars, hub discovery, retry, pooling, hooks |
| [Actions](https://docs.xchain.io/components/sdk/actions) | All 32 ACTION types: params, validation rules, format versions, examples |
| [Transaction Lifecycle](https://docs.xchain.io/components/sdk/lifecycle) | submitAction, fee estimation, UTXO chaining, P2SH two-phase handling |
| [Wallet Sessions](https://docs.xchain.io/components/sdk/sessions) | Bound wallet sessions, convenience methods, UTXO cache |
| [Workflows](https://docs.xchain.io/components/sdk/workflows) | High-level recipes: issueAndDistribute, deployAndFund, stakeAndDelegate |
| [Cross-Chain](https://docs.xchain.io/components/sdk/crosschain) | Multi-chain coordination: parallel actions, swaps, links |
| [Explorer](https://docs.xchain.io/components/sdk/explorer) | All 115+ query methods: balances, tokens, transactions, markets |
| [Encoder](https://docs.xchain.io/components/sdk/encoder) | PSBT generation: encoding types, options, pre-flight validation, P2SH two-phase |
| [Batch Builder](https://docs.xchain.io/components/sdk/batch) | Fluent API for multi-action transactions |
| [Contracts](https://docs.xchain.io/components/sdk/contracts) | VM smart contract integration: deploy, execute, deposit, withdraw |
| [WebSocket](https://docs.xchain.io/components/sdk/websocket) | Real-time event streaming: blocks, actions, addresses, markets |
| [Wallet & Auth](https://docs.xchain.io/components/sdk/wallet) | Key management, PSBT signing, challenge-response verification |
| [Messaging](https://docs.xchain.io/components/sdk/messaging) | ECIES/ECDH/AES encryption for MESSAGE actions |
| [Light Client (SPV)](https://docs.xchain.io/components/sdk/light-client) | Cryptographic balance/action verification against stake-weighted checkpoints |
| [NFT & Registry Builders](https://docs.xchain.io/components/sdk/nft-and-registry) | NFT pattern builders, collection/content attachment, project roster LIST/LINK |
| [Format Selection](https://docs.xchain.io/components/sdk/format-selection) | How the SDK picks the optimal format version |
| [Errors](https://docs.xchain.io/components/sdk/errors) | All error classes, codes, and troubleshooting |
| [Examples](https://docs.xchain.io/components/sdk/examples) | End-to-end code examples |

SDK-managed, keyless hub discovery is shared between instances for 60 seconds. As a result, `sdk.hub.getDiscoveryConfig()` may return configuration fetched up to 60 seconds earlier; instances with an API key, custom connection agent or CA do not use the shared cache.

## Install

```bash
npm install @dankest-llc/xchain-sdk
```

Node 22 or newer. For development against the source, clone this repository and `npm install` inside it; the companion MCP server for AI agents is published separately as [`xchain-mcp`](https://www.npmjs.com/package/xchain-mcp).

## Quick Start

```js
const { XChainSDK } = require('@dankest-llc/xchain-sdk');

// Zero-config: a network alone targets the public XChain Platform.
// Mainnet/testnet default to the public hosts (hub.xchain.io discovers
// explorer/encoder, falling back to explorer.xchain.io / encoder.xchain.io);
// on any *-regtest network only the explorer defaults to localhost:8080. The
// encoder (needed for writes) needs ENCODER_URL or ENCODER_PORT, and the
// WebSocket needs a WEBSOCKET_* or EXPLORER_* URL or port (or the matching
// constructor options).
const sdk = new XChainSDK({ network: 'bitcoin-mainnet' });

// To point at your own services, pass full URLs (include the scheme; a
// bare host is treated as http://host:<dev-port>):
// const sdk = new XChainSDK({
//     network: 'bitcoin-mainnet',
//     explorerUrl: 'https://explorer.example.com',
//     encoderUrl:  'https://encoder.example.com'
// });

// Generate an action string
const result = await sdk.send({
    tick: 'MYTOKEN',
    amount: '100',
    destination: 'bc1q...',
    memo: 'Payment'
});
console.log(result.actionString); // 'SEND|0|MYTOKEN|100|bc1q...|Payment'

// Multi-destination SEND: one entry per recipient. The wire format version
// is chosen from the legs (v1 shared tick, v2 per-leg tick, v3 per-leg memo).
// A flat {tick, amount, destination} map can only ever express ONE leg, so
// the SDK refuses one against a multi-leg format instead of repeating leg 1.
const multi = await sdk.send({
    tick: 'MYTOKEN',
    legs: [
        { amount: '100', destination: 'bc1qaddr1...' },
        { amount: '250', destination: 'bc1qaddr2...' }
    ]
});
console.log(multi.actionString); // 'SEND|1|MYTOKEN|100|bc1qaddr1...|250|bc1qaddr2...'

// Full lifecycle: create, encode, sign, broadcast, wait for indexer
const tx = await sdk.submitAction(
    { action: 'SEND', params: { tick: 'MYTOKEN', amount: '100', destination: 'bc1q...' } },
    { pubkey: '02abc123...' },
    { wif: 'your-wif-key' }
);
console.log(tx.txid);    // transaction hash
console.log(tx.indexed); // action data from the indexer

// Wallet session: bind to a key and send multiple actions
const session = sdk.session('your-wif-key');
await session.send({ tick: 'MYTOKEN', amount: '50', destination: 'bc1q...' });
await session.send({ tick: 'MYTOKEN', amount: '50', destination: 'bc1q...' });
const balances = await session.getBalances();

// Workflow recipes: multi-step operations in one call
await sdk.issueAndDistribute('your-wif-key',
    { tick: 'NEWTOKEN', maxSupply: '1000000', decimals: 8 },
    [
        { destination: 'bc1qaddr1...', amount: '500000' },
        { destination: 'bc1qaddr2...', amount: '300000' }
    ]
);

// Deploy a smart contract. Every contract must export its identity: `meta.name`
// and `meta.description` are consensus-required (CONTRACT_META_REQUIRED), and
// `meta.version` is optional but indexed. Use STRING LITERALS: the chain evaluates
// `meta` at deploy, so a computed name is not what you read in the source, and the
// pre-flight cannot check it for you.
const code = `module.exports = {
    meta: {
        name:        'Escrow',                           // 1..64 bytes
        description: 'Two-party escrow with an arbiter', // 1..512 bytes
        version:     '1.0.0'                             // optional, 1..32 bytes
    },
    permissions: ['SEND'],
    initialize(xchain) { xchain.state.set('status', 'OPEN'); }
};`;
await session.deploy({ code, gasLimit: 200000 });

// A contract with no conforming meta is refused BEFORE anything is composed,
// signed or broadcast, with the exact verdict the indexer would have written:
//   SDKContractError: invalid: CONTRACT_MANIFEST (meta required)
// Pass { preflight: 'warn' | 'off' } (session/workflow seams) or
// { lint: 'warn' | 'off' } (sdk.deploy) to downgrade or skip the check; the
// deploy is still rejected on-chain. A computed or unreadable `meta` only warns.
sdk.contracts.getExportedMeta(code);  // { status: 'present', name: 'Escrow', ... }

// Query blockchain data. The token record arrives NESTED under `info`:
const token = await sdk.getToken('MYTOKEN');
token.info.tick_id;   // '42'   <- the fields live here
token.tick_id;        // undefined

// A tick that does not exist answers HTTP 404, so getToken() THROWS
// SDKExplorerError (code EXPLORER_HTTP_404) instead of answering an empty
// body. Use these for an existence check rather than a try/catch:
await sdk.tokenExists('MYTOKEN');   // true / false, never throws on absence
await sdk.findToken('MYTOKEN');     // the unwrapped info record, or null

// Both answer "absent" only for the 404. A timeout, network failure, 429 or
// 5xx still throws, because an explorer that could not answer is not proof
// that the ticker is free.
```

## Configuration

Explorer GET requests are deduplicated while an identical request is in flight. Identity includes the full URL, query parameters, and request headers; each caller receives an isolated response body, and completed responses are not cached. Set the `dedupeInFlight: false` constructor option to opt out. POST requests and requests with bodies are never deduplicated.

| Variable | Required | Default | Description |
|---|---|---|---|
| `NETWORK` | Yes | (none) | Default coin and network (e.g. `bitcoin-regtest`, `dogecoin-mainnet`) |
| `SDK_API_PORT` | No | `3005` | Port for the optional SDK helper API |
| `SDK_API_KEY` | No | (none) | API key for the helper API; required as `Authorization: Bearer <key>` on every method except `ping` (methods reject with 401 when unset) |
| `CORS_ORIGIN` | No | Disabled | CORS allowed origin for the helper API |
| `SDK_API_MAX_BATCH` | No | `20` | Maximum JSON-RPC calls in one array (batch) body. Anything other than a positive whole number (`1e3`, `50abc`, `0`, `-5`) falls back to `20` and logs a warning at startup; no value disables the cap |
| `SDK_API_RATE_LIMIT` | No | `300` | Requests per window per credential (per source address when unauthenticated). A non-numeric or negative value falls back to `300`; an explicit `0` disables the limiter and is the only way to turn it off |
| `SDK_API_RATE_WINDOW_MS` | No | `60000` | Length of the fixed rate-limit window, in milliseconds. Anything other than a positive whole number of milliseconds (`60s`, `1e5`, `1.5`, `0`) falls back to `60000` and logs a warning at startup |
| `EXPLORER_URL` / `EXPLORER_PORT` | No | `https://explorer.xchain.io` on mainnet and testnet; `localhost:8080` on regtest | xchain-explorer location. An `explorerPort` option given without a URL points the explorer and its WebSocket at `localhost` on every network and pins them against hub discovery. The helper API and the REPL pass `EXPLORER_PORT` in as that option, so there, on mainnet and testnet, `EXPLORER_PORT` without `EXPLORER_URL` points at `localhost`; in library use, `EXPLORER_PORT` alone leaves the public explorer in place |
| `ENCODER_URL` / `ENCODER_PORT` | No | `https://encoder.xchain.io/<COIN>` on mainnet and testnet; none on regtest unless configured, with port `3003` for a bare host | xchain-encoder location |
| `ENCODER_API_KEY` | No | (none) | API key sent as `x-api-key` to an xchain-encoder whose operator set `API_KEY`; also settable per instance as the `encoderApiKey` option. The SDK binds the key to the encoder's initial origin and drops it after a cross-origin hub repoint. Additional destinations require explicit authorization through the `encoderApiKeyOrigins` option, an array of absolute HTTP(S) origins. A client created only from hub discovery receives no key unless that origin is authorized. Treat as a credential |
| `HUB_URL` | No | (none) | Full xchain-hub URL read only by the REPL (`npm run repl`), where it takes precedence over `HUB_API_HOST`; the library and the helper API ignore it |
| `HUB_API_HOST` / `HUB_PORT` | No | `https://hub.xchain.io/<COIN>` on mainnet and testnet; no hub on regtest | xchain-hub location read by the library and the helper API. Takes a bare host (joined with `HUB_PORT`, default `10000`) or a full `http://` or `https://` URL, in which case `HUB_PORT` is ignored. The helper API passes `HUB_PORT` in as the `hubPort` option, so there, on mainnet and testnet, `HUB_PORT` without `HUB_API_HOST` points at a hub on `localhost`; in library use, `HUB_PORT` alone leaves the public hub in place |
| `HUB_API_KEY` | No | (none) | API key for `getallconfigs` against keyed hubs; public zero-config discovery should use the hub's chain-registry endpoint instead |
| `WEBSOCKET_URL` / `WEBSOCKET_PORT` | No | Follows the explorer URL and port (`wss://explorer.xchain.io` on mainnet and testnet); none on regtest unless a WebSocket or explorer URL or port is configured, with unset parts using `localhost:8080` | Explorer WebSocket endpoint for live updates. A bare host is joined with `WEBSOCKET_PORT`; a full `ws://` or `wss://` URL is used as given, and a full `http://` or `https://` URL becomes `ws://` or `wss://`, with no port added in either case |

## Scripts

| Command | Description |
|---|---|
| `npm run api` | Start JSON-RPC server (port from `SDK_API_PORT`, default 3005) |
| `npm test` | Run unit tests (7,785 tests) |
| `npm run repl` | Start interactive REPL with a pre-configured SDK instance |
| `npm run build` | Production browser bundle -> `dist/xchain_sdk.min.js` |
| `npm run build:dev` | Development browser bundle -> `dist/xchain_sdk.js` |

### API server module

`npm run api` (`node ./src/api/index.js`) runs the JSON-RPC server as a standalone process, opening a listener on `SDK_API_PORT` at load. A consumer that wants to own the server instead, mounting it under an existing express app, choosing its own listen path, or starting and stopping it from a test, requires the module directly rather than shelling out to the script:

```js
const { createApp, startApi } = require('@dankest-llc/xchain-sdk/src/api');

// createApp(sdk) is synchronous and listener-free: it wires the same guard
// stack (rate limit, auth gate, batch cap, /openrpc.json, JSON-RPC router)
// as the CLI entry and returns the express app to mount yourself.
const app = createApp(sdk);

// startApi({ port }) builds the SDK from the environment, runs hub discovery,
// and resolves to the listening http.Server (port 0 for an ephemeral port).
const server = await startApi({ port: 0 });
await new Promise((resolve) => server.close(resolve));
```

Requiring `src/api` never opens a socket; only the CLI entry (`npm run api` / `node ./src/api/index.js`) starts listening automatically.

## Test Suite

| Type | Tests |
|---|---|
| Unit: actions, validators, format selection, convenience methods, explorer, encoder, retry, WebSocket, wallet, auth, contracts, co-signer | 3206+ |
| Integration: cross-module flows, VM/contract integration, hub discovery | 98+ |
| Security: input attack surface, auth gates | 18+ |
| Regression: curated critical-path suite, including round-trip serialize -> parse -> verify | 23+ |
| Boundary: exact encoding limits | 35+ |
| Fuzz: garbage types, unicode, prototype pollution | 65+ |
| Chaos: malformed responses, HTTP errors, timeouts | 27+ |
| Smoke: boot API server, end-to-end JSON-RPC | 9+ |
| Performance | 3 |
| **Total** | **3484+** |

---

**Copyright &copy; 2025-2026 Dankest, LLC**

**Based on XChain Platform by Dankest, LLC &ndash; https://dankest.llc**

Licensed under the **GNU Affero General Public License v3.0** (AGPL-3.0-or-later)
with a commercial license available for proprietary use.

You may use, modify, and distribute this material under the terms of the License.
See [LICENSE](./LICENSE.md) and [NOTICE](./NOTICE.md) for full terms.
See the [licensing overview](https://docs.xchain.io/legal/licensing).
