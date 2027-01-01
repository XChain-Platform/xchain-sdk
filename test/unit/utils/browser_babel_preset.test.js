'use strict';

const assert = require('assert');
const path = require('path');
const vm = require('vm');
const babel = require('@babel/core');
const manifest = require('../../../package.json');

describe('browser bundle arithmetic', function () {
    for (const command of ['build', 'build:dev']) {
        it(command + ' preserves BigInt exponentiation at runtime', function () {
            const presetName = manifest.scripts[command].match(/--presets \[ ([^\] ]+) \]/)[1];
            const root = path.resolve(__dirname, '../../..');
            const preset = presetName.startsWith('.') ? path.resolve(root, presetName)
                : require.resolve(presetName);
            const transformed = babel.transformSync('class Value { #amount = 2n; get() { return this.#amount ** 8n; } } module.exports = new Value().get();', {
                configFile: false, babelrc: false, presets: [preset],
            });
            const context = { module: { exports: null } };
            vm.runInNewContext(transformed.code, context);
            assert.strictEqual(context.module.exports, 256n);
        });
    }
});
