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
 * XChain Platform SDK - Hub Connector
 *
 * Connects to xchain-hub for service discovery and config resolution
 * SDK-managed, keyless discovery is shared for 60 seconds, so
 * getDiscoveryConfig() may return config fetched up to 60 seconds earlier.
 *
 ********************************************************************/

const axios = require('axios');
const Config = require('../config.js');
const { hasHttpScheme } = require('../utils/endpoints.js');
const { agentOptsFor, NETWORK_MAP } = require('./hub/config_envelope.js');
const { getLogger } = require('../observability/logger.js');
const { installMethods } = require('../utils/install_methods.js');
const { cloneConfig, documentIsHidden, initSharedPolling } = require('./hub/shared_state.js');
const log = getLogger('xchain-sdk:hub');

const DISCOVERY_CACHE_TTL = 60000;
const discoveryCache = new Map();
const discoveryMethods = new WeakMap();
const pollGroups = new Map();
let privatePollId = 0;
let discoveryMethodId = 0;
let uncachedDiscovery = null;
let sharedDiscoveryMethod = null;

function discoveryKey(hub) {
    if (!hub || hub.apiKey || !Array.isArray(hub.urls) || hub.urls.length === 0 ||
        typeof hub.getDiscoveryConfig !== 'function') return null;
    let pool = hub._pool || {};
    if (pool.httpAgent || pool.httpsAgent || pool.ca) return null;
    let methodId = discoveryMethods.get(hub.getDiscoveryConfig);
    if (!methodId) {
        methodId = ++discoveryMethodId;
        discoveryMethods.set(hub.getDiscoveryConfig, methodId);
    }
    return methodId + '\n' + hub.timeout + '\n' + hub.urls.join('\n');
}

function snapshotDiscovery(hub, configs) {
    return {
        configs: cloneConfig(configs),
        lastFetch: hub.lastFetch,
        lastSeq: hub.lastSeq,
        lastWatermark: hub.lastWatermark,
        lastGoodIdx: hub._lastGoodIdx,
        watermarkEndpointIdx: hub._watermarkEndpointIdx
    };
}

function applyDiscoverySnapshot(hub, snapshot) {
    hub.configs = cloneConfig(snapshot.configs);
    hub.lastFetch = snapshot.lastFetch;
    hub.lastSeq = snapshot.lastSeq;
    hub.lastWatermark = snapshot.lastWatermark;
    hub._lastGoodIdx = snapshot.lastGoodIdx;
    hub._watermarkEndpointIdx = snapshot.watermarkEndpointIdx;
    return hub.configs;
}

function liveHubs(group) {
    let hubs = [];
    for (const ref of Array.from(group.refs)) {
        let hub = ref.deref();
        if (hub) hubs.push(hub);
        else group.refs.delete(ref);
    }
    return hubs;
}

function updateGroupTimers(group, timer) {
    group.timer = timer;
    for (const hub of liveHubs(group)) hub._pollTimer = timer;
}

function destroyPollGroup(group) {
    if (group.timer) clearInterval(group.timer);
    updateGroupTimers(group, null);
    if (group.visibilityHandler && typeof document !== 'undefined' && document.removeEventListener)
        document.removeEventListener('visibilitychange', group.visibilityHandler);
    pollGroups.delete(group.key);
}

async function pollGroup(group) {
    if (group.inFlight || documentIsHidden()) return;
    let hubs = liveHubs(group);
    if (hubs.length === 0) {
        destroyPollGroup(group);
        return;
    }

    group.inFlight = true;
    try {
        let leader = hubs[0];
        await sharedDiscovery(leader, true);
        for (let i = 1; i < hubs.length; i++)
            await sharedDiscovery(hubs[i]);
        for (const hub of hubs) {
            try {
                if (hub._pollCallback) hub._pollCallback(hub.configs);
            } catch (err) {
                log.warn('Hub poll callback failed:', err);
            }
        }
    } catch (err) {
        log.warn('Hub poll failed:', err);
    } finally {
        group.inFlight = false;
    }
}

function startGroupTimer(group) {
    if (group.timer || documentIsHidden() || liveHubs(group).length === 0) return;
    let timer = setInterval(() => pollGroup(group), group.interval);
    if (timer.unref) timer.unref();
    updateGroupTimers(group, timer);
}

const pollFinalizer = typeof FinalizationRegistry === 'function'
    ? new FinalizationRegistry(({ groupKey, ref }) => {
        let group = pollGroups.get(groupKey);
        if (!group) return;
        group.refs.delete(ref);
        if (liveHubs(group).length === 0) destroyPollGroup(group);
    })
    : null;


class HubConnector {

    constructor(options = {}) {
        this.timeout = options.timeout || 5000;

        // The hub client posts through bare `axios.post`, with no
        // pooled client of its own, so it needs the injected agents handed to
        // it explicitly. Missing this would have left hub traffic going direct
        // while explorer and encoder traffic was proxied, which is the worst
        // of both: the toggle looks like it works and one lane still leaks.
        this._pool = options.pool || {};

        // Optional hub API key: getallconfigs is in the hub's sensitive-read
        // tier (its response carries service DB credentials) and 401s without
        // a key once the hub operator sets HUB_API_KEY. Public zero-config
        // SDK users don't hold a key and should not call getallconfigs against
        // a keyed hub; operators/mesh services pass options.hubApiKey (or set
        // HUB_API_KEY in a Node environment). Guarded for browser bundles
        // where process is undefined.
        this.apiKey = options.hubApiKey ||
            Config.env.hubApiKey() || '';

        // Multi-endpoint support: hubValidators takes priority over hubUrl:hubPort
        if(options.hubValidators && Array.isArray(options.hubValidators) && options.hubValidators.length > 0){
            this.urls = options.hubValidators.map(e => hasHttpScheme(e) ? e : 'http://' + e);
        } else {
            let hubUrl  = options.hubUrl || 'localhost';
            let hubPort = options.hubPort || 10000;
            this.urls = [hasHttpScheme(hubUrl) ? hubUrl : 'http://' + hubUrl + ':' + hubPort];
        }

        // Backward compat: this.url points to the first endpoint
        this.url = this.urls[0];

        // Sticky-last-good endpoint: start each call at the last endpoint that
        // answered, so a degraded first endpoint isn't retried first every call
        // (which would cost the full timeout per call before falling back).
        this._lastGoodIdx = 0;

        // Parsed config cache
        this.configs    = null;
        this.lastFetch  = null;
        // Last committed hub config sequence (from getallconfigs { configs, seq });
        // 0 against an older hub that returns the bare map.
        this.lastSeq    = 0;
        // Config high-water mark (epoch seconds) echoed from getallconfigs; sent
        // back as `since_updated_at` so the hub returns only rows changed since
        // the previous poll. 0 (initial, and after any restart) requests the full
        // tree; also stays 0 against an older hub that doesn't report a watermark.
        this.lastWatermark = 0;
        // Endpoint index the cursor was obtained from. A wall-clock since_updated_at
        // cursor is only valid against the hub that produced it (each hub stamps
        // updated_at = NOW() at its own apply time), so a poll answered by any other
        // endpoint asks for the full tree and replaces the cache instead of merging.
        this._watermarkEndpointIdx = null;

        // Polling
        this.pollInterval = options.hubPollInterval || 60000; // 60 seconds
        this._pollTimer   = null;
        initSharedPolling(this);
    }

    // Ping the hub (tries each endpoint in order)
    async ping() {
        let payload = {
            jsonrpc: '2.0',
            method:  'ping',
            id:      1
        };

        for(let i = 0; i < this.urls.length; i++){
            let idx = (this._lastGoodIdx + i) % this.urls.length;
            let url = this.urls[idx];
            try {
                let response = await axios.post(url, payload, { timeout: this.timeout, ...agentOptsFor(url, this._pool) });
                if(response.data && response.data.result){
                    this._lastGoodIdx = idx;
                    return true;
                }
            } catch (err) {
                // Try next endpoint
            }
        }
        return false;
    }

    // Fetch per-capability MIN_STAKE thresholds from the hub (tries each
    // endpoint in order). Returns the array of { capability, min_stake,
    // disabled } rows, or null when no endpoint answered. Capabilities are
    // global governance config, so this is not chain-scoped.
    async getCapabilityThresholds() {
        let payload = {
            jsonrpc: '2.0',
            method:  'getcapabilitythresholds',
            id:      1
        };

        for(let i = 0; i < this.urls.length; i++){
            let idx = (this._lastGoodIdx + i) % this.urls.length;
            let url = this.urls[idx];
            try {
                let response = await axios.post(url, payload, { timeout: this.timeout, ...agentOptsFor(url, this._pool) });
                let result = response.data && response.data.result;
                if(result && Array.isArray(result.thresholds)){
                    this._lastGoodIdx = idx;
                    return result.thresholds;
                }
            } catch (err) {
                // Try next endpoint
            }
        }
        return null;
    }

    // Extract service endpoints for a given network from the hub config
    // Returns { encoderUrl, encoderPort, explorerUrl, explorerPort } or null fields
    extractServiceEndpoints(network) {
        if (!this.configs || !network) return {};

        let netMap = NETWORK_MAP[network];
        if (!netMap) return {};

        let coinConfig = this.configs[netMap.coin];
        if (!coinConfig) return {};

        let networkConfig = coinConfig[netMap.network];
        if (!networkConfig) return {};

        let endpoints = {};

        // Extract encoder endpoint
        let encoderConfig = networkConfig['xchain-encoder'];
        if (encoderConfig) {
            if (encoderConfig.host)         endpoints.encoderUrl  = encoderConfig.host;
            if (encoderConfig.port)         endpoints.encoderPort = parseInt(encoderConfig.port);
            if (encoderConfig.service_port) endpoints.encoderPort = parseInt(encoderConfig.service_port);
        }

        // Extract explorer endpoint (explorer is typically shared across networks)
        // Check network-specific first, then fall back to top-level
        let explorerConfig = networkConfig['xchain-explorer'];
        if (!explorerConfig) {
            // Explorer may be registered as a shared service under any coin/network
            for (let coin in this.configs) {
                for (let net in this.configs[coin]) {
                    if (this.configs[coin][net]['xchain-explorer']) {
                        explorerConfig = this.configs[coin][net]['xchain-explorer'];
                        break;
                    }
                }
                if (explorerConfig) break;
            }
        }
        if (explorerConfig) {
            if (explorerConfig.host)         endpoints.explorerUrl  = explorerConfig.host;
            if (explorerConfig.port)         endpoints.explorerPort = parseInt(explorerConfig.port);
            if (explorerConfig.service_port) endpoints.explorerPort = parseInt(explorerConfig.service_port);
        }

        return endpoints;
    }

    // Start polling for config updates
    startPolling(callback) {
        if (this._pollGroupKey) return;
        this._pollCallback = callback || null;

        let sharedKey = discoveryKey(this);
        let groupKey = (sharedKey || ('private:' + (++privatePollId))) + '\n' + this.pollInterval;
        let group = pollGroups.get(groupKey);
        if (!group) {
            group = {
                key: groupKey,
                interval: this.pollInterval,
                refs: new Set(),
                timer: null,
                inFlight: false,
                visibilityHandler: null
            };
            if (typeof document !== 'undefined' && document.addEventListener) {
                group.visibilityHandler = () => {
                    if (documentIsHidden()) {
                        if (group.timer) clearInterval(group.timer);
                        updateGroupTimers(group, null);
                    } else {
                        startGroupTimer(group);
                    }
                };
                document.addEventListener('visibilitychange', group.visibilityHandler);
            }
            pollGroups.set(groupKey, group);
        }

        let ref = typeof WeakRef === 'function' ? new WeakRef(this) : { deref: () => this };
        this._pollGroupKey = groupKey;
        this._pollRef = ref;
        group.refs.add(ref);
        if (pollFinalizer) pollFinalizer.register(this, { groupKey, ref }, ref);
        startGroupTimer(group);
        this._pollTimer = group.timer;
    }

    // Stop polling
    stopPolling() {
        let group = this._pollGroupKey && pollGroups.get(this._pollGroupKey);
        if (pollFinalizer && this._pollRef) pollFinalizer.unregister(this._pollRef);
        if (group && this._pollRef) group.refs.delete(this._pollRef);
        this._pollTimer = null;
        this._pollCallback = null;
        this._pollGroupKey = null;
        this._pollRef = null;
        if (group && liveHubs(group).length === 0) destroyPollGroup(group);
    }

}

async function sharedDiscovery(hub, force = false) {
    let key = discoveryKey(hub);
    let fetchDiscovery = () => hub.getDiscoveryConfig === sharedDiscoveryMethod
        ? uncachedDiscovery.call(hub)
        : hub.getDiscoveryConfig();
    if (!key) return fetchDiscovery();

    let now = Date.now();
    let entry = discoveryCache.get(key);
    if (entry && (entry.pending || (!force && entry.expiresAt > now))) {
        let snapshot = await entry.promise;
        return applyDiscoverySnapshot(hub, snapshot);
    }

    entry = { pending: true, expiresAt: 0, promise: null };
    entry.promise = fetchDiscovery().then((configs) => {
        let snapshot = snapshotDiscovery(hub, configs);
        entry.pending = false;
        entry.expiresAt = Date.now() + DISCOVERY_CACHE_TTL;
        return snapshot;
    }).catch((err) => {
        if (discoveryCache.get(key) === entry) discoveryCache.delete(key);
        throw err;
    });
    discoveryCache.set(key, entry);
    let snapshot = await entry.promise;
    return applyDiscoverySnapshot(hub, snapshot);
}

installMethods(HubConnector.prototype, require('./hub/config_sync.js'));
uncachedDiscovery = HubConnector.prototype.getDiscoveryConfig;
sharedDiscoveryMethod = function () {
    if (!this._shareDiscovery) return uncachedDiscovery.call(this);
    return sharedDiscovery(this);
};
HubConnector.prototype.getDiscoveryConfig = sharedDiscoveryMethod;

module.exports = HubConnector;
