/* Page logic: state, rendering, import/export. The date logic lives in schedule.js. */
(function () {
  'use strict';
  var V = window.VWC, I18N = window.VWC_I18N, TPL = window.VWC_TEMPLATES, HOL = V.holidays;
  var STORE = 'vwc.state.v1';
  var $ = function (id) { return document.getElementById(id); };

  function todayIso() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function defaultState() {
    var tr = (navigator.language || '').toLowerCase().indexOf('tr') === 0;
    return {
      version: 1, lang: tr ? 'tr' : 'en',
      settings: { anchorDate: todayIso(), anchorLabel: 'C1D1', label: '', convention: 'day1', prefer: 'earlier', saturdayWorking: false, closuresText: '' },
      visits: TPL.onc()
    };
  }
  function load() {
    try { var s = JSON.parse(localStorage.getItem(STORE)); return valid(s) ? s : null; } catch (e) { return null; }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* storage unavailable: keep working in memory */ }
  }
  function valid(s) {
    return s && typeof s === 'object' && s.settings && Array.isArray(s.visits) &&
      s.visits.every(function (v) { return v && typeof v.id === 'string' && typeof v.name === 'string'; });
  }

  var state = load() || defaultState();
  var results = [];

  // ---------- i18n ----------
  function t(key, vars) {
    var s = (I18N[state.lang] && I18N[state.lang][key]);
    if (s == null) s = I18N.en[key];
    if (typeof s !== 'string') return s;
    return s.replace(/\{(\w+)\}/g, function (_, k) { return vars && vars[k] != null ? vars[k] : ''; });
  }
  function applyI18n() {
    document.documentElement.lang = state.lang;
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    document.querySelectorAll('[data-lang]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === state.lang));
    });
    $('coverage').textContent = t('coverage', { from: HOL.covered.from, to: HOL.covered.to }) +
      (HOL.covered.unconfirmed.length ? ' ' + t('coverageOpen', { years: HOL.covered.unconfirmed.join(', ') }) : '');
    document.querySelectorAll('.rowbtns [data-act]').forEach(function (b) { b.title = t(b.getAttribute('data-act')); });
  }

  // ---------- formatting ----------
  var wdCache = {};
  function weekdayName(iso) {
    var key = state.lang + iso;
    if (!wdCache[key]) {
      wdCache[key] = new Intl.DateTimeFormat(state.lang === 'tr' ? 'tr-TR' : 'en-GB', { weekday: 'short', timeZone: 'UTC' })
        .format(new Date(iso + 'T00:00:00Z'));
    }
    return wdCache[key];
  }
  function fmt(iso, withDay) {
    if (!iso) return '–';
    var p = iso.split('-');
    var s = p[2] + '.' + p[1] + '.' + p[0];
    return withDay === false ? s : s + ' ' + weekdayName(iso);
  }
  function fmtShort(iso) { var p = iso.split('-'); return p[2] + '.' + p[1]; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function holName(h) { return h ? (state.lang === 'tr' ? h.tr : h.en) : ''; }

  // ---------- settings ----------
  function closuresList() {
    return (state.settings.closuresText || '').split(/[\s,;]+/).filter(V.isIso);
  }
  function computeSettings() {
    var s = state.settings;
    return { anchorDate: s.anchorDate, convention: s.convention, prefer: s.prefer, saturdayWorking: !!s.saturdayWorking, closures: closuresList() };
  }
  function bindSettings() {
    var s = state.settings;
    $('anchorDate').value = s.anchorDate || '';
    $('anchorLabel').value = s.anchorLabel || '';
    $('label').value = s.label || '';
    $('convention').value = s.convention || 'day1';
    $('prefer').value = s.prefer || 'earlier';
    $('saturdayWorking').checked = !!s.saturdayWorking;
    $('closures').value = s.closuresText || '';
  }
  ['anchorDate', 'anchorLabel', 'label', 'convention', 'prefer', 'saturdayWorking', 'closures'].forEach(function (id) {
    var el = $(id);
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', function () {
      var key = id === 'closures' ? 'closuresText' : id;
      state.settings[key] = el.type === 'checkbox' ? el.checked : el.value;
      if (id === 'anchorLabel') updateRefOptions();
      refresh();
    });
  });

  // ---------- table ----------
  function anchorName() { return state.settings.anchorLabel || t('ref_anchor'); }
  function refOptions(idx, selected) {
    var html = '<option value="anchor"' + (selected === 'anchor' ? ' selected' : '') + '>' + esc(t('ref_anchor')) + '</option>';
    for (var i = 0; i < idx; i++) {
      var v = state.visits[i];
      html += '<option value="' + esc(v.id) + '"' + (selected === v.id ? ' selected' : '') + '>' + esc(t('ref_after', { name: v.name })) + '</option>';
    }
    // keep a dangling reference visible so the error is shown rather than silently changed
    if (selected !== 'anchor' && !state.visits.slice(0, idx).some(function (v) { return v.id === selected; })) {
      var tgt = state.visits.find(function (v) { return v.id === selected; });
      html += '<option value="' + esc(selected) + '" selected>' + esc(t('ref_after', { name: tgt ? tgt.name : '?' })) + '</option>';
    }
    return html;
  }
  function renderRows() {
    var tbody = $('rows');
    tbody.innerHTML = state.visits.map(function (v, i) {
      return '<tr data-id="' + esc(v.id) + '">' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td><input type="text" data-f="name" value="' + esc(v.name) + '" aria-label="' + esc(t('col_visit')) + '"></td>' +
        '<td><select data-f="ref" aria-label="' + esc(t('col_ref')) + '">' + refOptions(i, v.ref || 'anchor') + '</select></td>' +
        '<td class="num"><input type="number" step="1" data-f="day" value="' + esc(v.day) + '" aria-label="' + esc(t('col_day')) + '"></td>' +
        '<td class="num"><input type="number" min="0" step="1" data-f="minus" value="' + esc(v.minus) + '" aria-label="−"></td>' +
        '<td class="num"><input type="number" min="0" step="1" data-f="plus" value="' + esc(v.plus) + '" aria-label="+"></td>' +
        '<td class="calc" data-c="target"></td>' +
        '<td class="calc" data-c="window"></td>' +
        '<td class="calc" data-c="suggested"></td>' +
        '<td><input type="date" data-f="actual" value="' + esc(v.actual || '') + '" aria-label="' + esc(t('col_actual')) + '"></td>' +
        '<td class="status" data-c="status"></td>' +
        '<td class="no-print"><div class="rowbtns">' +
        '<button type="button" data-act="up" aria-label="up">↑</button>' +
        '<button type="button" data-act="down" aria-label="down">↓</button>' +
        '<button type="button" data-act="del" aria-label="delete">✕</button></div></td>' +
        '</tr>';
    }).join('');
    $('empty').hidden = state.visits.length > 0;
    applyI18n();
    refresh();
  }
  function updateRefOptions() {
    document.querySelectorAll('#rows tr').forEach(function (tr, i) {
      var sel = tr.querySelector('select[data-f="ref"]');
      var v = state.visits[i];
      if (sel && v) sel.innerHTML = refOptions(i, v.ref || 'anchor');
    });
  }
  function visitById(id) { return state.visits.find(function (v) { return v.id === id; }); }

  function chip(cls, text) { return '<span class="chip ' + cls + '">' + esc(text) + '</span>'; }
  function reasonText(info) {
    if (!info) return '';
    var r = t('reason_' + info.reason);
    return info.holiday && info.reason === 'holiday' ? r + ' (' + holName(info.holiday) + ')' : r;
  }
  function statusParts(r) {
    var out = [];
    var f = r.flags;
    ['noAnchor', 'badRef', 'refUnresolved', 'day0'].forEach(function (k) {
      if (f.indexOf(k) !== -1) out.push(['bad', t('st_' + k)]);
    });
    if (f.indexOf('noWorkingDay') !== -1) out.push(['bad', t('st_noWorking')]);
    else if (f.indexOf('shifted') !== -1) out.push(['warn', t('st_shifted', { reason: reasonText(r.targetInfo) })]);
    else if (r.suggested && !r.actual) out.push(['ok', t('st_ok')]);
    if (f.indexOf('halfDay') !== -1) out.push(['warn', t('st_half') + ': ' + holName(r.suggestedInfo.holiday)]);
    if (f.indexOf('early') !== -1) out.push(['bad', t('st_early', { n: V.daysOutside(r) })]);
    if (f.indexOf('late') !== -1) out.push(['bad', t('st_late', { n: V.daysOutside(r) })]);
    if (f.indexOf('inWindow') !== -1) {
      var d = r.deviation;
      out.push(['ok', t('st_in', { dev: (d > 0 ? '+' : '') + d + ' ' + t('days') })]);
    }
    if (f.indexOf('holidaysUnknown') !== -1) out.push(['info', t('st_unknown')]);
    return out;
  }

  function refresh() {
    results = V.compute(state.visits, computeSettings());
    var rows = document.querySelectorAll('#rows tr');
    results.forEach(function (r, i) {
      var tr = rows[i];
      if (!tr) return;
      var cell = function (c) { return tr.querySelector('[data-c="' + c + '"]'); };
      var basis = '';
      if (r.basis === 'refActual' || r.basis === 'refPlanned') {
        var ref = visitById(r.ref);
        basis = '<span class="basis">' + esc(t(r.basis === 'refActual' ? 'basis_actual' : 'basis_planned', { name: ref ? ref.name : '' })) + '</span>';
      }
      cell('target').innerHTML = esc(fmt(r.target)) + basis;
      cell('window').textContent = r.target ? fmtShort(r.earliest) + ' – ' + fmtShort(r.latest) : '–';
      cell('suggested').innerHTML = r.suggested ? '<strong>' + esc(fmt(r.suggested)) + '</strong>' : '–';
      var parts = statusParts(r);
      cell('status').innerHTML = parts.map(function (p) { return chip(p[0], p[1]); }).join('');
      tr.classList.toggle('is-bad', parts.some(function (p) { return p[0] === 'bad'; }));
    });
    renderHolidays();
    var s = state.settings;
    $('printTitle').textContent = [s.label, (s.anchorLabel || t('anchorDate')) + ': ' + fmt(s.anchorDate)].filter(Boolean).join(' · ');
    save();
  }

  function renderHolidays() {
    var dates = [];
    results.forEach(function (r) { if (r.earliest) dates.push(r.earliest, r.latest); if (r.actual) dates.push(r.actual); });
    var ul = $('holidayList');
    if (!dates.length) { ul.innerHTML = '<li>' + esc(t('holidaysNone')) + '</li>'; return; }
    dates.sort();
    var from = dates[0], to = dates[dates.length - 1];
    if (V.diffDays(to, from) > 366 * 4) to = V.addDays(from, 366 * 4);
    var closures = closuresList();
    var items = [];
    for (var d = from; d <= to; d = V.addDays(d, 1)) {
      var h = HOL.lookup(d);
      if (h) items.push('<li>' + esc(fmt(d)) + ' — ' + esc(holName(h)) + '</li>');
      else if (closures.indexOf(d) !== -1) items.push('<li>' + esc(fmt(d)) + ' — ' + esc(t('reason_closure')) + '</li>');
    }
    ul.innerHTML = items.length ? items.join('') : '<li>' + esc(t('holidaysNone')) + '</li>';
  }

  // ---------- row events ----------
  var tbody = $('rows');
  function onField(e) {
    var el = e.target, f = el.getAttribute('data-f');
    if (!f) return;
    var v = visitById(el.closest('tr').getAttribute('data-id'));
    if (!v) return;
    if (f === 'day' || f === 'minus' || f === 'plus') {
      var n = parseInt(el.value, 10);
      v[f] = isNaN(n) ? (f === 'day' ? NaN : 0) : n;
    } else v[f] = el.value;
    if (f === 'name') updateRefOptions();
    refresh();
  }
  tbody.addEventListener('input', onField);
  tbody.addEventListener('change', function (e) { if (e.target.tagName === 'SELECT') onField(e); });
  tbody.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var id = b.closest('tr').getAttribute('data-id');
    var i = state.visits.findIndex(function (v) { return v.id === id; });
    var act = b.getAttribute('data-act');
    if (act === 'up' && i > 0) swap(i, i - 1);
    else if (act === 'down' && i < state.visits.length - 1) swap(i, i + 1);
    else if (act === 'del') removeVisit(i);
    renderRows();
  });
  function swap(a, b) { var x = state.visits[a]; state.visits[a] = state.visits[b]; state.visits[b] = x; }

  function offsetToStudyDay(off) {
    if (state.settings.convention === 'day0') return off;
    return off >= 0 ? off + 1 : off;
  }
  /** Deleting a visit re-links visits that counted from it, so their planned dates stay the same. */
  function removeVisit(i) {
    var gone = state.visits[i];
    state.visits.forEach(function (v) {
      if (v.ref !== gone.id) return;
      if (gone.ref && gone.ref !== 'anchor') { v.ref = gone.ref; v.day = (+gone.day) + (+v.day); }
      else { v.ref = 'anchor'; v.day = offsetToStudyDay(V.studyDayOffset(+gone.day, state.settings.convention) + (+v.day)); }
    });
    state.visits.splice(i, 1);
  }

  // ---------- toolbar ----------
  $('loadTemplate').addEventListener('click', function () {
    if (state.visits.length && !confirm(t('confirmTemplate'))) return;
    state.visits = TPL[$('template').value]();
    renderRows();
  });
  $('addVisit').addEventListener('click', function () {
    state.visits.push({ id: V.newId(), name: t('newVisit'), ref: 'anchor', day: 1, minus: 0, plus: 0, actual: '' });
    renderRows();
    var inputs = document.querySelectorAll('#rows input[data-f="name"]');
    if (inputs.length) { inputs[inputs.length - 1].focus(); inputs[inputs.length - 1].select(); }
  });
  $('clearAll').addEventListener('click', function () {
    if (!state.visits.length || confirm(t('confirmClear'))) { state.visits = []; renderRows(); }
  });

  // repeating visits
  function syncRepeatMode() {
    var chain = $('repChain').checked && state.visits.length > 0;
    if (!state.visits.length) $('repChain').checked = false;
    $('repRefWrap').hidden = !chain;
    $('repFirstDayWrap').hidden = chain;
  }
  $('addRepeat').addEventListener('click', function () {
    var p = $('repeatPanel');
    p.hidden = !p.hidden;
    if (!p.hidden) {
      $('repRef').innerHTML = state.visits.map(function (v, i) {
        return '<option value="' + esc(v.id) + '"' + (i === state.visits.length - 1 ? ' selected' : '') + '>' + esc(v.name) + '</option>';
      }).join('');
      syncRepeatMode();
    }
  });
  $('repChain').addEventListener('change', syncRepeatMode);
  $('repCancel').addEventListener('click', function () { $('repeatPanel').hidden = true; });
  $('repeatPanel').addEventListener('submit', function (e) {
    e.preventDefault();
    var num = function (id, d) { var n = parseInt($(id).value, 10); return isNaN(n) ? d : n; };
    var chain = $('repChain').checked && state.visits.length > 0;
    var vs = V.generateRepeating({
      pattern: $('repPattern').value || 'Visit {n}', startNumber: num('repStart', 1),
      count: Math.min(60, Math.max(1, num('repCount', 1))), interval: Math.max(1, num('repInterval', 7)),
      minus: Math.max(0, num('repMinus', 0)), plus: Math.max(0, num('repPlus', 0)),
      chain: chain, ref: chain ? $('repRef').value : 'anchor', firstDay: num('repFirstDay', 1)
    });
    if (chain) {
      // Visits that counted from the reference with a shorter interval (e.g. C1D8 after C1D1) stay put;
      // those with an equal or longer interval (e.g. End of treatment after the last cycle) now count
      // from the last new visit. New visits go after the reference and the visits that stay.
      var refId = $('repRef').value, interval = vs[0].day;
      var at = state.visits.findIndex(function (v) { return v.id === refId; });
      var last = vs[vs.length - 1];
      state.visits.forEach(function (v, i) {
        if (v.ref !== refId) return;
        if (+v.day < interval) at = Math.max(at, i);
        else v.ref = last.id;
      });
      Array.prototype.splice.apply(state.visits, [at + 1, 0].concat(vs));
    } else {
      state.visits = state.visits.concat(vs);
    }
    $('repeatPanel').hidden = true;
    renderRows();
  });

  // save / open
  function download(name, text, mime) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function baseName() {
    var l = (state.settings.label || '').replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '_');
    return l ? 'visit-windows_' + l : 'visit-windows';
  }
  $('saveJson').addEventListener('click', function () {
    download(baseName() + '.json', JSON.stringify({ version: 1, settings: state.settings, visits: state.visits }, null, 2), 'application/json');
  });
  $('openJson').addEventListener('click', function () { $('fileInput').click(); });
  $('fileInput').addEventListener('change', function () {
    var f = this.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var s = JSON.parse(reader.result);
        if (!valid(s)) throw new Error('invalid');
        state.settings = Object.assign(defaultState().settings, s.settings);
        state.visits = s.visits.map(function (v) {
          return { id: v.id, name: v.name, ref: v.ref || 'anchor', day: +v.day, minus: +v.minus || 0, plus: +v.plus || 0, actual: V.isIso(v.actual) ? v.actual : '' };
        });
        bindSettings();
        renderRows();
        toast(t('loaded'));
      } catch (e) { toast(t('badFile')); }
    };
    reader.readAsText(f);
    this.value = '';
  });

  // exports
  function statusPlain(r) { return statusParts(r).map(function (p) { return p[1]; }).join(' | '); }
  function refPlain(v) {
    if (!v.ref || v.ref === 'anchor') return anchorName();
    var r = visitById(v.ref);
    return t('ref_after', { name: r ? r.name : '?' });
  }
  $('exportCsv').addEventListener('click', function () {
    var csv = V.toCsv(results, t('csv_headers'), function (r) {
      var v = state.visits[r.index];
      return [r.name, refPlain(v), v.day, r.minus, r.plus, fmt(r.target, false), fmt(r.earliest, false), fmt(r.latest, false),
        fmt(r.suggested, false), r.actual ? fmt(r.actual, false) : '', r.deviation == null ? '' : r.deviation, statusPlain(r)];
    });
    download(baseName() + '.csv', csv, 'text/csv;charset=utf-8');
  });
  $('exportIcs').addEventListener('click', function () {
    var ics = V.toIcs(results, {
      label: state.settings.label,
      anchorDate: state.settings.anchorDate,
      describe: function (r) {
        if (!r.target) return statusPlain(r);
        return t('ics_desc', { target: fmt(r.target, false), earliest: fmt(r.earliest, false), latest: fmt(r.latest, false) }) + ' ' + statusPlain(r);
      }
    });
    download(baseName() + '.ics', ics, 'text/calendar;charset=utf-8');
    if (!(state.settings.label || '').trim()) toast(t('icsNoLabel'));
  });
  $('print').addEventListener('click', function () { window.print(); });

  var toastTimer;
  function toast(msg) {
    $('toast').textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { $('toast').textContent = ''; }, Math.max(3500, msg.length * 70));
  }

  // language
  document.querySelectorAll('[data-lang]').forEach(function (b) {
    b.addEventListener('click', function () { state.lang = b.getAttribute('data-lang'); applyI18n(); renderRows(); });
  });

  bindSettings();
  renderRows();
}());
