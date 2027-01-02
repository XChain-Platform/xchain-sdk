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
 * XChain Platform SDK - Explorer fee quote reads
 *
 ********************************************************************/

'use strict';

function feeQuoteQuery({ action, params, source, feeOutputSats } = {}) {
    const query = new URLSearchParams();
    if (action !== undefined && action !== null) query.set('action', String(action));
    if (params !== undefined && params !== null)
        query.set('params', Array.isArray(params) ? params.join('|') : String(params));
    if (source !== undefined && source !== null) query.set('source', String(source));
    if (feeOutputSats !== undefined && feeOutputSats !== null)
        query.set('feeOutputSats', String(feeOutputSats));
    return query.toString();
}

module.exports = {
    async getFeeQuoteExact(request = {}, opts = {}) {
        return this.get('/feequoteexact?' + feeQuoteQuery(request), opts);
    },
};
