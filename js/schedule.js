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
  /** A real calendar date between 1900 and 2199; 2027-02-31 and half-typed years are refused. */
  function isIso(s) { return typeof s === 'string' && /^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(s) && toIso(toNum(s)) === s; }
  function toNum(iso) { var p = iso.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY_MS; }
  function toIso(n) {
    var d = new Date(n * DAY_MS);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }
  function addDays(iso, n) { return toIso(toNum(iso) + n); }
  function diffDays(a, b) { return toNum(a) - toNum(b); } // a - b
  /** Calendar months; the last day of a shorter month is used where the day does not exist (31 Jan + 1 = 28 Feb). */
  function addMonths(iso, n) {
    var p = iso.split('-'), m = +p[1] - 1 + n;
    var last = new Date(Date.UTC(+p[0], m + 1, 0)).getUTCDate();
    return toIso(Date.UTC(+p[0], m, Math.min(+p[2], last)) / DAY_MS);
  }
  function addUnits(iso, n, unit) {
    return unit === 'm' ? addMonths(iso, n) : addDays(iso, unit === 'w' ? n * 7 : n);
  }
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

  /** Largest day count and window accepted; anything above is a typing error. */
  var MAX_DAY = 20000, MAX_WINDOW = 3650;

  /**
   * Nearest working day to target inside [target-minus, target+plus]; null if none.
   * With settings.avoidHalf, half days are used only when the window has no full working day.
   */
  function nearestWorkingDay(target, minus, plus, settings) {
    if (settings && settings.avoidHalf) {
      var full = search(target, minus, plus, settings, function (i) { return i.working && !i.half; });
      if (full) return full;
    }
    return search(target, minus, plus, settings, function (i) { return i.working; });
  }
  function search(target, minus, plus, settings, fits) {
    if (fits(dayInfo(target, settings))) return target;
    var preferLater = settings && settings.prefer === 'later';
    var max = Math.max(minus, plus);
    for (var k = 1; k <= max; k++) {
      var cands = preferLater ? [k, -k] : [-k, k];
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i];
        if ((c < 0 && -c > minus) || (c > 0 && c > plus)) continue;
        var d = addDays(target, c);
        if (fits(dayInfo(d, settings))) return d;
      }
    }
    return null;
  }

  function clampWindow(n) { return Math.min(MAX_WINDOW, Math.max(0, n | 0)); }
  function validDay(n) {
    return n !== null && n !== '' && Number.isFinite(+n) && Math.abs(+n) <= MAX_DAY;
  }

  /**
   * Computes every visit.
   * visit: {id, name, ref:'anchor'|<id of an EARLIER visit>, day:int, unit:'d'|'w'|'m', minus:int, plus:int,
   *         actual:'YYYY-MM-DD'|'', notDone:bool}
   *   ref 'anchor' -> day is the protocol study day (unit d) or whole weeks / months after the anchor
   *   ref <visit>  -> day is the interval after that visit (actual date if entered, else planned)
   * settings: {anchorDate, convention:'day1'|'day0', saturdayWorking, prefer:'earlier'|'later', closures:[iso],
   *            avoidHalf, chainFrom:'target'|'suggested' (planned date that later visits count from), today:iso}
   */
  function compute(visits, settings) {
    var byId = {};
    var results = [];
    var anchor = settings.anchorDate;
    var anchorOk = isIso(anchor);

    visits.forEach(function (v, idx) {
      var r = {
        id: v.id, index: idx, name: v.name, ref: v.ref, day: v.day,
        unit: v.unit || 'd',
        minus: clampWindow(v.minus), plus: clampWindow(v.plus),
        actual: isIso(v.actual) && !v.notDone ? v.actual : '', notDone: !!v.notDone,
        target: null, earliest: null, latest: null, suggested: null,
        basis: null, targetInfo: null, suggestedInfo: null,
        actualInfo: null, deviation: null, flags: []
      };
      var base = null, offset = 0, unit = r.unit;

      if (!validDay(v.day)) {
        r.flags.push('badDay');
      } else if (v.ref === 'anchor' || !v.ref) {
        if (!anchorOk) r.flags.push('noAnchor');
        else {
          base = anchor;
          if (unit === 'd' && settings.convention !== 'day0' && +v.day === 0) r.flags.push('day0');
          offset = unit === 'd' ? studyDayOffset(+v.day, settings.convention) : +v.day;
          r.basis = 'anchor';
        }
      } else {
        var p = byId[v.ref];
        if (!p) r.flags.push('badRef');
        else if (!p.target) r.flags.push('refUnresolved');
        else {
          base = p.actual || (settings.chainFrom === 'suggested' && p.suggested) || p.target;
          r.basis = p.actual ? 'refActual' : 'refPlanned';
          offset = +v.day;
        }
      }

      if (base) {
        r.target = addUnits(base, offset, unit);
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
        if (!r.actualInfo.working) r.flags.push('actualClosed');
      }
      if (r.actual) {
        if (settings.today && r.actual > settings.today) r.flags.push('future');
        var before = byId[v.ref];
        if (before && before.actual && r.actual < before.actual) r.flags.push('beforeRef');
      } else if (r.notDone) r.flags.push('notDone');
      else if (r.target && settings.today) {
        if (r.latest < settings.today) r.flags.push('overdue');
        else if (r.earliest <= settings.today) r.flags.push('open');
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
   * opts: {pattern:'C{n}D1', startNumber, count, interval, unit, minus, plus,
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
        name: String(opts.pattern || 'Visit {n}').replace(/\{n\}/g, n), unit: opts.unit || 'd',
        minus: opts.minus | 0, plus: opts.plus | 0, actual: ''
      };
      if (opts.chain) { v.ref = prevId; v.day = opts.interval; prevId = v.id; }
      else { v.ref = 'anchor'; v.day = (opts.firstDay | 0) + i * opts.interval; }
      out.push(v);
    }
    return out;
  }

  /**
   * Removes a visit and re-links the visits that counted from it, so that their planned dates stay the same.
   * Returns a new list. Re-linked visits are given in days.
   */
  function removeVisit(visits, id, settings) {
    var s = { anchorDate: isIso(settings.anchorDate) ? settings.anchorDate : '2027-01-01', convention: settings.convention };
    var plan = {}, gone = null;
    compute(visits.map(function (v) { return Object.assign({}, v, { actual: '', notDone: false }); }), s)
      .forEach(function (r) { plan[r.id] = r; if (r.id === id) gone = r; });
    return visits.filter(function (v) { return v.id !== id; }).map(function (v) {
      if (v.ref !== id) return v;
      var next = Object.assign({}, v), toAnchor = !gone || !plan[gone.ref];
      next.ref = toAnchor ? 'anchor' : gone.ref;
      if (plan[v.id].target) {
        var n = diffDays(plan[v.id].target, toAnchor ? s.anchorDate : plan[gone.ref].target);
        next.unit = 'd';
        next.day = toAnchor && s.convention !== 'day0' && n >= 0 ? n + 1 : n;
      }
      return next;
    });
  }

  var DATE = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[.\/]\d{1,2}[.\/]\d{4}/g;
  /** Reads 2027-03-15, 15.03.2027 or 15/03/2027 (day first); '' if it is not a real date. */
  function readDate(text) {
    var p = String(text).split(/[-.\/]/);
    if (p.length !== 3) return '';
    if (p[0].length !== 4) p.reverse();
    var iso = p[0] + '-' + pad(+p[1]) + '-' + pad(+p[2]);
    return isIso(iso) ? iso : '';
  }

  /**
   * Reads the site closure list: dates, ranges (15.03.2027 - 19.03.2027) and a note after them.
   * @returns {{dates: string[], notes: Object, bad: string[]}} bad holds every line that could not be read in full
   */
  function parseClosures(text) {
    var out = { dates: [], notes: {}, bad: [] };
    String(text || '').split(/[\n;]+/).forEach(function (raw) {
      var line = raw.trim();
      if (!line) return;
      var found = [], m, rest = '', at = 0, ok = true;
      DATE.lastIndex = 0;
      while ((m = DATE.exec(line))) {
        var gap = line.slice(at, m.index), iso = readDate(m[0]);
        var range = found.length > 0 && /^\s*(-|–|—|\.\.+|to|ile)\s*$/i.test(gap);
        if (!range) rest += ' ' + gap;
        if (!iso) ok = false;
        found.push({ iso: iso, range: range });
        at = m.index + m[0].length;
      }
      rest = (rest + ' ' + line.slice(at)).replace(/[\s,]+/g, ' ').replace(/^[\s:–-]+|[\s:–-]+$/g, '');
      if (!found.length || /\d{1,4}[.\/-]\d/.test(rest)) ok = false;
      var add = function (iso) {
        if (out.dates.indexOf(iso) === -1) out.dates.push(iso);
        if (rest) out.notes[iso] = rest;
      };
      found.forEach(function (f, i) {
        if (!f.iso) return;
        if (!f.range) return add(f.iso);
        var from = found[i - 1].iso, n = from ? diffDays(f.iso, from) : -1;
        if (n < 0 || n > 366) { ok = false; return; }
        for (var k = 1; k <= n; k++) add(addDays(from, k));
      });
      if (!ok) out.bad.push(line);
    });
    out.dates.sort();
    return out;
  }

  /**
   * Reads visits copied from Excel or a protocol table: name, day, window. Cells are parted by tabs or semicolons.
   * Day: 8, Day 8, D-14, Week 4, Month 6 (also gün, hafta, ay). Window: ±3, -1/+3, 3, or minus and plus in two cells.
   */
  function parseVisits(text) {
    var out = { visits: [], bad: [] };
    String(text || '').split(/\r?\n/).forEach(function (line, i) {
      if (!line.trim()) return;
      var c = line.split(/[\t;]/).map(function (x) { return x.trim().replace(/[−–]/g, '-'); });
      var d = /^(day|d|gün|week|wk|w|hafta|h|month|mo|m|ay)?\.?\s*([+-]?\d+)\.?\s*(days?|d|gün|weeks?|wks?|w|hafta|h|months?|mo|m|ay)?$/i.exec(c[1] || '');
      var win = readWindow(c.slice(2).filter(Boolean));
      if (!c[0] || !d || !validDay(d[2]) || !win) {
        if (i > 0 || (d && c[0])) out.bad.push(line.trim()); // the first line may be a heading
        return;
      }
      var u = (d[1] || d[3] || 'd').toLowerCase();
      out.visits.push({ id: newId(), name: c[0], ref: 'anchor', day: +d[2],
        unit: /^(w|h)/.test(u) ? 'w' : /^(m|ay)/.test(u) ? 'm' : 'd', minus: win[0], plus: win[1] });
    });
    return out;
  }
  function readWindow(cells) {
    if (!cells.length) return [0, 0];
    var m;
    if (cells.length === 1) {
      if ((m = /^(?:±|\+\/-|\+-)?\s*(\d+)\s*(?:d|days?|gün)?$/i.exec(cells[0]))) return [clampWindow(m[1]), clampWindow(m[1])];
      if ((m = /^-\s*(\d+)\s*[\/,]?\s*\+\s*(\d+)\s*(?:d|days?|gün)?$/i.exec(cells[0]))) return [clampWindow(m[1]), clampWindow(m[2])];
      if ((m = /^([+-])\s*(\d+)\s*(?:d|days?|gün)?$/i.exec(cells[0]))) return m[1] === '-' ? [clampWindow(m[2]), 0] : [0, clampWindow(m[2])];
      return null;
    }
    var a = /^-?\s*(\d+)$/.exec(cells[0]), b = /^\+?\s*(\d+)$/.exec(cells[1]);
    return cells.length === 2 && a && b ? [clampWindow(a[1]), clampWindow(b[1])] : null;
  }

  /**
   * Tries every working day from `from` as the anchor and counts the visits that would need attention.
   * @returns {Array<{date, working, none:[names], half:[names], moved:[names], level:'ok'|'warn'|'bad'|null}>}
   */
  function tryAnchors(visits, settings, from, days) {
    var plain = visits.map(function (v) { return Object.assign({}, v, { actual: '', notDone: false }); });
    var out = [];
    for (var i = 0; i < days; i++) {
      var d = addDays(from, i), o = { date: d, working: dayInfo(d, settings).working, none: [], half: [], moved: [], level: null };
      if (o.working) {
        compute(plain, Object.assign({}, settings, { anchorDate: d, today: null })).forEach(function (r) {
          if (r.flags.indexOf('noWorkingDay') !== -1) o.none.push(r.name);
          else if (r.flags.indexOf('halfDay') !== -1) o.half.push(r.name);
          else if (r.flags.indexOf('shifted') !== -1) o.moved.push(r.name);
        });
        o.level = o.none.length ? 'bad' : o.half.length || o.moved.length ? 'warn' : 'ok';
      }
      out.push(o);
    }
    return out;
  }

  /**
   * Open visits of all participants whose window is over or starts within the period.
   * groups: [{subject, results}]. Each item: {subject, r, date, overdue, sameDay} sorted by date.
   */
  function agenda(groups, today, days) {
    var end = addDays(today, days - 1), items = [], perDay = {};
    groups.forEach(function (g) {
      g.results.forEach(function (r) {
        if (!r.target || r.actual || r.notDone) return;
        var date = r.suggested || r.target, overdue = r.latest < today;
        if (!overdue && date > end && r.earliest > end) return;
        items.push({ subject: g.subject, r: r, date: date, overdue: overdue });
        if (!overdue) perDay[date] = (perDay[date] || 0) + 1;
      });
    });
    items.forEach(function (i) { i.sameDay = i.overdue ? 1 : perDay[i.date]; });
    return items.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  }

  function csvCell(s) {
    s = s == null ? '' : String(s);
    // a text that starts like a formula would be calculated by Excel; plain numbers stay numbers
    if (/^[=+\-@\t]/.test(s) && !/^[+-]?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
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
    var chars = Array.from(line); // whole characters, so an emoji is not cut in two
    for (var i = 0; i < chars.length; i++) {
      var ch = chars[i], code = ch.codePointAt(0);
      var b = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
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
   * opts: {label, anchorDate, describe(r) -> string, reminder: days before (0 = none), stamp: 'YYYYMMDDTHHMMSSZ', sequence}
   *
   * The UID tells a calendar which event it is. It is made from the label (study and subject) and the
   * visit, never from the visit date: a visit that moves keeps its UID, and two subjects never share one.
   * Without a label the anchor date takes its place. SEQUENCE grows with time, so the newest file wins.
   */
  function toIcs(results, opts) { return toIcsAll([{ results: results, opts: opts }]); }

  /** One calendar file for several participants: [{results, opts}]. Visits marked as not done are left out. */
  function toIcsAll(groups) {
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//visit-window-calculator//EN', 'CALSCALE:GREGORIAN'];
    groups.forEach(function (g) { icsEvents(lines, g.results, g.opts); });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }
  function icsEvents(lines, results, opts) {
    var label = String(opts.label || '').trim().replace(/\s+/g, ' ').toLowerCase();
    var schedule = hash(label ? 'label:' + label : 'anchor:' + (opts.anchorDate || ''));
    var sequence = opts.sequence == null ? Math.floor(Date.now() / 60000) : opts.sequence;
    var stamp = opts.stamp || new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    results.forEach(function (r) {
      var d = r.actual || r.suggested || r.target;
      if (!d || r.notDone) return;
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
      if (opts.reminder > 0 && !r.actual) {
        lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', foldLine('DESCRIPTION:' + icsText(r.name)),
          'TRIGGER:-P' + (opts.reminder | 0) + 'D', 'END:VALARM');
      }
      lines.push('END:VEVENT');
    });
  }

  return {
    isIso: isIso, addDays: addDays, addMonths: addMonths, validDay: validDay,
    removeVisit: removeVisit, readDate: readDate, parseClosures: parseClosures, parseVisits: parseVisits,
    tryAnchors: tryAnchors, agenda: agenda, toIcsAll: toIcsAll, diffDays: diffDays, weekday: weekday,
    dayInfo: dayInfo, studyDayOffset: studyDayOffset, nearestWorkingDay: nearestWorkingDay,
    compute: compute, daysOutside: daysOutside, generateRepeating: generateRepeating,
    newId: newId, toCsv: toCsv, toIcs: toIcs, holidays: HOL
  };
}));
