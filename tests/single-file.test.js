const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const VERSION = require('../js/version.js');
const V = require('../js/schedule.js');
const { build, fileName } = require('../tools/build-single-file.js');

const file = (name) => path.join(__dirname, '..', name);

test('version: same number in package.json, real date, listed in the README', () => {
  assert.equal(VERSION.number, require('../package.json').version);
  assert.ok(V.isIso(VERSION.date));
  assert.ok(fs.readFileSync(file('README.md'), 'utf8').includes(`**${VERSION.number}** (${VERSION.date})`));
});

test('one-file version is the only one in share/ and matches the sources', () => {
  assert.deepEqual(fs.readdirSync(file('share')), [fileName]);
  assert.equal(fs.readFileSync(file(`share/${fileName}`), 'utf8').replace(/\r\n/g, '\n'), build());
});
