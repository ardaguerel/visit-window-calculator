/*
 * Writes the whole page into one HTML file that works offline:
 *   node tools/build-single-file.js   ->   share/visit-window-calculator-<version>-<date>.html
 * An older file in share/ is replaced.
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const VERSION = require('../js/version.js');

const ROOT = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(ROOT, name), 'utf8').replace(/\r\n/g, '\n');
const fileName = `visit-window-calculator-${VERSION.number}-${VERSION.date}.html`;

function build() {
  const html = read('index.html')
    .replace('<html lang="en">', () => '<html lang="en" data-single>')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, name) => `<style>\n${read(name)}</style>`)
    .replace(/<script src="([^"]+)"><\/script>/g, (m, name) => {
      const code = read(name);
      if (/<\/script/i.test(code)) throw new Error(`${name} contains a closing script tag`);
      return `<script>\n${code}</script>`;
    });
  const left = html.match(/<script[^>]* src=|<link[^>]* href="(?!data:)[^"]*"/);
  if (left) throw new Error(`still loads another file: ${left[0]}`);
  return html;
}

if (require.main === module) {
  const dir = path.join(ROOT, 'share');
  fs.mkdirSync(dir, { recursive: true });
  for (const old of fs.readdirSync(dir)) if (/^visit-window-calculator-.*\.html$/.test(old)) fs.unlinkSync(path.join(dir, old));
  fs.writeFileSync(path.join(dir, fileName), build());
  console.log(`written: share/${fileName}`);
}

module.exports = { build, fileName };
