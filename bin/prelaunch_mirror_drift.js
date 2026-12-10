'use strict';

const fs = require('fs');
const path = require('path');
const { PRELAUNCH_SEED_SOURCES } = require('../src/protocol/prelaunch_seed_sources.js');
const { VALIDATOR_WIRE_FORMATS } = require('../src/protocol/validator_wire_actions.js');

function parseQuotedList(body, where) {
    const values = [];
    const re = /(['"])(.*?)\1/g;
    let match;
    while ((match = re.exec(body)) !== null) values.push(match[2]);
    const remainder = body.replace(re, '').replace(/[\s,]/g, '');
    if (remainder !== '')
        throw new Error('drift-gate: cannot read seed source list in ' + where);
    return values;
}

function parseSeedSources(text, where) {
    const row = /addGate\(\s*['"]prelaunch_seed_sources\.PRELAUNCH_SEED_SOURCES['"]\s*,\s*['"]constant['"]\s*,\s*\{([\s\S]*?)\}\s*\)/g;
    const hits = [...text.matchAll(row)];
    if (hits.length !== 1)
        throw new Error('drift-gate: expected exactly one PRELAUNCH_SEED_SOURCES gate row in ' + where
            + ', found ' + hits.length);
    const entries = {};
    const entry = /(['"])([^'"]+)\1\s*:\s*\[([^\]]*)\]/g;
    let match;
    while ((match = entry.exec(hits[0][1])) !== null) {
        if (Object.prototype.hasOwnProperty.call(entries, match[2]))
            throw new Error('drift-gate: duplicate PRELAUNCH_SEED_SOURCES key ' + match[2] + ' in ' + where);
        entries[match[2]] = parseQuotedList(match[3], where);
    }
    const remainder = hits[0][1].replace(entry, '').replace(/[\s,]/g, '');
    if (remainder !== '' || Object.keys(entries).length === 0)
        throw new Error('drift-gate: cannot read PRELAUNCH_SEED_SOURCES object in ' + where);
    return entries;
}

function sameValue(left, right) {
    return JSON.stringify(left) === JSON.stringify(right);
}

function loadIndexerWire(wirePath) {
    const resolved = require.resolve(wirePath);
    delete require.cache[resolved];
    return require(resolved).VALIDATOR_WIRE_FORMATS;
}

function checkPrelaunchMirrors(indexerRoot, say = console.log, warn = console.error) {
    const gatePath = path.join(indexerRoot, 'src', 'protocol_changes', 'gates_5.js');
    const wirePath = path.join(indexerRoot, 'src', 'consensus', 'gates', 'validator_wire_actions.js');
    if (!fs.existsSync(gatePath) || !fs.existsSync(wirePath)) {
        warn('drift-gate: indexer prelaunch gate sources are missing');
        return 1;
    }

    const indexerSeeds = parseSeedSources(fs.readFileSync(gatePath, 'utf8'), gatePath);
    const indexerWire = loadIndexerWire(wirePath);

    let failed = 0;
    if (!sameValue(indexerSeeds, PRELAUNCH_SEED_SOURCES)) {
        warn('drift-gate: PRELAUNCH_SEED_SOURCES differs between the indexer and SDK');
        failed = 1;
    }
    if (!sameValue(indexerWire, VALIDATOR_WIRE_FORMATS)) {
        warn('drift-gate: VALIDATOR_WIRE_FORMATS differs between the indexer and SDK');
        failed = 1;
    }
    if (!failed) say('drift-gate: prelaunch seed sources and validator wire formats in sync.');
    return failed;
}

module.exports = { parseSeedSources, checkPrelaunchMirrors };
