/*
 * Visit window logic. Pure functions, no DOM: used by the page and by the tests.
 * Dates are ISO strings (YYYY-MM-DD) and all arithmetic is done in UTC days,
 * so results never shift with the user's time zone or daylight saving.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./holidays-tr.js'));
  else root.VWC = factory(root.TR_HOLIDAYS);
}(typeof self !== 'undefined' ? self : this, function (HOL) {
  'use strict';

  var DAY_MS = 86400000;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isIso(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(toNum(s)); }
  function toNum(iso) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY_MS; }
  function toIso(n) {
    var d = new Date(n * DAY_MS);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function addDays(iso, n) { return toIso(toNum(iso) + n); }
  function diffDays(a, b) { return toNum(a) - toNum(b); } // a - b
  function weekday(iso) { return new Date(toNum(iso) * DAY_MS).getUTCDay(); } // 0 = Sunday

  /**
   * Classifies a date for scheduling.
   * @returns {{working:boolean, half:boolean, reason:string|null, holiday:object|null}}
   *   reason: 'weekend' | 'holiday' | 'closure' | 'half' | null
   */
  function dayInfo(iso, settings) {
    settings = settings || {};
    var closures = settings.closures || [];
    var dow = weekday(iso);
    var hol = HOL.lookup(iso);
    if (closures.indexOf(iso) !== -1) return { working: false, half: false, reason: 'closure', holiday: null };
    if (hol && hol.type === 'full') return { working: false, half: false, reason: 'holiday', holiday: hol };
    if (dow === 0 || (dow === 6 && !settings.saturdayWorking)) return { working: false, half: false, reason: 'weekend', holiday: hol };
    if (hol && hol.type === 'half') return { working: true, half: true, reason: 'half', holiday: hol };
    return { working: true, half: false, reason: null, holiday: null };
  }

  /**
   * Converts a protocol study day to an offset from the anchor date.
   * 'day1': the anchor is Day 1 and there is no Day 0 (Day -1 is the day before Day 1).
   * 'day0': the anchor is Day 0.
   */
  function studyDayOffset(day, convention) {
    if (convention === 'day0') return day;
    return day > 0 ? day - 1 : day;
  }

  /** Nearest working day to target inside [target-minus, target+plus]; null if none. */
  function nearestWorkingDay(target, minus, plus, settings) {
    if (dayInfo(target, settings).working) return target;
    var preferLater = settings && settings.prefer === 'later';
    var max = Math.max(minus, plus);
    for (var k = 1; k <= max; k++) {
      var cands = preferLater ? [k, -k] : [-k, k];
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i];
        if ((c < 0 && -c > minus) || (c > 0 && c > plus)) continue;
        var d = addDays(target, c);
        if (dayInfo(d, settings).working) return d;
      }
    }
    return null;
  }

  /**
   * Computes every visit.
   * visit: {id, name, ref:'anchor'|<id of an EARLIER visit>, day:int, minus:int, plus:int, actual:'YYYY-MM-DD'|''}
   *   ref 'anchor' -> day is the protocol study day
   *   ref <visit>  -> day is the interval in days after that visit (actual date if entered, else planned)
   * settings: {anchorDate, convention:'day1'|'day0', saturdayWorking, prefer:'earlier'|'later', closures:[iso]}
   */
  function compute(visits, settings) {
    var byId = {};
    var results = [];
    var anchor = settings.anchorDate;
    var anchorOk = isIso(anchor);

    visits.forEach(function (v, idx) {
      var r = {
        id: v.id, index: idx, name: v.name, ref: v.ref, day: v.day,
        minus: Math.max(0, v.minus | 0), plus: Math.max(0, v.plus | 0),
        actual: isIso(v.actual) ? v.actual : '',
        target: null, earliest: null, latest: null, suggested: null,
        basis: null, targetInfo: null, suggestedInfo: null,
        actualInfo: null, deviation: null, flags: []
      };
      var base = null, offset = 0;

      if (!Number.isFinite(+v.day)) {
        r.flags.push('badDay');
      } else if (v.ref === 'anchor' || !v.ref) {
        if (!anchorOk) r.flags.push('noAnchor');
        else {
          base = anchor;
          if (settings.convention !== 'day0' && +v.day === 0) r.flags.push('day0');
          offset = studyDayOffset(+v.day, settings.convention);
          r.basis = 'anchor';
        }
      } else {
        var p = byId[v.ref];
        if (!p) r.flags.push('badRef');
        else if (!p.target) r.flags.push('refUnresolved');
        else {
          base = p.actual || p.target;
          r.basis = p.actual ? 'refActual' : 'refPlanned';
          offset = +v.day;
        }
      }

      if (base) {
        r.target = addDays(base, offset);
        r.earliest = addDays(r.target, -r.minus);
        r.latest = addDays(r.target, r.plus);
        r.targetInfo = dayInfo(r.target, settings);
        r.suggested = nearestWorkingDay(r.target, r.minus, r.plus, settings);
        if (!r.suggested) r.flags.push('noWorkingDay');
        else {
          r.suggestedInfo = dayInfo(r.suggested, settings);
          if (r.suggested !== r.target) r.flags.push('shifted');
          if (r.suggestedInfo.half) r.flags.push('halfDay');
        }
        if (!HOL.isCovered(r.earliest) || !HOL.isCovered(r.latest)) r.flags.push('holidaysUnknown');
      }

      if (r.actual && r.target) {
        r.actualInfo = dayInfo(r.actual, settings);
        r.deviation = diffDays(r.actual, r.target);
        if (r.actual < r.earliest) r.flags.push('early');
        else if (r.actual > r.latest) r.flags.push('late');
        else r.flags.push('inWindow');
      }

      byId[v.id] = r;
      results.push(r);
    });
    return results;
  }

  /** Days outside the window for an out-of-window actual date (0 if inside). */
  function daysOutside(r) {
    if (!r.actual || !r.target) return 0;
    if (r.actual < r.earliest) return diffDays(r.earliest, r.actual);
    if (r.actual > r.latest) return diffDays(r.actual, r.latest);
    return 0;
  }

  var _id = 0;
  function newId() { _id += 1; return 'v' + Date.now().toString(36) + _id.toString(36); }

  /**
   * Builds repeating visits, e.g. C2D1..C6D1 every 21 days.
   * opts: {pattern:'C{n}D1', startNumber, count, interval, minus, plus,
   *        chain:true -> first visit is `interval` days after opts.ref, each next one after the previous;
   *        chain:false -> fixed study days: firstDay, firstDay+interval, ...}
   */
  function generateRepeating(opts) {
    var out = [];
    var prevId = opts.ref || 'anchor';
    for (var i = 0; i < opts.count; i++) {
      var n = (opts.startNumber || 1) + i;
      var v = {
        id: newId(),
        name: String(opts.pattern || 'Visit {n}').replace(/\{n\}/g, n),
        minus: opts.minus | 0, plus: opts.plus | 0, actual: ''
      };
      if (opts.chain) { v.ref = prevId; v.day = opts.interval; prevId = v.id; }
      else { v.ref = 'anchor'; v.day = (opts.firstDay | 0) + i * opts.interval; }
      out.push(v);
    }
    return out;
  }

  function csvCell(s) {
    s = s == null ? '' : String(s);
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /** Semicolon-separated CSV with UTF-8 BOM (opens cleanly in Excel with Turkish locale). */
  function toCsv(results, headers, rowFn) {
    var lines = [headers.map(csvCell).join(';')];
    results.forEach(function (r) { lines.push(rowFn(r).map(csvCell).join(';')); });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }

  function icsText(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  function foldLine(line) {
    // RFC 5545: fold lines longer than 75 octets
    var out = [], bytes = 0, cur = '';
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var b = unescape(encodeURIComponent(ch)).length;
      if (bytes + b > 73 && cur) { out.push(cur); cur = ' '; bytes = 1; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n');
  }

  /** Short fixed code for a text (cyrb53). */
  function hash(s) {
    var a = 0xdeadbeef, b = 0x41c6ce57;
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  /**
   * One all-day event per visit on the actual date if entered, otherwise the suggested date.
   * opts: {label, anchorDate, describe(r) -> string, stamp: 'YYYYMMDDTHHMMSSZ', sequence}
   *
   * The UID tells a calendar which event it is. It is made from the label (study and subject) and the
   * visit, never from the visit date: a visit that moves keeps its UID, and two subjects never share one.
   * Without a label the anchor date takes its place. SEQUENCE grows with time, so the newest file wins.
   */
  function toIcs(results, opts) {
    var label = String(opts.label || '').trim().replace(/\s+/g, ' ').toLowerCase();
    var schedule = hash(label ? 'label:' + label : 'anchor:' + (opts.anchorDate || ''));
    var sequence = opts.sequence == null ? Math.floor(Date.now() / 60000) : opts.sequence;
    var stamp = opts.stamp || new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//visit-window-calculator//EN', 'CALSCALE:GREGORIAN'];
    results.forEach(function (r) {
      var d = r.actual || r.suggested || r.target;
      if (!d) return;
      var start = d.replace(/-/g, '');
      var end = addDays(d, 1).replace(/-/g, '');
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + schedule + '-' + hash(r.id) + '@visit-window-calculator');
      lines.push('SEQUENCE:' + sequence);
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;VALUE=DATE:' + start);
      lines.push('DTEND;VALUE=DATE:' + end);
      lines.push(foldLine('SUMMARY:' + icsText((opts.label ? opts.label + ' – ' : '') + r.name)));
      lines.push(foldLine('DESCRIPTION:' + icsText(opts.describe ? opts.describe(r) : '')));
      lines.push('TRANSP:TRANSPARENT');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  return {
    isIso: isIso, addDays: addDays, diffDays: diffDays, weekday: weekday,
    dayInfo: dayInfo, studyDayOffset: studyDayOffset, nearestWorkingDay: nearestWorkingDay,
    compute: compute, daysOutside: daysOutside, generateRepeating: generateRepeating,
    newId: newId, toCsv: toCsv, toIcs: toIcs, holidays: HOL
  };
}));
