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
 * XChain Platform SDK - WebSocket Client
 *
 * Real-time event client wrapping the xchain-explorer WebSocket API.
 * Mirrors the ExplorerClient pattern: connection management,
 * subscription API, event dispatch, reconnection with catch-up.
 *
 ********************************************************************/

const { SDKExplorerError } = require('../../utils/errors.js');
const { coinPrefix } = require('../../utils/endpoints.js');
const { WS_OPEN, WS_SCHEMA_VERSION, COIN_PREFIX_MAP } = require('./socket_constants.js');
const catchUp = require('./catch_up.js');
const pacing  = require('./pacing.js');
const onceKeys = require('./once_keys.js');
const subscriptions = require('./subscriptions.js');
const ACTION_STATE = Symbol('actionState');
function canonicalActionIndex(raw) {
    if (raw === null || raw === undefined) return null;
    const index = String(raw);
    return /^[0-9]+$/.test(index) ? index : null;
}
function actionChannelEntries(channels, params) {
    const entries = new Map();
    if (!Array.isArray(channels)) return entries;
    for (const channel of channels) {
        if (channel !== 'actions' && channel !== 'address') continue;
        for (const entity of onceKeys.keysOf(channel, params)) {
            const key = channel + ':' + entity.id;
            entries.set(key, { channel, id: entity.id, params: params || {} });
        }
    }
    return entries;
}
function actionParties(msg) {
    const data = msg.data || {};
    if (!Object.prototype.hasOwnProperty.call(data, 'source') || !Array.isArray(data.destinations)) return null;
    const parties = new Set();
    if (data.source) parties.add(onceKeys.addressId(data.source));
    for (const address of data.destinations)
        if (address) parties.add(onceKeys.addressId(address));
    return parties;
}
function actionMatches(entry, msg, parties) {
    const types = entry.params && entry.params.types;
    const data = msg.data || {};
    if (Array.isArray(types) && Object.prototype.hasOwnProperty.call(data, 'action') &&
        !types.includes(data.action) && !types.includes(msg.type)) return false;
    return entry.channel !== 'address' || parties === null || parties.has(entry.id);
}
function activeActionChannels(client) {
    const active = new Map();
    for (const sub of client['_subscriptions'] || []) {
        for (const [key, entry] of actionChannelEntries(sub.channels, sub.params)) {
            if (sub.spent && sub.spent[key]) continue;
            if (!active.has(key)) active.set(key, []);
            active.get(key).push(entry);
        }
    }
    return active;
}
function matchingActionChannels(client, msg) {
    const active = activeActionChannels(client);
    const current = msg.catch_up === true && client['_catchUp'] && client['_catchUp'].current;
    if (current && !client['_catchUp'].lateFrames) {
        const replayed = actionChannelEntries(current.sub.channels, current.sub.params);
        for (const key of active.keys()) if (!replayed.has(key)) active.delete(key);
    }
    const parties = actionParties(msg);
    for (const [key, entries] of active)
        if (!entries.some(entry => actionMatches(entry, msg, parties))) active.delete(key);
    return active;
}
function actionState(client) {
    if (!client[ACTION_STATE])
        client[ACTION_STATE] = { registrations: [], deliveries: null, unclaimed: new Map() };
    return client[ACTION_STATE];
}
function bindActionChannels(client, channels, params) {
    const entries = actionChannelEntries(channels, params);
    if (entries.size === 0) return;
    const state = actionState(client);
    const record = state.registrations[state.registrations.length - 1];
    if (!record) {
        for (const [key, entry] of entries) state.unclaimed.set(key, entry);
        return;
    }
    record.bound = true;
    for (const [key, entry] of entries) record.channels.set(key, entry);
}
function clearChannelDeliveries(client, keys) {
    const deliveries = actionState(client).deliveries;
    if (!deliveries) return;
    for (const [index, channels] of deliveries) {
        for (const key of keys) channels.delete(key);
        if (channels.size === 0) deliveries.delete(index);
    }
}
function cleanUnsubscribedChannels(client, channels, params) {
    const requested = actionChannelEntries(channels, params);
    if (requested.size === 0) return;
    const active = new Set(activeActionChannels(client).keys());
    const removed = new Set([...requested.keys()].filter(key => !active.has(key)));
    if (removed.size === 0) return;
    const state = actionState(client);
    for (const record of state.registrations)
        for (const key of removed) record.channels.delete(key);
    for (const key of removed) state.unclaimed.delete(key);
    clearChannelDeliveries(client, removed);
}
function actionDelivery(client, msg) {
    const state = actionState(client);
    if (msg.type === 'REORG') {
        const firstInvalid = canonicalActionIndex(msg.data && msg.data.first_invalid_action_index);
        if (!state.deliveries || firstInvalid === null) state.deliveries = null;
        else for (const index of state.deliveries.keys())
            if (BigInt(index) >= BigInt(firstInvalid)) state.deliveries.delete(index);
        return null;
    }
    if (msg.type !== 'NEW_ACTION') return null;
    const index = canonicalActionIndex(msg.data && msg.data.action_index);
    if (index === null) return null;
    if (!state.deliveries) state.deliveries = new Map();
    if (!state.deliveries.has(index)) state.deliveries.set(index, new Map());
    return state.deliveries.get(index);
}
function deliverOnce(delivery, channel, callback, msg) {
    let callbacks = delivery.get(channel);
    if (!callbacks) {
        callbacks = new Set();
        delivery.set(channel, callbacks);
    }
    if (callbacks.has(callback)) return;
    callbacks.add(callback);
    try { callback(msg); } catch (e) {}
}
function dispatchActionHandlers(client, msg, delivery) {
    const handlers = client['_handlers'].NEW_ACTION;
    if (!handlers) return;
    if (!delivery) {
        for (const callback of handlers.slice()) {
            try { callback(msg); } catch (e) {}
        }
        return;
    }
    const state = actionState(client);
    const records = state.registrations.slice();
    if (records.length === 0) {
        for (const callback of handlers.slice())
            deliverOnce(delivery, 'unbound:NEW_ACTION', callback, msg);
        return;
    }
    if (msg.catch_up === true && client['_catchUp'] && client['_catchUp'].lateFrames) {
        for (const callback of handlers.slice())
            deliverOnce(delivery, 'late:NEW_ACTION', callback, msg);
        return;
    }
    const matches = matchingActionChannels(client, msg);
    for (const record of records) {
        if (!state.registrations.includes(record)) continue;
        if (!record.bound) {
            deliverOnce(delivery, 'unbound:NEW_ACTION', record.callback, msg);
            continue;
        }
        for (const key of record.channels.keys()) {
            if (matches.has(key)) deliverOnce(delivery, key, record.callback, msg);
            if (!state.registrations.includes(record)) break;
        }
    }
}
// Envelope schema gate: the server stamps every frame with schema_version.
// If it speaks a NEWER envelope schema than this SDK build understands,
// payload shapes may have changed; warn once per connection instead of
// silently mis-parsing (mirrors the explorer's own bundled browser client,
// src/content/js/xchain-ws.js). Do not fail closed: parsing continues.
function warnOnSchemaMismatch(client, msg) {
    if (msg.schema_version !== undefined && msg.schema_version > WS_SCHEMA_VERSION && !client._schemaWarned) {
        client._schemaWarned = true;
        const mismatch = { serverSchemaVersion: msg.schema_version, clientSchemaVersion: WS_SCHEMA_VERSION };
        if (client.hooks.onWsSchemaMismatch) {
            try { client.hooks.onWsSchemaMismatch(mismatch); } catch (e) {}
        }
        if (client._handlers['schema_mismatch']) {
            for (const cb of client._handlers['schema_mismatch']) {
                try { cb(mismatch); } catch (e) {}
            }
        }
    }
}

// The client state system frames carry: the server info, the catch-up flag, and a
// spent once subscription, whose key is marked so a reconnect does not arm it again
// (once_keys.js). Every frame still reaches the handlers afterwards.
function noteSystemFrame(client, msg) {
    if (msg.type === 'WELCOME') client.serverInfo = msg.data;
    if (msg.type === 'CATCH_UP_COMPLETE') client.catchingUp = false;
    if (msg.catch_up && !client.catchingUp) client.catchingUp = true;
    if (onceKeys.isOnceSpendFrame(msg)) onceKeys.noteOnceSpent(client, msg.data);
}

module.exports = {
    // Internal methods
    onMessage(msg) {
        warnOnSchemaMismatch(this, msg);
        // Track action indexes for catch-up. WELCOME seeds only an unset cursor, and a
        // reconnect replay holds it until every queued catch-up closes (catch_up.js).
        catchUp.trackCursor(this, msg);
        noteSystemFrame(this, msg);
        // A COMPLETE or an error carrying the pending catch-up's id moves the reconnect on.
        if (this._catchUp && (msg.type === 'CATCH_UP_COMPLETE' || msg.type === 'error')) {
            catchUp.answerCatchUp(this, msg);
        }
        // A frame dropped over the message rate is sent again, a pending request under its
        // own id so its promise settles on the real answer (pacing.js answerRateLimited).
        const retried = pacing.answerRateLimited(this, msg);
        // Resolve pending request-response (unless it was just sent again above)
        if (!retried && msg.id && Object.prototype.hasOwnProperty.call(this._pending, msg.id)) {
            const pending = this._pending[msg.id];
            clearTimeout(pending.timeout);
            delete this._pending[msg.id];
            if (msg.type === 'error') {
                const error = msg.data && typeof msg.data === 'object' ? msg.data : {};
                pending.reject(new SDKExplorerError(error.code || 'EXPLORER_NETWORK', error.message || 'Server returned an error frame without details'));
            } else {
                pending.resolve(msg);
            }
        }
        // Dispatch hooks
        if (this.hooks.onWsMessage) {
            try { this.hooks.onWsMessage(msg); } catch (e) {}
        }
        const delivery = actionDelivery(this, msg);
        // Dispatch to registered handlers
        if (msg.type === 'NEW_ACTION') {
            dispatchActionHandlers(this, msg, delivery);
        } else if (msg.type && Array.isArray(this._handlers[msg.type])) {
            const handlers = this._handlers[msg.type].slice(); // copy to avoid mutation during iteration
            for (const cb of handlers) {
                try { cb(msg); } catch (e) {}
            }
        }
        // Wildcard handlers
        if (this._handlers['*']) {
            for (const cb of this._handlers['*']) {
                try { cb(msg); } catch (e) {}
            }
        }
    },
    subscribe(channels, params) {
        const answer = subscriptions.subscribe.call(this, channels, params);
        bindActionChannels(this, channels, params);
        return answer;
    },
    unsubscribe(channels, params) {
        const answer = subscriptions.unsubscribe.call(this, channels, params);
        cleanUnsubscribedChannels(this, channels, params);
        return answer;
    },
    on(type, callback) {
        subscriptions.on.call(this, type, callback);
        if (type !== 'NEW_ACTION') return;
        const state = actionState(this);
        const record = { callback, channels: new Map(state.unclaimed), bound: state.unclaimed.size > 0 };
        state.unclaimed.clear();
        state.registrations.push(record);
    },
    off(type, callback) {
        subscriptions.off.call(this, type, callback);
        if (type !== 'NEW_ACTION') return;
        const state = actionState(this);
        state.registrations = state.registrations.filter(record => record.callback !== callback);
        if (!state.deliveries) return;
        for (const channels of state.deliveries.values()) {
            for (const callbacks of channels.values()) callbacks.delete(callback);
        }
    },
    // Queue a message for the server, paced under the server's message rate
    // (websocket/pacing.js); under the rate it still goes out synchronously.
    send(data) {
        if (this.ws && this.ws.readyState === WS_OPEN) {
            pacing.sendPaced(this, data);
        }
    },
    sendWithResponse(id, msg, timeoutMs) {
        timeoutMs = timeoutMs || 10000;
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                delete this._pending[id];
                reject(new SDKExplorerError('WS_TIMEOUT', 'No response for request id: ' + id));
            }, timeoutMs);

            // The message is kept so a RATE_LIMITED refusal can send it again (onMessage).
            this._pending[id] = { resolve, reject, timeout: timer, msg, retries: 0 };
            this.send(msg);
        });
    },
    rejectAllPending(reason) {
        for (const id of Object.keys(this._pending)) {
            const p = this._pending[id];
            clearTimeout(p.timeout);
            p.reject(new SDKExplorerError('WS_CONNECTION_CLOSED', reason));
            delete this._pending[id];
        }
    },
    reconnect() {
        if (this.intentionalClose) return;
        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
            this.emit('connection_lost', {});
            return;
        }

        const attempt = this.reconnectAttempts++;
        const delay = Math.min(
            this.maxDelay,
            this.baseDelay * Math.pow(this.backoffFactor, attempt)
        ) + Math.floor(Math.random() * 1000);

        if (this.hooks.onWsReconnect) {
            try { this.hooks.onWsReconnect({ attempt: attempt + 1, delay }); } catch (e) {}
        }

        // Kept so disconnect() can cancel it (clearReconnectTimer).
        this._reconnectTimer = setTimeout(async () => {
            this._reconnectTimer = null;
            // Backstop when the timer was not cleared: connect() would clear the flag and revive the client.
            if (this.intentionalClose) return;
            try {
                await this.connect();
                if (this.intentionalClose) return;
                this.resubscribe();
            } catch (e) {
                // A refused or closed-before-WELCOME attempt rejects connect() once and the
                // socket's close handler does not reconnect before WELCOME, so this is the
                // only place that schedules the next attempt (exactly one per failure). It
                // ends in 'connection_lost' once maxReconnectAttempts is reached.
                this.reconnect();
            }
        }, delay);
    },
    // Advance the catch-up cursor to `raw` when it is higher, comparing as BigInt so
    // two consecutive indices above 2^53 stay distinct. Stores the wire's own decimal
    // string: nothing here converts to Number, and nothing serializes a BigInt (which
    // JSON.stringify throws on). A value that is not a non-negative integer literal is
    // not a cursor and is ignored, which also absorbs null/undefined.
    advanceCursor(raw) {
        if (raw === null || raw === undefined) return;
        const val = String(raw);
        if (!/^[0-9]+$/.test(val)) return;
        if (this.lastActionIndex === null || BigInt(val) > BigInt(this.lastActionIndex))
            this.lastActionIndex = val;
    },
    // Replay every tracked subscription after a reconnect, sending the catch-ups one at a
    // time because the server refuses an overlapping one (catch_up.js).
    resubscribe() {
        catchUp.resubscribe(this);
    },
    startPing() {
        this.stopPing();
        this._pingTimer = setInterval(() => {
            this.send({ action: 'ping' });
        }, this._pingIntervalMs);
    },
    stopPing() {
        if (this._pingTimer) {
            clearInterval(this._pingTimer);
            this._pingTimer = null;
        }
    },
    emit(type, data) {
        const msg = { type, timestamp: Date.now(), data };
        if (this._handlers[type]) {
            for (const cb of this._handlers[type]) {
                try { cb(msg); } catch (e) {}
            }
        }
    },

    deriveCoinPrefix(network) {
        if (!network) return 'BTC';
        // Resolve through the same strict lookup the explorer client uses, so
        // both clients accept and refuse exactly the same network strings.
        let prefix = coinPrefix(network);
        if (!prefix)
            throw new SDKExplorerError('INVALID_NETWORK', 'Unknown network: ' + network + '. Valid: ' + Object.keys(COIN_PREFIX_MAP).join(', '), { network });
        return prefix;
    }
};
