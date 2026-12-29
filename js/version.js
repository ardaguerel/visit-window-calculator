/*
 * Version and date, shown at the top and bottom of the page and used in the name of the one-file version.
 * Change both with every release, add a line under "Versions" in README.md, then run: node tools/build-single-file.js
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VWC_VERSION = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  return { number: '2.1.0', date: '2026-12-29' };
}));
