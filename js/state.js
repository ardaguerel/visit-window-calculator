/* The saved data: defaults, and a careful reader for stored or opened files. No DOM; covered by tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./schedule.js'));
  else root.VWC_STATE = factory(root.VWC);
}(typeof self !== 'undefined' ? self : this, function (V) {
  'use strict';

  var SETTINGS = {
    anchorLabel: 'C1D1', convention: 'day1', prefer: 'earlier', chainFrom: 'target',
    saturdayWorking: false, avoidHalf: false, closuresText: '', reminder: 0
  };
  var CHOICES = { convention: ['day1', 'day0'], prefer: ['earlier', 'later'], chainFrom: ['target', 'suggested'] };

  function text(x, max) { return typeof x === 'string' ? x.slice(0, max) : ''; }
  function newSubject(anchorDate, label) {
    return { id: V.newId(), label: label || '', anchorDate: anchorDate || '', actuals: {}, notDone: {} };
  }

  function readSettings(raw) {
    var out = Object.assign({}, SETTINGS);
    raw = raw && typeof raw === 'object' ? raw : {};
    Object.keys(CHOICES).forEach(function (k) { if (CHOICES[k].indexOf(raw[k]) !== -1) out[k] = raw[k]; });
    out.saturdayWorking = raw.saturdayWorking === true;
    out.avoidHalf = raw.avoidHalf === true;
    if (typeof raw.anchorLabel === 'string') out.anchorLabel = text(raw.anchorLabel, 40);
    out.closuresText = text(raw.closuresText, 20000);
    out.reminder = Math.min(30, Math.max(0, raw.reminder | 0));
    return out;
  }

  function readVisit(v) {
    var int = function (x) { return Math.max(0, parseInt(x, 10) || 0); };
    return {
      id: v.id, name: text(v.name, 80), ref: typeof v.ref === 'string' && v.ref ? v.ref : 'anchor',
      day: V.validDay(v.day) ? Math.trunc(+v.day) : null,   // an empty day stays empty; it must not turn into Day 0
      unit: v.unit === 'w' || v.unit === 'm' ? v.unit : 'd',
      minus: int(v.minus), plus: int(v.plus)
    };
  }

  /**
   * Reads version 1 (one participant, actual dates inside the visits) and version 2 data.
   * @returns the state, or null if this is not a schedule
   */
  function read(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.visits) || !raw.settings || typeof raw.settings !== 'object') return null;
    var ids = {};
    for (var i = 0; i < raw.visits.length; i++) {
      var v = raw.visits[i];
      if (!v || typeof v.id !== 'string' || !v.id || typeof v.name !== 'string' || v.id === 'anchor' || ids['_' + v.id]) return null;
      ids['_' + v.id] = true;
    }
    var state = { version: 2, settings: readSettings(raw.settings), visits: raw.visits.map(readVisit), subjects: [] };

    if (Array.isArray(raw.subjects)) {
      var seen = {};
      raw.subjects.forEach(function (s) {
        if (!s || typeof s !== 'object') return;
        var out = newSubject(V.isIso(s.anchorDate) ? s.anchorDate : '', text(s.label, 60));
        if (typeof s.id === 'string' && s.id && !seen['_' + s.id]) out.id = s.id;
        seen['_' + out.id] = true;
        state.visits.forEach(function (v) {
          var a = s.actuals && s.actuals[v.id];
          if (V.isIso(a)) out.actuals[v.id] = a;
          if (s.notDone && s.notDone[v.id] === true) out.notDone[v.id] = true;
        });
        state.subjects.push(out);
      });
    } else {
      var one = newSubject(V.isIso(raw.settings.anchorDate) ? raw.settings.anchorDate : '', text(raw.settings.label, 60));
      raw.visits.forEach(function (v) { if (V.isIso(v.actual)) one.actuals[v.id] = v.actual; });
      state.subjects.push(one);
    }
    if (!state.subjects.length) state.subjects.push(newSubject());
    state.current = state.subjects.some(function (s) { return s.id === raw.current; }) ? raw.current : state.subjects[0].id;
    return state;
  }

  /** The visits with one participant's dates, ready for VWC.compute. */
  function visitsFor(state, subject) {
    return state.visits.map(function (v) {
      return Object.assign({}, v, { actual: subject.actuals[v.id] || '', notDone: !!subject.notDone[v.id] });
    });
  }

  return { read: read, newSubject: newSubject, visitsFor: visitsFor, SETTINGS: SETTINGS };
}));
