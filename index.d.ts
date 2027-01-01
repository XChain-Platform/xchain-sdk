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
 *
 * XChain Platform SDK - TypeScript Type Definitions
 *
 ********************************************************************/


/*
 *  Retry configuration
 */

export interface RetryConfig {
    /** Maximum number of retry attempts (default: 3) */
    maxRetries?: number;
    /** Initial delay in milliseconds before the first retry (default: 1000) */
    baseDelay?: number;
    /** Maximum delay in milliseconds between retries (default: 30000) */
    maxDelay?: number;
    /** Exponential backoff multiplier (default: 2) */
    backoffFactor?: number;
    /**
     * Maximum delay in milliseconds honoured from a 429's `Retry-After` (or
     * `RateLimit-Reset`) header, independent of `maxDelay` (default: 60000).
     */
    retryAfterMaxDelay?: number;
    /**
     * Maximum number of retries spent on HTTP 429 responses, budgeted
     * separately from `maxRetries` (default: 1).
     */
    maxRateLimitRetries?: number;
}


/*
 *  Hook info types
 */

export interface RequestInfo {
    service: 'explorer' | 'encoder' | 'hub';
    method: string;
    url?: string;
    params?: Record<string, any>;
}

export interface ResponseInfo {
    service: 'explorer' | 'encoder' | 'hub';
    method: string;
    url?: string;
    status?: number;
    result?: any;
}

export interface ErrorInfo {
    service: 'explorer' | 'encoder' | 'hub';
    method: string;
    url?: string;
    error: string;
}

export interface RetryInfo {
    service: 'explorer' | 'encoder' | 'hub';
    method: string;
    url?: string;
    attempt: number;
    delay: number;
    error: string;
    /** HTTP status of the response being retried; null for a transport error */
    status?: number | null;
    /** JSON-RPC error code that caused a retry from a 2xx body (encoder only); null otherwise */
    rpcCode?: number | null;
}


/*
 *  Lifecycle hooks
 */

export interface SDKHooks {
    /** Called before each outbound request */
    onRequest?: (info: RequestInfo) => void;
    /** Called after each successful response */
    onResponse?: (info: ResponseInfo) => void;
    /** Called on a non-retryable error */
    onError?: (info: ErrorInfo) => void;
    /** Called before each retry attempt */
    onRetry?: (info: RetryInfo) => void;
}


/*
 *  Connection pool configuration
 */

export interface PoolConfig {
    /** Enable HTTP keep-alive (default: true) */
    keepAlive?: boolean;
    /** Initial delay for keep-alive packets in milliseconds (default: 1000) */
    keepAliveMsecs?: number;
    /** Maximum number of concurrent sockets (default: 10) */
    maxSockets?: number;
    /** Maximum number of free sockets in the pool (default: 5) */
    maxFreeSockets?: number;
}


/*
 *  SDK constructor options
 */

export interface SDKOptions {
    /** Default preflight mode; unjudged contracts produce warnings. */
    preflight?: PreflightOptions['preflight'];
    /**
     * Target network string, e.g. `'bitcoin-mainnet'`, `'litecoin-regtest'`.
     * Valid values: `bitcoin-mainnet`, `bitcoin-testnet`, `bitcoin-regtest`,
     * `litecoin-mainnet`, `litecoin-testnet`, `litecoin-regtest`,
     * `dogecoin-mainnet`, `dogecoin-testnet`, `dogecoin-regtest`.
     */
    network?: string;
    /** Hostname or IP of the xchain-explorer service */
    explorerUrl?: string;
    /** Explorer base URL that serves the rate-limited EXECUTE feequoteexact route. */
    exactQuoteUrl?: string;
    /** Port of the xchain-explorer service (default: 8080) */
    explorerPort?: number;
    /** Hostname or IP of the xchain-encoder service */
    encoderUrl?: string;
    /** Port of the xchain-encoder service (default: 3000) */
    encoderPort?: number;
    /** API key sent only to its initial encoder origin or an explicitly allowed origin */
    encoderApiKey?: string;
    /** Additional absolute HTTP(S) origins authorized to receive encoderApiKey */
    encoderApiKeyOrigins?: string[];
    /** Hostname or IP of the xchain-hub service */
    hubUrl?: string;
    /** Port of the xchain-hub service (default: 8001) */
    hubPort?: number;
    /** How often the hub is polled for config updates in milliseconds (default: 60000) */
    hubPollInterval?: number;
    /** HTTP request timeout in milliseconds (default: 30000) */
    timeout?: number;
    /** Retry configuration, or `false` to disable retries entirely */
    retry?: RetryConfig | false;
    /** Share identical concurrent explorer GETs (default: true). Completed responses are not cached. */
    dedupeInFlight?: boolean;
    /** Lifecycle hooks for observability */
    hooks?: SDKHooks;
    /** HTTP connection-pool settings applied to explorer and encoder clients */
    pool?: PoolConfig;
    /**
     * Compact ticker names only when a local tickIds pin and the explorer's
     * name and id agree. Set false to always emit ticker names verbatim.
     */
    compactTickers?: boolean;
    /** Local ticker-name to numeric-id pins used to authorize ticker compaction. */
    tickIds?: Record<string, number | string>;
    /**
     * Compact eligible address fields using explorer-provided ids (default: false).
     * Enabling this trusts the explorer to choose recipients because the SDK cannot
     * verify the id-to-address binding locally.
     */
    compactAddresses?: boolean;
}


/*
 *  Encoder options (passed as the second argument to convenience methods,
 *  or as `data.encoder` in createAction)
 */

export type EncodingType = 'OP_RETURN' | 'P2SH' | 'P2WSH' | 'MULTISIGN';

export interface UTXO {
    txid: string;
    vout: number;
    value: number;
    [key: string]: any;
}

export interface CustomOutput {
    address: string;
    value: number;
    [key: string]: any;
}

export interface EncoderFeeQuote {
    address: string;
    amount: number | bigint | string;
    [key: string]: any;
}

export interface EncoderOptions {
    /** Override build preflight; fee availability is checked even when skipped. */
    preflight?: boolean | 'off' | 'warn' | 'block' | 'enforce' | 'report' | 'local';
    /** Cancel added fee checks and build preflight. */
    signal?: AbortSignal;
    /** Sender's public key or address (required when encoding to a PSBT) */
    pubkey: string;
    /** Change address (defaults to pubkey on the encoder side) */
    change?: string;
    /** UTXOs to spend; omit to let the encoder auto-fetch from the UTXO tracker */
    utxos?: UTXO[];
    /** Force a specific encoding method */
    encoding?: EncodingType;
    /** Fixed fee in satoshis */
    fee?: number;
    /** Fee rate in satoshis per kilobyte for automatic fee calculation */
    feePerKb?: number;
    /** Enable Replace-By-Fee signalling */
    rbf?: boolean;
    /** Dust threshold override in satoshis */
    dust?: number;
    /** Include unconfirmed UTXOs (default: true on the encoder side) */
    unconfirmed?: boolean;
    /** Compressed public key, required for MULTISIGN encoding */
    compressedPubKey?: string;
    /** Additional transaction outputs beyond the protocol output */
    customOutputs?: CustomOutput[];
    /** Raw binary data appended after the ACTION string (used by the FILE action) */
    rawData?: string | Buffer;
    /** Attach full previous transactions so segwit input amounts can be verified */
    attachPrevTx?: boolean;
    /** Protocol fee output quoted by the hub */
    feeQuote?: EncoderFeeQuote;
    /** Enable or disable transparent payload compression */
    compress?: boolean;
    /** Per-call encoder capabilities and funding-selection controls */
    options?: Record<string, any>;
    /** Funding address used for SDK-side UTXO selection */
    sourceAddress?: string;
    /** Override whether submitAction and estimateFees attach the native-coin protocol fee output */
    payFeeInNativeCoin?: boolean;
    /**
     * Local miner-fee ceiling for submitAction, estimateFees and message signing.
     * Applied to each transaction separately, not accumulated across an action.
     * Submit opts wins; unsigned builders that return ActionResult ignore it.
     */
    maxFeeSats?: number | bigint | string;
    /** Maximum native protocol-fee output authorized for this request. */
    maxNativeFeeSats?: number | bigint | string;
    /**
     * Local shaped-funding ceiling for submitAction and estimateFees.
     * Submit opts wins; unsigned builders that return ActionResult ignore it.
     */
    maxPhaseFundingSats?: number | bigint | string;
    /** Projected inclusion height used by BatchBuilder for height-gated weight rules */
    targetHeight?: number;
}

/** Parameters for the P2SH spend phase (phase 2 of the two-transaction pattern) */
export interface SpendP2shParams {
    /** Sender's public key or address */
    pubkey: string;
    /** Hash of the P2SH output created in phase 1 */
    p2shHash: string;
    /** Full hex of the transaction that contains the P2SH output */
    p2shHex: string;
    change?: string;
    fee?: number;
    feePerKb?: number;
    rbf?: boolean;
    dust?: number;
    unconfirmed?: boolean;
}


/*
 *  Action result
 */

export interface ActionResult {
    /** Contract preflight when an unsigned transaction was built. */
    preflight?: PreflightReport;
    /** ACTION name in upper-case, e.g. `'SEND'` */
    action: string;
    /** Protocol version number selected for the action */
    version: number;
    /** Serialized pipe-delimited ACTION string ready for embedding */
    actionString: string;
    /** Key/value map of the resolved field values */
    fields: Record<string, any>;
    /** Encoding type used, populated only when a PSBT was also produced */
    encoding?: EncodingType;
    /** Unsigned PSBT in hex, or null when an envelope pair must use submitAction */
    psbt?: string | null;
    /** True only after outputs, change, fee, and data carrier match the request */
    signable?: boolean;
    /** Why an encoded result must use the managed submission path */
    unsignableReason?: 'ENVELOPE_PAIR_SIGN_VIA_SUBMIT_ACTION' | 'TWO_PHASE_SIGN_VIA_SUBMIT_ACTION';
    /** Redeem scripts required to verify and complete a chunked carrier */
    carrierScripts?: string[];
    /** Exact bytes reported when the encoder compressed the payload */
    compression?: { compressed: boolean; data?: string; rawData?: string };
}

/** Response returned by the encoder for createTx / spendP2sh */
export interface EncoderResult {
    /** Contract preflight returned by the SDK's encodeTx wrapper, when enabled. */
    preflight?: PreflightReport;
    /** Unsigned PSBT in hex */
    psbt: string;
    /** Encoding type that was used */
    encoding: EncodingType;
}

/** Confirmed block containing a transaction, as reported by the encoder's tracker. */
export interface EncoderTxBlockResult {
    block_hash: string;
    block_height: number;
    sync: {
        committed_height: number;
        committed_hash: string;
    };
}

/** Low-level encoder service client exposed on `XChainSDK.encoder`. */
export interface EncoderClient {
    /** Locate the confirmed block containing a transaction, or return `null` when it is not indexed. */
    getTxBlock(txid: string): Promise<EncoderTxBlockResult | null>;
    [key: string]: any;
}


/*
 *  Validation
 */

export interface ValidationResult {
    /** Whether the action + params combination is valid */
    valid: boolean;
    /** List of validation error messages; empty when valid */
    errors: string[];
}


/*
 *  Pre-flight report
 *
 *  The shape `sdk.preflight()` RETURNS, and only that. src/preflight/
 *  constants.js is the normative source for the field list, the finding-code
 *  registry and the additive-only rule on REPORT_SCHEMA_VERSION; this block
 *  declares that same shape so a consumer building its own panel from the
 *  published tarball has something to read besides prose. Add a field in both
 *  places or in neither.
 *
 *  It is deliberately NOT the shape every consumer of a report accepts. A
 *  caller may author a narrower report of its own - the `restricted` note in
 *  constants.js names the wallet's funding-only dispenser panel doing exactly
 *  that - and such a producer emits a proper subset of these fields. Widening
 *  this declaration to admit those would stop it describing what the engine
 *  returns, which is the one thing a tarball consumer has no other way to
 *  learn. A consumer that accepts both shapes declares its own accepted-input
 *  type; xchain-wallet's PreflightPanel does.
 */

/** Report-level verdict, computed from the findings (`src/preflight/index.js`). */
export type PreflightVerdict = 'pass' | 'warn' | 'fail';

/** Finding severity. Only certified codes may reach `error`; see the §4.2 trust model. */
export type PreflightSeverity = 'error' | 'warning' | 'info';

export interface PreflightFinding {
    /** Registry code, e.g. `'DRYRUN_UNAVAILABLE'`. The identity every code-keyed consumer matches on. */
    code: string;
    severity: PreflightSeverity;
    /** Diagnostic sentence written for a report reader, not for a signer. */
    message: string;
    /** Which party said it: `'dryrun'` for a network-sourced verdict, `'client'` otherwise. */
    source: string;
    /** Per-finding detail; always an object, empty when the check carried none. */
    data: {
        /** Position of the BATCH sub-command a finding belongs to. Half of the override identity. */
        commandIndex?: number;
        /** Commands in the BATCH the network answered about. */
        subCommandCount?: number;
        /** How many of those it accepted; `accepted < subCommandCount` means a partial approval. */
        accepted?: number;
        /** Network status text on a refusal, e.g. `'invalid: insufficient funds'`; null when the network sent none. */
        status?: string | null;
        /** Network error text on a refusal; null when the network sent none. */
        error?: string | null;
        [key: string]: unknown;
    };
    /** Present only on errors: whether a signer may override this one. Absent on warnings and info. */
    overridable?: boolean;
    /**
     * Set when Tier-1 precedence demoted a contradicting Tier-2 error to info.
     * Underscore-led but load-bearing: the wallet panel's notice filter is
     * `severity === 'info' && !f._downgradedBy`, so dropping or renaming it
     * resurrects demoted errors as user-facing notices under a passing chip.
     * The value is read too: `'dryrun-valid-local-delta'` (demoted to a warning,
     * not info) selects the panel's local balance headline; `'dryrun-valid'` is the other.
     */
    _downgradedBy?: string;
}

/** An aspect the run could not check, disclosed rather than thrown. */
export interface PreflightUnverified {
    /** The check that could not run. */
    check: string;
    /** Why it could not. */
    reason: string;
}

/** Transaction outputs supplied to the server, in decimal coin units. */
export interface FeeOutput {
    address: string | null;
    value: string;
}

export interface PreflightOptions {
    source?: string;
    chain?: string;
    chainId?: string;
    preflight?: false | true | 'off' | 'warn' | 'block' | 'enforce' | 'report' | 'local';
    feeMode?: 'native' | 'xchain';
    payFeeInNativeCoin?: boolean;
    /** An empty array explicitly means no fee output; outputs decide before feeMode. */
    feeOutputs?: FeeOutput[];
    /** Regtest fee destination from the server schedule; public networks use their pinned address. */
    feeDestination?: string;
    feeOutputSats?: number | string;
    encoding?: EncodingType;
    timeoutMs?: number;
    signal?: AbortSignal;
    bypassCache?: boolean;
    localDeltas?: Array<{ tick: string; amount: string | number }>;
}

export interface PreflightAnswer extends Partial<FeeQuote> {
    feeMode?: 'native' | 'xchain';
    xchainFee?: string | null;
    feeTick?: string;
    leastXchainFee?: string;
    constructorLimitXchainFee?: string;
    feeModeNeeded?: boolean;
    xchainFeeStartHeight?: number;
    denied?: boolean;
    guardInert?: boolean;
}

export interface PreflightReport {
    /** REPORT_SCHEMA_VERSION at the time of the run; additive-only by convention. */
    readonly schemaVersion: number;
    readonly verdict: PreflightVerdict;
    /**
     * True means the report covers a proper SUBSET of the checks the action
     * warrants. Never a completeness claim either way. The engine this type
     * describes always stamps false; the field is declared because a caller
     * reading a report cannot know that without being told, and because the
     * partial producers outside the SDK stamp true (constants.js names them).
     */
    readonly restricted: boolean;
    /** Codes of every check that ran, including those that produced no finding. */
    readonly checksRun: readonly string[];
    readonly findings: readonly PreflightFinding[];
    readonly unverified: readonly PreflightUnverified[];
    /** Tier-1 answer when one was obtained, including fee disclosures without a validity verdict. */
    readonly quote: PreflightAnswer | null;
    /** Block height the network answered at, or null when Tier-1 gave no verdict. */
    readonly stateHeight: number | null;
    /** Wall-clock cost of the run, in ms. */
    readonly elapsedMs: number;
    /**
     * When the engine stamped this report (`nowMs()`), for staleness.
     *
     * Underscore-led and still part of the returned surface: the reference
     * `isStale(report, { now, knownTip })` in src/preflight/lifecycle.js reads
     * it, and test/unit/preflight/lifecycle.test.js pins that behaviour. The
     * engine does not call `isStale`, the package entry does not export it,
     * and the in-tree wallet ages a report from its own receipt time, so no
     * signing path reads this field. Every report the engine returns carries
     * it, so a tarball consumer writing its own Approve-time re-check has it
     * to read; omitting it from this declaration would describe a report the
     * engine does not produce.
     */
    readonly _stampedAt: number;
}


/*
 *  Explorer query options
 */

export interface QueryOptions {
    /** Page number for paginated results (1-based) */
    page?: number;
    /** Number of results per page */
    limit?: number;
    /** For SEND list reads, return every matching leg of each action */
    legs?: 'all';
    /** Sort direction: `'asc'` or `'desc'` */
    sortorder?: 'asc' | 'desc';
    /** DataTables-style start offset */
    start?: number;
    /** DataTables-style page length */
    length?: number;
    /** SPV proof snapshot height (proof/balance, proof/validator-set) */
    height?: number | string;
    /** SPV checkpoint-range lower bound (checkpoints/range) */
    from?: number | string;
    /** SPV checkpoint-range upper bound (checkpoints/range) */
    to?: number | string;
    /** Keyset cursor: rows before this one, from a prior page's `next_before`. Not with `after`; overrides `page`. */
    before?: number | string;
    /** Keyset cursor: rows after this one, from a prior page's `next_after`. Not with `before`; overrides `page`. */
    after?: number | string;
}


/*
 *  Action-specific parameter interfaces
 */

/** Base type: all action params are open records */
export type ActionParams = Record<string, any>;

export interface SendParams extends ActionParams {
    /** Destination address */
    destination: string;
    /** Token ticker symbol */
    tick: string;
    /** Amount to send */
    amount: number | string;
    /** Optional memo */
    memo?: string;
}

/** One leg of a multi-destination SEND (wire formats v1/v2/v3) */
export interface SendLeg {
    /** Destination address for this leg */
    destination: string;
    /** Amount for this leg */
    amount: number | string;
    /** Ticker for this leg; may be hoisted to the top level when all legs share it */
    tick?: string;
    /** Per-leg memo (wire format v3); a single shared memo belongs at the top level */
    memo?: string;
}

/**
 * Multi-destination SEND. One entry per recipient; the format version is
 * chosen from the legs (v1 shared tick, v2 per-leg tick, v3 per-leg memo).
 * A flat {tick, amount, destination} map can only express a SINGLE leg.
 */
export interface MultiLegSendParams extends ActionParams {
    /** One entry per recipient (at least one) */
    legs: SendLeg[];
    /** Ticker shared by every leg */
    tick?: string;
    /** Memo shared by every leg */
    memo?: string;
}

export interface IssueParams extends ActionParams {
    /** Token ticker symbol to issue */
    tick: string;
    /** Maximum supply */
    max?: number | string;
    /** Per-mint limit */
    lim?: number | string;
    /** Decimals (default: 8) */
    dec?: number;
    /** Token description */
    description?: string;
}

export interface MintParams extends ActionParams {
    /** Token ticker to mint */
    tick: string;
    /** Amount to mint */
    amount: number | string;
}

export interface DestroyParams extends ActionParams {
    /** Token ticker to destroy */
    tick: string;
    /** Amount to destroy */
    amount: number | string;
}

export interface OrderParams extends ActionParams {
    /** Token ticker being offered */
    give_tick: string;
    /** Amount being offered */
    give_amount: number | string;
    /** Token ticker being requested */
    get_tick: string;
    /** Amount being requested */
    get_amount: number | string;
    /** Optional expiry block height */
    expiration?: number;
}

export interface DispenserParams extends ActionParams {
    /** Token ticker to dispense */
    tick: string;
    /** Amount dispensed per fill */
    give_amount: number | string;
    /** Coin amount required to trigger a fill */
    escrow_amount: number | string;
    /** Main-chain satoshi threshold */
    mainchainrate: number | string;
    /** Dispenser status (0 = open, 10 = closed) */
    status?: number;
}

export interface DividendParams extends ActionParams {
    /** Dividend amount per unit held */
    quantity_per_unit: number | string;
    /** Dividend token ticker */
    dividend_tick: string;
    /** Token whose holders receive the dividend */
    of_tick: string;
}

export interface SweepParams extends ActionParams {
    /** Destination address */
    destination: string;
    /** Flags controlling what is swept */
    flags?: number;
    /** Optional memo */
    memo?: string;
}

export interface BroadcastParams extends ActionParams {
    /** Timestamp of the broadcast */
    timestamp: number | string;
    value?: number | string;
    /** Feed label */
    feed_name?: string;
    /** Broadcast text */
    text?: string;
}

export interface SwapParams extends ActionParams {
    /** Token ticker being offered */
    give_tick: string;
    /** Amount being offered */
    give_amount: number | string;
    /** Token ticker being requested */
    get_tick: string;
    /** Amount being requested */
    get_amount: number | string;
    /** Referenced order action index */
    order_action_index?: number | string;
}

export interface CallbackParams extends ActionParams {
    /** Block height at which the callback fires */
    block: number;
    /** Fraction to call back */
    fraction: number | string;
    /** Token ticker */
    tick: string;
}

export interface SleepParams extends ActionParams {
    /** Number of blocks to sleep */
    blocks: number;
}

export interface AirdropParams extends ActionParams {
    /** Token ticker to airdrop */
    tick: string;
    /** Amount per recipient */
    amount: number | string;
    /** Action index of a LIST that defines recipients */
    list_action_index: number | string;
}

export interface MessageParams extends ActionParams {
    /** Message content */
    message: string;
}

export interface ListParams extends ActionParams {
    /** Newline- or comma-separated values. TYPE 3 values are LIST action indexes forming a union of lists. */
    values: string;
    /** Existing LIST action index for an edit, share, or transfer */
    listActionIndex?: number | string;
    /** New owner address or numeric address reference for a VERSION 3 transfer */
    destination?: string;
}

export interface LinkParams extends ActionParams {
    /** URL or reference to link */
    url: string;
    /** Optional description */
    description?: string;
}

export interface FileParams extends ActionParams {
    /** MIME type of the file */
    type: string;
    /** File name */
    name?: string;
}

export interface AddressParams extends ActionParams {
    /** New address to associate with the sender */
    address: string;
}

export interface DeployParams extends ActionParams {
    /** Raw JavaScript source code (SDK base64-encodes it into CODE_ENCODING) */
    code?: string;
    /** Pre-encoded base64 of contract source (alternative to `code`) */
    codeEncoding?: string;
    /** Maximum gas units allowed for deployment */
    gasLimit: number;
    /** Optional constructor arguments passed to the contract */
    constructorParams?: string[];
}

export interface ExecuteParams extends ActionParams {
    /** ACTION_INDEX of the deployed contract */
    contractActionIndex: number | string;
    /** Method name to call on the contract */
    method: string;
    /** Method arguments (each element becomes a pipe-delimited segment) */
    params?: string[];
}

export interface DepositParams extends ActionParams {
    /** ACTION_INDEX of the target contract */
    contractActionIndex: number | string;
    /** Token ticker or ticker ID (^N) */
    tick: string;
    /** Amount to deposit */
    quantity: number | string;
}

export interface WithdrawParams extends ActionParams {
    /** ACTION_INDEX of the target contract */
    contractActionIndex: number | string;
    /** Token ticker or ticker ID (^N) */
    tick: string;
    /** Amount to withdraw */
    quantity: number | string;
}

/**
 * The explorer's list-response envelope. Every datatable-backed /api list route
 * answers `{ data, total, runtime }`; the SDK passes it through unchanged.
 */
export interface ListEnvelope<T> {
    data: T[];
    total: number;
    runtime?: string;
    /** Cursor for the next page of a descending keyset-paged list; absent on an empty page. */
    next_before?: string;
    /** Cursor for the next page of an ascending keyset-paged list; absent on an empty page. */
    next_after?: string;
}

/**
 * A token's record as the explorer stores it. Field set varies by ISSUE
 * version, so it stays open, but `tick` and `tick_id` are always present.
 */
export interface TokenInfo {
    tick: string;
    tick_id: string | number;
    [key: string]: any;
}

/**
 * What `getToken()` answers: the token record NESTED under `info` (a few
 * deployments answer a one-element array of the same envelope). A tick that
 * does not exist is an HTTP 404, so `getToken()` THROWS SDKExplorerError
 * `EXPLORER_HTTP_404` rather than answering an empty body. Use
 * `findToken()` / `tokenExists()` for an existence check.
 */
export interface TokenRecord {
    info?: TokenInfo;
    [key: string]: any;
}

/**
 * One contract as the explorer serves it: snake_case on the wire, passed through
 * unchanged. A `getContracts()` row carries the unmarked fields; `getContract()`
 * adds the ones marked detail-only. BIGINT columns arrive as exact decimal strings.
 * Closed on purpose, so a misspelled field is a compile error, not `undefined`.
 */
export interface ContractInfo {
    action: string | null;
    /** The DEPLOY's ACTION_INDEX, which is the contract's id */
    action_index: number | string;
    action_format: number | null;
    /** The deployer's address */
    source: string | null;
    code_hash: string;
    api_version: number;
    cooldown_blocks: number | null;
    slash_destination: string | null;
    block_index: number | string | null;
    /** DEPLOY block time, unix seconds */
    timestamp: number | string | null;
    tx_hash: string | null;
    tx_index: number | string;
    status: string | null;
    /** Owner withdraw: true enabled, false disabled, null unknown */
    owner_withdraw: boolean | null;
    /** Detail-only: the deployed source */
    code?: string;
    /** Detail-only: whether `code` still hashes to `code_hash` */
    code_hash_ok?: boolean;
    /** Detail-only: callable method names, or null when the shape is unrecognized */
    methods?: string[] | null;
    /** Detail-only: the self-declared abi metadata, or null */
    abi?: Record<string, any> | null;
    /** Detail-only: the constructor's raw input params, or null */
    constructor_params?: string | null;
    /** Detail-only: whether this explorer serves read-only contract calls */
    vm_query_enabled?: boolean;
    /** Detail-only: the wallet a write call hands off to */
    wallet_url?: string;
    /** Detail-only: true when the stored permissions manifest is unreadable */
    permissions_error?: boolean;
    /** Detail-only. Declared emission allowlist (programmable policy layer); null = unrestricted */
    permissions?: string[] | null;
    /** Declared royalty cap in basis points (snake_case on the wire); null/absent = global cap */
    max_take_bps?: number | null;
    /** Contract identity: the evaluated `meta.name` recorded at deploy; null/absent for a
     *  contract deployed before CONTRACT_META_REQUIRED */
    meta_name?: string | null;
    /** Contract identity: the evaluated `meta.description` recorded at deploy */
    meta_description?: string | null;
    /** Contract identity: the evaluated `meta.version` recorded at deploy (optional field) */
    meta_version?: string | null;
    /** The whole evaluated `meta` object (parsed meta_json), including keys consensus ignores */
    meta?: Record<string, any> | null;
    /** Detail-only, and only while the coin's indexed tip is stale */
    freshness?: ExplorerFreshnessMarker;
}

/**
 * The freshness marker the explorer adds to a data response body ONLY while
 * the coin's indexed tip is stale. A fresh response carries no `freshness`
 * key at all; the XChain-Freshness headers are on every response.
 */
export interface ExplorerFreshnessMarker {
    stale: true;
    tip_block: number | null;
    tip_age_seconds: number | null;
    /** null means "could not be determined", never "not halted" */
    replica_halted: boolean | null;
}

/** A coin or token identity with its quoted prices (decimal strings). */
export interface NetworkAsset {
    name: string;
    symbol: string;
    price: {
        /** Price in BTC, 8dp decimal string */
        btc: string;
        /** Price in USD, decimal string ("0.00" when no market) */
        usd: string;
    };
}

/**
 * What `getNetwork()` answers: network statistics for the SDK's ONE coin.
 * There is no peer data, no other chain's height and no indexer-health verdict
 * here; `getStatus()` carries the indexer and decoder positions.
 */
export interface NetworkSummary {
    /** This coin's indexer tip and mempool depth */
    network: {
        /** Indexer tip height */
        block: number;
        /** Unix time of the tip block (0 when the chain is empty) */
        time: number;
        /** Unconfirmed XChain-carrying transactions; null when a configured decoder endpoint cannot answer, which is unknown and not an empty mempool */
        unconfirmed: number | null;
        /** The coin node's TOTAL mempool count, XChain or not; null when no decoder API resolves */
        unconfirmed_node?: number | null;
    };
    /** Exact record count per action table, keyed by table name */
    totals: { [table: string]: number };
    /** Suggested fee tiers in sat/vByte from this coin's encoder ({1,2,3} when it is unreachable) */
    fee: { low: number; medium: number; high: number };
    coin: NetworkAsset;
    xchain: NetworkAsset;
    /** Recommended confirmation depth per chain: display guidance, never a gate */
    finality: { [chain: string]: number };
    /** Server-side render time */
    runtime?: string;
    freshness?: ExplorerFreshnessMarker;
}

/** Why the indexer trails the decoder for one coin (see ExplorerStatus.indexer_state). */
export type ExplorerIndexerState = 'live' | 'future_block_wait' | 'behind';

/**
 * What `getStatus()` answers. Every map is keyed by coin ticker, and many list
 * only the coins this instance measures, so an ABSENT key means "not measured",
 * which is not the same as a null value. Every field is optional because an
 * older explorer omits the newer maps.
 */
export interface ExplorerStatus {
    /** Coins this instance knows about at all (ticker -> name) */
    supported?: { [coin: string]: string };
    /**
     * Coins this instance serves right now. A stale coin stays listed by default, so
     * read `stale[coin]` for freshness; only an EXPLORER_STALE_FAIL_CLOSED=1 explorer
     * drops it from this map.
     */
    available?: { [coin: string]: string };
    /** ISO-8601 time of the last successful hub-config fetch; null before the first */
    hub_config_fetched_at?: string | null;
    /** Seconds since the last successful hub-config fetch; null before the first */
    hub_config_age_seconds?: number | null;
    /** Whether the hub's coin-registry consensus hashes disagree; null when the hub advertises none */
    hub_consensus_hash_mismatch?: boolean | null;
    /** One diagnostic string per hub consensus-hash mismatch */
    hub_consensus_hash_mismatch_details?: string[];
    /** Highest block the indexer has processed; null when that coin's DB read failed */
    last_block?: { [coin: string]: number | null };
    /** block_time of that block; null when that coin's DB read failed */
    last_block_time?: { [coin: string]: number | null };
    /** The decoder's highest processed block (NOT the node's chain tip); null when unavailable */
    decoder_tip?: { [coin: string]: number | null };
    /** decoder_tip - last_block (>= 0): the indexer-to-decoder slice only; null when unavailable */
    decoder_lag_blocks?: { [coin: string]: number | null };
    /** Seconds since the newest indexed block_time, clamped at 0; null when unreadable */
    tip_age_seconds?: { [coin: string]: number | null };
    /** Seconds the newest indexed block is dated AHEAD of the host clock; null when unreadable */
    tip_future_seconds?: { [coin: string]: number | null };
    /** Why the indexer trails the decoder; null when it cannot be determined */
    indexer_state?: { [coin: string]: ExplorerIndexerState | null };
    /** block_time of the next block the indexer must commit; null when unknown */
    next_block_time?: { [coin: string]: number | null };
    /**
     * Whether an address LIST create or edit accepts any configured coin's address: true once
     * TOKEN_POLICY_INHERITANCE_ACTIVATION is active at that coin's indexed tip, false below it
     * or when the tip is unreadable, so keep other-coin addresses out unless this reads true
     */
    list_any_coin_items?: { [coin: string]: boolean };
    /** Seconds that next block is dated ahead of the host clock: the real consensus-wait measure */
    next_block_future_seconds?: { [coin: string]: number | null };
    /** ISO-8601 instant the current indexer wait may first clear; null when unknown */
    indexer_wait_clears_at?: { [coin: string]: string | null };
    /** The tip-age verdict. Never null: a missing block_time reads true (fails closed) */
    stale?: { [coin: string]: boolean };
    /** Whether the replica stopped indexing. null means UNKNOWN and must never be read as false */
    replica_halted?: { [coin: string]: boolean | null };
    /** The coin node's chain tip as the decoder reports it; null when unavailable */
    chain_tip?: { [coin: string]: number | null };
    /** chain_tip - decoder tip: the chain-to-decoder slice; null when unavailable */
    chain_lag_blocks?: { [coin: string]: number | null };
    /**
     * The decoder's own health verdict: 'healthy', 'unhealthy', 'reorg-halt-parked', 'reorg-halted',
     * 'node-stale', 'unconfigured', 'unreachable' or 'rate-limited' (a transient 429 with no earlier good reading).
     * Typed as string because the explorer passes the decoder's own word through; treat an unlisted value as unknown
     */
    decoder_health?: { [coin: string]: string };
    /**
     * Checkpoint-source freshness per coin with a configured decoder: 'ok', 'empty' (no checkpoint
     * row for that chain and network), 'stale' (newest row older than the explorer's source age bound)
     * or 'unavailable' (the read failed)
     */
    hub_source?: { [coin: string]: 'ok' | 'empty' | 'stale' | 'unavailable' };
    /**
     * Finalized hub-price freshness per coin with a configured decoder: 'ok', 'stale', 'none' (no round
     * has finalized; always so on testnet and regtest) or 'unavailable' (the read failed)
     */
    hub_price?: { [coin: string]: 'ok' | 'stale' | 'none' | 'unavailable' };
    /**
     * Overall hub-source verdict: 'degraded' when a coin's hub_source is not 'ok' or its mainnet
     * hub_price is 'stale' or 'unavailable'; a never-finalized price does not degrade it
     */
    health?: 'ok' | 'degraded';
    /** Server-side render time */
    runtime?: string;
    freshness?: ExplorerFreshnessMarker;
}

/** Normalized permissions manifest (programmable policy layer). See sdk.getContractManifest. */
export interface ContractManifest {
    /** Declared emission allowlist; null = no allowlist (unrestricted, the default) */
    permissions: string[] | null;
    /** Declared royalty cap in basis points; null = the global cap applies */
    maxTakeBps: number | null;
    /** Contract identity: the recorded name, or null */
    name?: string | null;
    /** Contract identity: the recorded description, or null */
    description?: string | null;
    /** Contract identity: the recorded version, or null */
    version?: string | null;
    /** The whole recorded `meta` object, or null */
    meta?: Record<string, any> | null;
}

/** One row of a contract's current state, as the explorer's state route serves it. */
export interface ContractStateEntry {
    id: number | string;
    contract_index: number | string;
    state_key: string;
    /** The stored JSON text, not the parsed value; JSON.parse it to read the value */
    state_value: string | null;
    block_index: number | string;
}

/** One token held in a contract's custody, as the explorer's balance route serves it. */
export interface ContractBalanceEntry {
    tick: string | null;
    /** Exact decimal string */
    amount: string | null;
}

/**
 * One contract execution as the explorer serves it, snake_case on the wire.
 * `getExecutions()` rows carry the unmarked fields; `getExecution()` adds the
 * detail-only ones. `status` 'valid' is a successful run, any other value a failed
 * one. The explorer stores no return value.
 */
export interface ExecutionInfo {
    action: string | null;
    action_index: number | string;
    action_format: number | null;
    contract_index: number | string | null;
    caller: string | null;
    method_name: string | null;
    gas_used: number | string;
    gas_limit: number | string;
    emitted_count: number;
    block_index: number | string | null;
    /** Block time, unix seconds */
    timestamp: number | string | null;
    tx_hash: string | null;
    tx_index: number | string | null;
    status: string | null;
    /** Detail-only: the raw method params */
    input_params?: string | null;
    /** Detail-only: why the run failed, or null */
    error_message?: string | null;
}

export interface CodeSizeResult {
    bytes: number;
    withinLimit: boolean;
    limit: number;
}

export interface SyntaxValidationResult {
    valid: boolean;
    error?: string;
    warnings?: string[];
}

export interface GasEstimate {
    suggested: number;
    rationale: string;
    /** Exact source charge, when allocationMeter was explicitly supplied. */
    sourceGas?: number;
}

/** A single contract-lint finding (from sdk.validateContract). */
export interface ContractLintFinding {
    /** Stable rule id, e.g. 'banned-math', 'crossCallable-not-array', 'unbounded-loop'. */
    rule: string;
    /** Human-readable message. */
    message: string;
    /** 1-based source line, or null when not line-specific. */
    line: number | null;
    /** 'error' fails the lint; 'warning' is advisory. */
    severity: 'error' | 'warning';
}

/**
 * Result of sdk.validateContract, advisory. The isolated-vm V8 syntax compile
 * runs only at deploy/CLI, so `authoritative` is always false; a clean result
 * means the contract passes every lint rule of the deploy gate. What only some chains
 * refuse is asked for with ContractValidationOptions.
 */
export interface ContractValidationResult {
    /** True iff there are no error-severity findings. */
    valid: boolean;
    errors: ContractLintFinding[];
    warnings: ContractLintFinding[];
    authoritative: false;
}

/**
 * Options of sdk.validateContract for the chain a contract is meant for. sdk.deploy sets
 * them from the rules active in the block it targets.
 */
export interface ContractValidationOptions {
    /**
     * Check for a chain where VM_ALLOCATION_METER is active: warn with `source-price` of a
     * source every run pays steeply for, and with `allocation-syntax` of syntax it refuses.
     */
    allocationMeter?: boolean;
    /** DEPLOY gas limit to compare with the source charge. */
    gasLimit?: string | number;
    /** Report `allocation-syntax` as an error. */
    enforceAllocationSyntax?: boolean;
    /** Report `metered-size` as an error. */
    enforceMeteredSize?: boolean;
}

/** The scaffoldable template and pattern names (from sdk.listTemplates). */
export interface ContractTemplateList {
    templates: string[];
    patterns: string[];
}

/** Pre-flight lint options for sdk.deploy(). */
export interface DeployLintOptions {
    /**
     * 'block' (default): throw before building the action if the contract has
     * lint errors. 'warn': log and proceed. 'off': skip the pre-flight lint.
     * The contract-identity check (CONTRACT_META_REQUIRED, see
     * ContractUtils.checkExportedMeta) rides this same mode on sdk.deploy().
     */
    lint?: 'block' | 'warn' | 'off';
    /**
     * The block height the deploy is meant for. Rules that start at a height are checked
     * against it. Defaults to the next block, read from the explorer when a rule needs it.
     */
    targetHeight?: number;
}

/**
 * Contract-identity pre-flight, on the session/workflow deploy seams (which have no
 * `lint` option). 'block' (default) throws the exact consensus verdict BEFORE the
 * action is composed, signed or broadcast, so a contract the chain will reject for a
 * missing or malformed `meta` never costs a fee; 'warn' logs it and proceeds; 'off'
 * (or `false`) skips. Only a PROVEN failure refuses: computed meta, and any shape the
 * static walk cannot read, advise.
 */
export interface DeployPreflightOptions {
    preflight?: 'block' | 'warn' | 'off' | false;
}

/**
 * A static read of a contract's exported `meta` (ContractUtils.getExportedMeta).
 *   'present'     - a `meta` object literal was found; each field is its string literal
 *                   or null (key absent, or value not a string literal)
 *   'absent'      - a literal export shape was found carrying no `meta`: the one
 *                   outcome that proves the chain answers "meta required"
 *   'undecidable' - no literal export shape, a non-literal `meta`, a spread or a
 *                   computed key, or an unparseable source; the chain evaluates it
 */
export type ContractMetaRead =
    | {
          status: 'present';
          /** The `meta.name` string literal, or null when the key is absent or non-literal */
          name: string | null;
          /** The `meta.description` string literal, or null */
          description: string | null;
          /** The `meta.version` string literal, or null */
          version: string | null;
          /** Keys whose value is a non-literal expression (the chain evaluates these) */
          computed: string[];
          /** Keys whose value is a literal that is not a string */
          nonStringLiteral: string[];
          /** 1-based line of the `meta` object literal, or null */
          line: number | null;
      }
    | { status: 'absent' }
    | { status: 'undecidable' };

/** The contract-identity pre-flight verdict (ContractUtils.checkExportedMeta). */
export interface ContractMetaCheck {
    /**
     * The exact `invalid: CONTRACT_MANIFEST (...)` string the chain would write, or
     * null. Non-null only for a shape the static read PROVES wrong.
     */
    error: string | null;
    /** Advisories for what the static read could not judge (computed or unreadable meta) */
    advisories: string[];
}

/** Input shape for createAction */
export interface CreateActionData {
    /** ACTION name, e.g. `'SEND'` */
    action: string;
    /** Action-specific parameters */
    params: ActionParams;
    /** When present (and pubkey is set), the action is also encoded into a PSBT */
    encoder?: EncoderOptions;
}

export interface KeyProofContext {
    network: 'mainnet' | 'testnet' | 'regtest';
    coin: string;
    source: string;
    action: 'STAKE' | 'DELEGATE';
    version: 0 | 1 | 3 | '0' | '1' | '3';
    targetContractIndex?: number | string;
    tick?: string;
}

export interface KeyProofResult {
    message: string;
    keyProof: string;
    signingPubkey: string;
}

export type Ed25519SigningKey = string | Uint8Array | {
    privateKey?: string | Uint8Array;
    signingKey?: string | Uint8Array;
};

export interface KeyClaimSigningKeys {
    stake?: Ed25519SigningKey;
    delegate?: Ed25519SigningKey;
}

export declare function buildKeyProof(signingKey: Ed25519SigningKey, context: KeyProofContext): KeyProofResult;


/*
 *  Error classes
 */

export declare class SDKError extends Error {
    /** Machine-readable error code, e.g. `'ENCODER_TIMEOUT'` */
    code: string;
    /** Structured diagnostic context */
    details: Record<string, any>;
    constructor(code: string, message: string, details?: Record<string, any>);
}

export declare class SDKValidationError extends SDKError {}
export declare class SDKFormatError extends SDKError {}
export declare class SDKEncoderError extends SDKError {}
export declare class SDKExplorerError extends SDKError {}
export declare class SDKHubError extends SDKError {}
export declare class SDKConfigError extends SDKError {}
export declare class SDKContractError extends SDKError {}

/**
 * An HTTP 429 that survived the SDK's honoured retry. `code` is always
 * `'RATE_LIMITED'`. Not an SDKExplorerError/SDKEncoderError subclass: a rate
 * limit is a policy answer with a wait attached, not a service fault.
 */
export declare class SDKRateLimitedError extends SDKError {
    /** Which client hit the limit */
    service: 'explorer' | 'encoder' | null;
    /** Always 429 */
    status: number;
    /** Seconds the origin asked for, or null when it sent neither header */
    retryAfterSeconds: number | null;
    constructor(message: string, details?: Record<string, any>);
}


/*
 *  BatchBuilder class
 */

export declare class BatchBuilder {
    constructor(sdk: XChainSDK);

    /** Add an action by name and params */
    add(action: string, params?: ActionParams): this;

    // Convenience methods, mirror XChainSDK convenience methods minus FILE and BATCH
    send(params: SendParams | MultiLegSendParams | ActionParams): this;
    issue(params: IssueParams | ActionParams): this;
    mint(params: MintParams | ActionParams): this;
    destroy(params: DestroyParams | ActionParams): this;
    order(params: OrderParams | ActionParams): this;
    broadcast(params: BroadcastParams | ActionParams): this;
    dispenser(params: DispenserParams | ActionParams): this;
    dividend(params: DividendParams | ActionParams): this;
    sweep(params: SweepParams | ActionParams): this;
    swap(params: SwapParams | ActionParams): this;
    callback(params: CallbackParams | ActionParams): this;
    sleep(params: SleepParams | ActionParams): this;
    airdrop(params: AirdropParams | ActionParams): this;
    message(params: MessageParams | ActionParams): this;
    list(params: ListParams | ActionParams): this;
    link(params: LinkParams | ActionParams): this;
    address(params: AddressParams | ActionParams): this;

    // VM action convenience methods (DEPLOY excluded from BATCH)
    execute(params: ExecuteParams | ActionParams): this;
    deposit(params: DepositParams | ActionParams): this;
    withdraw(params: WithdrawParams | ActionParams): this;

    /**
     * Validate all queued actions, build the semicolon-joined BATCH command string,
     * and optionally encode it into a PSBT.
     *
     * Throws `SDKValidationError` if constraints are violated: an empty batch, a
     * nested BATCH, a DEPLOY, more than one MINT, more than one FILE, more than
     * one TOP-LEVEL ISSUE (child issuances with a dotted TICK such as `JDOG.1`
     * are exempt and uncapped), or more than 250 commands in total.
     */
    build(encoderOpts?: EncoderOptions): Promise<ActionResult>;

    /** Reset the builder so it can be reused */
    reset(): this;

    /** Number of actions currently queued */
    readonly length: number;
}


/*
 *  Contract utilities (sdk.contracts namespace)
 */

export declare class ContractUtils {
    /** Base64-encode contract source code for DEPLOY payloads */
    encode(sourceCode: string): string;
    /** Base64-decode back to UTF-8 source */
    decode(b64String: string): string;
    /** Lightweight syntax pre-validation (acorn-based, no V8 required) */
    validate(sourceCode: string): SyntaxValidationResult;
    /** Detect float literal usage in contract source */
    checkFloatUsage(sourceCode: string): string[];
    /** The exported callable method names of a `module.exports = { fn... }` surface (acorn-only) */
    getExportedMethodNames(sourceCode: string): string[];
    /**
     * Static read of the contract's exported identity (`meta`), including the
     * function-export form (`fn.meta = {...}`). Never throws. Check `status` on the
     * result rather than feature-detecting the method itself.
     */
    getExportedMeta(sourceCode: string): ContractMetaRead;
    /**
     * Contract-identity pre-flight verdict: the exact consensus string the chain would
     * write (CONTRACT_META_REQUIRED, spec 2.3), or null, plus advisories for what a
     * static read cannot judge. Never throws.
     */
    checkExportedMeta(sourceCode: string): ContractMetaCheck;
    /** Check if contract source is within the 64KB size limit */
    checkCodeSize(sourceCode: string): CodeSizeResult;
    /**
     * Heuristic gas limit suggestion based on code complexity. With allocationMeter it
     * includes what every run pays for its source where VM_ALLOCATION_METER is active.
     */
    suggestGasLimit(sourceCode: string, opts?: { allocationMeter?: boolean }): GasEstimate;
}


/*
 *  NFT helpers: pure builders for the NFT pattern (ISSUE with DECIMALS=0 +
 *  LOCK_MAX_SUPPLY=1). No network. Spec: protocol/nft-standard.md
 */

export interface NftUniqueParams { tick: string; description?: string; transfer?: string; memo?: string; }
export interface NftEditionParams extends NftUniqueParams {
    supply: string | number;
    mint?: { maxMint: string | number; perAddress?: string | number; startBlock?: string | number; stopBlock?: string | number };
}
export interface NftCollectionItemParams { parent: string; name: string; description?: string; transfer?: string; memo?: string; }
export interface NftAttachContentParams {
    coin?: string;
    fileCoin?: string;
    issueCoin?: string;
    fileActionIndex: string | number;
    issueActionIndex: string | number;
    memo?: string;
}
// Shape for the sdk.attachContent() workflow (uploads the FILE, then LINKs it), distinct
// from NftAttachContentParams (the LINK param builder, which takes an existing file index).
export interface NftAttachContentOpts {
    coin?: string;
    issueActionIndex: string | number;
    file: { name: string; type: string; title?: string; memo?: string; rawData?: string | Buffer };
    memo?: string;
}

export declare class NftHelpers {
    /** Build ISSUE params for a unique 1-of-1 (DECIMALS=0, LOCK_MAX_SUPPLY=1, supply 1, minted 1) */
    unique(params: NftUniqueParams): ActionParams;
    /** Build ISSUE params for an edition of N identical prints; pass `mint` for a fair-mint window */
    edition(params: NftEditionParams): ActionParams;
    /** Build ISSUE params for a child TICK `parent.name` as a 1-of-1 */
    collectionItem(params: NftCollectionItemParams): ActionParams;
    /** Build LINK params attaching a FILE to a token's ISSUE (owner-validated by the indexer) */
    attachContentParams(params: NftAttachContentParams): ActionParams;
    /** Canonical classifier: true when DECIMALS=0 AND LOCK_MAX_SUPPLY=1 (UPPER_SNAKE or camelCase keys) */
    isNft(token: Record<string, unknown> | null | undefined): boolean;
}


/*
 *  Project registry helpers: pure builders for owner-attested official-token
 *  rosters (TICK-type LIST + LINK to the project's ISSUE). No network.
 *  Spec: protocol/Project_Registry.md
 */

export interface ProjectRosterParams { ticks: string[] | string; }
export interface ProjectRosterEditParams {
    listActionIndex: string | number;
    add?: string[] | string;
    remove?: string[] | string;
}
export interface ProjectAttestRosterParams {
    coin: string;
    listActionIndex: string | number;
    issueActionIndex: string | number;
    memo?: string;
}
// Shape for the sdk.setRoster() workflow (publishes the LIST, then LINKs it).
export interface ProjectSetRosterOpts {
    coin: string;
    issueActionIndex: string | number;
    ticks?: string[] | string;
    edit?: ProjectRosterEditParams;
    memo?: string;
}

export declare class ProjectHelpers {
    /** Build LIST params for a new official-token roster (LIST v0, TYPE=TICK) */
    rosterParams(params: ProjectRosterParams): ActionParams;
    /** Build LIST params deriving a new roster from an existing one (LIST v1, add OR remove) */
    rosterEditParams(params: ProjectRosterEditParams): ActionParams;
    /** Build LINK params attesting a roster to the project's ISSUE (owner-validated by the indexer) */
    attestRosterParams(params: ProjectAttestRosterParams): ActionParams;
}


/*
 *  Controller (programmable-policy) helpers: pure builders for the bind/unbind
 *  wire actions (ISSUE v6 for a token, ADDRESS v1 for an account) that route a
 *  native action class to a guard contract. No network.
 *  Spec: protocol/Controller_Bound_Tokens.md
 */

/** A native action class a token/account may route to a guard contract */
export type ControllerActionClass = 'transfer' | 'trade' | 'burn' | 'mint' | 'stake';

export interface ControllerBindTokenParams {
    tick: string;
    controller: string | number;
    actionClass: ControllerActionClass | string;
    cooldownBlocks?: string | number;
    memo?: string;
}
export interface ControllerUnbindTokenParams {
    tick: string;
    actionClass: ControllerActionClass | string;
    memo?: string;
}
export interface ControllerBindAddressParams {
    controller: string | number;
    actionClass: ControllerActionClass | string;
    cooldownBlocks?: string | number;
    memo?: string;
}
export interface ControllerUnbindAddressParams {
    actionClass: ControllerActionClass | string;
    memo?: string;
}

export declare class ControllerHelpers {
    /** The canonical action-class list (for dropdowns / validation) */
    actionClasses(): ControllerActionClass[];
    /** Build ISSUE v6 params binding a token's action class to a guard contract (UNBIND=0) */
    bindToken(params: ControllerBindTokenParams): ActionParams;
    /** Build ISSUE v6 params dropping a token's controller binding (UNBIND=1) */
    unbindToken(params: ControllerUnbindTokenParams): ActionParams;
    /** Build ADDRESS v1 params binding the SOURCE account's action class to a guard contract (UNBIND=0) */
    bindAddress(params: ControllerBindAddressParams): ActionParams;
    /** Build ADDRESS v1 params dropping the SOURCE account's controller binding (UNBIND=1) */
    unbindAddress(params: ControllerUnbindAddressParams): ActionParams;
}


/*
 *  AttestationHelpers: pure builders for External Attestation Framework
 *  payloads (used inside contract source; not submitted by the SDK directly).
 *  Spec: protocol/External_Attestation_Framework.md
 */

export interface AttestationLlmOpts {
    /** Prompt text to send to the LLM provider (required) */
    prompt: string;
    /** Optional system message */
    system?: string;
    /** Maximum tokens in the response (positive integer; acts as a ceiling, not a target) */
    maxTokens?: number;
    /** Response format: 'text' (default) or 'json_object' */
    format?: 'text' | 'json_object';
    /** Sampling temperature; a finite number in [0, 2] (the hub refuses the rest) */
    temperature?: number;
    /** Envelope version; must be a positive integer <= the hub's published ceiling (1 today) */
    envelopeVersion?: number;
    /** Fallback behavior when the primary provider is unavailable: 'any' or 'strict' */
    fallback?: 'any' | 'strict';
}

export interface AttestationRequestOpts {
    /** Number of independent providers that must agree (default: 1) */
    redundancy?: number;
    /** Block deadline for the attestation response */
    deadlineBlocks?: number;
    /** Tick used to pay the attestation fee (must be 'XCHAIN' for v1 consensus) */
    feeTick?: string;
    /** Amount to pay the attestation provider (non-negative decimal string, at most 8 decimal places) */
    feeAmount?: string;
}

export declare const AttestationHelpers: {
    /** Build a JSON envelope string for an LLM attestation provider request */
    llm(opts: AttestationLlmOpts): string;
    /** Validate and return an https-only URL for an http_get attestation provider request (max 2048 bytes) */
    httpGet(opts: string | { url: string }): string;
    /** Build the options object that the VM gateway reads for a provider request */
    requestOptions(opts?: AttestationRequestOpts): AttestationRequestOpts;
};


/*
 *  GatedFileUtils: AES-256-GCM encryption / key-handoff (de)serialization
 *  for token-gated FILE content (format 0).
 *  Spec: protocol/token-gated-content.md
 */

export interface GenerateKeyResult {
    /** 32-byte symmetric key */
    key: Buffer;
    /** hex sha256(key), matches the gated FILE KEY_HASH field */
    keyHash: string;
}

export interface EncryptFileResult {
    /** Encrypted bytes: [iv(12)][authTag(16)][ciphertext] */
    ciphertext: Buffer;
    /** 32-byte symmetric key */
    key: Buffer;
    /** hex sha256(key) */
    keyHash: string;
}

export interface EncryptPackResult {
    /** One ciphertext per plaintext, all sharing the same key */
    ciphertexts: Buffer[];
    /** 32-byte symmetric key */
    key: Buffer;
    /** hex sha256(key) */
    keyHash: string;
}

/*
 *  WebSocketClient: low-level real-time client wrapping the xchain-explorer
 *  WebSocket API. XChainSDK's onBlock()/onAction()/onAddress()/... helpers
 *  wrap this; `sdk.ws` is the instance itself for callers who need the raw
 *  subscribe/on/off surface (e.g. `sdk.ws.subscribeBetFeed(index)`).
 */

// Internal: reached only via `sdk.ws`; not re-exported from index.js, so declared (not exported) here.
/**
 * The envelope every explorer WebSocket frame arrives in. `stale: true` is
 * present only while the coin's indexed tip is behind (never `false`); WELCOME
 * also repeats it as `data.stale`.
 */
export interface WsFrameEnvelope<T = any> {
    type: string;
    data: T;
    chain?: string;
    network?: string;
    timestamp?: number;
    schema_version?: number;
    id?: string;
    catch_up?: true;
    stale?: true;
}

export interface WsNewBlockData {
    block_index: string;
    block_hash: string | null;
    block_time: string | null;
    tx_count: string;
    action_count: string;
}

export interface WsNetworkStatsData {
    block_height: string;
    total_actions: string;
}

export interface WsNewActionData {
    action_index: string;
    action: string | null;
    tx_hash: string | null;
    block_index: string | null;
    source: string | null;
    status: string | null;
    destinations: string[];
}

export type WsNewBlockFrame = WsFrameEnvelope<WsNewBlockData> & { type: 'NEW_BLOCK' };
export type WsNetworkStatsFrame = WsFrameEnvelope<WsNetworkStatsData> & { type: 'NETWORK_STATS' };
export type WsNewActionFrame = WsFrameEnvelope<WsNewActionData> & { type: 'NEW_ACTION' };

/** The `data` of the events the WebSocket client emits after a reconnect catch-up. */
export interface WsCatchUpEvents {
    /** The replay was refused or went unanswered: backfill these channels over REST. */
    resync_required: { code: string | null; message: string | null; channels: string[]; since_action_index: string; fork_block_index?: string; first_invalid_action_index?: string };
    /** Lifecycle types no replay carries: backfill them over REST. */
    not_replayed: { types: string[]; channels: string[]; since_action_index: string };
    /** The replay came from a replica whose tip is behind; it ends at latest_action_index. */
    stale_replay: { channels: string[]; since_action_index: string; latest_action_index: string | null };
}

declare class WebSocketClient {
    constructor(options?: {
        /** Explorer/websocket hostname; falls back to explorerUrl, then 'localhost' */
        websocketUrl?: string;
        explorerUrl?: string;
        /** Explorer/websocket port; falls back to explorerPort, then 8080 */
        websocketPort?: number;
        explorerPort?: number;
        websocketProtocol?: string;
        network?: string;
        hooks?: { onWsConnect?: (info: { url: string }) => void; onWsDisconnect?: (info: { code: number }) => void; onWsReconnect?: (info: { attempt: number; delay: number }) => void; onWsMessage?: (msg: WsFrameEnvelope) => void; onWsSchemaMismatch?: (info: { serverSchemaVersion: number; clientSchemaVersion: number }) => void };
        retry?: RetryConfig | false;
        /** Ping interval in milliseconds (default: 25000) */
        pingInterval?: number;
        readyHook?: () => Promise<void>;
    });

    /** WS envelope schema version this SDK build understands */
    static readonly WS_SCHEMA_VERSION: number;

    baseUrl: string;
    port: number;
    protocol: string;
    readonly coin: string;
    connected: boolean;
    catchingUp: boolean;
    /** Decimal-string catch-up cursor, or null when unseeded */
    lastActionIndex: string | null;

    /** Connect and resolve when the WELCOME message is received */
    connect(): Promise<any>;

    /** Disconnect intentionally (no auto-reconnect follows) */
    disconnect(): void;

    /** True when the underlying socket is open */
    isConnected(): boolean;

    /** Repoint at a new host/port; reconnects immediately if currently connected */
    setBase(url?: string, port?: number): void;

    /**
     * Subscribe to one or more channels. Refcounted per (channels, params):
     * repeat subscribes to the same pair share one server-side subscription
     * and resolve the same SUBSCRIBED confirmation. Tracked for replay on
     * reconnect. Rejects with WS_TIMEOUT if the server never confirms.
     */
    subscribe(channels: string[], params?: Record<string, any>): Promise<any>;

    /** Refcounted counterpart of subscribe(): releases one holder, only the last one unsubscribes server-side. */
    unsubscribe(channels: string[], params?: Record<string, any>): void;

    /** Subscribe to one betting market's live events by its feed ACTION_INDEX */
    subscribeBetFeed(feedActionIndex: number | string, params?: Record<string, any>): Promise<any>;

    /** Stop following a betting market; params must match subscribeBetFeed's exactly */
    unsubscribeBetFeed(feedActionIndex: number | string, params?: Record<string, any>): void;

    /** Resolves with the server's SUBSCRIPTION_LIST response */
    listSubscriptions(): Promise<any>;

    /**
     * Register a handler for a WS message type (or '*' for all). Besides the
     * server's frame types, the client emits `resync_required`, `not_replayed`
     * and `stale_replay` after a reconnect catch-up (WsCatchUpEvents).
     */
    on(eventType: 'NEW_BLOCK', callback: (msg: WsNewBlockFrame) => void): void;
    on(eventType: 'NETWORK_STATS', callback: (msg: WsNetworkStatsFrame) => void): void;
    on(eventType: 'NEW_ACTION', callback: (msg: WsNewActionFrame) => void): void;
    on(eventType: string, callback: (msg: any) => void): void;

    /** Remove a previously registered handler */
    off(eventType: string, callback: (msg: any) => void): void;

    /** Register a handler that fires once then removes itself */
    once(eventType: string, callback: (msg: any) => void): void;
}

// Internal: reached only via `sdk.gatedFile`; not re-exported from index.js, so declared (not exported) here.
declare class GatedFileUtils {
    /** Generate a fresh random 256-bit symmetric key */
    generateKey(): GenerateKeyResult;

    /** Encrypt plaintext under an existing key (pack composition) */
    encryptWithKey(plaintext: Buffer | string, key: Buffer): Buffer;

    /** Single-file convenience: generate a key then encrypt in one call */
    encryptFileBytes(plaintext: Buffer | string): EncryptFileResult;

    /** Pack convenience: generate one key, encrypt N plaintexts under it */
    encryptPack(plaintexts: Array<Buffer | string>): EncryptPackResult;

    /**
     * Decrypt ciphertext produced by encryptWithKey / encryptFileBytes / encryptPack.
     * @throws SDKGatedFileError on GCM authentication failure.
     */
    decryptFileBytes(ciphertext: Buffer, key: Buffer): Buffer;

    /** Verify that a symmetric key matches a KEY_HASH (hex sha256) */
    verifyKey(key: Buffer, keyHash: string): boolean;

    /**
     * Serialize one or more keys into the binary handoff payload
     * (sent via MESSAGE v2 ECIES binary mode).
     * Wire: [0x01][32-byte K1][32-byte K2]...
     */
    serializeKeyPayload(keys: Buffer[] | Record<string, Buffer>): Buffer;

    /**
     * Parse a binary handoff payload after ECIES decryption.
     * Returns an array of 32-byte candidate keys.
     * @throws SDKGatedFileError if the payload is malformed.
     */
    parseKeyPayload(payload: Buffer | string): Buffer[];
}


/*
 *  MuSig2: BIP327 key aggregation, nonce generation, and Schnorr
 *  multi-signature primitives.
 */

export interface MuSig2KeyGenContext {
    /** 33-byte compressed aggregated public key */
    aggPublicKey: Uint8Array;
    /** 32-byte x-only form, suitable for Taproot */
    xOnlyPubkey: Uint8Array;
    gacc: Uint8Array;
    tacc: Uint8Array;
}

export interface MuSig2GenerateNonceParams {
    /** Our 33-byte compressed public key */
    publicKey: Uint8Array;
    /** Optional secret key (32 bytes), improves nonce randomness */
    secretKey?: Uint8Array;
    /** 32 bytes of session randomness, SINGLE-USE per publicKey (a repeat throws
     *  SESSION_ID_REUSED); library uses secure random if omitted */
    sessionId?: Uint8Array;
    /** Aggregated x-only public key (binds nonce to the key-agg context) */
    xOnlyPublicKey?: Uint8Array;
    /** 32-byte message to be signed */
    msg?: Uint8Array;
    /** Additional entropy */
    extraInput?: Uint8Array;
}

export interface MuSig2PartialSignParams {
    /** 32-byte secret key */
    secretKey: Uint8Array;
    /** The exact 66-byte array generateNonce returned; a byte-equal copy does not find the cached secret nonce */
    publicNonce: Uint8Array;
    /** Session key from startSession */
    sessionKey: object;
    /** Self-verify the partial signature (default: true) */
    verify?: boolean;
}

export interface MuSig2VerifyPartialParams {
    /** 32-byte partial signature */
    sig: Uint8Array;
    /** 33-byte compressed public key of the signer */
    publicKey: Uint8Array;
    /** 66-byte public nonce */
    publicNonce: Uint8Array;
    /** Session key from startSession */
    sessionKey: object;
}

export declare class MuSig2 {
    /**
     * Aggregate N public keys into a single MuSig2 key-gen context.
     * @param publicKeys  33-byte compressed pubkeys (hex string or Uint8Array).
     * @param tweaks      Optional post-aggregation tweaks.
     */
    aggregateKeys(publicKeys: Array<Uint8Array | string>, tweaks?: Uint8Array[]): MuSig2KeyGenContext;

    /**
     * Sort public keys into BIP327 canonical order.
     */
    sortKeys(publicKeys: Array<Uint8Array | string>): Uint8Array[];

    /**
     * Generate a MuSig2 nonce (round 1).
     * Returns a 66-byte public nonce; secret nonce is cached internally.
     */
    generateNonce(params: MuSig2GenerateNonceParams): Uint8Array;

    /**
     * Aggregate N 66-byte public nonces into a single 66-byte aggNonce.
     */
    aggregateNonces(publicNonces: Uint8Array[]): Uint8Array;

    /**
     * Start a MuSig2 signing session.
     * Returns a session key consumed by partialSign / verifyPartial / aggregateSignatures.
     */
    startSession(aggNonce: Uint8Array, msg: Uint8Array, publicKeys: Array<Uint8Array | string>, tweaks?: Uint8Array[]): object;

    /**
     * Produce a 32-byte partial signature using the secret nonce cached by generateNonce.
     * The cache is keyed by the identity of the returned publicNonce array, not its bytes,
     * and the first call that finds the entry deletes it.
     */
    partialSign(params: MuSig2PartialSignParams): Uint8Array;

    /**
     * Verify a partial signature. Returns true if valid.
     */
    verifyPartial(params: MuSig2VerifyPartialParams): boolean;

    /**
     * Aggregate N 32-byte partial signatures into a single 64-byte Schnorr signature.
     */
    aggregateSignatures(sigs: Uint8Array[], sessionKey: object): Uint8Array;
}


/*
 *  chunkHelper: chunked DEPLOY utilities
 *
 *  planDeploy() decides single-shot vs chunked and produces deterministic
 *  base64 slices + SHA-256 hash for the DEPLOY v4 carrier / v2/v3 assembler flow.
 */

export interface DeployPlanSingle {
    codeHash: string;
    single: true;
    parts: null;
    totalChunks: 0;
}

export interface DeployPlanChunked {
    codeHash: string;
    single: false;
    /** Ordered base64 slices, submit each as a DEPLOY v4 carrier action */
    parts: string[];
    totalChunks: number;
}

export type DeployPlan = DeployPlanSingle | DeployPlanChunked;

export interface DeployPlanOpts {
    gasLimit?: number | string;
    constructorParams?: string | string[];
    /** Stakeable (DEPLOY v1) cooldown in blocks; omit it and the estimate sizes a v0 action. */
    cooldownBlocks?: number | string;
    /** Stakeable (DEPLOY v1) slash destination; omit it and the estimate sizes a v0 action. */
    slashDestination?: string;
}

export declare const chunkHelper: {
    /** SHA-256 hex of the UTF-8 source (matches the indexer's codeHash) */
    codeHashOf(code: string): string;
    /** True when base64(code) fits a single inline DEPLOY action (< 8192-byte cap) */
    fitsSingleDeploy(code: string, opts?: DeployPlanOpts): boolean;
    /** Split base64(code) into ordered slices each ≤ 7800 bytes */
    splitCode(code: string): string[];
    /**
     * Plan a deploy: single-shot or chunked.
     * @throws Error if the UTF-8 source exceeds MAX_CODE_SIZE (65536 bytes), or if
     * it needs more than MAX_DEPLOY_CHUNKS (16) slices.
     */
    planDeploy(code: string, opts?: DeployPlanOpts): DeployPlan;
    /** Maximum total action-data length (8192 bytes) */
    readonly MAX_ACTION_DATA_LENGTH: number;
    /** Maximum bytes per DEPLOYCHUNK part (7800 bytes) */
    readonly MAX_DEPLOYCHUNK_PART_BYTES: number;
    /** Maximum number of chunk carrier actions (16) */
    readonly MAX_DEPLOY_CHUNKS: number;
};


/*
 *  Contract client (bound to a specific deployed contract)
 */

export declare class ContractClient {
    /** ACTION_INDEX of the bound contract */
    readonly contractActionIndex: number;

    constructor(sdk: XChainSDK, contractActionIndex: number | string);

    /** Execute a method on the contract (creates EXECUTE action) */
    call(method: string, params?: string[], encoder?: EncoderOptions): Promise<ActionResult>;
    /** Deposit tokens into the contract (creates DEPOSIT action) */
    deposit(tick: string, quantity: number | string, encoder?: EncoderOptions): Promise<ActionResult>;
    /** Withdraw tokens from the contract (creates WITHDRAW action) */
    withdraw(tick: string, quantity: number | string, encoder?: EncoderOptions): Promise<ActionResult>;

    /** Get contract metadata from explorer */
    getInfo(): Promise<ContractInfo>;
    /** Get contract state (all keys or a specific key) */
    getState(key?: string): Promise<ListEnvelope<ContractStateEntry>>;
    /** Get contract execution history */
    getExecutions(opts?: QueryOptions): Promise<ListEnvelope<ExecutionInfo>>;
    /** Get contract token balances */
    getBalance(tick?: string): Promise<ListEnvelope<ContractBalanceEntry>>;
    /** Get the contract's declared permissions manifest (programmable policy layer) */
    getManifest(): Promise<ContractManifest>;

    /**
     * Wait until this contract's OWN state satisfies a condition, e.g.
     * `{ key: 'status', equals: 'FUNDED' }`. The gate to hold before settling:
     * a confirmed transaction is earlier than the indexer executing the action.
     */
    waitForState(opts: WaitForContractStateOpts): Promise<ContractStateWaitResult>;
    /** Wait until this contract holds a token balance (the DEPOSIT gate). */
    waitForBalance(tick: string, opts?: WaitForContractBalanceOpts): Promise<ContractBalanceWaitResult>;
}


/*
 *  XChainSDK class
 */

export interface DecoderApi {
    [key: string]: any;
    rawDataMatches(pushes: unknown[], rawData: string | Buffer | null | undefined, rawDataCompressed?: boolean): boolean;
}

export const decoder: DecoderApi;

export declare class XChainSDK {

    /** Package version string */
    readonly version: string | undefined;
    /** Package name string */
    readonly name: string | undefined;
    /** Raw options passed to the constructor */
    readonly options: SDKOptions;
    /** Low-level encoder service client, when an encoder endpoint is configured. */
    encoder: EncoderClient | null;
    /** Low-level explorer fee reads, when an explorer endpoint is configured. */
    explorer: ExplorerClient | null;
    /** Browser-safe action and PSBT decoding helpers. */
    readonly decoder: DecoderApi;
    readonly auth: AuthUtils;
    readonly connect: ConnectApi;

    constructor(options?: SDKOptions);

    /**
     * Fetch configuration from the hub and (re-)initialize service clients.
     * Must be called after construction when using hub-based service discovery.
     * Safe to call multiple times.
     */
    init(): Promise<void>;

    /**
     * Start the SDK in server mode: calls `init()` if hub is configured, then
     * enters a polling loop. Returns only after `stop()` is called.
     */
    start(): Promise<void>;

    /** Stop the polling loop and hub config updates. */
    stop(): void;


    /*
     *  Action methods
     */

    /**
     * Create an XChain action string and, when `data.encoder.pubkey` is set,
     * encode it into an unsigned PSBT via the encoder service. Throws
     * `SDKActionError` when the encoder reply cannot be reconciled to the request.
     */
    createAction(data: CreateActionData): Promise<ActionResult>;
    /** Check validity and disclose protocol fees before signing. */
    preflight(actionData: string | CreateActionData | object, opts?: PreflightOptions): Promise<PreflightReport | null>;

    /**
     * Submit an action through the full lifecycle: create → encode → sign → broadcast → wait.
     * Handles P2SH two-phase encoding automatically.
     */
    submitAction(actionData: { action: string; params: ActionParams }, encoderOpts: Partial<EncoderOptions>, opts: SubmitActionOpts): Promise<SubmitActionResult>;

    /** Validate action params without building the string. */
    validateAction(action: string, params: ActionParams): ValidationResult;

    /** Return the list of all supported ACTION names. */
    getActions(): string[];

    /** Return all version format descriptors for the given action. */
    getActionFormats(action: string): object;

    /** Return the ordered field names for an action, optionally for a specific version. */
    getActionFields(action: string, version?: number | string): string[];


    /*
     *  Convenience action methods
     */

    send(params: SendParams | MultiLegSendParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    issue(params: IssueParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    mint(params: MintParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    destroy(params: DestroyParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    order(params: OrderParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    /** Alias for `send()` */
    transfer(params: SendParams | MultiLegSendParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    broadcast(params: BroadcastParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    dispenser(params: DispenserParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    dividend(params: DividendParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    sweep(params: SweepParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    swap(params: SwapParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    callback(params: CallbackParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    sleep(params: SleepParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    airdrop(params: AirdropParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    message(params: MessageParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    list(params: ListParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    /** Whether coin-qualified ticker LIST items are active at the next block. */
    isListTickCoinActive(): Promise<boolean>;
    link(params: LinkParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    file(params: FileParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    address(params: AddressParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;

    // Staking action convenience methods (BTC-only)
    stake(params: StakeParams | ActionParams, encoder?: EncoderOptions, signingKey?: Ed25519SigningKey): Promise<ActionResult>;
    unstake(params: UnstakeParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    delegate(params: DelegateParams | ActionParams, encoder?: EncoderOptions, signingKey?: Ed25519SigningKey): Promise<ActionResult>;
    revokeDelegation(params: RevokeDelegationParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    claimRewards(params?: ClaimRewardsParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;

    // VM action convenience methods
    deploy(params: DeployParams | ActionParams, encoder?: EncoderOptions, opts?: DeployLintOptions): Promise<ActionResult>;
    execute(params: ExecuteParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    deposit(params: DepositParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;
    withdraw(params: WithdrawParams | ActionParams, encoder?: EncoderOptions): Promise<ActionResult>;

    // Contract authoring (synchronous, browser-safe, no network)
    /**
     * Pre-flight lint of raw contract source. Advisory, runs every lint rule of the
     * deploy gate, and the VM rules opts asks for; the isolated-vm V8 syntax compile
     * runs only at deploy/CLI, so `authoritative` is always false.
     */
    validateContract(code: string, opts?: ContractValidationOptions): ContractValidationResult;
    /** Whether VM_ALLOCATION_METER is active at a known target height on this SDK's chain. */
    allocationSyntaxEnforced(height: number): boolean;
    /** Return the source of a contract template or pattern by name (throws if unknown). */
    scaffold(name: string): string;
    /** List the scaffoldable template and pattern names. */
    listTemplates(): ContractTemplateList;

    /** Create a bound wallet session for repeated actions from one address */
    session(wif: string, opts?: WalletSessionOpts): WalletSession;

    /**
     * Create a policy-enforced agent session, a WalletSession with a
     * declarative spending policy (fail-closed). Ideal for handing a key
     * to an automated agent with a bounded blast radius.
     */
    agentSession(wif: string, policy: AgentSessionPolicy, opts?: WalletSessionOpts): AgentSession;

    /** Create a new `BatchBuilder` for fluent BATCH construction. */
    batch(): BatchBuilder;

    /** Contract authoring utilities (base64 encoding, validation, gas estimation) */
    readonly contracts: ContractUtils;

    /** Create a bound contract client for repeated interactions with a deployed contract */
    contract(contractActionIndex: number | string): ContractClient;


    /*
     *  Encoder methods
     */

    /**
     * Direct access to the encoder's `create_tx` RPC method.
     * Useful for advanced or custom-data encoding outside the standard action pipeline.
     */
    encodeTx(params: EncoderOptions & { data: string }): Promise<EncoderResult>;

    /**
     * Execute phase 2 of the P2SH/P2WSH two-transaction pattern: spend a
     * previously funded P2SH/P2WSH output to reveal the embedded data.
     */
    spendP2sh(params: SpendP2shParams): Promise<EncoderResult>;

    /** Estimate fees for an action without signing or broadcasting */
    estimateFees(actionData: { action: string; params: ActionParams }, encoderOpts?: Partial<EncoderOptions>): Promise<EstimateFeeResult>;

    /**
     * Native-coin fee pre-flight for an action or an already-formatted action string.
     * Size the fee output to `requiredFeeSats`; refuse to broadcast on `supported: false`
     * or `valid: false`. A busy answer is retried once after `busyRetryDelayMs` (default 1000).
     */
    /** The native-coin fee outputs to append to a transaction for this action; empty when no native fee applies. Uses `opts.source` to price the action. */
    nativeFeeOutputs(actionData: { action: string; params: ActionParams } | string, opts?: { source?: string; feeOutputSats?: number; busyRetryDelayMs?: number; payFeeInNativeCoin?: boolean; maxNativeFeeSats?: number | bigint | string }): Promise<CustomOutput[]>;
    quoteNativeFee(actionData: { action: string; params: ActionParams } | string, opts?: { source?: string; feeOutputSats?: number; busyRetryDelayMs?: number; feeMode?: 'native' | 'xchain' }): Promise<NativeFeeQuote>;

    /** Ping the encoder service. Returns the RPC result. */
    pingEncoder(): Promise<any>;

    /**
     * Check encoder hard-dependency health (UTXO tracker reachability and sync state).
     * Returns `{ tracker_reachable: boolean, tracker_synced: boolean, tracker_lag: number | null }`.
     * A green pingEncoder does not imply create_tx will succeed; this call does.
     */
    healthEncoder(): Promise<{ tracker_reachable: boolean; tracker_synced: boolean; tracker_lag: number | null }>;

    /**
     * Suggested network fee tiers in base-unit per vByte (sat/litoshi/koinu) at
     * low (6-block), medium (3-block), and high (1-block) confirmation targets from
     * the coin node's estimatesmartfee. Multiply a tier by 1000 for use as feePerKb.
     */
    getFeeTiers(): Promise<{ low: number; medium: number; high: number }>;


    /*
     *  Hub methods
     */

    /** Ping the hub. Returns `true` if the hub is reachable, `false` otherwise. */
    pingHub(): Promise<boolean>;

    /**
     * Return the raw config object last fetched from the hub, or `null` if the
     * hub has not been contacted yet or is not configured.
     */
    getHubConfig(): object | null;

    /** Per-capability MIN_STAKE thresholds read live from the hub, or null when no hub is configured or none answered. */
    getCapabilityThresholds(): Promise<CapabilityThreshold[] | null>;


    /*
     *  Explorer: Balance & Address methods
     */

    /** Get all token balances for an address. */
    getBalances(address: string, opts?: QueryOptions): Promise<any>;

    /** One request for up to 20 addresses; answered keyed by address, each entry carrying the same bodies as the per-address balances and address reads. */
    getBalancesBatch(addresses: string[], opts?: QueryOptions): Promise<Record<string, any>>;

    /** Get address summary information. */
    getAddress(address: string): Promise<any>;

    /** Get the public key registered for an address (used by messaging). */
    getPublicKey(address: string): Promise<any>;

    /** Get holders of a token. */
    getHolders(tick: string, opts?: QueryOptions): Promise<any>;

    /** Get credit records filtered by query and type. */
    getCredits(query: string, type: string, opts?: QueryOptions): Promise<any>;

    /** Get debit records filtered by query and type. */
    getDebits(query: string, type: string, opts?: QueryOptions): Promise<any>;

    /** Get escrow records filtered by query and type. */
    getEscrows(query: string, type: string, opts?: QueryOptions): Promise<any>;


    /*
     *  Explorer: Token methods
     */

    /**
     * Get a single token by ticker. Answers the NESTED envelope
     * `{ info: { tick, tick_id, ... } }`, and THROWS SDKExplorerError
     * `EXPLORER_HTTP_404` when the tick does not exist.
     */
    getToken(tick: string, opts?: QueryOptions): Promise<TokenRecord>;

    /**
     * The token's info record (already unwrapped from the `info` envelope), or
     * `null` when the tick does not exist. Only the 404 becomes `null`: a
     * timeout, network failure, 429 or 5xx still throws, because an explorer
     * that could not answer is not a token that is absent.
     */
    findToken(tick: string, opts?: QueryOptions): Promise<TokenInfo | null>;

    /** Existence check that does not throw on a missing tick. */
    tokenExists(tick: string, opts?: QueryOptions): Promise<boolean>;

    /** Get a project tick's current official-token roster (spec: protocol/Project_Registry.md). */
    getProject(tick: string): Promise<any>;

    /** Get tokens filtered by query and type. */
    getTokens(query: string, type: string, opts?: QueryOptions): Promise<any>;

    /** Get issue records filtered by query and type. */
    getIssues(query: string, type: string, opts?: QueryOptions): Promise<any>;


    /*
     *  Explorer: Transaction & History methods
     */

    /** Get a transaction by txid or other query identifier and type. */
    getTransaction(query: string, type: string): Promise<any>;

    /** Get a single indexed action by its ACTION_INDEX. */
    getAction(actionIndex: number | string): Promise<any>;

    /** Get a block record by block index or height. */
    getBlock(blockIndex: number | string): Promise<any>;

    /** Get history records filtered by query and type. */
    getHistory(query: string, type: string, opts?: QueryOptions): Promise<any>;


    /*
     *  Explorer: ACTION-specific query methods
     */

    getAddresses(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getAirdrops(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getBatches(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getBroadcasts(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getCallbacks(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDestroys(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDispensers(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDispenses(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDispenserCancels(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDispenserCloses(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDispenserExpires(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDispenserEdits(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getDividends(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getFees(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getFiles(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Get every FILE gated on a token ticker in the explorer's `{ data, total, runtime }` paging envelope. */
    getGatedFiles(tick: string, opts?: QueryOptions): Promise<any>;
    getLinks(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getLists(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getMessages(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getMints(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getOrders(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getOrderCancels(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getOrderEdits(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getOrderExpires(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getOrderMatches(query?: string, type?: string, opts?: QueryOptions): Promise<any>;
    getSends(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getSleeps(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getSwaps(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getSwapCancels(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getSwapEdits(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getSwapExpires(query: string, type: string, opts?: QueryOptions): Promise<any>;
    getSweeps(query: string, type: string, opts?: QueryOptions): Promise<any>;


    /*
     *  Explorer: Contract / VM methods
     */

    /** Get contract metadata by its deploy ACTION_INDEX */
    getContract(contractActionIndex: number | string): Promise<ContractInfo>;

    /**
     * Run a read-only contract preview against current indexed state. Would-be writes and
     * emissions are returned under `simulation`; nothing is committed on-chain.
     */
    simulateContractCall(contractActionIndex: number | string, call: {
        method: string;
        params?: string[];
        caller?: string | null;
    }, opts?: QueryOptions): Promise<{
        success: boolean;
        error?: string | null;
        gasUsed?: number;
        returnValue?: string | null;
        simulation?: {
            note?: string;
            stateChanges?: any[];
            stateDeletes?: any[];
            emittedActions?: Array<{ action?: string; params?: Record<string, any> }>;
        };
    }>;

    /** Read a contract's declared permissions manifest, normalized to camelCase (programmable policy layer) */
    getContractManifest(contractActionIndex: number | string): Promise<ContractManifest>;

    /** Get a list of contracts, optionally filtered by owner address */
    getContracts(query?: string, type?: string, opts?: QueryOptions): Promise<ListEnvelope<ContractInfo>>;

    /**
     * Get contract state entries (all keys or a specific key). A keyed read walks the explorer's
     * pages until the key is found and throws CONTRACT_READ_TRUNCATED when the contract holds more
     * keys than it will walk without finding it.
     */
    getContractState(contractActionIndex: number | string, key?: string): Promise<ListEnvelope<ContractStateEntry>>;

    /** Get contract token balances (all ticks or one tick, walked the same way as getContractState) */
    getContractBalance(contractActionIndex: number | string, tick?: string): Promise<ListEnvelope<ContractBalanceEntry>>;

    /** Get one execution by its ACTION_INDEX, inside the list envelope: read `data[0]` */
    getExecution(executionActionIndex: number | string): Promise<ListEnvelope<ExecutionInfo>>;

    /** Get execution history, filtered by `type` (block | address | contract; defaults to contract) */
    getExecutions(query?: number | string, type?: string, opts?: QueryOptions): Promise<ListEnvelope<ExecutionInfo>>;

    /** Get deposits for a contract */
    getDeposits(query: string, type: string, opts?: QueryOptions): Promise<any>;

    /** Get withdrawals for a contract */
    getWithdrawals(query: string, type: string, opts?: QueryOptions): Promise<any>;


    /*
     *  Explorer: staking / validator / capability query methods
     */

    /** Capability stakes (STAKE v1/v2), type in {block, address, source}. */
    getStakes(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Capability delegations (DELEGATE v0), type in {block, address, source}. */
    getDelegations(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Active validator set. */
    getValidators(opts?: QueryOptions): Promise<any>;
    /** Validator reward rows, type in {address, source}. */
    getValidatorRewards(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Contract-targeted stakes (STAKE v3), type in {block, address, contract}. */
    getContractStakes(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Contract-targeted unstakes (UNSTAKE v1), type in {block, address, contract}. */
    getContractUnstakes(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Contract-targeted delegations (DELEGATE v1), type in {block, address, contract}. */
    getContractDelegations(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Slash events emitted by contracts, type in {block, address, contract}. */
    getSlashEvents(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Full-node possession-proof verdicts (NODEPROOF v0), type in {block, epoch, pubkey, address}. */
    getFullNodeVerifications(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Controller-bound token policy rows (programmable policy layer). */
    getControllers(opts?: QueryOptions): Promise<any>;


    /*
     *  Explorer: attestation / cross-chain / coinpay / fee query methods
     */

    /** External Attestation Framework rows, type in {block, address, contract}. */
    getAttestations(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** XCALL source-chain request rows, type in {block, contract, status}. */
    getXcalls(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Full lifecycle of one cross-chain call by call_id. */
    getXcall(callId: string): Promise<any>;
    /** Cross-chain settlement match rows, type in {match, block, status}. */
    getCrossChainMatches(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** Cross-chain settlement rows (settle leg of a match), type in {match, block}. */
    getCrossChainSettlements(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** ANCHOR checkpoint-anchor rows, type in {block, chain, network, status}. */
    getAnchors(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** DEPLOY v4 carrier chunks. */
    getDeployChunks(opts?: QueryOptions): Promise<any>;
    /** Swap order-match rows, type in {match, block} (defaults to block). */
    getSwapMatches(query: string, type?: string, opts?: QueryOptions): Promise<any>;
    /** COINPay native-coin payment rows, type in {block, address, source}. */
    getCoinpays(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** COINPay expiry rows, type in {block, address, source}. */
    getCoinpayExpires(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** COINPay outstanding-obligation rows, type in {block, address, source}. */
    getCoinpayObligations(query: string, type: string, opts?: QueryOptions): Promise<any>;
    /** One request for up to 20 addresses; answered keyed by address, each entry carrying the same body as the address-typed obligations read. */
    getCoinpayObligationsBatch(addresses: string[], opts?: QueryOptions): Promise<Record<string, any>>;
    /** Native-coin fee pre-flight for one action (proxies the indexer feequote); throws EXPLORER_BAD_FEEQUOTE on an answer that is not a quote. */
    getFeeQuote(opts: { action: string; params?: ActionParams; source?: string; feeOutputSats?: number }): Promise<FeeQuote>;
    /** Native-coin fee schedule plus current oracle prices (proxies the indexer's `feeschedule`). */
    getFeeSchedule(): Promise<FeeSchedule>;


    /*
     *  Explorer: gated-FILE access
     */

    /** Raw bytes of a gated FILE action (token-gated content). */
    getGatedFileRaw(actionIndex: number | string, coin?: string | null, options?: { maxBytes?: number }): Promise<any>;
    /** Multi-part FILE assembly state, or null when the action is not a multi-part manifest. */
    getFileAssembly(actionIndex: number | string, coin?: string): Promise<{
        file_hash: string;
        total_parts: number;
        parts_received: number;
        total_bytes: number;
        status: 'pending' | 'complete' | 'mismatch';
    } | null>;
    /** Build the raw-content URL for a gated FILE action (no request issued). */
    fileRawUrl(actionIndex: number | string, coin?: string): string;


    /*
     *  Explorer: light-client (SPV) checkpoint + proof methods
     */

    /** Latest quorum-signed state checkpoints for this coin's chain (opts.limit caps the list). */
    getCheckpoints(opts?: QueryOptions): Promise<any>;
    /** Forward-following checkpoint range [from, to] of block heights (SPV spec). */
    getCheckpointRange(from: number | string, to: number | string, opts?: QueryOptions): Promise<any>;
    /** Re-fetch the checkpoint at a height with its validator set for LOCAL re-verification. */
    getCheckpointVerify(blockIndex: number | string): Promise<any>;
    /** Merkle inclusion proof for an address/tick balance (opts.height pins the snapshot). */
    getBalanceProof(address: string, tick: string, opts?: QueryOptions): Promise<any>;
    /** Merkle inclusion proof for an action by index. */
    getActionProof(actionIndex: number | string): Promise<any>;
    /** Validator-set (stakes_root) proof, BTC-only (opts.height pins the snapshot). */
    getValidatorSetProof(opts?: QueryOptions): Promise<any>;
    /** Contract-state inclusion proof for (contractIndex, key). */
    getContractStateProof(contractIndex: number | string, key: string): Promise<any>;
    /**
     * Fetch a checkpoint via the pooled client and re-verify its signatures locally (Ed25519).
     * Without opts.validators the set is the explorer's own (validatorSource 'explorer'); pass an
     * out-of-band set to judge against it instead (validatorSource 'supplied').
     */
    verifyCheckpoint(blockIndex: number | string, opts?: { validators?: Array<string | { pubkey: string; weight?: string; source?: string }> }): Promise<any>;


    /*
     *  Explorer: Market methods
     */

    /**
     * Get all markets, or markets for a specific token ticker.
     * When tick is supplied, every returned pair puts the searched tick in tick2 and its values in
     * tick2_* fields; the counter tick is in tick1. Read the searched tick's price from tick2_price.
     */
    getMarkets(tick?: string): Promise<any>;

    /** Get the market between two token tickers. */
    getMarket(tick1: string, tick2: string): Promise<any>;

    /** Get trade history for a market, optionally filtered to a single address. */
    getMarketHistory(tick1: string, tick2: string, address?: string, opts?: QueryOptions): Promise<any>;

    /** Get open orders for a market, optionally filtered to a single address. */
    getMarketOrders(tick1: string, tick2: string, address?: string, opts?: QueryOptions): Promise<any>;

    /** Get the current order book for a market. */
    getOrderbook(tick1: string, tick2: string): Promise<any>;


    /*
     *  Explorer: Price methods
     */

    /** Get price records (PRICE v0 COIN/FIAT snapshots + v1 TOKEN/FIAT oracle). */
    getPrices(query?: string, type?: string, opts?: QueryOptions): Promise<any>;

    /** Get oracle price-snapshot rounds. */
    getPriceSnapshots(query?: string, type?: string, opts?: QueryOptions): Promise<any>;


    /*
     *  Explorer: Utility methods
     */

    /**
     * Get explorer service status and indexer sync position. The full field
     * set, with each map's nullability, is `ExplorerStatus`.
     *
     * `decoder_tip` and `decoder_lag_blocks` measure the indexer→decoder
     * slice only: `decoder_tip` is the decoder's highest *processed* block and
     * `decoder_lag_blocks` is `decoder_tip - last_block` (>= 0), so a stalled
     * indexer is detectable from this single call. The chain→decoder side is
     * `chain_tip`, `chain_lag_blocks` and `decoder_health`, which the explorer
     * relays from the decoder's own `health()` call.
     *
     * `stale`, `tip_age_seconds` and `replica_halted` are what `assertFresh()`
     * reads. A null `replica_halted` entry means the halt state could not be
     * determined; never read it as false.
     */
    getStatus(): Promise<ExplorerStatus>;

    /** Get unconfirmed mempool actions filtered by query and type (address | token). */
    getMempool(query: string, type: string, opts?: QueryOptions): Promise<any>;

    /**
     * The unconfirmed transactions involving one address, as a plain array
     * (empty when nothing matches; never null, and no throw on an empty
     * mempool). Field names are the explorer's, verbatim.
     *
     * `first_seen` is UNIX SECONDS, not milliseconds, and is null against a
     * decoder DB predating the first_seen migration.
     *
     * `destinations` is additive and carries the matched party, source
     * excluded, so it holds the queried address for an incoming transaction and
     * is empty for one the address itself sent. The same field on a WebSocket
     * MEMPOOL_ACTION/MEMPOOL_REMOVED frame means the same thing, but is present
     * on ADDRESS-channel frames only: the global `mempool` channel omits it.
     *
     * Rows are PRE-VALIDATION; the indexer can still reject the action at
     * confirmation. There is no `amounts` field, because only SEND v0-v3 has a
     * documented output layout.
     *
     * `opts.limit` defaults to 100. The explorer prefilters a bounded 500-row
     * window of the mempool (ordered by tx_hash, not by time), so on a busy
     * chain a pending transaction can fall outside it: an empty result is not
     * proof the transaction was dropped.
     */
    getUnconfirmed(address: string, opts?: QueryOptions): Promise<Array<{
        tx_hash: string | null;
        source: string | null;
        action: string | null;
        data: string | null;
        first_seen: number | null;
        destinations: string[];
    }>>;

    /**
     * Get network statistics for this SDK's coin: indexer tip and mempool depth,
     * per-action-table record counts, fee tiers, coin and XCHAIN identity and
     * prices, and recommended finality depths. There is no peer data here.
     */
    getNetwork(opts?: QueryOptions): Promise<NetworkSummary>;

    /** Search the explorer for a query string of a given type. */
    search(query: string, type: string): Promise<any>;


    /*
     *  WebSocket: Wait-for-Action methods
     */

    /** Wait for a transaction to be indexed by the explorer */
    waitForAction(txid: string, opts?: WaitForActionOpts): Promise<any>;

    /** Wait for a specific action_index to appear in the explorer */
    waitForActionIndex(actionIndex: number | string, opts?: WaitForActionOpts): Promise<any>;

    /**
     * Wait until a CONTRACT'S OWN state satisfies a condition, e.g.
     * `sdk.waitForContractState(73, { key: 'status', equals: 'FUNDED' })`.
     * A confirmed transaction is earlier than the indexer executing the action,
     * and settling in that gap spends inputs the pending action already used.
     */
    waitForContractState(contractActionIndex: number | string, opts: WaitForContractStateOpts): Promise<ContractStateWaitResult>;

    /** Wait until a contract HOLDS a token balance: the same gate for a DEPOSIT. */
    waitForContractBalance(contractActionIndex: number | string, tick: string, opts?: WaitForContractBalanceOpts): Promise<ContractBalanceWaitResult>;


    /*
     *  WebSocket: Real-Time Subscription methods
     *
     *  Each on*() registers a handler and subscribes the relevant explorer
     *  channel, returning an unsubscribe function. The callback receives the
     *  raw WS message envelope `{ type, data, chain, network, timestamp,
     *  catch_up?, stale? }`; `stale: true` marks a frame served while the
     *  coin's indexed tip is behind (see WsFrameEnvelope). Requires the WS
     *  client to be configured (network +
     *  websocketUrl/explorerUrl, or hub discovery) and connected.
     */

    /**
     * The low-level WebSocket client, or null until a network + websocketUrl/
     * explorerUrl (or hub discovery) configures one. Use the on*() helpers
     * below for the common cases; reach for `sdk.ws` directly for the raw
     * subscribe/on/off surface, e.g. `sdk.ws.subscribeBetFeed(index)`.
     */
    readonly ws: WebSocketClient | null;

    /** Connect the WebSocket client (auto-called by init() when configured). */
    connectWs(): Promise<any>;

    /** Disconnect the WebSocket client. */
    disconnectWs(): void;

    /** Subscribe to new blocks. Returns an unsubscribe function. */
    onBlock(callback: (msg: WsNewBlockFrame) => void): () => void;

    /** Subscribe to new actions with optional type/status/tick filters. */
    onAction(callback: (msg: WsNewActionFrame) => void, opts?: { types?: string[]; ticks?: string[] }): () => void;

    /** Subscribe to all events touching an address: NEW_ACTION, ADDRESS_UPDATE, MEMPOOL_ACTION, MEMPOOL_REMOVED, TX_CONFIRMED, TX_INDEXED, ORDER_MATCH, ORDER_EXPIRED, COINPAY_REQUIRED/FULFILLED/EXPIRED, SWAP_MATCH, SWAP_EXPIRED, CROSS_SETTLE, DISPENSE, DISPENSER_CLOSED, DISPENSER_EXPIRED, DISPENSER_EDIT, DISPENSER_CANCEL, BET, BET_EXPIRED, BET_CLOSED, BET_EDIT, XCALL_COMPLETED, XCALL_EXPIRED, ATTESTATION_REQUEST, ATTESTATION_RESPONSE. */
    onAddress(address: string, callback: (msg: any) => void, opts?: { types?: string[]; snapshot?: boolean }): () => void;

    /**
     * Subscribe to transaction-state changes involving an address:
     * MEMPOOL_ACTION, MEMPOOL_REMOVED, TX_CONFIRMED and TX_INDEXED. Returns an
     * unsubscribe function.
     *
     * Frame data is `{ tx_hash, source, action, data, first_seen,
     * destinations }` for MEMPOOL_ACTION and `{ tx_hash, source, destinations }`
     * for MEMPOOL_REMOVED. TX_CONFIRMED adds block_index, block_time and indexer;
     * TX_INDEXED carries block_index. `first_seen` is unix SECONDS and may be null.
     * Treat `destinations` as address-channel routing metadata. Global-channel
     * consumers must not rely on either its presence or its contents.
     *
     * This shares onAddress's address-channel subscription (same channel, same
     * `{ address }` params, refcounted in the WebSocket client), so watching an
     * address for both confirmed and unconfirmed events costs ONE of the
     * explorer's per-connection subscriptions, not two.
     */
    onMempoolAction(address: string, callback: (msg: any) => void): () => void;

    /** Subscribe to updates for a token. */
    onToken(tick: string, callback: (msg: any) => void): () => void;

    /** Subscribe to updates for a market pair. */
    onMarket(tick1: string, tick2: string, callback: (msg: any) => void): () => void;

    /** Subscribe to updates for a dispenser (by its action index). */
    onDispenser(actionIndex: number | string, callback: (msg: any) => void): () => void;

    /** Subscribe to one betting market by its feed action index: BET (branch on data.action_format), BET_EDIT, BET_EXPIRED, BET_CLOSED and the initial SNAPSHOT. */
    onBetFeed(feedActionIndex: number | string, callback: (msg: any) => void): () => void;

    /** Subscribe to one cross-chain call by its 64-hex call_id: XCALL_COMPLETED, XCALL_EXPIRED and the initial SNAPSHOT. The id is lower-cased before it is sent, because the explorer normalizes case at subscribe time. */
    onXcall(callId: string, callback: (msg: any) => void): () => void;

    /** Subscribe to the global attestation stream: ATTESTATION_REQUEST and ATTESTATION_RESPONSE. */
    onAttestation(callback: (msg: any) => void): () => void;

    /** Subscribe to COINPAY_REQUIRED events on an address. */
    onCoinpayRequired(address: string, callback: (msg: any) => void): () => void;

    /** Subscribe to ORDER_MATCH events on an address. */
    onOrderMatch(address: string, callback: (msg: any) => void): () => void;

    /** Subscribe to network-statistics updates. */
    onNetworkStats(callback: (msg: WsNetworkStatsFrame) => void): () => void;


    /*
     *  Workflow recipes
     */

    /** Issue a token and distribute to recipients in one flow */
    issueAndDistribute(wif: string, issueParams: IssueParams | ActionParams, distributions: Array<{ destination: string; amount: string | number; memo?: string }>, opts?: Partial<SubmitActionOpts>): Promise<{ issue: SubmitActionResult; sends: SubmitActionResult[] }>;

    /** Issue a token and mint initial supply */
    issueAndMint(wif: string, issueParams: IssueParams | ActionParams, mintParams: Partial<MintParams> | ActionParams, opts?: Partial<SubmitActionOpts>): Promise<{ issue: SubmitActionResult; mint: SubmitActionResult }>;

    /** Create a dispenser */
    createDispenser(wif: string, dispenserParams: DispenserParams | ActionParams, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Create a limit order on the DEX */
    createOrder(wif: string, orderParams: OrderParams | ActionParams, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Cancel an existing order */
    cancelOrder(wif: string, orderActionIndex: number, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Stake and optionally delegate a signing key */
    stakeAndDelegate(wif: string, stakeParams: StakeParams | ActionParams, delegateParams?: DelegateParams | ActionParams, opts?: Partial<SubmitActionOpts>, signingKeys?: Ed25519SigningKey | KeyClaimSigningKeys): Promise<{ stake: SubmitActionResult; delegate: SubmitActionResult | null }>;

    /** Deploy a contract and optionally deposit initial tokens */
    deployAndFund(wif: string, deployParams: DeployParams | ActionParams, deposits?: Array<{ tick: string; quantity: string | number }>, opts?: Partial<SubmitActionOpts> & DeployPreflightOptions): Promise<{ deploy: SubmitActionResult; deposits: SubmitActionResult[] }>;

    /** Distribute a dividend to all holders of a token */
    distributeDividend(wif: string, dividendParams: DividendParams | ActionParams, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Pure NFT param builders + classifier (no network). Spec: protocol/nft-standard.md */
    readonly nft: NftHelpers;

    /** Issue a unique 1-of-1 NFT, fully minted to the issuer */
    issueNft(wif: string, params: NftUniqueParams, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Issue an edition of N identical indivisible prints (pass `mint` for a fair-mint window) */
    issueNftEdition(wif: string, params: NftEditionParams, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Issue a distinct collection item, a child TICK `parent.name` as a 1-of-1 */
    issueCollectionItem(wif: string, params: NftCollectionItemParams, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Attach content to a token: upload a FILE then LINK it (owner-validated by the indexer) */
    attachContent(wif: string, params: NftAttachContentOpts, opts?: Partial<SubmitActionOpts>): Promise<{ file: SubmitActionResult; link: SubmitActionResult }>;

    /** Pure project-registry param builders (no network). Spec: protocol/Project_Registry.md */
    readonly project: ProjectHelpers;

    /** Publish (or replace) a project's official-token roster: LIST then owner-validated LINK */
    setRoster(wif: string, params: ProjectSetRosterOpts, opts?: Partial<SubmitActionOpts>): Promise<{ list: SubmitActionResult; link: SubmitActionResult }>;

    /** Pure controller (programmable-policy) param builders (no network). Spec: protocol/Controller_Bound_Tokens.md */
    readonly controller: ControllerHelpers;

    /**
     * AES-256-GCM encryption / key-handoff utilities for token-gated FILE content (format 0).
     * Spec: protocol/token-gated-content.md
     */
    readonly gatedFile: GatedFileUtils;


    /*
     *  Wallet convenience methods
     */

    /** Sign an unsigned PSBT hex with a WIF private key */
    signPsbt(psbtHex: string, wif: string): SignPsbtResult;

    /** Broadcast a signed transaction hex via the encoder */
    broadcastTx(txHex: string): Promise<BroadcastResult>;

    /** Fetch UTXOs for an address via the encoder */
    getUTXOs(address: string): Promise<UTXOEntry[]>;

    /** Validate a coin address */
    validateAddress(address: string, network?: XChainNetwork): AddressValidationResult;

    /** Import a WIF-encoded private key */
    importWIF(wif: string): KeyPairResult;

    /** Generate a new random keypair */
    generateKeyPair(opts?: { compressed?: boolean }): KeyPairResult;

    /** Derive an address from a public key */
    deriveAddress(publicKey: Buffer | string, opts?: { type?: AddressType }): string;


    /*
     *  Auth convenience methods
     */

    /** Generate a challenge for wallet ownership verification */
    generateChallenge(address: string, opts?: ChallengeOptions): ChallengeResult;

    /** Sign a message with a WIF private key */
    signMessage(message: string, wif: string, opts?: SignMessageOptions): SignMessageResult;

    /** Verify wallet ownership via a signed message */
    verifyOwnership(address: string, message: string, signature: string, network?: XChainNetwork): VerifyResult;

    /** Verify any signed message */
    verifyMessage(address: string, message: string, signature: string, network?: XChainNetwork): VerifyResult;
}


/*
 *  Network types
 */

export type XChainNetwork =
    | 'bitcoin-mainnet' | 'bitcoin-testnet' | 'bitcoin-regtest'
    | 'litecoin-mainnet' | 'litecoin-testnet' | 'litecoin-regtest'
    | 'dogecoin-mainnet' | 'dogecoin-testnet' | 'dogecoin-regtest';

export type AddressType = 'p2pkh' | 'p2wpkh' | 'p2sh-p2wpkh' | 'p2sh' | 'p2wsh' | 'bech32';


/*
 *  Wallet types
 */

export interface KeyPairResult {
    wif: string;
    privateKey: Buffer;
    publicKey: Buffer;
    publicKeyHex: string;
    compressed: boolean;
}

export interface AddressValidationResult {
    valid: boolean;
    type: AddressType | null;
    network: XChainNetwork | null;
    error: string | null;
}

export interface SignPsbtResult {
    txHex: string;
    txid: string;
    psbtHex: string;
}

export interface BroadcastResult {
    txid: string;
}

export interface UTXOEntry {
    txid: string;
    vout: number;
    value: number;
}


/*
 *  Auth types
 */

export interface ChallengeOptions {
    appId?: string;
    /** Override the generated nonce. A custom message binds this value only through {nonce}. */
    nonce?: string;
    /**
     * Custom message. The placeholders {nonce}, {address}, {timestamp} and
     * {expiresAt} are filled; the rest is signed as-is. A caller-supplied nonce
     * is bound only through {nonce}, never by a literal or substring match.
     */
    message?: string;
    /** Throw CHALLENGE_UNBOUND instead of returning a custom challenge whose nonce is not bound. */
    requireNonce?: boolean;
    expiresInMs?: number;
}

export interface ChallengeResult {
    challenge: string;
    nonce: string;
    timestamp: string;
    expiresAt: string;
    /**
     * True when the SDK filled {nonce}, or when an SDK-generated nonce appears
     * as a whole delimited token. Caller-supplied literal matches do not bind.
     */
    bound: boolean;
}

export type MessageSignatureFormat = 'legacy' | 'bip322-simple';

export interface SignMessageOptions {
    segwitRedeemScript?: boolean;
    segwitNative?: boolean;
    network?: XChainNetwork;
    format?: MessageSignatureFormat;
}

export interface SignMessageResult {
    signature: string;
    address: string;
}

export interface VerifyResult {
    valid: boolean;
    address?: string;
    error: string | null;
}

export interface LoginChallengeParts {
    appId: string;
    origin: string;
    address: string;
    nonce: string;
    version: number;
    timestamp: number;
    expiresAt: number;
}

export interface LoginAddressProof {
    address: string;
    chainId: string;
    challenge: string;
    signature: string;
    signatureFormat: MessageSignatureFormat;
    addressType?: string;
    challengeParts?: LoginChallengeParts;
}

export interface LoginResult {
    ok: true;
    address: string;
    chainId: string;
    challenge: string;
    signature: string;
    signatureFormat: MessageSignatureFormat;
    challengeParts: LoginChallengeParts;
    addresses: LoginAddressProof[];
}

export interface LoginExpected {
    appId: string;
    origin: string;
    nonce: string;
    maxAgeMs?: number;
}

export interface LoginVerifyResult {
    valid: boolean;
    address: string | null;
    chainId: string | null;
    addresses: Array<{ address: string; chainId: string }>;
    error: string | null;
}

export type HoldingMinimum = string | number;

export interface HoldsAtLeastOptions {
    chainId: string;
    /** Overrides the SDK, environment, public, and localhost explorer resolution. */
    explorer?: {
        getBalances(address: string, opts?: { page?: number; limit?: number }): Promise<unknown>;
    };
}

export interface HoldingResult {
    holds: boolean;
    amount: import('mathjs').BigNumber;
}

export type CallbackNonceMode = 'same-device' | 'cross-device';

export interface CallbackStore {
    issueNonce(mode: CallbackNonceMode): string | Promise<string>;
    takeNonce(nonce: string): { mode: CallbackNonceMode } | null | Promise<{ mode: CallbackNonceMode } | null>;
    put(id: string, rec: unknown): void | Promise<void>;
    get(id: string): unknown | Promise<unknown>;
}

export interface CallbackBody {
    v: 1;
    id: string;
    method: string;
    ok: boolean;
    result?: object;
    error?: unknown;
    state?: string;
    claim?: string;
}

export interface ReceiveCallbackOptions {
    store?: CallbackStore;
    /** Login callbacks are rejected unless this is the receiver's own app id */
    appId?: string;
    /** Login callbacks are rejected unless this is the receiver's own origin */
    origin?: string;
    maxAgeMs?: number;
}

export interface ReceiveCallbackResult {
    accepted: boolean;
    id: string | null;
    status: 'approved' | 'approved-unclaimed' | 'received' | 'rejected';
    claimed?: boolean;
    verified?: LoginVerifyResult;
    error?: string;
}


/*
 *  Wallet request helpers
 */

export interface ConnectRequestOptions {
    id?: string;
    return?: string;
    callback?: string;
    state?: string;
    exp?: number;
    app?: { name: string };
    browser?: 'chrome' | 'firefox' | 'edge' | 'safari' | 'samsung';
    now?: number;
    developerMode?: boolean;
    randomBytes?: (size: number) => Uint8Array;
}

export interface SignActionRequestParams<TParams = Record<string, unknown>> {
    chainId: string;
    from: string;
    action: string;
    params: TParams;
}

export interface WalletRequestEnvelope<TParams = Record<string, unknown>> {
    v: 1;
    id: string;
    method: 'signAction';
    params: SignActionRequestParams<TParams>;
    return?: string;
    callback?: string;
    state?: string;
    exp: number;
    app?: { name: string };
    browser?: 'chrome' | 'firefox' | 'edge' | 'safari' | 'samsung';
}

export interface SignActionRequest<TParams = Record<string, unknown>> {
    request: WalletRequestEnvelope<TParams>;
    link: string;
}

export interface ConnectApi {
    signAction<TParams = Record<string, unknown>>(
        params: SignActionRequestParams<TParams>,
        options?: ConnectRequestOptions,
    ): SignActionRequest<TParams>;
}

/*
 *  WalletUtils class
 */

export declare class WalletUtils {
    readonly network: XChainNetwork | null;
    constructor(network?: XChainNetwork | null);

    importWIF(wif: string): KeyPairResult;
    generateKeyPair(opts?: { compressed?: boolean }): KeyPairResult;
    deriveAddress(publicKey: Buffer | string, opts?: { type?: AddressType }): string;
    validateAddress(address: string, network?: XChainNetwork): AddressValidationResult;
    signPsbt(psbtHex: string, wif: string): SignPsbtResult;
    broadcastTx(txHex: string, encoder: any): Promise<BroadcastResult>;
    getUTXOs(address: string, encoder: any): Promise<UTXOEntry[]>;
}


/*
 *  AuthUtils class
 */

export declare class AuthUtils {
    readonly network: XChainNetwork | null;
    constructor(network?: XChainNetwork | null);

    generateChallenge(address: string, opts?: ChallengeOptions): ChallengeResult;
    signMessage(message: string, wif: string, opts?: SignMessageOptions): SignMessageResult;
    verifyOwnership(address: string, message: string, signature: string, network?: XChainNetwork, opts?: { format?: MessageSignatureFormat }): VerifyResult;
    verifyMessage(address: string, message: string, signature: string, network?: XChainNetwork, opts?: { format?: MessageSignatureFormat }): VerifyResult;
    verifyLogin(result: LoginResult, expected: LoginExpected): LoginVerifyResult;
    /** Reads balance pages until the holding is decided; rejects with BALANCES_READ_TRUNCATED if the listing cannot be completed. */
    holdsAtLeast(address: string, tick: string, min: HoldingMinimum, options: HoldsAtLeastOptions): Promise<HoldingResult>;
    receiveCallback(body: CallbackBody, options?: ReceiveCallbackOptions): Promise<ReceiveCallbackResult>;
}


/*
 *  Wallet / Auth error classes
 */

export declare class SDKWalletError extends SDKError {}
export declare class SDKAuthError extends SDKError {}
export declare class SDKMessagingError extends SDKError {}
export declare class SDKActionError extends SDKError {}
export declare class SDKMuSigError extends SDKError {}
// Internal: thrown by GatedFileUtils but not re-exported from index.js, declared (not exported) for @throws references.
declare class SDKGatedFileError extends SDKError {}
export declare class SDKPolicyError extends SDKError {}
export declare class SDKX402Error extends SDKError {}


/*
 *  Staking action parameter interfaces (BTC-only)
 */

export interface StakeParams extends ActionParams {
    /** Validation tier: 1 (oracle) or 2 (cross-chain) */
    tier: 1 | 2;
    /** Ed25519 signing public key (64 hex characters) */
    signingPubkey: string;
    /** Comma-separated chain identifiers (required for tier 2, empty for tier 1) */
    chains?: string;
}

export interface UnstakeParams extends ActionParams {
    /** Tier to unstake from: 1 (oracle) or 2 (cross-chain) */
    tier: 1 | 2;
}

export interface DelegateParams extends ActionParams {
    /** New Ed25519 signing public key (64 hex characters) */
    newSigningPubkey: string;
}

export interface RevokeDelegationParams extends ActionParams {
    /** Ed25519 signing public key to revoke (64 hex characters) */
    signingPubkey: string;
}

export interface ClaimRewardsParams extends ActionParams {}


/*
 *  Transaction Lifecycle types
 */

export interface SubmitActionOpts {
    /** Cancel added fee checks and build preflight. */
    signal?: AbortSignal;
    /** WIF private key for signing (required) */
    wif: string;
    /** Wait for indexer confirmation (default: true) */
    waitForIndexer?: boolean;
    /** Timeout in ms for indexer confirmation (default: 120000) */
    timeout?: number;
    /** Polling interval in ms (default: 2000) */
    pollInterval?: number;
    /** Reject if action status is 'invalid' (default: true) */
    requireValid?: boolean;
    /**
     * With requireValid, also refuse to ASSUME validity when the indexer wrote
     * no status for the action. Defaults to false for ordinary actions and TRUE
     * for DEPOSIT/EXECUTE/WITHDRAW, whose action rows are visible before the
     * indexer executes them against the contract.
     */
    strictStatus?: boolean;
    /** Refuse stale explorer data before encoding or signing */
    strictFreshness?: boolean;
    /** Workflow-level override for the native-coin protocol fee output */
    payFeeInNativeCoin?: boolean;
    /** Skip address-resolver compaction of action parameters */
    skipAddressCompaction?: boolean;
    /** Per-call halt gate mode; omitted uses the SDK-wide mode */
    preflight?: boolean | 'off' | 'warn' | 'block' | 'report' | 'local' | 'enforce';
    /** Sign the reconciled PSBT instead of using wallet.signPsbt */
    signer?: (psbtHex: string, context: { encoding: string }) => Promise<SignPsbtResult>;
    /**
     * Local miner-fee ceiling for each transaction separately, not the action total.
     * Wins over encoderOpts.maxFeeSats. Malformed values are refused.
     */
    maxFeeSats?: number | bigint | string;
    /** Maximum native protocol-fee output authorized for this submission. */
    maxNativeFeeSats?: number | bigint | string;
    /** Local shaped-funding ceiling; wins over encoderOpts. Malformed values are refused. */
    maxPhaseFundingSats?: number | bigint | string;
    /**
     * Gate on the CONTRACT'S OWN state before resolving, the only signal that
     * cannot race the indexer. The state gate runs when key or match is given,
     * the balance gate when tick is given, and both may be used together;
     * contractActionIndex defaults to the one the action itself targets.
     */
    awaitContract?: {
        contractActionIndex?: number | string;
        key?: string;
        equals?: any;
        match?: (state: Record<string, any>, ctx: ContractStateWaitResult) => boolean;
        tick?: string;
        minQuantity?: number | string;
        timeout?: number;
        pollInterval?: number;
    };
    /** Explorer client the indexer wait polls instead of the SDK's own. */
    explorer?: any;
    /** Host/URL to build that explorer client from (with explorerPort); for isolated stacks. */
    explorerUrl?: string;
    /** Port for explorerUrl. */
    explorerPort?: number;
    /** Progress callback: called at each lifecycle step */
    onProgress?: (step: string, data: any) => void;
}

export interface SubmitActionResult {
    /** Contract preflight for the composed action and fee outputs, when enabled. */
    preflight?: PreflightReport;
    /** Final transaction ID (phase 2 txid for P2SH) */
    txid: string;
    /** Serialized ACTION string */
    actionString: string;
    /** ACTION name */
    action: string;
    /** Protocol version used */
    version: number;
    /** Encoding type used */
    encoding: EncodingType;
    /** Signed transaction details */
    signed: SignPsbtResult;
    /** UTXOs consumed by this transaction */
    spentInputs: Array<{ txid: string; vout: number }>;
    /**
     * Change this action paid back to the caller and did not spend again in a
     * later phase, shaped for handing straight back to createTx({ utxos }).
     * WalletSession registers these speculatively, which is what chains
     * consecutive submits parent -> child instead of producing siblings.
     * Empty when the change destination is not a parseable address.
     */
    changeOutputs: Array<{ txid: string; vout: number; value: number | string; scriptPubKey: string; confirmations: number }>;
    /** Indexed action data (null if waitForIndexer was false) */
    indexed: any | null;
    /** Contract state read by the awaitContract state gate, when one ran */
    contractState?: ContractStateWaitResult;
    /** Contract balance read by the awaitContract balance gate, when one ran */
    contractBalance?: ContractBalanceWaitResult;
}

export interface WaitForContractStateOpts {
    /** State key to read (reads the whole state map when absent) */
    key?: string;
    /** Value that key must hold, compared against the PARSED value */
    equals?: any;
    /** Predicate run against the whole state map instead of/alongside equals */
    match?: (state: Record<string, any>, ctx: ContractStateWaitResult) => boolean;
    /** Timeout in ms (default: 120000) */
    timeout?: number;
    /** Polling interval in ms (default: 2000) */
    pollInterval?: number;
    /** Explorer client to poll INSTEAD of this SDK's own (isolated stacks). */
    explorer?: any;
    /** Host/URL to build that explorer client from (with explorerPort). */
    explorerUrl?: string;
    /** Port for explorerUrl. */
    explorerPort?: number;
}

export interface WaitForContractBalanceOpts extends Omit<WaitForContractStateOpts, 'key' | 'equals' | 'match'> {
    /** Minimum quantity the contract must hold (default: any quantity above zero) */
    minQuantity?: number | string;
    /** Predicate run against the quantity STRING */
    match?: (quantity: string | null, ctx: ContractBalanceWaitResult) => boolean;
}

export interface ContractStateWaitResult {
    contractActionIndex: number | string;
    key?: string;
    /** Parsed value of `key`, undefined when the key is not present */
    value?: any;
    /**
     * The state this read returned as a { key: parsedValue } map: the whole
     * state when no key was given, that key's row alone when one was.
     */
    state: Record<string, any>;
    /** The raw explorer response */
    raw: any;
}

export interface ContractBalanceWaitResult {
    contractActionIndex: number | string;
    tick: string;
    /** Exact decimal string, or null when the contract holds no row for the tick */
    quantity: string | null;
    /** The raw explorer response */
    raw: any;
}

export interface WaitForActionOpts {
    /** Timeout in ms (default: 120000) */
    timeout?: number;
    /** Polling interval in ms (default: 2000) */
    pollInterval?: number;
    /** Reject if action status is 'invalid' (default: true) */
    requireValid?: boolean;
    /**
     * Explorer client to poll INSTEAD of this SDK's own. For isolated stacks
     * whose explorer is not the one hub discovery advertises: without it the
     * wait polls a stranger's explorer and always times out. An overridden wait
     * skips the WebSocket fast path (it follows the other stack) and polls only.
     */
    explorer?: any;
    /** Host/URL to build that explorer client from (with explorerPort). */
    explorerUrl?: string;
    /** Port for explorerUrl. */
    explorerPort?: number;
}

export interface EstimateFeeResult {
    /** Contract preflight for the composed action and fee outputs, when enabled. */
    preflight?: PreflightReport;
    /** Unsigned PSBT hex (can be signed directly to skip re-encoding when `signable`); null for a TAPROOT envelope pair */
    psbt: string | null;
    /** False when the PSBT is withheld: an envelope pair is signed through submitAction */
    signable: boolean;
    /** Why `psbt` was withheld, when `signable` is false */
    unsignableReason?: 'ENVELOPE_PAIR_SIGN_VIA_SUBMIT_ACTION';
    /** Encoding type used */
    encoding: EncodingType;
    /** Transaction fee in satoshis; null when not exactly representable, unknown, or negative */
    fee: number | null;
    /** Total input value in satoshis; null above 2^53-1 or when an input value is missing */
    inputTotal?: number | null;
    /** Total output value in satoshis; null above 2^53-1 */
    outputTotal?: number | null;
    /** Exact fee in satoshis as a decimal string, or null */
    feeSats?: string | null;
    /** Exact input total in satoshis as a decimal string, or null when an input value is missing */
    inputTotalSats?: string | null;
    /** Exact output total in satoshis as a decimal string */
    outputTotalSats?: string | null;
    /** Why no fee was computed (MISSING_INPUT_VALUE or NEGATIVE_FEE) */
    feeError?: string;
    /** Serialized ACTION string */
    actionString: string;
    /** ACTION name */
    action: string;
    /** Protocol version used */
    version: number;
}

/**
 * The indexer's `feequote` answer as the SDK returns it. Only the fields the SDK
 * reads are declared; the indexer adds others per branch (oracle prices, tolerance band).
 */
export interface FeeQuote {
    /** Whether the network offers a native-coin fee for this action; an answer without it is refused. */
    supported: boolean;
    /** true payable, false refused, null priced from the gas schedule with validity not judged. */
    valid?: boolean | null;
    /** Why the quote refused or could not price. */
    error?: string | null;
    /** The fee output to add, in satoshis. */
    requiredFeeSats?: number;
    /** The same fee in the native coin, as an 8-decimal string. */
    requiredFeeNative?: string;
    /** The address the fee output pays; null when native fees are off. */
    feeDestination?: string | null;
    /** Set on the indexer's admission-cap answer, together with `retryable`. */
    busy?: boolean;
    /** Whether asking again shortly can succeed. */
    retryable?: boolean;
    /** Set when the fee was priced from the gas schedule without a dry-run. */
    staticQuote?: boolean;
    /** False when the action's on-chain validity was not judged. */
    validated?: boolean;
    [key: string]: any;
}

/** The oracle price fields the indexer attaches to a fee quote; others may be present. */
export interface OracleFeeQuote {
    /** Oracle price used to convert the USD-equivalent fee into the native coin. */
    price?: string | number;
    /** Age of that price, when the indexer reports it. */
    ageSeconds?: number;
    /** True when the price is stale or missing, so the fee cannot be priced. */
    stale?: boolean;
    [key: string]: any;
}

/** The native-coin fee schedule plus current oracle prices, as `getFeeSchedule` returns it. */
export interface FeeSchedule {
    xchainFeeAccepted?: boolean;
    xchainFeeStartHeight?: number | null;
    feeModeRequiredHeight?: number | null;
    feeModes?: Array<'native' | 'xchain'>;
    /** Current oracle prices backing the schedule. */
    oracle?: OracleFeeQuote | Record<string, OracleFeeQuote>;
    [key: string]: any;
}

/**
 * The SDK's explorer client (`sdk.explorer`): the HTTP client for the explorer API.
 * Only the fee reads are declared here.
 */
export interface ExplorerClient {
    getPreflight?(opts?: { action?: string; params?: string | string[]; source?: string; feeMode?: 'native' | 'xchain'; feeOutputs?: FeeOutput[] }, requestOpts?: { noRetry?: boolean }): Promise<PreflightAnswer>;
    /** Native-coin fee pre-flight for one action. */
    getFeeQuote(opts: { action: string; params?: ActionParams; source?: string; feeOutputSats?: number }): Promise<FeeQuote>;
    /** Exact native-coin EXECUTE fee quote through the explorer's protected proxy. */
    getFeeQuoteExact(opts: { action: string; params?: ActionParams; source?: string; feeOutputSats?: number }): Promise<FeeQuote>;
    /** Native-coin fee schedule plus current oracle prices. */
    getFeeSchedule(): Promise<FeeSchedule>;
    [key: string]: any;
}

/** A `quoteNativeFee` answer: the fee quote plus the action string it priced. */
export interface NativeFeeQuote extends FeeQuote {
    /** The exact action string the quote priced. */
    actionString: string;
}

/** One capability's staking threshold, as the hub's `getcapabilitythresholds` serves it. */
export interface CapabilityThreshold {
    /** The capability name. */
    capability: string;
    /** The latest configured MIN_STAKE as a decimal string, or null when the hub configures none. */
    min_stake: string | null;
    /** True when the hub operator has opted out of serving this capability. */
    disabled: boolean;
}


/*
 *  WalletSession class
 */

export interface WalletSessionOpts {
    /** Address derivation type (default: 'p2pkh') */
    addressType?: AddressType;
    /** Default waitForIndexer setting (default: true) */
    waitForIndexer?: boolean;
    /** Default timeout in ms (default: 120000) */
    timeout?: number;
    /** Default poll interval in ms (default: 2000) */
    pollInterval?: number;
    /** Default requireValid setting (default: true) */
    requireValid?: boolean;
}

export declare class WalletSession {
    /** The SDK instance this session is bound to */
    readonly sdk: XChainSDK;
    /** WIF private key */
    readonly wif: string;
    /** Hex-encoded public key */
    readonly pubkey: string;
    /** Derived address */
    readonly address: string;

    constructor(sdk: XChainSDK, wif: string, opts?: WalletSessionOpts);

    /** Refresh UTXOs from the UTXO tracker */
    refreshUTXOs(): Promise<any[]>;

    /**
     * Complete a hand-picked input list into what createTx accepts: fills the
     * scriptPubKey (and value/confirmations) the encoder requires but the public
     * UTXO surfaces do not return, matching each outpoint against this address's
     * tracker view. Caller-supplied fields win. Throws UTXO_NOT_FOUND naming any
     * outpoint it cannot complete.
     */
    hydrateUTXOs(utxos: Array<{ txid: string; vout: number; [k: string]: any }>, opts?: { refresh?: boolean }): Promise<any[]>;

    /** Submit any action using this session's credentials and UTXO cache */
    submit(actionData: { action: string; params: ActionParams }, encoderOpts?: Partial<EncoderOptions>, submitOpts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    // Action convenience methods
    send(params: SendParams | MultiLegSendParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    issue(params: IssueParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    mint(params: MintParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    destroy(params: DestroyParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    order(params: OrderParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    swap(params: SwapParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    dispenser(params: DispenserParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    dividend(params: DividendParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    broadcast(params: BroadcastParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    message(params: MessageParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    airdrop(params: AirdropParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    sweep(params: SweepParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    file(params: FileParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    list(params: ListParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    link(params: LinkParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    callback(params: CallbackParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    sleep(params: SleepParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    address(params: AddressParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    coinpay(params: ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    stake(params: StakeParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>, signingKey?: Ed25519SigningKey): Promise<SubmitActionResult>;
    unstake(params: UnstakeParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    delegate(params: DelegateParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>, signingKey?: Ed25519SigningKey): Promise<SubmitActionResult>;
    revokeDelegation(params: RevokeDelegationParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    claimRewards(params?: ClaimRewardsParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    collect(params: ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    // Contract-targeted staking (VERSION forced to prevent accidental capability-staking)
    /** STAKE V3: stake to a specific deployed contract (forces VERSION=3) */
    stakeToContract(params: ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>, signingKey?: Ed25519SigningKey): Promise<SubmitActionResult>;
    /** UNSTAKE V1: unstake from a specific deployed contract (forces VERSION=1) */
    unstakeFromContract(params: ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    /** DELEGATE V1: rotate signing key for a specific deployed contract (forces VERSION=1) */
    delegateForContract(params: ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>, signingKey?: Ed25519SigningKey): Promise<SubmitActionResult>;

    /** Deploy a contract. `opts.preflight` runs the contract-identity check first (see DeployPreflightOptions) */
    deploy(params: DeployParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts> & DeployPreflightOptions): Promise<SubmitActionResult>;
    /** Submit a single base64 code slice as a DEPLOY v4 carrier (chunked-deploy phase 1) */
    deployChunk(params: ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts> & DeployPreflightOptions): Promise<SubmitActionResult>;
    execute(params: ExecuteParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    deposit(params: DepositParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;
    withdraw(params: WithdrawParams | ActionParams, enc?: Partial<EncoderOptions>, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    // Explorer convenience methods (scoped to session address)
    getBalances(opts?: QueryOptions): Promise<any>;
    getHistory(opts?: QueryOptions): Promise<any>;
    getCredits(type?: string, opts?: QueryOptions): Promise<any>;
    getDebits(type?: string, opts?: QueryOptions): Promise<any>;
    getSends(opts?: QueryOptions): Promise<any>;
    getOrders(opts?: QueryOptions): Promise<any>;
    getSwaps(opts?: QueryOptions): Promise<any>;
    getDispensers(opts?: QueryOptions): Promise<any>;

    /** Estimate fees for an action using this session's credentials */
    estimateFees(actionData: { action: string; params: ActionParams }, encoderOpts?: Partial<EncoderOptions>): Promise<EstimateFeeResult>;
}


/*
 *  AgentSession class, WalletSession with a declarative spending policy
 *
 *  Wraps WalletSession with a policy enforced at submit(). Fail-closed:
 *  no allowedActions means nothing is allowed. State persists across
 *  restarts (stateFile) so a crash-loop cannot reset the spending window.
 */

export interface AgentSessionMaxPerWindow {
    /** Length of the rolling window in hours (required when maxPerWindow is set) */
    hours: number;
    /** Per-tick cumulative amount caps within the window; use '*' as a catch-all key */
    perTick?: Record<string, string>;
    /** Maximum number of actions in the window */
    maxActions?: number;
}

export interface AgentSessionConfirmAbove {
    /** Per-tick threshold above which the handler must approve; use '*' as catch-all */
    perTick?: Record<string, string>;
    /** Async approval callback, return true to allow, false to deny */
    handler: (ctx: {
        action: string;
        tick?: string;
        amount?: string;
        destinations: string[];
        address: string;
        windowUsage: { count: number; perTick: Record<string, string>; hours: number | null };
    }) => Promise<boolean> | boolean;
}

export interface AgentSessionPolicy {
    /** Allowlist of ACTION names this session may submit (required; nothing allowed by default) */
    allowedActions: string[];
    /** Allowlist of destination addresses; omit to allow any destination */
    allowedDestinations?: string[];
    /** Per-action per-tick amount caps; use '*' as a catch-all tick key */
    maxPerAction?: Record<string, Record<string, string>>;
    /** Rolling-window caps across all actions */
    maxPerWindow?: AgentSessionMaxPerWindow;
    /** Require async approval for amounts above a threshold */
    confirmAbove?: AgentSessionConfirmAbove;
    /** Observer called on every policy denial (must not throw) */
    onPolicyViolation?: (violation: { code: string; message: string; address: string; [key: string]: any }) => void;
    /** Path to the usage persistence file (default: ~/.xchain/agent-usage-<address>.json) */
    stateFile?: string;
}

export declare class AgentSession extends WalletSession {
    readonly policy: {
        allowedActions: Set<string>;
        allowedDestinations: Set<string> | null;
        maxPerAction: Record<string, Record<string, string>> | null;
        maxPerWindow: AgentSessionMaxPerWindow | null;
        confirmAbove: AgentSessionConfirmAbove | null;
        onPolicyViolation: ((violation: any) => void) | null;
    };

    constructor(sdk: XChainSDK, wif: string, policy: AgentSessionPolicy, opts?: WalletSessionOpts);

    /**
     * Submit an action through the policy chokepoint.
     * Resolves with the normal SubmitActionResult plus a `policy` summary.
     * @throws SDKPolicyError if the action is denied.
     */
    submit(
        actionData: { action: string; params: ActionParams },
        encoderOpts?: Partial<EncoderOptions>,
        submitOpts?: Partial<SubmitActionOpts>
    ): Promise<SubmitActionResult & {
        policy: {
            action: string;
            tick?: string;
            amount?: string;
            confirmed?: boolean;
            windowUsage: { count: number; perTick: Record<string, string>; hours: number | null };
        };
    }>;
}


/*
 *  X402: HTTP 402 "Payment Required" flow settled in XChain tokens
 *
 *  Three payment schemes:
 *    xchain-send       pay-per-call SEND with MEMO = invoice nonce
 *    xchain-dispenser  hold-to-access (caller holds >= minBalance of holdTick)
 *    xchain-deposit    metered: confirmed deposits fund a local spend ledger
 */

export interface X402SendSchemeOpts {
    tick: string;
    amount: string | number;
    payTo: string;
    /** 0 accepts mempool visibility (provisional); 1+ requires indexed confirmation (default: 1) */
    minConfirmations?: number;
    /** Invoice TTL in milliseconds (default: 5 minutes) */
    ttlMs?: number;
}

export interface X402DispenserSchemeOpts {
    holdTick: string;
    /** Minimum token balance the payer must hold (default: '1') */
    minBalance?: string | number;
    dispenserIndex?: number | string;
    dispenserAddress?: string | null;
}

export interface X402DepositSchemeOpts {
    tick: string;
    depositAddress: string;
    pricePerCall: string | number;
    /** Directory for the per-payer spend ledger (default: stateDir/deposits/<coin>) */
    ledgerDir?: string;
}

export interface X402GatewayOptions {
    /** Coin this gateway operates on (BTC / LTC / DOGE) */
    coin: string;
    /** An SDK ExplorerClient (or compatible) for verifying on-chain payments */
    explorer: ExplorerClient;
    /** xchain-send pay-per-call scheme config */
    send?: X402SendSchemeOpts;
    /** xchain-dispenser hold-to-access scheme config */
    dispenser?: X402DispenserSchemeOpts;
    /** xchain-deposit metered-access scheme config */
    deposit?: X402DepositSchemeOpts;
    /** External invoice store (for multi-node deployments); omit for file-backed single-node */
    invoiceStore?: any;
    /** Root directory for the file-backed state (invoices + ledgers) (default: '.x402') */
    stateDir?: string;
    /** Window (ms) in which a 0-conf grant must reach a confirmed block (default: 10 min) */
    confirmWindowMs?: number;
    /** Grace period (ms) after invoice expiry for in-flight payments (default: 10s) */
    expiryGraceMs?: number;
    /** Called when a provisional 0-conf grant fails to confirm within confirmWindowMs */
    onProvisionalFailed?: ((invoice: any) => void) | null;
    /** Human-readable description for 402 challenge bodies (default: 'Payment required') */
    description?: string;
}

export interface X402VerifyResult {
    ok: boolean;
    /** Populated on success: confirmed | provisional_0conf | dispenser_verified | deposit_debited */
    status?: string;
    provisional?: boolean;
    txid?: string;
    blockIndex?: number;
    /** Remaining deposit balance (deposit scheme only) */
    remaining?: string;
    /** Populated on failure */
    code?: string;
}

export interface X402ChallengeBody {
    x402Version: number;
    error: string;
    resource: string | null;
    accepts: any[];
    reason?: string;
}

export declare class X402Gateway {
    readonly coin: string;
    readonly explorer: any;

    constructor(options: X402GatewayOptions);

    /** Build a 402 challenge body for the given resource URL */
    challengeBody(resource?: string): Promise<X402ChallengeBody>;

    /** Parse the base64url-encoded X-Payment header into a proof object (returns null if invalid) */
    static parseProofHeader(header: string): any | null;

    /** Verify a payment proof. Returns { ok, status, txid, ... } */
    verify(proof: any, resource?: string): Promise<X402VerifyResult>;

    /** Build the base64url-encoded X-Payment-Response header value */
    static buildResponseHeader(result: X402VerifyResult): string;

    /** Return an Express-style middleware that enforces payment before calling next() */
    middleware(): (req: any, res: any, next: () => void) => Promise<void>;

    /**
     * Low-level guard: verify payment on req, write 402 on failure.
     * Returns true if paid (req.x402 is set); false if the response was already sent.
     */
    guard(req: any, res: any): Promise<boolean>;

    /** Re-check provisional 0-conf grants; promote on confirmation or mark failed */
    sweep(): Promise<void>;

    /** Start the background sweeper on the given interval (default: 30s) */
    startSweeper(intervalMs?: number): void;

    /** Stop the background sweeper */
    stopSweeper(): void;
}

export interface X402ClientOptions {
    /** Paying WalletSession or AgentSession */
    session: WalletSession | AgentSession;
    /** Fetch implementation (default: global fetch) */
    fetch?: typeof fetch;
    /**
     * Per-payment spend ceiling. Prefer a per-tick map ({ TICK: '5' }): an offer naming a
     * tick with no entry throws X402_TICK_NOT_ALLOWED, and one above its tick's ceiling throws
     * X402_PRICE_TOO_HIGH, both before any payment. Omitting it refuses every offer. A plain
     * decimal applies one ceiling to whatever tick the server names. Pass 'unbounded' or
     * Infinity (or allowUnbounded: true) to disable the ceiling.
     */
    maxAmount?: Record<string, string | number> | string | number | null;
    /** Explicit opt-in to unbounded per-payment spending (disables the ceiling). */
    allowUnbounded?: boolean;
    /** Delay between retry attempts in ms (default: 1500) */
    retryDelayMs?: number;
    /** Maximum number of payment-verification retry attempts (default: 40) */
    maxRetries?: number;
}

/** Descriptor to adopt an already-broadcast payment on retry (from X402_PAYMENT_AMBIGUOUS details.resume). */
export interface X402ResumeDescriptor {
    invoice: string;
    txid: string;
    coin?: string;
    requireSignature?: boolean;
}

export interface X402FetchOptions {
    /** Adopt an in-flight payment instead of paying again (re-presents the given txid+invoice). */
    resume?: X402ResumeDescriptor;
}

export declare class X402Client {
    readonly session: WalletSession | AgentSession;

    constructor(options: X402ClientOptions);

    /**
     * Fetch a URL, handling HTTP 402 automatically:
     * pays with the bound session and retries until the gateway accepts.
     * On any post-broadcast ambiguity (indexer timeout, or the retry budget
     * exhausting without acceptance) it throws SDKX402Error('X402_PAYMENT_AMBIGUOUS')
     * carrying details.txid and details.resume; pass that descriptor as
     * opts.resume on a subsequent call to adopt the payment instead of paying twice.
     * @throws SDKX402Error on no usable scheme, price too high, or ambiguous payment.
     */
    fetchUrl(url: string, init?: RequestInit, opts?: X402FetchOptions): Promise<Response>;
}

/**
 * Parse a decoded XChain action string into structured fields.
 * Returns null for malformed input. For SEND, returns per-output tuples
 * with amount/destination/memo correctly paired (multi-output v1–v3 safe).
 */
export function x402ParseActionString(text: string): {
    action: string;
    version: string;
    outputs: Array<{ tick: string; amount: string; destination: string; memo: string }>;
} | null;


/*
 *  CrossChainHelper class
 */

export interface CrossChainSwapParams {
    giveCoin: string;
    giveTick: string;
    giveAmount: string | number;
    getCoin: string;
    getTick: string;
    getAmount: string | number;
    wif: string;
    getAddress?: string;
    expiration?: number;
    allowList?: number;
    blockList?: number;
    memo?: string;
}

export interface CrossChainLinkParams {
    coin1: string;
    coin1ActionIndex: number;
    coin2: string;
    coin2ActionIndex: number;
    wif: string;
    submitOn?: string;
    memo?: string;
}

export interface CrossChainAction {
    chain: string;
    wif: string;
    actionData: { action: string; params: ActionParams };
    encoderOpts?: Partial<EncoderOptions>;
    submitOpts?: Partial<SubmitActionOpts>;
}

export declare class CrossChainHelper {
    constructor(sdkMap: Record<string, XChainSDK>);

    /** Create a swap offer on the give chain */
    createSwap(params: CrossChainSwapParams, opts?: Partial<SubmitActionOpts>): Promise<{ swap: SubmitActionResult }>;

    /** Create a LINK between actions on two chains */
    link(params: CrossChainLinkParams, opts?: Partial<SubmitActionOpts>): Promise<SubmitActionResult>;

    /** Execute actions on multiple chains in parallel */
    parallel(actions: CrossChainAction[]): Promise<SubmitActionResult[]>;

    /** Wait for actions on multiple chains simultaneously */
    waitForAll(waits: Array<{ chain: string; txid: string }>, opts?: WaitForActionOpts): Promise<any[]>;

    /** Get balances across all configured chains */
    getAllBalances(address: string, opts?: QueryOptions): Promise<Record<string, any>>;
}


/*
 *  UTXOCache class
 */

export declare class UTXOCache {
    constructor();

    /** Load/refresh UTXOs from the encoder's UTXO tracker */
    refresh(address: string, encoder: any): Promise<any[]>;

    /** Get available UTXOs (confirmed + speculative, minus spent) */
    getAvailable(): UTXO[];

    /** Mark UTXOs as spent */
    markSpent(inputs: Array<{ txid: string; vout: number }>): void;

    /** Add a speculative change UTXO */
    addSpeculative(utxo: UTXO): void;

    /** Check if cache has been loaded */
    isLoaded(): boolean;

    /** Check if there are available UTXOs */
    hasAvailable(): boolean;

    /** Full invalidation */
    invalidate(): void;

    /** The address this cache is tracking */
    readonly address: string | null;
}


/*
 *  REPL
 */

/** Start an interactive REPL with a pre-configured SDK instance */
export function startREPL(options?: SDKOptions): Promise<any>;


/*
 *  API server (src/api)
 *
 *  Not part of this package's default export: a consumer requires the
 *  submodule path directly, e.g. `require('@dankest-llc/xchain-sdk/src/api')`.
 *  Requiring it opens no listener; only the CLI entry (`npm run api`,
 *  `node ./src/api/index.js`) starts one automatically.
 */

export interface StartApiOptions {
    /** Port to listen on (default: SDK_API_PORT, itself defaulting to 3005) */
    port?: number;
}

/**
 * Builds the express app wired with the same guard stack as the CLI entry
 * (rate limit, auth gate, batch cap, /openrpc.json, the JSON-RPC router).
 * Synchronous and listener-free, so a consumer can mount the result under
 * its own server.
 */
export function createApp(sdk: XChainSDK): any;

/**
 * Builds an XChainSDK from the environment, runs hub discovery, wires
 * createApp(), and starts listening. Resolves to the http.Server once
 * listen() is issued, so the caller can await 'listening' and close() it.
 */
export function startApi(options?: StartApiOptions): Promise<any>;


/*
 *  Module exports (CommonJS interop)
 */

export {
    XChainSDK,
    BatchBuilder,
    ContractClient,
    ContractUtils,
    NftHelpers,
    ProjectHelpers,
    ControllerHelpers,
    AttestationHelpers,
    MuSig2,
    chunkHelper,
    WalletUtils,
    WalletSession,
    AgentSession,
    X402Gateway,
    X402Client,
    x402ParseActionString,
    AuthUtils,
    CrossChainHelper,
    UTXOCache,
    SDKError,
    SDKValidationError,
    SDKFormatError,
    SDKEncoderError,
    SDKExplorerError,
    SDKHubError,
    SDKConfigError,
    SDKContractError,
    SDKWalletError,
    SDKAuthError,
    SDKMessagingError,
    SDKActionError,
    SDKMuSigError,
    SDKRateLimitedError,
    SDKPolicyError,
    SDKX402Error,
};
export default XChainSDK;
