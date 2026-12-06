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
 * XChain Platform SDK - API
 *
 * This file starts the JSON-RPC server exposing all SDK methods
 *
 ********************************************************************/

// Load required libraries
const dotenv     = require('dotenv');
const express    = require('express');
const bodyParser = require('body-parser');
const helmet     = require('helmet');
const cors       = require('cors');
const jsonRouter = require('express-json-rpc-router');
const XChainSDK  = require('../XChainSDK');
const { safeTokenEqual } = require('../utils/safe_compare.js');
const { parseCorsOrigin } = require('../utils/cors_origin.js');
const Config = require('../config.js');
const { SDKError } = require('../utils/errors.js');
// Request guards live in their own module so the shipped middleware has exactly
// one implementation: the guard tests mount src/utils/api_guards.js directly and
// pin, from the router stack of the app createApp builds, that it wires the same
// functions in order.
const {
    parseWholeNumber,
    resolveMaxBatch,
    resolveRateLimit,
    resolveRateWindowMs,
    batchCapMiddleware,
    batchShapeMiddleware,
    rateLimitMiddleware,
    authGateMiddleware
} = require('../utils/api_guards.js');
const { getLogger } = require('../observability/logger.js');
const log = getLogger('xchain-sdk:api');

// Parse in .env config data
dotenv.config({ quiet: true });

// Parse in the environmental variables
const SDK_API_PORT = Config.env.sdkApiPort() || 3005;
// Helper-API key. Always fails closed: action-creation methods can carry key
// material in their params, so without a configured key every method except
// ping is rejected (401) rather than left open.
const SDK_API_KEY  = Config.env.sdkApiKey() || '';
if(!SDK_API_KEY)
    log.warn('WARNING: SDK_API_KEY is not set. All helper-API methods except ping will return 401. Set SDK_API_KEY to use the API.');
// Batch-cap and rate-limit settings, parsed by the guard module (each one falls
// back to a safe default on a junk value; see src/utils/api_guards.js). With no
// argument, each resolver reads process.env through its own default parameter.
const SDK_API_MAX_BATCH      = resolveMaxBatch();
// Say so when the batch cap setting was unusable: '1e3' read silently as the
// default would leave the operator believing a raised cap was in force.
const RAW_MAX_BATCH = Config.env.sdkApiMaxBatch();
if(RAW_MAX_BATCH !== undefined && !parseWholeNumber(RAW_MAX_BATCH))
    log.warn('WARNING: SDK_API_MAX_BATCH is not a positive whole number; using the default of ' +
                 SDK_API_MAX_BATCH + ' calls per batch.');
const SDK_API_RATE_LIMIT     = resolveRateLimit();
// Say so when the limiter setting was unusable. A silent substitution is what
// made the truncation bug expensive: the operator believed the value they typed
// was in force, and nothing in the log said otherwise.
if(Config.env.sdkApiRateLimit() !== undefined && parseWholeNumber(Config.env.sdkApiRateLimit()) === null)
    log.warn('WARNING: SDK_API_RATE_LIMIT is not a whole number; using the default of ' + SDK_API_RATE_LIMIT +
                 ' requests per window. Set it to exactly 0 to disable the limiter.');
const SDK_API_RATE_WINDOW_MS = resolveRateWindowMs();
// Say so when the window setting was unusable too: a silent 60000 would leave the
// operator believing a window they typed as '60s' or '1e5' was in force.
const RAW_RATE_WINDOW_MS = Config.env.sdkApiRateWindowMs();
if(RAW_RATE_WINDOW_MS !== undefined && !parseWholeNumber(RAW_RATE_WINDOW_MS))
    log.warn('WARNING: SDK_API_RATE_WINDOW_MS is not a positive whole number of milliseconds; using the default of ' +
                 SDK_API_RATE_WINDOW_MS + ' ms.');
const NETWORK     = Config.env.network();
const EXPLORER_URL = Config.env.explorerUrl();
const EXPLORER_PORT = Config.env.explorerPort();
const ENCODER_URL  = Config.env.encoderUrl();
const ENCODER_PORT = Config.env.encoderPort();
const HUB_API_HOST = Config.env.hubApiHost();
const HUB_PORT     = Config.env.hubPort();

// Installs immediate request parsing and batch guards in their required security order.
function configureBaseMiddleware(app) {
    // Use Helmet to increase security
    app.use(helmet());

    // Per-credential (falling back to per-IP) request-rate limit, ahead of the body
    // parser, the batch cap, the auth gate and the router: a request those refuse
    // (malformed JSON, an over-cap batch) must still spend the caller's budget, or an
    // anonymous source sends them at any rate with no 429. The limiter reads only the
    // Authorization header and req.ip, so it needs nothing from the body. The API key
    // stops ANONYMOUS use; it does nothing about sustained traffic from a valid, shared
    // or leaked credential, and the batch cap bounds one request's fan-out rather than
    // the request rate. Only the configured key earns its own bucket: an unvalidated
    // token is counted against the source address, so a rotating junk token cannot mint
    // a fresh bucket each time.
    app.use(rateLimitMiddleware({
        limit: SDK_API_RATE_LIMIT,
        windowMs: SDK_API_RATE_WINDOW_MS,
        isCredential: (token) => !!SDK_API_KEY && safeTokenEqual(token, SDK_API_KEY)
    }));

    // Allow JSON requests
    app.use(bodyParser.json());

    // CORS disabled by default. CORS_ORIGIN is a comma-separated ALLOWLIST, not a
    // single origin: handing `cors` the raw string echoes it back verbatim to every
    // caller, which is a multi-value header no browser accepts. See
    // src/utils/cors_origin.js.
    app.use(cors({ origin: parseCorsOrigin(Config.env.corsOrigin()) }));

    // Batch fan-out cap, BEFORE the auth gate and the router: capping ahead of
    // the auth gate bounds the unauthenticated ping path too, and ahead of the
    // router means nothing is dispatched before the count is known good. Why a
    // byte-size limit is not enough: src/utils/api_guards.js.
    app.use(batchCapMiddleware(SDK_API_MAX_BATCH));
}

// The controller has a null prototype: the router validates a method with `method in controller`, true for inherited Object.prototype names (constructor, toString, __proto__), so only the own methods dispatch and the rest answer -32601.
// Builds System, Action Methods, Encoder Methods, Hub Methods, Explorer Balance and Address, Tokens, Transactions and History, ACTION-Specific Queries, Markets, and Utility groups synchronously so startup introduces no extra yield points.
function createController(sdk) {
    const controller = {
        async ping() { return { status: 'success' }; },
        async create_action(params) { return sdk.createAction(params); },
        async validate_action(params) { return sdk.validateAction(params.action, params.params); },
        async get_actions() { return sdk.getActions(); },
        async get_action_formats(params) { return sdk.getActionFormats(params.action); },
        async get_action_fields(params) { return sdk.getActionFields(params.action, params.version); },
        async encode_tx(params) { return sdk.encodeTx(params); },
        async spend_p2sh(params) { return sdk.spendP2sh(params); },
        async ping_encoder() { return sdk.pingEncoder(); },
        async ping_hub() { return sdk.pingHub(); },
        async get_hub_config() { return sdk.getHubConfig(); },
        async get_balances(params) { return sdk.getBalances(params.address, params.options); },
        async get_address(params) { return sdk.getAddress(params.address); },
        async get_holders(params) { return sdk.getHolders(params.tick, params.options); },
        async get_credits(params) { return sdk.getCredits(params.query, params.type, params.options); },
        async get_debits(params) { return sdk.getDebits(params.query, params.type, params.options); },
        async get_escrows(params) { return sdk.getEscrows(params.query, params.type, params.options); },
        async get_token(params) { return sdk.getToken(params.tick); },
        async get_tokens(params) { return sdk.getTokens(params.query, params.type, params.options); },
        async get_issues(params) { return sdk.getIssues(params.query, params.type, params.options); },
        async get_transaction(params) { return sdk.getTransaction(params.query, params.type); },
        async get_action(params) { return sdk.getAction(params.actionIndex); },
        async get_block(params) { return sdk.getBlock(params.blockIndex); },
        async get_history(params) { return sdk.getHistory(params.query, params.type, params.options); },
        async get_addresses(params) { return sdk.getAddresses(params.query, params.type, params.options); },
        async get_airdrops(params) { return sdk.getAirdrops(params.query, params.type, params.options); },
        async get_batches(params) { return sdk.getBatches(params.query, params.type, params.options); },
        async get_broadcasts(params) { return sdk.getBroadcasts(params.query, params.type, params.options); },
        async get_callbacks(params) { return sdk.getCallbacks(params.query, params.type, params.options); },
        async get_destroys(params) { return sdk.getDestroys(params.query, params.type, params.options); },
        async get_dispensers(params) { return sdk.getDispensers(params.query, params.type, params.options); },
        async get_dispenses(params) { return sdk.getDispenses(params.query, params.type, params.options); },
        async get_dividends(params) { return sdk.getDividends(params.query, params.type, params.options); },
        async get_fees(params) { return sdk.getFees(params.query, params.type, params.options); },
        async get_files(params) { return sdk.getFiles(params.query, params.type, params.options); },
        async get_links(params) { return sdk.getLinks(params.query, params.type, params.options); },
        async get_lists(params) { return sdk.getLists(params.query, params.type, params.options); },
        async get_messages(params) { return sdk.getMessages(params.query, params.type, params.options); },
        async get_mints(params) { return sdk.getMints(params.query, params.type, params.options); },
        async get_orders(params) { return sdk.getOrders(params.query, params.type, params.options); },
        async get_sends(params) { return sdk.getSends(params.query, params.type, params.options); },
        async get_sleeps(params) { return sdk.getSleeps(params.query, params.type, params.options); },
        async get_swaps(params) { return sdk.getSwaps(params.query, params.type, params.options); },
        async get_sweeps(params) { return sdk.getSweeps(params.query, params.type, params.options); },
        async get_markets(params) { return sdk.getMarkets(params ? params.tick : undefined); },
        async get_market(params) { return sdk.getMarket(params.tick1, params.tick2); },
        async get_market_history(params) { return sdk.getMarketHistory(params.tick1, params.tick2, params.address, params.options); },
        async get_market_orders(params) { return sdk.getMarketOrders(params.tick1, params.tick2, params.address, params.options); },
        async get_orderbook(params) { return sdk.getOrderbook(params.tick1, params.tick2); },
        async get_status() { return sdk.getStatus(); },
        async search(params) { return sdk.search(params.query, params.type); }
    };
    // Every handler runs inside rpcMethod: params are shape-checked before the handler reads them,
    // and whatever it throws leaves as an integer JSON-RPC code with a fixed or SDK-authored message.
    for (const name of Object.keys(controller))
        controller[name] = rpcMethod(name, controller[name]);
    return Object.setPrototypeOf(controller, null);
}

// JSON-RPC error codes this server answers with (spec section 5.1; -32000 is the
// implementation-defined server-error range).
const RPC_INVALID_PARAMS = -32602;
const RPC_INTERNAL_ERROR = -32603;
const RPC_SERVER_ERROR   = -32000;
// Methods whose params may be omitted or null (get_markets lists every market then).
const OPTIONAL_PARAMS = new Set(['get_markets']);
// Upstream client errors carry the upstream URL and socket text in their message,
// so they answer a fixed message per service instead.
const UPSTREAM_MESSAGES = {
    SDKExplorerError: 'Explorer request failed',
    SDKEncoderError: 'Encoder request failed',
    SDKHubError: 'Hub request failed',
    SDKRateLimitedError: 'Upstream service rate limited'
};

// The router answers Number(err.code || err.status || -32603) and err.message, so
// an SDKError (string code) went out as code null, and a TypeError from a bad
// params shape went out with its internal text. This builds the error the router
// sees: always an integer code, the SDK's string code in data.
function toRpcError(err) {
    if (err && Number.isInteger(err.code))
        return err;
    if (err instanceof SDKError) {
        const data = { code: err.code };
        if (err.name === 'SDKValidationError' || err.name === 'SDKFormatError')
            return rpcError(RPC_INVALID_PARAMS, err.message, data);
        if (Object.prototype.hasOwnProperty.call(UPSTREAM_MESSAGES, err.name)) {
            log.warn('SDK API: upstream error %s: %s', err.code, err.message);
            if (err.name === 'SDKRateLimitedError') data.retryAfterSeconds = err.retryAfterSeconds;
            return rpcError(RPC_SERVER_ERROR, UPSTREAM_MESSAGES[err.name], data);
        }
        return rpcError(RPC_SERVER_ERROR, err.message, data);
    }
    log.warn('SDK API: unhandled method error: %s', err && err.message);
    return rpcError(RPC_INTERNAL_ERROR, 'Internal error');
}

function rpcError(code, message, data) {
    const e = new Error(message);
    e.code = code;
    if (data) e.data = data;
    return e;
}

// Wraps one controller handler. The handlers take named params, so a handler that
// declares a params argument gets a plain object or a -32602 answer: null, an
// array, a string or a number never reaches a params.x dereference.
function rpcMethod(name, handler) {
    const takesParams = handler.length > 0;
    const optional = OPTIONAL_PARAMS.has(name);
    return async function (params) {
        if (takesParams && !(optional && params == null) &&
            (params === null || typeof params !== 'object' || Array.isArray(params)))
            throw rpcError(RPC_INVALID_PARAMS, 'Invalid params: ' + name + ' takes a params object');
        try {
            return await handler(params);
        } catch (err) {
            throw toRpcError(err);
        }
    };
}

// Loads documentation during startup so requests never perform filesystem access.
function loadOpenRpcSpec() {
    // Machine-readable API spec (OpenRPC 1.3.2). Regenerated by docs/openrpc.build.js;
    // test/unit/openrpc_coverage.test.js keeps it in lockstep with the controller.
    // GET requests carry no JSON-RPC method, so the auth middleware lets this through.
    // Read once at wiring time rather than lazily inside the handler, so serving
    // the spec never touches the filesystem on a request. A missing file leaves
    // the route answering 503 instead of failing startup, since the spec is
    // documentation and no query path depends on it.
    try {
        return require('fs').readFileSync(require('path').join(__dirname, '../../docs/openrpc.json'));
    } catch (e) {
        log.warn('SDK API: docs/openrpc.json is unreadable (%s); /openrpc.json will answer 503', e.code || e.message);
        return null;
    }
}

// Maps a body-parser or router failure to a JSON-RPC error with a fixed
// message: the error's own text, stack and paths never reach the client.
// Four parameters are what make Express treat this as an error handler.
function jsonRpcErrorHandler(err, req, res, next) {
    if (res.headersSent) return next(err);
    const raw = err && (err.status || err.statusCode);
    const status = Number.isInteger(raw) && raw >= 400 && raw < 600 ? raw : 500;
    let code = -32603, message = 'Internal error', out = 500;
    if (status === 413) {
        code = -32600; message = 'Request body too large'; out = 413;
    } else if (status < 500) {
        out = status;
        code = err.type === 'entity.parse.failed' ? -32700 : -32600;
        message = code === -32700 ? 'Parse error' : 'Invalid request';
    }
    if (out === 500) log.warn('SDK API: unhandled request error: %s', err && err.message);
    res.status(out).json({ jsonrpc: '2.0', id: null, error: { code, message } });
}

// Builds the express app around an initialised SDK: every guard, the controller
// and the routes, in the security order the guard tests pin. Synchronous and
// listener-free, so a consumer can mount the result under its own server.
function createApp(sdk) {
    const app = express();
    configureBaseMiddleware(app);

    // Enforce the API key for all methods except ping and fail closed when unset: every non-ping method is rejected, never left open.
    // Keep batch-smuggling and non-string-method rules in the shared guard so tests exercise this exact middleware.
    app.use(authGateMiddleware({ apiKey: SDK_API_KEY }));
    // Reject non-object batch elements ([null], [1]) before the router: it would orphan a rejected promise on them and crash the process.
    app.use(batchShapeMiddleware());
    const controller = createController(sdk);
    const openrpcSpec = loadOpenRpcSpec();
    app.get('/openrpc.json', (req, res) => {
        if (!openrpcSpec)
            return res.status(503).json({ error: 'OpenRPC spec unavailable' });
        res.set('Cache-Control', 'public, max-age=3600');
        res.type('application/json').send(openrpcSpec);
    });

    // Express 5 / body-parser 2.x leaves req.body undefined when a request carries
    // no JSON body (a GET, or a POST without application/json), whereas body-parser
    // 1.x set it to {}. express-json-rpc-router requires req.body to be an object or
    // it throws ("req.body is required"). Restore the {} default so unmatched requests
    // that fall through to this root-mounted router get a normal JSON-RPC error
    // response instead of crashing the request.
    app.use((req, res, next) => { if (req.body === undefined) req.body = {}; next(); });
    // Allow JSON-RPC requests
    app.use(jsonRouter({ methods: controller }));
    // Last in the chain: anything the parsers or the router raise answers a
    // JSON-RPC envelope, never Express's default HTML page (which carries the
    // stack and absolute paths outside production).
    app.use(jsonRpcErrorHandler);
    return app;
}

// Start up the API: build the SDK from the environment, run its hub discovery,
// then listen on `port` (SDK_API_PORT unless a consumer passes its own). Resolves
// to the http.Server as listen() is issued, so the caller can await 'listening' and close it.
async function startApi({ port = SDK_API_PORT } = {}) {
    // Initialize the SDK
    const sdk = new XChainSDK({
        network:      NETWORK,
        explorerUrl:  EXPLORER_URL,
        explorerPort: EXPLORER_PORT ? parseInt(EXPLORER_PORT) : undefined,
        encoderUrl:   ENCODER_URL,
        encoderPort:  ENCODER_PORT ? parseInt(ENCODER_PORT) : undefined,
        hubUrl:       HUB_API_HOST,
        hubPort:      HUB_PORT ? parseInt(HUB_PORT) : undefined
    });
    // Run async init (hub discovery) if hub is configured
    if (sdk.hub) {
        try {
            await sdk.init();
            log.log('Hub config loaded successfully');
        } catch (err) {
            log.warn('Hub init failed, continuing with explicit config:', err);
        }
    }
    // Create and configure the app synchronously before registering deferred handlers.
    const app = createApp(sdk);

    // Start the server
    const server = app.listen(port, () => {
        log.log('SDK API listening on port ' + port);
    });
    server.requestTimeout = 30 * 1000;
    server.headersTimeout = 15 * 1000;
    server.connectionsCheckingInterval = 1000;
    return server;
}

module.exports = { createApp, startApi };

// Only the CLI entry (`npm run api`, `node ./src/api/index.js`) opens the
// listener at load. A require() of this module gets the exports and no socket.
if (require.main === module)
    startApi();
