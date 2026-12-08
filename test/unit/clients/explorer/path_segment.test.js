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

const { expect } = require('chai');
const { seg } = require('../../../../src/clients/explorer/path_segment.js');
const { SDKValidationError } = require('../../../../src/utils/errors.js');

const FREE_TEXT_TICK = '$$$$$$$$$$$78324%@##*(@#';
const VALUES = ['SAT', 0, 12, FREE_TEXT_TICK, 'one/two three'];

describe('explorer path segment', function () {
    it('returns plain ticks and numbers as strings', function () {
        expect(seg('SAT')).to.equal('SAT');
        expect(seg(12)).to.equal('12');
        expect(seg(0)).to.equal('0');
        expect(seg('0')).to.equal('0');
    });

    it('percent-encodes reserved characters in a free-text tick', function () {
        const encoded = seg(FREE_TEXT_TICK);
        expect(encoded).to.include('%24').and.include('%25');
        expect(encoded).to.include('%40').and.include('%23');
        expect(encoded).to.not.include('$').and.not.include('%@').and.not.include('#');
        expect(seg('TDOGE $$$#%@')).to.equal('TDOGE%20%24%24%24%23%25%40');
    });

    it('keeps slashes and spaces within one path segment', function () {
        expect(seg('one/two three')).to.equal('one%2Ftwo%20three');
    });

    it('rejects missing values', function () {
        expect(() => seg(undefined)).to.throw(SDKValidationError, 'path segment is required');
        expect(() => seg(null)).to.throw(SDKValidationError, 'path segment is required');
        expect(() => seg('')).to.throw(SDKValidationError, 'path segment is required');
    });

    it('round-trips every supported input through URI decoding', function () {
        for (const value of VALUES) {
            expect(decodeURIComponent(seg(value))).to.equal(String(value));
        }
    });
});
