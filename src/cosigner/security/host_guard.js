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
 ********************************************************************/

'use strict';

const net = require('node:net');

function hostHeaderName(value) {
    if (typeof value !== 'string' || value.trim() === '' || value.includes(',')) return '';
    try {
        const parsed = new URL('http://' + value.trim());
        if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return '';
        return parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
    } catch {
        return '';
    }
}

function isLoopbackHostname(hostname) {
    if (hostname === 'localhost' || hostname === '::1') return true;
    return net.isIP(hostname) === 4 && hostname.split('.')[0] === '127';
}

// Refuse a request whose Host names anything but loopback, so a rebound DNS name
// cannot reach a listener that is only ever meant to be dialled on this machine.
function createLoopbackHostGuard() {
    return (req, res, next) => {
        const hostname = hostHeaderName(req.get('host'));
        if (isLoopbackHostname(hostname)) return next();
        return res.status(421).json({ approved: false, reason: 'HOST_NOT_ALLOWED' });
    };
}

module.exports = { hostHeaderName, isLoopbackHostname, createLoopbackHostGuard };
