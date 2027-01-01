'use strict';

const presetEnv = require('@babel/preset-env');

// Preserve BigInt exponentiation while lowering syntax for the bundler parser.
function browserBabelPreset() {
    return { presets: [[presetEnv.default || presetEnv, {
        exclude: ['@babel/plugin-transform-exponentiation-operator'],
    }]] };
}

module.exports = browserBabelPreset;
