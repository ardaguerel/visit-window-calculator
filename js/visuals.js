/*
 * Draws the timeline and the month calendar as HTML/SVG text. No DOM and no state: everything comes in
 * through ctx = {t, esc, fmt, fmtShort, months, weekdays, dayInfo, dayName, say, status, today, width}.
 * Shapes carry the meaning as well as colour, so the drawing also reads in greyscale print.
 */
window.VWC_VIEW = (function (V) {
  'use strict';
  var ROW = 32, HEAD = 52, RIGHT = 100, MAX_MONTHS = 24;

  function span(results, today) {
    var d = [];
    results.forEach(function (r) { if (r.target) d.push(r.earliest, r.latest); if (r.actual) d.push(r.actual); });
    if (!d.length) return null;
    d.sort();
    var from = d[0], to = d[d.length - 1];
    // include today only when it is close, so an old or a far schedule is not squeezed
    if (today < from && V.diffDays(from, today) <= 21) from = today;
    if (today > to && V.diffDays(today, to) <= 21) to = today;
    return { from: from, to: to };
  }
  function kind(r) {
    if (r.notDone) return 'skip';
    if (r.actual) return r.flags.indexOf('inWindow') !== -1 ? 'in' : 'out';
    return r.suggested ? 'plan' : 'none';
  }
  function mark(k, x, y) {
    if (k === 'in') return '<g class="m-in"><circle cx="' + x + '" cy="' + y + '" r="7"/><path d="M' + (x - 3) + ' ' + y + 'l2.2 2.4 4-4.6"/></g>';
    if (k === 'out') return '<g class="m-out"><path class="f" d="M' + x + ' ' + (y - 8.5) + 'l8.5 8.5-8.5 8.5-8.5-8.5z"/><path d="M' + (x - 2.5) + ' ' + (y - 2.5) + 'l5 5m0-5l-5 5"/></g>';
    if (k === 'none') return '<g class="m-none"><rect x="' + (x - 7) + '" y="' + (y - 7) + '" width="14" height="14" rx="3"/><path d="M' + x + ' ' + (y - 3.5) + 'v4m0 2.6v.4"/></g>';
    return '<g class="m-plan"><circle cx="' + x + '" cy="' + y + '" r="5.5"/></g>';
  }
  function tip(r, ctx) {
    var line = [r.name];
    if (r.target) line.push(ctx.t('lg_target') + ': ' + ctx.fmt(r.target), ctx.t('lg_window') + ': ' + ctx.fmt(r.earliest) + ' – ' + ctx.fmt(r.latest));
    if (r.actual) line.push(ctx.t('col_actual') + ': ' + ctx.fmt(r.actual));
    else if (r.suggested) line.push(ctx.t('lg_suggested') + ': ' + ctx.fmt(r.suggested));
    return line.concat(ctx.status(r)).join('\n');
  }

  function timeline(results, ctx) {
    var s = span(results, ctx.today), esc = ctx.esc;
    if (!s) return '';
    var from = V.addDays(s.from, -3), days = V.diffDays(s.to, from) + 4;
    var longest = results.reduce(function (n, r) { return Math.max(n, Math.min(28, r.name.length) * 7 + ctx.say(r).length * 6.2); }, 0);
    var LEFT = Math.min(300, Math.round(longest) + 34);
    var width = Math.max(LEFT + 520, ctx.width), plot = width - LEFT - RIGHT, px = plot / days;
    var h = HEAD + results.length * ROW + 8;
    var x = function (iso) { return LEFT + V.diffDays(iso, from) * px; };
    var n1 = function (n) { return Math.round(n * 10) / 10; };
    var out = ['<svg class="tl" viewBox="0 0 ' + width + ' ' + h + '" width="' + width + '" height="' + h + '" role="group" aria-label="' + esc(ctx.t('view_timeline')) + '">'];

    results.forEach(function (r, k) { if (k % 2) out.push('<rect class="zebra" x="0" y="' + (HEAD + k * ROW) + '" width="' + width + '" height="' + ROW + '"/>'); });
    // days off behind the rows; weekends only when a day is wide enough to see
    var i, d, info, feast = null, feasts = [];
    for (i = 0; i < days && days < 3000; i++) {
      d = V.addDays(from, i); info = ctx.dayInfo(d);
      var cls = info.reason === 'closure' ? 'closure' : info.holiday && info.holiday.type === 'full' ? 'holiday' : info.reason === 'weekend' && px >= 3.5 ? 'weekend' : '';
      // the name of a holiday stands once above its days: "Feast of Sacrifice", not "day 1", "day 2"
      var label = cls === 'closure' ? ctx.dayName(d, info) : cls === 'holiday' ? ctx.dayName(d, info).replace(/ (day \d|\d\. gün)$/, '') : '';
      if (label && feast && feast.label === label) feast.to = d;
      else if (label) feasts.push(feast = { label: label, from: d, to: d });
      else if (cls !== 'weekend') feast = null;
      if (cls) out.push('<rect class="bg-' + cls + '" x="' + n1(x(d)) + '" y="' + HEAD + '" width="' + n1(Math.max(px, 1.5)) + '" height="' + (h - HEAD - 8) + '"/>');
    }
    feasts.sort(function (a, b) { return V.diffDays(b.to, b.from) - V.diffDays(a.to, a.from) || (a.from < b.from ? -1 : 1); });
    var placed = [];
    feasts.forEach(function (f) {
      var text = f.label.length > 24 ? f.label.slice(0, 23) + '…' : f.label, w = text.length * 5.8;
      var cx = (x(f.from) + x(f.to) + px) / 2, a = Math.min(Math.max(LEFT, cx - w / 2), width - RIGHT - w);
      if (placed.some(function (p) { return a < p[1] + 8 && a + w > p[0] - 8; })) return;   // the rest are in the tooltip and the list
      placed.push([a, a + w]);
      out.push('<text class="hol" x="' + n1(a) + '" y="' + (HEAD - 7) + '">' + esc(text) + '</text>');
    });
    // months
    var step = Math.max(1, Math.ceil(46 / (px * 30.4)));
    for (i = 0, d = from.slice(0, 8) + '01'; d <= V.addDays(from, days); i++, d = V.addMonths(d, 1)) {
      if (d < from) { if (V.diffDays(V.addMonths(d, 1), from) * px > 52) out.push('<text class="ax" x="' + (LEFT + 4) + '" y="20">' + esc(ctx.months(d)) + '</text>'); continue; }
      var mx = n1(x(d));
      out.push('<line class="grid" x1="' + mx + '" x2="' + mx + '" y1="10" y2="24"/><line class="grid" x1="' + mx + '" x2="' + mx + '" y1="' + HEAD + '" y2="' + (h - 8) + '"/>');
      if (i % step === 0 && mx < width - RIGHT - 30) out.push('<text class="ax" x="' + (mx + 4) + '" y="20">' + esc(ctx.months(d)) + '</text>');
    }
    if (ctx.today >= from && V.diffDays(ctx.today, from) < days) {
      var tx = n1(x(ctx.today) + px / 2);
      out.push('<line class="today" x1="' + tx + '" x2="' + tx + '" y1="' + (HEAD - 4) + '" y2="' + (h - 8) + '"/>');
    }
    results.forEach(function (r, k) {
      var y = HEAD + k * ROW + ROW / 2, name = r.name.length > 28 ? r.name.slice(0, 27) + '…' : r.name;
      var what = kind(r), date = r.actual || r.suggested || r.target;
      out.push('<g class="row k-' + what + '" tabindex="0" role="img" data-tip="' + esc(tip(r, ctx)) + '" aria-label="' + esc(tip(r, ctx).replace(/\n/g, ', ')) + '">' +
        '<rect class="hit" x="0" y="' + (y - ROW / 2) + '" width="' + width + '" height="' + ROW + '"/>' +
        '<text class="nm" x="8" y="' + (y + 4) + '">' + esc(name) + '</text>' +
        '<text class="iv" x="' + (LEFT - 14) + '" y="' + (y + 4) + '">' + esc(ctx.say(r)) + '</text>');
      if (r.target) {
        var a = x(r.earliest), w = Math.max(8, x(r.latest) + px - a), mid = n1(x(r.target) + px / 2);
        if (w === 8) a = x(r.target) + px / 2 - 4;
        out.push('<rect class="win" x="' + n1(a) + '" y="' + (y - 7) + '" width="' + n1(w) + '" height="14" rx="5"/>' +
          '<line class="tgt" x1="' + mid + '" x2="' + mid + '" y1="' + (y - 9) + '" y2="' + (y + 9) + '"/>');
      }
      if (date) {
        if (what !== 'skip') out.push(mark(what, n1(x(date) + px / 2), y));
        out.push('<text class="dt" x="' + (width - 8) + '" y="' + (y + 4) + '">' + esc(what === 'skip' ? ctx.t('st_notDone') : ctx.fmtShort(date)) + '</text>');
      }
      out.push('</g>');
    });
    return out.join('') + '</svg>';
  }

  function calendar(results, ctx) {
    var s = span(results, ctx.today), esc = ctx.esc;
    if (!s) return '';
    var on = {}, win = {};
    results.forEach(function (r) {
      var date = r.actual || r.suggested || r.target;
      if (!date || r.notDone) return;
      (on[date] = on[date] || []).push(r);
      if (!r.actual) for (var d = r.earliest, i = 0; d <= r.latest && i < 800; d = V.addDays(d, 1), i++) (win[d] = win[d] || []).push(r.name);
    });
    var html = [], first = s.from.slice(0, 8) + '01', n = 0;
    for (var m = first; m <= s.to && n < MAX_MONTHS; m = V.addMonths(m, 1), n++) {
      var next = V.addMonths(m, 1), lead = (V.weekday(m) + 6) % 7;
      html.push('<div class="month"><h3>' + esc(ctx.months(m, true)) + '</h3><div class="days">' +
        ctx.weekdays.map(function (w) { return '<span class="wd">' + esc(w) + '</span>'; }).join(''));
      for (var j = 0; j < lead; j++) html.push('<span></span>');
      for (var d = m; d < next; d = V.addDays(d, 1)) {
        var info = ctx.dayInfo(d), here = on[d] || [], cls = ['day'];
        if (info.reason) cls.push(info.reason);
        if (win[d]) cls.push('win');
        if (d === ctx.today) cls.push('today');
        if (here.length) cls.push('visit', 'k-' + (here.length === 1 ? kind(here[0]) : here.some(function (r) { return /out|none/.test(kind(r)); }) ? 'out' : 'plan'));
        var text = [ctx.fmt(d) + (d === ctx.today ? ' · ' + ctx.t('lg_today') : '')];
        if (info.reason) text.push(ctx.dayName(d, info));
        here.forEach(function (r) { text.push(tip(r, ctx)); });
        if (!here.length && win[d]) text.push(ctx.t('lg_window') + ': ' + win[d].join(', '));
        var say = text.length > 1 || here.length;
        html.push('<span class="' + cls.join(' ') + '"' + (say ? ' data-tip="' + esc(text.join('\n')) + '"' : '') +
          (here.length ? ' tabindex="0" role="img" aria-label="' + esc(text.join(', ').replace(/\n/g, ', ')) + '"' : '') + '><b>' + (+d.slice(8)) + '</b>' +
          (here.length ? '<i>' + esc(here[0].name) + (here.length > 1 ? ' +' + (here.length - 1) : '') + '</i>' : '') + '</span>');
      }
      html.push('</div></div>');
    }
    return '<div class="months">' + html.join('') + '</div>' + (m <= s.to ? '<p class="muted">' + esc(ctx.t('tooLong', { n: MAX_MONTHS })) + '</p>' : '');
  }

  function legend(view, ctx) {
    var g = function (k) { return '<svg width="18" height="18" aria-hidden="true">' + mark(k, 9, 9) + '</svg>'; };
    var item = function (icon, key) { return '<span>' + icon + ctx.esc(ctx.t(key)) + '</span>'; };
    var sw = function (c) { return '<i class="sw ' + c + '"></i>'; };
    var out = [item(sw('win'), 'lg_window')];
    if (view === 'timeline') out.push(item(sw('tgt'), 'lg_target'), item(g('plan'), 'lg_suggested'), item(g('in'), 'lg_in'), item(g('out'), 'lg_out'), item(g('none'), 'lg_none'));
    else out.push(item(sw('plan'), 'lg_suggested'), item(sw('in'), 'lg_in'), item(sw('out'), 'lg_out'));
    out.push(item(sw('weekend'), 'lg_weekend'), item(sw('holiday'), 'lg_holiday'));
    if (view !== 'timeline') out.push(item(sw('half'), 'lg_half'));
    out.push(item(sw('closure'), 'lg_closure'), item(sw('today'), 'lg_today'));
    return out.join('');
  }

  return { timeline: timeline, calendar: calendar, legend: legend };
}(window.VWC));
