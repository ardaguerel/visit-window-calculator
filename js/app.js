/* Page logic: state, rendering, import/export. Dates: schedule.js. Saved data: state.js. Drawings: visuals.js. */
(function () {
  'use strict';
  var V = window.VWC, S = window.VWC_STATE, VIEW = window.VWC_VIEW, I18N = window.VWC_I18N, TPL = window.VWC_TEMPLATES, HOL = V.holidays, VERSION = window.VWC_VERSION, KEEP = window.VWC_KEEP;
  var STORE = 'vwc.state.v2', OLD_STORE = 'vwc.state.v1', PREFS = 'vwc.prefs.v1';
  var AGENDA_WEEKS = [2, 4, 8, 12, 26], REMINDERS = [0, 1, 2, 3, 7];
  var $ = function (id) { return document.getElementById(id); };
  var all = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  var has = function (r, f) { return r.flags.indexOf(f) !== -1; };

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // ---------- state ----------
  function stored(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function defaultState() {
    var s = S.read({ settings: { anchorDate: todayIso() }, visits: TPL.onc() });
    return s;
  }
  var first = stored(STORE) || stored(OLD_STORE);
  var state = S.read(first) || defaultState();
  var prefs = Object.assign({
    lang: (first && first.lang) || ((navigator.language || '').toLowerCase().indexOf('tr') === 0 ? 'tr' : 'en'),
    view: 'timeline', agendaWeeks: 4, theme: 'auto'
  }, stored(PREFS));
  checkPrefs();
  function checkPrefs() {
    if (!I18N[prefs.lang]) prefs.lang = 'en';
    if (['auto', 'light', 'dark'].indexOf(prefs.theme) === -1) prefs.theme = 'auto';
    if (AGENDA_WEEKS.indexOf(prefs.agendaWeeks) === -1) prefs.agendaWeeks = 4;
  }

  var today = todayIso(), closures = { dates: [], notes: {}, bad: [] }, results = [], warned = false;
  // what the browser holds as far as this page knows; opening the page alone writes nothing
  var written = JSON.stringify(state), writtenPrefs = JSON.stringify(prefs);

  function save() {
    var now = JSON.stringify(state), nowPrefs = JSON.stringify(prefs);
    if (now === written && nowPrefs === writtenPrefs) return;
    written = now; writtenPrefs = nowPrefs;
    KEEP.write(now, nowPrefs);
    try {
      localStorage.setItem(STORE, now);
      localStorage.setItem(PREFS, nowPrefs);
    } catch (e) { if (!warned) { warned = true; toast(t('noStore')); } }
  }
  function subject() { return state.subjects.find(function (s) { return s.id === state.current; }) || state.subjects[0]; }
  function subjectName(s) { return s.label.trim() || t('unnamed', { n: state.subjects.indexOf(s) + 1 }); }
  function visitById(id) { return state.visits.find(function (v) { return v.id === id; }); }
  function datesEntered(s) { return Object.keys(s.actuals).length + Object.keys(s.notDone).length > 0; }
  function clearDates() { state.subjects.forEach(function (s) { s.actuals = {}; s.notDone = {}; }); }

  // undo: a copy of the state before each change; typing in one field counts as one change
  var past = [], lastTag = '', lastTime = 0;
  function before(tag) {
    var now = Date.now(), same = tag && tag === lastTag && now - lastTime < 2500;
    lastTag = tag || ''; lastTime = now;
    if (same) return;
    past.push(JSON.stringify(state));
    if (past.length > 50) past.shift();
    $('undo').disabled = false;
  }
  function undo() {
    if (!past.length) { toast(t('nothingToUndo')); return; }
    state = JSON.parse(past.pop());
    lastTag = '';
    drawAll();
    toast(t('undone'));
  }

  // ---------- texts ----------
  function t(key, vars) {
    var s = I18N[prefs.lang][key];
    if (s == null) s = I18N.en[key];
    if (typeof s !== 'string') return s;
    // "{n} [day|days]": the first word when n is 1, otherwise the second
    if (vars && vars.n != null) s = s.replace(/\[([^|\]]*)\|([^\]]*)\]/g, function (m, one, many) { return Math.abs(vars.n) === 1 ? one : many; });
    return s.replace(/\{(\w+)\}/g, function (m, k) { return vars ? (vars[k] != null ? vars[k] : '') : m; });
  }
  function options(id, list, value, text) {
    $(id).innerHTML = list.map(function (n) { return '<option value="' + n + '"' + (n === value ? ' selected' : '') + '>' + esc(text(n)) + '</option>'; }).join('');
  }
  function applyI18n() {
    document.documentElement.lang = prefs.lang;
    document.title = t('title');
    all('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    all('[data-i18n-label]').forEach(function (el) { el.setAttribute('aria-label', t(el.getAttribute('data-i18n-label'))); });
    all('[data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === prefs.lang)); });
    var version = t('version', { number: VERSION.number, date: fmt(VERSION.date, false) });
    $('version').textContent = $('versionFoot').textContent = version;
    $('coverage').textContent = t('coverage', { from: HOL.covered.from, to: HOL.covered.to }) +
      (HOL.covered.unconfirmed.length ? ' ' + t('coverageOpen', { years: HOL.covered.unconfirmed.join(', ') }) : '');
    options('agendaWeeks', AGENDA_WEEKS, prefs.agendaWeeks, function (n) { return t('weeks', { n: n }); });
    options('reminder', REMINDERS.indexOf(state.settings.reminder) === -1 ? REMINDERS.concat(state.settings.reminder) : REMINDERS,
      state.settings.reminder, function (n) { return n ? t('rem_n', { n: n }) : t('rem_0'); });
  }

  // the one-file version carries its version and date in its name
  var oneFile = 'visit-window-calculator-' + VERSION.number + '-' + VERSION.date + '.html';
  $('download').href = 'share/' + oneFile;
  $('download').download = oneFile;

  // ---------- light and dark ----------
  // index.html sets the theme before the first paint; this keeps it in step afterwards
  var system = window.matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', prefs.theme === 'auto' ? (system.matches ? 'dark' : 'light') : prefs.theme);
    all('[data-theme-set]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-theme-set') === prefs.theme)); });
  }
  system.addEventListener('change', applyTheme);
  all('[data-theme-set]').forEach(function (b) {
    b.addEventListener('click', function () { prefs.theme = b.getAttribute('data-theme-set'); applyTheme(); save(); });
  });

  // ---------- formatting ----------
  var cache = {};
  function intl(iso, opts) {
    var key = prefs.lang + JSON.stringify(opts);
    if (!cache[key]) cache[key] = new Intl.DateTimeFormat(prefs.lang === 'tr' ? 'tr-TR' : 'en-GB', Object.assign({ timeZone: 'UTC' }, opts));
    return cache[key].format(new Date(iso + 'T00:00:00Z'));
  }
  function weekdayName(iso) { return intl(iso, { weekday: 'short' }); }
  function fmt(iso, withDay) {
    if (!iso) return '–';
    var p = iso.split('-'), s = p[2] + '.' + p[1] + '.' + p[0];
    return withDay === false ? s : s + ' ' + weekdayName(iso);
  }
  function fmtShort(iso) { var p = iso.split('-'); return p[2] + '.' + p[1] + ' ' + weekdayName(iso); }
  function monthName(iso, long) {
    return long ? intl(iso, { month: 'long', year: 'numeric' }) : intl(iso, { month: 'short' }) + (iso.slice(5, 7) === '01' ? ' ' + iso.slice(0, 4) : '');
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function holName(h) { return h ? (prefs.lang === 'tr' ? h.tr : h.en) : ''; }
  function info(iso) { return V.dayInfo(iso, daySettings); }
  function dayName(iso, i) {
    if (i.reason === 'closure') return t('lg_closure') + (closures.notes[iso] ? ': ' + closures.notes[iso] : '');
    return i.holiday ? holName(i.holiday) : t('lg_weekend');
  }
  function reasonText(iso, i) {
    if (!i || !i.reason) return '';
    if (i.reason === 'holiday') return holName(i.holiday);
    if (i.reason === 'closure' && closures.notes[iso]) return closures.notes[iso];
    return t('reason_' + i.reason);
  }

  // ---------- calculation ----------
  var daySettings = {};
  function settingsFor(s) { return Object.assign({}, state.settings, { anchorDate: s.anchorDate, closures: closures.dates, today: today }); }
  function resultsFor(s) { return V.compute(S.visitsFor(state, s), settingsFor(s)); }

  /** [colour, text] for each thing worth saying about a visit. */
  function statusParts(r) {
    var out = [];
    if (r.notDone) return [['info', t('st_notDone')]];
    ['badDay', 'noAnchor', 'badRef', 'refUnresolved', 'day0'].forEach(function (k) { if (has(r, k)) out.push(['bad', t('st_' + k)]); });
    if (r.actual) {
      if (has(r, 'early')) out.push(['bad', t('st_early', { n: V.daysOutside(r) })]);
      if (has(r, 'late')) out.push(['bad', t('st_late', { n: V.daysOutside(r) })]);
      if (has(r, 'inWindow')) out.push(['ok', t(!r.deviation ? 'st_onTarget' : r.deviation > 0 ? 'st_inAfter' : 'st_inBefore', { n: Math.abs(r.deviation) })]);
      if (has(r, 'future')) out.push(['warn', t('st_future')]);
      if (has(r, 'beforeRef')) out.push(['warn', t('st_beforeRef')]);
      if (has(r, 'actualClosed')) out.push(['warn', t('st_actualClosed', { reason: reasonText(r.actual, r.actualInfo) })]);
    } else {
      if (has(r, 'overdue')) out.push(['warn', t('st_overdue')]);
      if (has(r, 'noWorkingDay')) out.push(['bad', t('st_noWorking')]);
      else if (has(r, 'shifted')) out.push(['warn', t('st_shifted', { reason: reasonText(r.target, r.targetInfo) })]);
      else if (r.suggested && !has(r, 'overdue')) out.push(['ok', t('st_ok')]);
      if (has(r, 'halfDay')) out.push(['warn', t('st_half') + ': ' + holName(r.suggestedInfo.holiday)]);
      if (has(r, 'open')) out.push(['info', t('st_open', { n: V.diffDays(r.latest, today) })]);
    }
    if (has(r, 'holidaysUnknown')) out.push(['info', t('st_unknown')]);
    return out;
  }
  function statusPlain(r) { return statusParts(r).map(function (p) { return p[1]; }); }
  function needsAttention(r) {
    if (r.notDone) return false;
    if (r.actual) return has(r, 'early') || has(r, 'late');
    return ['noWorkingDay', 'overdue', 'badDay', 'badRef', 'refUnresolved', 'noAnchor'].some(function (f) { return has(r, f); });
  }
  var ICON = { ok: '✓', warn: '!', bad: '✕', info: 'i' };
  function chip(p) { return '<span class="chip ' + p[0] + '"><i aria-hidden="true">' + ICON[p[0]] + '</i>' + esc(p[1]) + '</span>'; }

  // ---------- participants ----------
  function drawSubjects() {
    var labels = {};
    state.subjects.forEach(function (s) { var k = key(s); labels[k] = (labels[k] || 0) + 1; });
    $('subjects').innerHTML = state.subjects.map(function (s) {
      var n = (s === subject() ? results : resultsFor(s)).filter(needsAttention).length;
      return '<button type="button" data-subject="' + esc(s.id) + '" aria-pressed="' + (s === subject()) + '">' + esc(subjectName(s)) +
        (n ? '<b class="count" title="' + esc(t('tile_attention')) + '">' + n + '</b>' : '') + '</button>';
    }).join('');
    $('labelNote').textContent = state.subjects.length > 1 && labels[key(subject())] > 1 ? t('sameLabel') : '';
    $('removeSubject').hidden = state.subjects.length < 2;
    $('agendaCard').hidden = !state.visits.length;
  }
  // the calendar tells participants apart by this text, see toIcs
  function key(s) { return s.label.trim().replace(/\s+/g, ' ').toLowerCase(); }

  $('subjects').addEventListener('click', function (e) {
    var b = e.target.closest('[data-subject]');
    if (!b) return;
    select(b.getAttribute('data-subject'));
  });
  function select(id) {
    state.current = id;
    lastTag = '';
    drawAll();
  }
  $('addSubject').addEventListener('click', function () {
    before();
    var s = S.newSubject(today, '');
    // keep the study part of the label: "STUDY-001 / 0005" gives "STUDY-001 / "
    var m = /^(.*\/)\s*[^/]*$/.exec(subject().label);
    if (m) s.label = m[1] + ' ';
    state.subjects.push(s);
    select(s.id);
    $('label').focus();
  });
  $('removeSubject').addEventListener('click', function () {
    var s = subject();
    if (datesEntered(s) && !confirm(t('confirmSubject', { name: subjectName(s) }))) return;
    before();
    state.subjects = state.subjects.filter(function (x) { return x !== s; });
    select(state.subjects[0].id);
  });

  // ---------- settings ----------
  var SUBJECT_FIELDS = ['label', 'anchorDate'];
  var FIELDS = { anchorLabel: 'anchorLabel', convention: 'convention', prefer: 'prefer', chainFrom: 'chainFrom',
    saturdayWorking: 'saturdayWorking', avoidHalf: 'avoidHalf', closures: 'closuresText' };
  function bindSettings() {
    SUBJECT_FIELDS.forEach(function (id) { $(id).value = subject()[id]; });
    Object.keys(FIELDS).forEach(function (id) {
      var el = $(id), x = state.settings[FIELDS[id]];
      if (el.type === 'checkbox') el.checked = x; else el.value = x;
    });
  }
  SUBJECT_FIELDS.concat(Object.keys(FIELDS)).forEach(function (id) {
    var el = $(id), mine = SUBJECT_FIELDS.indexOf(id) !== -1;
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', function () {
      before('set:' + id + (mine ? state.current : ''));
      if (id === 'anchorDate') subject().anchorDate = V.isIso(el.value) ? el.value : '';
      else if (mine) subject()[id] = el.value;
      else state.settings[FIELDS[id]] = el.type === 'checkbox' ? el.checked : el.value;
      refresh();
    });
  });
  $('reminder').addEventListener('change', function () { before(); state.settings.reminder = +this.value; save(); });

  // ---------- table ----------
  function anchorName() { var n = state.settings.anchorLabel.trim(); return t('ref_anchor') + (n ? ' (' + n + ')' : ''); }
  function refOptions(idx, selected) {
    var html = '<option value="anchor"' + (selected === 'anchor' ? ' selected' : '') + '>' + esc(t('ref_anchor')) + '</option>';
    for (var i = 0; i < idx; i++) {
      var v = state.visits[i];
      html += '<option value="' + esc(v.id) + '"' + (selected === v.id ? ' selected' : '') + '>' + esc(v.name) + '</option>';
    }
    // keep a dangling reference visible so the error is shown rather than silently changed
    if (selected !== 'anchor' && !state.visits.slice(0, idx).some(function (v) { return v.id === selected; })) {
      var tgt = visitById(selected);
      html += '<option value="' + esc(selected) + '" selected>' + esc(tgt ? tgt.name : '?') + '</option>';
    }
    return html;
  }
  // "Study day 8" is 7 days after Day 1, so days counted from the start date have their own name
  function unitKey(v) { return v.ref === 'anchor' && v.unit === 'd' ? 'sd' : v.unit; }
  function unitOptions(v) {
    return ['d', 'w', 'm'].map(function (k) {
      return '<option value="' + k + '"' + (k === v.unit ? ' selected' : '') + '>' + esc(t('unit_' + unitKey({ ref: v.ref, unit: k }))) + '</option>';
    }).join('');
  }
  function sayDay(v) { return v.day == null ? '–' : t('say_' + unitKey(v), { n: v.day }); }
  function svg(path) { return '<svg class="ic" viewBox="0 0 20 20" aria-hidden="true"><path d="' + path + '"/></svg>'; }
  var ICONS = {
    up: svg('M10 16V4M5 9l5-5 5 5'), down: svg('M10 4v12M5 11l5 5 5-5'), del: svg('M4 6h12M8 6V4h4v2M6 6l.7 10h6.6L14 6M8.7 9v4.5M11.3 9v4.5'),
    next: svg('M3 5h14v12H3zM3 9h14M7 3v4M13 3v4'), open: svg('M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M10 6v4l3 2'),
    alert: svg('M10 3l8 14H2zM10 8v4M10 14.5v.1'), done: svg('M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M6.8 10l2.3 2.4 4.2-4.7'), last: svg('M5 17V3M5 4h10l-2.5 3.5L15 11H5')
  };
  function button(act, sign, label, name) {
    var text = esc(label + ': ' + name);
    return '<button type="button" data-act="' + act + '" title="' + text + '" aria-label="' + text + '">' + sign + '</button>';
  }
  function renderRows() {
    var s = subject();
    $('rows').innerHTML = state.visits.map(function (v, i) {
      return '<tr data-id="' + esc(v.id) + '">' +
        '<td class="num idx">' + (i + 1) + '</td>' +
        '<td><input type="text" data-f="name" maxlength="80" value="' + esc(v.name) + '" aria-label="' + esc(t('col_visit')) + '"><span class="p" data-c="p-name"></span></td>' +
        '<td><select data-f="ref" aria-label="' + esc(t('col_ref')) + '">' + refOptions(i, v.ref) + '</select><span class="p" data-c="p-ref"></span></td>' +
        '<td><span class="pair"><select data-f="unit" aria-label="' + esc(t('col_day')) + '">' + unitOptions(v) + '</select>' +
        '<input type="number" step="1" data-f="day" value="' + (v.day == null ? '' : v.day) + '" aria-label="' + esc(t('col_day')) + '"></span><span class="p" data-c="p-day"></span></td>' +
        '<td class="num"><input type="number" min="0" step="1" data-f="minus" value="' + v.minus + '" aria-label="' + esc(t('col_minus')) + '"><span class="p" data-c="p-minus"></span></td>' +
        '<td class="num"><input type="number" min="0" step="1" data-f="plus" value="' + v.plus + '" aria-label="' + esc(t('col_plus')) + '"><span class="p" data-c="p-plus"></span></td>' +
        '<td class="calc" data-c="target"></td>' +
        '<td class="calc" data-c="window"></td>' +
        '<td class="calc" data-c="suggested"></td>' +
        '<td><input type="date" min="1990-01-01" max="2199-12-31" data-f="actual" value="' + esc(s.actuals[v.id] || '') + '" aria-label="' + esc(t('col_actual')) + '">' +
        '<span class="basis" data-c="read"></span></td>' +
        '<td class="status"><span data-c="status"></span><button type="button" class="link skip no-print" data-act="skip"></button></td>' +
        '<td class="no-print"><div class="rowbtns">' + button('up', ICONS.up, t('up'), v.name) +
        button('down', ICONS.down, t('down'), v.name) + button('del', ICONS.del, t('del'), v.name) + '</div></td></tr>';
    }).join('');
    $('empty').hidden = state.visits.length > 0;
    $('table').hidden = !state.visits.length;
  }
  function updateRefOptions() {
    all('#rows tr').forEach(function (tr, i) { tr.querySelector('select[data-f="ref"]').innerHTML = refOptions(i, state.visits[i].ref); });
  }

  /** Recalculates and redraws everything except the input fields. */
  function refresh() {
    today = todayIso();
    closures = V.parseClosures(state.settings.closuresText);
    daySettings = { closures: closures.dates, saturdayWorking: state.settings.saturdayWorking };
    results = resultsFor(subject());
    var rows = all('#rows tr');
    results.forEach(function (r, i) {
      var tr = rows[i];
      if (!tr) return;
      var cell = function (c) { return tr.querySelector('[data-c="' + c + '"]'); };
      var basis = '';
      if (r.basis === 'refActual' || r.basis === 'refPlanned') {
        basis = '<span class="basis">' + esc(t(r.basis === 'refActual' ? 'basis_actual' : 'basis_planned', { name: visitById(r.ref).name })) + '</span>';
      }
      cell('target').innerHTML = esc(fmt(r.target)) + basis;
      cell('window').innerHTML = !r.target ? '–' : '<span class="nw">' + esc(fmtShort(r.earliest)) + (r.earliest === r.latest ? '' : ' –</span> <span class="nw">' + esc(fmtShort(r.latest))) + '</span>';
      // plain text for print, where fields would cut long names
      var v = state.visits[i];
      cell('p-name').textContent = v.name;
      cell('p-minus').textContent = v.minus;
      cell('p-plus').textContent = v.plus;
      cell('p-ref').textContent = refPlain(v);
      cell('p-day').textContent = sayDay(v);
      var unit = tr.querySelector('[data-f="unit"]');
      if (unit.getAttribute('data-kind') !== unitKey(v)) { unit.setAttribute('data-kind', unitKey(v)); unit.innerHTML = unitOptions(v); }
      cell('suggested').innerHTML = r.suggested ? '<strong class="best">' + esc(fmt(r.suggested)) + '</strong>' : '–';
      // date fields follow the browser's own format, so the date as read is written below
      cell('read').textContent = r.actual ? fmt(r.actual) : '';
      cell('status').innerHTML = statusParts(r).map(chip).join('');
      tr.classList.toggle('is-bad', needsAttention(r) && !has(r, 'overdue'));
      tr.classList.toggle('is-skip', r.notDone);
      tr.classList.toggle('is-done', !!r.actual);
      var skip = tr.querySelector('[data-act="skip"]');
      skip.textContent = t(r.notDone ? 'planned' : 'notDoneShort');
      skip.title = t(r.notDone ? 'planned' : 'notDone') + ': ' + v.name;
      skip.hidden = !!r.actual;
      // for visits still ahead the link shows only when the row is in use
      skip.classList.toggle('quiet', !r.notDone && !has(r, 'overdue') && !has(r, 'open') && !has(r, 'noWorkingDay'));
      tr.querySelector('[data-f="actual"]').disabled = r.notDone;
    });
    var a = subject().anchorDate, ai = a && info(a);
    $('anchorDay').textContent = '(' + t(state.settings.convention === 'day0' ? 'dayZero' : 'dayOne') + ')';
    $('anchorRead').textContent = a ? t('readAs', { date: fmt(a) }) + (ai.working ? '' : ' · ' + t('anchorClosed', { reason: reasonText(a, ai) })) : t('st_noAnchor');
    $('anchorRead').classList.toggle('bad-text', !a || !ai.working);
    $('closuresBad').textContent = closures.bad.length ? t('closuresBad', { lines: closures.bad.join(' | ') }) : '';
    $('printTitle').textContent = [subject().label.trim(), anchorName() + ': ' + fmt(a)].filter(Boolean).join(' · ');
    $('printNote').textContent = t('printed', { date: fmt(today, false), from: HOL.covered.from, to: HOL.covered.to }) + ' ' + $('version').textContent + '.';
    drawSubjects();
    drawTiles();
    drawVisual();
    drawAgenda();
    if (!$('finder').hidden) drawFinder();
    renderHolidays();
    save();
  }
  function drawAll() {
    applyTheme();
    applyI18n();
    bindSettings();
    renderRows();
    refresh();
    $('undo').disabled = !past.length;
  }

  // ---------- tiles ----------
  function when(iso) {
    var n = V.diffDays(iso, today);
    return n === 0 ? t('tile_today') : n > 0 ? t('tile_in', { n: n }) : t('tile_ago', { n: -n });
  }
  function drawTiles() {
    var open = results.filter(function (r) { return r.target && !r.actual && !r.notDone; });
    var next = open.filter(function (r) { return !has(r, 'overdue'); })
      .sort(function (a, b) { return (a.suggested || a.target) < (b.suggested || b.target) ? -1 : 1; })[0];
    var done = results.filter(function (r) { return r.actual; }).length;
    var due = results.filter(function (r) { return !r.notDone; }).length;
    var bad = results.filter(needsAttention), now = results.filter(function (r) { return has(r, 'open'); });
    var last = results.map(function (r) { return r.actual || r.suggested || r.target || ''; }).sort().pop();
    var tile = function (icon, label, value, note, cls) {
      return '<div class="tile ' + (cls || '') + '"><span>' + ICONS[icon] + esc(label) + '</span><strong>' + esc(value) + '</strong><small>' + (note || '') + '</small></div>';
    };
    var names = function (list) { return esc(list.slice(0, 3).map(function (r) { return r.name; }).join(', ') + (list.length > 3 ? ' …' : '')); };
    var nextDate = next && (next.suggested || next.target);
    $('tiles').innerHTML =
      tile('next', t('tile_next'), next ? next.name : '–', next ? esc(fmt(nextDate) + ' · ' + when(nextDate)) : esc(t('tile_none')), 'main') +
      tile('open', t('tile_open'), now.length, names(now), now.length ? 'live' : '') +
      tile('alert', t('tile_attention'), bad.length, bad.length ? names(bad) : esc(t('tile_attentionHint')), bad.length ? 'alert' : '') +
      tile('done', t('tile_done'), done + ' / ' + due, '<span class="bar"><i style="width:' + (due ? Math.round(done / due * 100) : 0) + '%"></i></span>') +
      tile('last', t('tile_last'), last ? fmt(last, false) : '–', last ? esc(when(last)) : '');
  }

  // ---------- drawing ----------
  var drawnWidth = 0;
  function drawVisual() {
    var box = $('visual');
    $('visualCard').hidden = !results.some(function (r) { return r.target; });
    if ($('visualCard').hidden) return;
    drawnWidth = box.clientWidth;
    document.body.classList.toggle('view-calendar', prefs.view === 'calendar');
    var ctx = {
      t: t, esc: esc, fmt: fmt, fmtShort: fmtShort, months: monthName, dayInfo: info, dayName: dayName, status: statusPlain,
      today: today, width: drawnWidth, say: function (r) { return sayDay(visitById(r.id)); },
      weekdays: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'].map(weekdayName)
    };
    all('[data-view]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-view') === prefs.view)); });
    box.innerHTML = prefs.view === 'calendar' ? VIEW.calendar(results, ctx) : VIEW.timeline(results, ctx);
    $('legend').innerHTML = VIEW.legend(prefs.view === 'calendar' ? 'calendar' : 'timeline', ctx);
  }
  all('[data-view]').forEach(function (b) {
    b.addEventListener('click', function () { prefs.view = b.getAttribute('data-view'); drawVisual(); save(); });
  });
  window.addEventListener('resize', function () { if ($('visual').clientWidth !== drawnWidth) { hideTip(); drawVisual(); } });

  // one tooltip for the drawings, by mouse and by keyboard
  var tipBox = $('tip');
  function hideTip() { tipBox.hidden = true; }
  function showTip(el, x, y) {
    var lines = el.getAttribute('data-tip').split('\n');
    tipBox.textContent = '';
    lines.forEach(function (line, i) { var d = document.createElement(i ? 'div' : 'strong'); d.textContent = line; tipBox.appendChild(d); });
    tipBox.hidden = false;
    var w = tipBox.offsetWidth, h = tipBox.offsetHeight;
    tipBox.style.left = Math.max(8, Math.min(x + 14, document.documentElement.clientWidth - w - 8)) + 'px';
    tipBox.style.top = (y + 18 + h > window.innerHeight ? Math.max(8, y - h - 12) : y + 18) + 'px';
  }
  document.addEventListener('mousemove', function (e) {
    var el = e.target.closest && e.target.closest('[data-tip]');
    if (el) showTip(el, e.clientX, e.clientY); else hideTip();
  });
  document.addEventListener('focusin', function (e) {
    var el = e.target.closest && e.target.closest('[data-tip]');
    if (!el || !el.matches(':focus-visible')) return hideTip();
    var b = el.getBoundingClientRect();
    showTip(el, b.left + Math.min(b.width / 2, 160), b.bottom - 10);
  });
  window.addEventListener('scroll', hideTip, true);

  // ---------- start date finder ----------
  $('finderOpen').addEventListener('click', function () { toggle('finder', 'finderOpen'); if (!$('finder').hidden) { if (!$('finderFrom').value) $('finderFrom').value = today; drawFinder(); } });
  ['finderFrom', 'finderDays'].forEach(function (id) { $(id).addEventListener('change', drawFinder); });
  function drawFinder() {
    var from = $('finderFrom').value;
    if (!V.isIso(from) || !state.visits.length) { $('finderOut').innerHTML = ''; return; }
    var days = V.tryAnchors(S.visitsFor(state, subject()), settingsFor(subject()), from, +$('finderDays').value);
    var html = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']
      .map(function (d) { return '<span class="wd">' + esc(weekdayName(d)) + '</span>'; });
    for (var i = (V.weekday(from) + 6) % 7; i > 0; i--) html.push('<span></span>');
    days.forEach(function (o) {
      var note = [], tip = [fmt(o.date)];
      if (!o.working) {
        html.push('<span class="off" data-tip="' + esc(fmt(o.date) + '\n' + dayName(o.date, info(o.date))) + '">' + esc(o.date.slice(8) + '.' + o.date.slice(5, 7)) + '</span>');
        return;
      }
      [['none', 'finderNone'], ['half', 'finderHalf'], ['moved', 'finderMoved']].forEach(function (k) {
        if (!o[k[0]].length) return;
        note.push(t(k[1], { n: o[k[0]].length }));
        tip.push(t(k[1], { n: o[k[0]].length }) + ': ' + o[k[0]].join(', '));
      });
      if (!note.length) { note.push(t('finderOk')); tip.push(t('finderOk')); }
      html.push('<button type="button" class="' + o.level + '" data-date="' + o.date + '" aria-pressed="' + (o.date === subject().anchorDate) + '" data-tip="' + esc(tip.join('\n')) + '">' +
        '<b><i aria-hidden="true">' + ICON[o.level] + '</i>' + esc(o.date.slice(8) + '.' + o.date.slice(5, 7)) + '</b><small>' + esc(note.join(', ')) + '</small></button>');
    });
    $('finderOut').innerHTML = html.join('');
  }
  $('finderOut').addEventListener('click', function (e) {
    var b = e.target.closest('[data-date]');
    if (!b) return;
    var d = b.getAttribute('data-date'), s = subject();
    if (d !== s.anchorDate && datesEntered(s) && !confirm(t('confirmAnchor', { date: fmt(d) }))) return;
    before();
    s.anchorDate = d;
    bindSettings();
    refresh();
    toast(t('finderUsed', { date: fmt(d) }));
  });

  // ---------- all participants ----------
  function agendaItems() {
    return V.agenda(state.subjects.map(function (s) { return { subject: s, results: resultsFor(s) }; }), today, prefs.agendaWeeks * 7);
  }
  function drawAgenda() {
    var items = agendaItems(), ahead = items.filter(function (i) { return !i.overdue; }), late = items.filter(function (i) { return i.overdue; });
    var row = function (i, d) {
      return '<tr><td class="calc">' + (d ? '<strong>' + esc(fmt(i.date)) + '</strong>' + (i.sameDay > 1 ? '<span class="basis">' + esc(t('sameDay', { n: i.sameDay })) + '</span>' : '') : '') + '</td>' +
        '<td><button type="button" class="link" data-subject="' + esc(i.subject.id) + '">' + esc(subjectName(i.subject)) + '</button></td>' +
        '<td>' + esc(i.r.name) + '</td><td class="calc">' + esc(fmtShort(i.r.earliest) + ' – ' + fmtShort(i.r.latest)) + '</td>' +
        '<td class="status">' + statusParts(i.r).map(chip).join('') + '</td></tr>';
    };
    var body = function (list) { return list.map(function (i, k) { return row(i, !k || list[k - 1].date !== i.date); }).join(''); };
    var head = '<thead><tr>' + ['col_date', 'col_participant', 'col_visit', 'col_window', 'col_status'].map(function (k) { return '<th>' + esc(t(k)) + '</th>'; }).join('') + '</tr></thead>';
    var html = '';
    if (ahead.length) {
      var top = ahead.reduce(function (a, b) { return b.sameDay > a.sameDay ? b : a; });
      html += '<p class="muted">' + esc(t('agendaCount', { n: ahead.length, date: fmt(top.date), m: top.sameDay })) + '</p>' +
        '<div class="table-wrap"><table class="plain">' + head + '<tbody>' + body(ahead) + '</tbody></table></div>';
    } else html += '<p class="empty">' + esc(t('agendaNone')) + '</p>';
    if (late.length) {
      html += '<details' + (lateOpen ? ' open' : '') + '><summary>' + esc(t('agendaOverdue')) + ' (' + late.length + ')</summary><div class="table-wrap"><table class="plain">' + head + '<tbody>' + body(late) + '</tbody></table></div></details>';
    }
    $('agenda').innerHTML = html;
  }
  var lateOpen = false;
  $('agenda').addEventListener('toggle', function (e) { lateOpen = e.target.open; }, true);
  $('agenda').addEventListener('click', function (e) {
    var b = e.target.closest('[data-subject]');
    if (b) { select(b.getAttribute('data-subject')); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
  $('agendaWeeks').addEventListener('change', function () { prefs.agendaWeeks = +this.value; drawAgenda(); save(); });
  $('agendaCsv').addEventListener('click', function () {
    var csv = V.toCsv(agendaItems(), t('agenda_headers'), function (i) {
      return [fmt(i.date, false), subjectName(i.subject), i.r.name, fmt(i.r.earliest, false), fmt(i.r.latest, false), statusPlain(i.r).join(' | ')];
    });
    download('visits_' + today + '.csv', csv, 'text/csv;charset=utf-8');
  });
  $('agendaIcs').addEventListener('click', function () {
    var labels = state.subjects.map(key);
    if (labels.some(function (k, i) { return labels.indexOf(k) !== i; })) { toast(t('sameLabel')); return; }
    download('visits_' + today + '.ics', V.toIcsAll(state.subjects.map(function (s) { return { results: resultsFor(s), opts: icsOptions(s) }; })), 'text/calendar;charset=utf-8');
    if (labels.indexOf('') !== -1) toast(t('icsNoLabel'));
  });

  // ---------- holidays ----------
  function renderHolidays() {
    var dates = [];
    results.forEach(function (r) { if (r.earliest) dates.push(r.earliest, r.latest); if (r.actual) dates.push(r.actual); });
    dates.sort();
    var from = dates[0], to = dates[dates.length - 1], items = [];
    if (from && V.diffDays(to, from) > 366 * 5) to = V.addDays(from, 366 * 5);
    for (var d = from; d && d <= to; d = V.addDays(d, 1)) {
      var h = HOL.lookup(d), shut = closures.dates.indexOf(d) !== -1;
      if (h || shut) {
        items.push('<li class="' + (shut ? 'closure' : h.type) + '"><b>' + esc(fmt(d)) + '</b> ' +
          esc([h ? holName(h) : '', shut ? dayName(d, { reason: 'closure' }) : ''].filter(Boolean).join(' · ')) + '</li>');
      }
    }
    $('holidayList').innerHTML = items.length ? items.join('') : '<li>' + esc(t('holidaysNone')) + '</li>';
  }

  // ---------- row events ----------
  function onField(e) {
    var el = e.target, f = el.getAttribute('data-f');
    if (!f) return;
    var v = visitById(el.closest('tr').getAttribute('data-id'));
    if (!v) return;
    before(f + v.id);
    if (f === 'actual') {
      if (V.isIso(el.value)) subject().actuals[v.id] = el.value; else delete subject().actuals[v.id];
    } else if (f === 'day') v.day = V.validDay(el.value) ? Math.trunc(+el.value) : null;
    else if (f === 'minus' || f === 'plus') v[f] = Math.max(0, parseInt(el.value, 10) || 0);
    else v[f] = el.value;
    if (f === 'name') updateRefOptions();
    refresh();
  }
  $('rows').addEventListener('input', function (e) { if (e.target.tagName !== 'SELECT') onField(e); });
  $('rows').addEventListener('change', function (e) { if (e.target.tagName === 'SELECT') onField(e); });
  $('rows').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var id = b.closest('tr').getAttribute('data-id'), act = b.getAttribute('data-act');
    var i = state.visits.findIndex(function (v) { return v.id === id; }), v = state.visits[i], s = subject();
    if (act === 'up' && !i || act === 'down' && i === state.visits.length - 1) return;
    if (act === 'del' && state.subjects.some(function (x) { return x.actuals[id]; }) && !confirm(t('confirmDelete', { name: v.name }))) return;
    before();
    if (act === 'up' || act === 'down') {
      var j = act === 'up' ? i - 1 : i + 1;
      state.visits[i] = state.visits[j]; state.visits[j] = v;
    } else if (act === 'skip') {
      if (s.notDone[id]) delete s.notDone[id]; else { s.notDone[id] = true; delete s.actuals[id]; }
    } else {
      state.visits = V.removeVisit(state.visits, id, settingsFor(s));
      state.subjects.forEach(function (x) { delete x.actuals[id]; delete x.notDone[id]; });
    }
    drawAll();
    var again = all('#rows tr').find(function (tr) { return tr.getAttribute('data-id') === id; });
    var b2 = again && again.querySelector('[data-act="' + act + '"]');
    if (b2 && !b2.hidden) b2.focus();
  });

  // ---------- toolbar ----------
  function toggle(panel, opener) {
    $(panel).hidden = !$(panel).hidden;
    $(opener).setAttribute('aria-expanded', String(!$(panel).hidden));
  }
  function mayDrop(question) { return !state.subjects.some(datesEntered) || confirm(t(question)); }
  $('undo').addEventListener('click', undo);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') hideTip();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) { e.preventDefault(); undo(); }
  });
  $('loadTemplate').addEventListener('click', function () {
    if (!mayDrop('confirmTemplate')) return;
    before();
    clearDates();
    state.visits = TPL[$('template').value]();
    drawAll();
  });
  $('addVisit').addEventListener('click', function () {
    before();
    state.visits.push({ id: V.newId(), name: t('newVisit'), ref: 'anchor', day: 1, unit: 'd', minus: 0, plus: 0 });
    drawAll();
    var inputs = all('#rows input[data-f="name"]'), el = inputs[inputs.length - 1];
    el.focus(); el.select();
  });
  $('clearAll').addEventListener('click', function () {
    if (!state.visits.length || !mayDrop('confirmClear')) return;
    before();
    clearDates();
    state.visits = [];
    drawAll();
  });

  $('wipe').addEventListener('click', function () {
    if (!confirm(t('confirmWipe'))) return;
    try { [STORE, OLD_STORE].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) { /* nothing is stored */ }
    past = []; lastTag = ''; written = null; // the empty schedule is written, so that other tabs drop theirs too
    state = defaultState();
    $('pasteText').value = '';
    drawAll();
    toast(t('wiped'));
  });

  // repeating visits
  function syncRepeatMode() {
    if (!state.visits.length) $('repChain').checked = false;
    $('repRefWrap').hidden = !$('repChain').checked;
    $('repFirstDayWrap').hidden = $('repChain').checked;
  }
  $('addRepeat').addEventListener('click', function () {
    toggle('repeatPanel', 'addRepeat');
    $('repRef').innerHTML = state.visits.map(function (v, i) {
      return '<option value="' + esc(v.id) + '"' + (i === state.visits.length - 1 ? ' selected' : '') + '>' + esc(v.name) + '</option>';
    }).join('');
    syncRepeatMode();
  });
  $('repChain').addEventListener('change', syncRepeatMode);
  $('repCancel').addEventListener('click', function () { toggle('repeatPanel', 'addRepeat'); });
  var LENGTH = { d: 1, w: 7, m: 30.4 };
  $('repeatPanel').addEventListener('submit', function (e) {
    e.preventDefault();
    var num = function (id, d) { var n = parseInt($(id).value, 10); return isNaN(n) ? d : n; };
    var chain = $('repChain').checked && !!visitById($('repRef').value);
    var vs = V.generateRepeating({
      pattern: $('repPattern').value || 'Visit {n}', startNumber: num('repStart', 1),
      count: Math.min(60, Math.max(1, num('repCount', 1))), interval: Math.max(1, num('repInterval', 7)), unit: $('repUnit').value,
      minus: Math.max(0, num('repMinus', 0)), plus: Math.max(0, num('repPlus', 0)),
      chain: chain, ref: chain ? $('repRef').value : 'anchor', firstDay: num('repFirstDay', 1)
    });
    before();
    if (chain) {
      // Visits that counted from the reference with a shorter interval (e.g. C1D8 after C1D1) stay put;
      // those with an equal or longer interval (e.g. End of treatment after the last cycle) now count
      // from the last new visit. New visits go after the reference and the visits that stay.
      var refId = $('repRef').value, interval = vs[0].day * LENGTH[vs[0].unit];
      var at = state.visits.findIndex(function (v) { return v.id === refId; });
      var last = vs[vs.length - 1];
      state.visits.forEach(function (v, i) {
        if (v.ref !== refId) return;
        if (v.day * LENGTH[v.unit] < interval) at = Math.max(at, i);
        else v.ref = last.id;
      });
      Array.prototype.splice.apply(state.visits, [at + 1, 0].concat(vs));
    } else {
      state.visits = state.visits.concat(vs);
    }
    toggle('repeatPanel', 'addRepeat');
    drawAll();
  });

  // paste from Excel
  $('pasteOpen').addEventListener('click', function () { toggle('pastePanel', 'pasteOpen'); if (!$('pastePanel').hidden) $('pasteText').focus(); });
  $('pasteCancel').addEventListener('click', function () { toggle('pastePanel', 'pasteOpen'); });
  $('pastePanel').addEventListener('submit', function (e) {
    e.preventDefault();
    var got = V.parseVisits($('pasteText').value);
    if (got.visits.length) {
      before();
      state.visits = state.visits.concat(got.visits);
    }
    if (got.bad.length || !got.visits.length) {
      $('pasteText').value = got.bad.join('\n') || $('pasteText').value;
      toast(t('paste_bad', { n: got.visits.length, lines: got.bad.join(' | ') || '–' }));
    } else {
      $('pasteText').value = '';
      toggle('pastePanel', 'pasteOpen');
      toast(t('paste_done', { n: got.visits.length }));
    }
    drawAll();
  });

  // ---------- save / open ----------
  function download(name, text, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function baseName() {
    var l = subject().label.replace(/[^\p{L}\p{N}_.\- ]+/gu, ' ').trim().replace(/\s+/g, '_');
    return l ? 'visit-windows_' + l : 'visit-windows';
  }
  $('saveJson').addEventListener('click', function () {
    download(state.subjects.length > 1 ? 'visit-windows_' + today + '.json' : baseName() + '.json', JSON.stringify(state, null, 2), 'application/json');
  });
  $('openJson').addEventListener('click', function () { $('fileInput').click(); });
  $('fileInput').addEventListener('change', function () {
    var f = this.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      var next = null;
      try { next = S.read(JSON.parse(reader.result)); } catch (e) { /* not JSON */ }
      if (!next) { toast(t('badFile')); return; }
      before();
      state = next;
      drawAll();
      toast(t('loaded'));
    };
    reader.readAsText(f);
    this.value = '';
  });

  // ---------- exports ----------
  function refPlain(v) {
    if (v.ref === 'anchor') return anchorName();
    var r = visitById(v.ref);
    return r ? r.name : '?';
  }
  $('exportCsv').addEventListener('click', function () {
    var csv = V.toCsv(results, t('csv_headers'), function (r) {
      var v = state.visits[r.index];
      return [r.name, refPlain(v), v.day, t('unit_' + unitKey(v)), r.minus, r.plus, fmt(r.target, false), fmt(r.earliest, false), fmt(r.latest, false),
        fmt(r.suggested, false), r.actual ? fmt(r.actual, false) : '', r.deviation == null ? '' : r.deviation, statusPlain(r).join(' | ')];
    });
    download(baseName() + '.csv', csv, 'text/csv;charset=utf-8');
  });
  function icsOptions(s) {
    return {
      label: s.label, anchorDate: s.anchorDate, reminder: state.settings.reminder,
      describe: function (r) {
        return (r.target ? t('ics_desc', { target: fmt(r.target, false), earliest: fmt(r.earliest, false), latest: fmt(r.latest, false) }) + ' ' : '') +
          statusPlain(r).join(' | ');
      }
    };
  }
  $('exportIcs').addEventListener('click', function () {
    download(baseName() + '.ics', V.toIcs(results, icsOptions(subject())), 'text/calendar;charset=utf-8');
    if (!subject().label.trim()) toast(t('icsNoLabel'));
  });
  $('print').addEventListener('click', function () { window.print(); });

  var toastTimer;
  function toast(msg) {
    $('toast').textContent = msg;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $('toast').hidden = true; }, Math.max(3500, msg.length * 70));
  }

  // ---------- language, other tabs, new day ----------
  all('[data-lang]').forEach(function (b) {
    b.addEventListener('click', function () { prefs.lang = b.getAttribute('data-lang'); drawAll(); });
  });
  window.addEventListener('storage', function (e) { if (e.key === STORE && e.newValue) adopt(e.newValue); });
  KEEP.listen(adopt);
  function adopt(text) {
    if (text === written) return;
    var next = null;
    try { next = S.read(JSON.parse(text)); } catch (x) { /* ignore */ }
    if (!next) return;
    // the chosen participant is each tab's own; without this check two tabs would answer each other for ever
    var mine = state.current;
    next.current = mine;
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    before();
    state = next;
    if (state.subjects.some(function (s) { return s.id === mine; })) state.current = mine;
    written = JSON.stringify(state); // already saved by the other tab; writing it back could undo a newer change there
    applyI18n(); bindSettings(); renderRows();
    refresh();
    toast(t('otherTab'));
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && today !== todayIso()) refresh(); });

  if (!KEEP.on) drawAll();
  else KEEP.read(function (kept) {
    try {
      var next = kept && S.read(JSON.parse(kept.state));
      if (next) {
        state = next; written = JSON.stringify(state);
        Object.assign(prefs, JSON.parse(kept.prefs)); checkPrefs(); writtenPrefs = JSON.stringify(prefs);
      }
    } catch (e) { /* the copy in localStorage is used */ }
    drawAll();
  });
}());
