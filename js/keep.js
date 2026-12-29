/*
 * A second copy of the saved data for a page opened as a file (file://).
 * There Chrome sometimes loses what was written to localStorage: seen with Chrome 159 in December 2026 in about
 * one of seven reloads, also on an empty page, and not on a web address. IndexedDB kept everything in the same test.
 * On a web address this does nothing.
 */
(function (root) {
  'use strict';
  var on = location.protocol === 'file:' && !!root.indexedDB, base = null, channel = null;
  if (on && root.BroadcastChannel) { try { channel = new BroadcastChannel('vwc'); } catch (e) { /* other tabs are not told */ } }

  function open() {
    if (!base) base = new Promise(function (resolve, reject) {
      var r = indexedDB.open('vwc', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('saved'); };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
    });
    return base;
  }

  root.VWC_KEEP = {
    on: on,
    // calls done with { state, prefs } (texts) or null, after two seconds at the latest
    read: function (done) {
      var answered = false;
      function answer(v) { if (!answered) { answered = true; done(v || null); } }
      setTimeout(answer, 2000);
      open().then(function (db) {
        var r = db.transaction('saved').objectStore('saved').get('last');
        r.onsuccess = function () { answer(r.result); };
        r.onerror = function () { answer(null); };
      }).catch(function () { answer(null); });
    },
    write: function (state, prefs) {
      if (!on) return;
      if (channel) channel.postMessage(state);
      open().then(function (db) { db.transaction('saved', 'readwrite').objectStore('saved').put({ state: state, prefs: prefs }, 'last'); })
        .catch(function () { /* localStorage still has it */ });
    },
    // what another tab wrote
    listen: function (heard) { if (channel) channel.onmessage = function (e) { heard(e.data); }; }
  };
}(self));
