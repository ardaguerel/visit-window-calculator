/*
 * Turkish public holidays (resmî tatiller).
 *
 * Fixed-date holidays: Law No. 2429 on National Holidays and General Holidays
 * (Ulusal Bayram ve Genel Tatiller Hakkında Kanun), as amended.
 * Religious holidays (Ramazan / Kurban Bayramı) follow the lunar calendar and are
 * taken from the Diyanet İşleri Başkanlığı "Dinî Günler" calendar for each year.
 *
 * Arefe days and 28 October are half days (afternoon off) for the public sector.
 * Government-declared administrative leave (idari izin) is NOT included: it is not a
 * statutory holiday and may not apply to private sites. Add it as a site closure.
 *
 * To add a year: append its religious holidays to RELIGIOUS below, then extend
 * COVERED. Keep entries verified against the Diyanet calendar.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TR_HOLIDAYS = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var COVERED = { from: 2025, to: 2027 };

  var FIXED = [
    { md: '01-01', type: 'full', en: "New Year's Day", tr: 'Yılbaşı' },
    { md: '04-23', type: 'full', en: 'National Sovereignty and Children\'s Day', tr: 'Ulusal Egemenlik ve Çocuk Bayramı' },
    { md: '05-01', type: 'full', en: 'Labour and Solidarity Day', tr: 'Emek ve Dayanışma Günü' },
    { md: '05-19', type: 'full', en: 'Commemoration of Atatürk, Youth and Sports Day', tr: 'Atatürk\'ü Anma, Gençlik ve Spor Bayramı' },
    { md: '07-15', type: 'full', en: 'Democracy and National Unity Day', tr: 'Demokrasi ve Millî Birlik Günü' },
    { md: '08-30', type: 'full', en: 'Victory Day', tr: 'Zafer Bayramı' },
    { md: '10-28', type: 'half', en: 'Republic Day eve (half day)', tr: 'Cumhuriyet Bayramı arifesi (yarım gün)' },
    { md: '10-29', type: 'full', en: 'Republic Day', tr: 'Cumhuriyet Bayramı' }
  ];

  // [arefe, first day, number of days]
  var RELIGIOUS = {
    2025: { ramazan: ['2025-03-29', '2025-03-30', 3], kurban: ['2025-06-05', '2025-06-06', 4] },
    2026: { ramazan: ['2026-03-19', '2026-03-20', 3], kurban: ['2026-05-26', '2026-05-27', 4] },
    2027: { ramazan: ['2027-03-08', '2027-03-09', 3], kurban: ['2027-05-15', '2027-05-16', 4] }
  };

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function addDays(iso, n) {
    var p = iso.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  var map = {};
  Object.keys(RELIGIOUS).forEach(function (y) {
    var r = RELIGIOUS[y];
    [['ramazan', 'Ramadan Feast', 'Ramazan Bayramı'], ['kurban', 'Feast of Sacrifice', 'Kurban Bayramı']].forEach(function (k) {
      var e = r[k[0]];
      map[e[0]] = { type: 'half', en: k[1] + ' eve (half day)', tr: k[2] + ' arifesi (yarım gün)' };
      for (var i = 0; i < e[2]; i++) {
        map[addDays(e[1], i)] = { type: 'full', en: k[1] + ' day ' + (i + 1), tr: k[2] + ' ' + (i + 1) + '. gün' };
      }
    });
  });

  /** Returns {type:'full'|'half', en, tr} or null for an ISO date (YYYY-MM-DD). */
  function lookup(iso) {
    if (map[iso]) return map[iso];
    var md = iso.slice(5);
    for (var i = 0; i < FIXED.length; i++) if (FIXED[i].md === md) return FIXED[i];
    return null;
  }

  /** True if religious holidays for the year of this date are loaded. */
  function isCovered(iso) {
    var y = +iso.slice(0, 4);
    return y >= COVERED.from && y <= COVERED.to;
  }

  function list(year) {
    var out = [];
    var d = year + '-01-01';
    while (d.slice(0, 4) === String(year)) {
      var h = lookup(d);
      if (h) out.push({ date: d, type: h.type, en: h.en, tr: h.tr });
      d = addDays(d, 1);
    }
    return out;
  }

  return { lookup: lookup, isCovered: isCovered, covered: COVERED, list: list };
}));
