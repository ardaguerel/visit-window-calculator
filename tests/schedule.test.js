// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../js/schedule.js');

const base = { anchorDate: '2027-01-04', convention: 'day1', saturdayWorking: false, prefer: 'earlier', closures: [] };
const visit = (o) => Object.assign({ id: 'x', name: 'V', ref: 'anchor', day: 1, minus: 0, plus: 0, actual: '' }, o);

test('Day 1 convention: anchor is Day 1, no Day 0', () => {
  const [d1, d8, dm1] = V.compute([
    visit({ id: 'a', day: 1 }), visit({ id: 'b', day: 8 }), visit({ id: 'c', day: -1 })
  ], base);
  assert.equal(d1.target, '2027-01-04');
  assert.equal(d8.target, '2027-01-11');
  assert.equal(dm1.target, '2027-01-03');
});

test('Day 0 convention: anchor is Day 0', () => {
  const [d7] = V.compute([visit({ day: 7 })], Object.assign({}, base, { convention: 'day0' }));
  assert.equal(d7.target, '2027-01-11');
});

test('Day 0 under Day 1 convention is flagged', () => {
  const [r] = V.compute([visit({ day: 0 })], base);
  assert.ok(r.flags.includes('day0'));
});

test('weekend target moves to nearest working day, earlier on a tie', () => {
  // 2027-01-09 is a Saturday: Friday and Monday are 1 and 2 days away -> Friday
  const [r] = V.compute([visit({ day: 6, minus: 3, plus: 3 })], base);
  assert.equal(r.target, '2027-01-09');
  assert.equal(r.suggested, '2027-01-08');
  assert.ok(r.flags.includes('shifted'));
});

test('nearest working day wins over the tie-break preference', () => {
  // 2027-01-10 is a Sunday: Friday is 2 back, Monday is 1 ahead -> Monday
  const [sun] = V.compute([visit({ day: 7, minus: 3, plus: 3 })], base);
  assert.equal(sun.suggested, '2027-01-11');
});

test('true tie follows the earlier/later preference', () => {
  // 2027-07-15 (Thursday) is a holiday; Wednesday and Friday are both 1 day away
  const s = Object.assign({}, base, { anchorDate: '2027-07-15' });
  const [early] = V.compute([visit({ day: 1, minus: 2, plus: 2 })], s);
  assert.equal(early.suggested, '2027-07-14');
  const [late] = V.compute([visit({ day: 1, minus: 2, plus: 2 })], Object.assign({}, s, { prefer: 'later' }));
  assert.equal(late.suggested, '2027-07-16');
});

test('Saturday can be a working day', () => {
  const [r] = V.compute([visit({ day: 6, minus: 3, plus: 3 })], Object.assign({}, base, { saturdayWorking: true }));
  assert.equal(r.suggested, '2027-01-09');
});

test('religious holiday is avoided (Ramazan Bayramı 2027-03-09..11)', () => {
  const [r] = V.compute([visit({ day: 1, minus: 3, plus: 3 })], Object.assign({}, base, { anchorDate: '2027-03-10' }));
  assert.equal(r.targetInfo.reason, 'holiday');
  // 03-09, 03-11 holidays, 03-08 half-day arefe (working), 03-12 Friday working -> earlier first: 03-08 at -2? 03-12 at +2.
  // distance 1: 03-09 (hol), 03-11 (hol); distance 2: 03-08 (half, working) chosen before 03-12
  assert.equal(r.suggested, '2027-03-08');
  assert.ok(r.flags.includes('halfDay'));
});

test('every loaded year has both feasts, and a week 60 visit in 2028 is covered', () => {
  const H = V.holidays;
  for (let y = H.covered.from; y <= H.covered.to; y++) {
    assert.equal(H.list(y).filter((h) => /Feast.* day \d/.test(h.en)).length, 7, String(y));
  }
  const [r] = V.compute([visit({ day: 420, minus: 7, plus: 7 })], Object.assign({}, base, { anchorDate: '2027-01-04' }));
  assert.equal(r.target, '2028-02-27');
  assert.ok(!r.flags.includes('holidaysUnknown'));
  assert.equal(r.suggested, '2028-02-25');
});

test('23 April 2029 is a full holiday although it is also an arefe', () => {
  assert.equal(V.dayInfo('2029-04-23', base).reason, 'holiday');
});

test('fixed holiday is avoided (29 October)', () => {
  const info = V.dayInfo('2027-10-29', base);
  assert.equal(info.reason, 'holiday');
  assert.equal(V.dayInfo('2027-10-28', base).reason, 'half');
});

test('site closure is not a working day', () => {
  const s = Object.assign({}, base, { closures: ['2027-01-04'] });
  const [r] = V.compute([visit({ day: 1, minus: 0, plus: 2 })], s);
  assert.equal(r.suggested, '2027-01-05');
});

test('no working day in window is flagged', () => {
  const [r] = V.compute([visit({ day: 6, minus: 0, plus: 1 })], base); // Sat + Sun
  assert.equal(r.suggested, null);
  assert.ok(r.flags.includes('noWorkingDay'));
});

test('chained visit uses the actual date of its reference when entered', () => {
  const res = V.compute([
    visit({ id: 'c1', name: 'C1D1', day: 1, actual: '2027-01-06' }),
    visit({ id: 'c2', name: 'C2D1', ref: 'c1', day: 21, minus: 3, plus: 3 })
  ], base);
  assert.equal(res[1].basis, 'refActual');
  assert.equal(res[1].target, '2027-01-27');
});

test('chained visit falls back to the planned date', () => {
  const res = V.compute([
    visit({ id: 'c1', day: 1 }), visit({ id: 'c2', ref: 'c1', day: 21 })
  ], base);
  assert.equal(res[1].basis, 'refPlanned');
  assert.equal(res[1].target, '2027-01-25');
});

test('actual date outside the window is a deviation', () => {
  const [r] = V.compute([visit({ day: 8, minus: 1, plus: 1, actual: '2027-01-14' })], base);
  assert.ok(r.flags.includes('late'));
  assert.equal(r.deviation, 3);
  assert.equal(V.daysOutside(r), 2);
  const [ok] = V.compute([visit({ day: 8, minus: 1, plus: 1, actual: '2027-01-12' })], base);
  assert.ok(ok.flags.includes('inWindow'));
});

test('reference to a later or unknown visit is rejected', () => {
  const res = V.compute([visit({ id: 'a', ref: 'b' }), visit({ id: 'b' })], base);
  assert.ok(res[0].flags.includes('badRef'));
});

test('dates beyond the loaded holiday years are flagged', () => {
  const [r] = V.compute([visit({ day: 1 })], Object.assign({}, base, { anchorDate: (V.holidays.covered.to + 1) + '-06-01' }));
  assert.ok(r.flags.includes('holidaysUnknown'));
});

test('generator: chained cycles', () => {
  const vs = V.generateRepeating({ pattern: 'C{n}D1', startNumber: 2, count: 3, interval: 21, minus: 3, plus: 3, chain: true, ref: 'c1' });
  assert.deepEqual(vs.map((v) => v.name), ['C2D1', 'C3D1', 'C4D1']);
  assert.equal(vs[0].ref, 'c1');
  assert.equal(vs[1].ref, vs[0].id);
});

test('generator: fixed study days', () => {
  const vs = V.generateRepeating({ pattern: 'Week {n}', startNumber: 1, count: 3, interval: 7, firstDay: 8, chain: false });
  assert.deepEqual(vs.map((v) => v.day), [8, 15, 22]);
});

test('ICS export is well formed', () => {
  const res = V.compute([visit({ id: 'a', name: 'Screening, visit; 1', day: 1 })], base);
  const ics = V.toIcs(res, { label: 'Study X', describe: () => 'Window', stamp: '20270101T000000Z' });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20270104'));
  assert.ok(ics.includes('DTEND;VALUE=DATE:20270105'));
  assert.ok(ics.includes('Screening\\, visit\\; 1'));
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
});

test('ICS: a moved visit keeps its UID, another subject or visit gets its own', () => {
  const vs = [visit({ id: 'c1d1', day: 1 }), visit({ id: 'c2d1', day: 22, minus: 3, plus: 3 })];
  const uids = (anchorDate, label) => V.toIcs(V.compute(vs, Object.assign({}, base, { anchorDate })), { label, anchorDate }).match(/^UID:.*$/gm);
  const a = uids('2027-01-04', 'STUDY-001 / 0005');
  assert.deepEqual(uids('2027-01-05', ' study-001 /  0005'), a);
  const all = a.concat(uids('2027-01-04', 'STUDY-001 / 0006'), uids('2027-01-04', ''), uids('2027-01-05', ''));
  assert.equal(new Set(all).size, 8);
  assert.ok(!a.join().includes('0005'));
});

test('ICS: a later export has a higher SEQUENCE', () => {
  const res = V.compute([visit()], base), seq = (o) => +V.toIcs(res, o).match(/SEQUENCE:(\d+)/)[1];
  assert.equal(seq({ sequence: 7 }), 7);
  assert.ok(seq({}) > 29000000 && seq({}) < 2147483647);
});

test('CSV export escapes separators and has a BOM', () => {
  const csv = V.toCsv([{ a: 'x;y' }], ['A'], (r) => [r.a]);
  assert.equal(csv, '﻿A\r\n"x;y"\r\n');
});

// ---------- version 2 ----------
const S = require('../js/state.js');
const with_ = (o) => Object.assign({}, base, o);

test('impossible dates and half-typed years are refused', () => {
  for (const d of ['2027-02-31', '2027-13-01', '0202-01-01', '27-01-01', '', null]) assert.equal(V.isIso(d), false, String(d));
  assert.equal(V.isIso('2028-02-29'), true);
});

test('an empty or absurd day is flagged and gives no date', () => {
  for (const day of [null, NaN, '', 9999999999]) {
    const [r] = V.compute([visit({ day })], base);
    assert.ok(r.flags.includes('badDay'), String(day));
    assert.equal(r.target, null);
  }
});

test('weeks and calendar months, with the last day of short months', () => {
  const [w, m, chain] = V.compute([
    visit({ id: 'w', day: 4, unit: 'w' }), visit({ id: 'm', day: 1, unit: 'm' }), visit({ id: 'c', ref: 'm', day: 12, unit: 'm' })
  ], with_({ anchorDate: '2027-01-31' }));
  assert.equal(w.target, '2027-02-28');
  assert.equal(m.target, '2027-02-28');
  assert.equal(chain.target, '2028-02-28');
  assert.equal(V.addMonths('2027-03-31', -1), '2027-02-28');
  assert.equal(V.addMonths('2027-01-15', -2), '2026-11-15');
});

test('half days are avoided only when asked and when a full day exists', () => {
  // 2027-10-28 (Thursday) is a half day, 10-29 a holiday
  const v = [visit({ day: 1, minus: 2, plus: 2 })], s = with_({ anchorDate: '2027-10-28' });
  assert.equal(V.compute(v, s)[0].suggested, '2027-10-28');
  assert.equal(V.compute(v, Object.assign({ avoidHalf: true }, s))[0].suggested, '2027-10-27');
  assert.equal(V.compute([visit({ day: 1 })], Object.assign({ avoidHalf: true }, s))[0].suggested, '2027-10-28');
});

test('later visits can count from the suggested date', () => {
  const v = [visit({ id: 'a', day: 6, minus: 3, plus: 3 }), visit({ id: 'b', ref: 'a', day: 21 })];
  assert.equal(V.compute(v, base)[1].target, '2027-01-30');
  assert.equal(V.compute(v, with_({ chainFrom: 'suggested' }))[1].target, '2027-01-29');
});

test('today: open, overdue, not done, future and earlier than the reference', () => {
  const s = with_({ today: '2027-01-12' });
  const f = (o) => V.compute([visit(o)], s)[0].flags;
  assert.ok(f({ day: 8, plus: 2 }).includes('open'));
  assert.ok(f({ day: 8, plus: 1 }).includes('open'));
  assert.ok(f({ day: 8 }).includes('overdue'));
  assert.ok(!f({ day: 8, actual: '2027-01-11' }).includes('overdue'));
  assert.ok(f({ day: 8, actual: '2027-01-13' }).includes('future'));
  assert.ok(f({ day: 7, actual: '2027-01-10' }).includes('actualClosed'));
  const nd = f({ day: 8, notDone: true });
  assert.ok(nd.includes('notDone') && !nd.includes('overdue'));
  const r = V.compute([visit({ id: 'a', actual: '2027-01-08' }), visit({ id: 'b', ref: 'a', day: 7, actual: '2027-01-07' })], s);
  assert.ok(r[1].flags.includes('beforeRef'));
});

test('deleting a visit keeps the planned dates of the visits that counted from it', () => {
  const list = [
    visit({ id: 'a', day: 1 }), visit({ id: 'b', ref: 'a', day: 21 }), visit({ id: 'c', ref: 'b', day: 3, unit: 'm' }),
    visit({ id: 'pre', day: -7 }), visit({ id: 'p2', ref: 'pre', day: 2 })
  ];
  for (const convention of ['day1', 'day0']) {
    const s = with_({ convention }), dates = (l) => Object.fromEntries(V.compute(l, s).map((r) => [r.id, r.target]));
    const before = dates(list);
    for (const id of ['a', 'b', 'pre']) {
      const left = V.removeVisit(list, id, s), after = dates(left);
      assert.equal(left.length, list.length - 1);
      for (const k of Object.keys(after)) assert.equal(after[k], before[k], convention + ' ' + id + ' ' + k);
    }
  }
});

test('closures: Turkish dates, ranges, notes, and unread lines are reported', () => {
  const c = V.parseClosures('2027-03-01\n15.03.2027 – 17.03.2027 sayım\n05/04/2027, 06.04.2027\n31.12.2027 ile 02.01.2028: kapanış');
  assert.deepEqual(c.dates, ['2027-03-01', '2027-03-15', '2027-03-16', '2027-03-17', '2027-04-05', '2027-04-06', '2027-12-31', '2028-01-01', '2028-01-02']);
  assert.equal(c.notes['2027-03-16'], 'sayım');
  assert.equal(c.notes['2028-01-01'], 'kapanış');
  assert.deepEqual(c.bad, []);
  const bad = V.parseClosures('31.02.2027\n15.03\ninventory\n17.03.2027 - 15.03.2027\n01.05.2027 - 40.05.2027');
  assert.equal(bad.bad.length, 5);
  assert.deepEqual(V.parseClosures('2027-01-01 2027-01-02; 2027-01-05').dates, ['2027-01-01', '2027-01-02', '2027-01-05']);
});

test('visits pasted from Excel', () => {
  const p = V.parseVisits('Visit\tDay\tWindow\r\nScreening\tDay -14\t-0/+13\r\nWeek 4\tDay 29\t±3\r\nW8\tWeek 8\t7\r\nM6\t6 months\t−14\t+7\r\nBaseline\t1\r\nVizit 5\tGün 57\t± 3 gün');
  assert.deepEqual(p.bad, []);
  assert.deepEqual(p.visits.map((v) => [v.name, v.day, v.unit, v.minus, v.plus]), [
    ['Screening', -14, 'd', 0, 13], ['Week 4', 29, 'd', 3, 3], ['W8', 8, 'w', 7, 7], ['M6', 6, 'm', 14, 7], ['Baseline', 1, 'd', 0, 0], ['Vizit 5', 57, 'd', 3, 3]
  ]);
  assert.deepEqual(V.parseVisits('A\t1\nB\tsoon\nC\t8\tabout 3').bad, ['B\tsoon', 'C\t8\tabout 3']);
  assert.equal(V.parseVisits('A\t8\tabout 3').bad.length, 1);
});

test('start date finder counts what moves and ignores entered dates', () => {
  const v = [visit({ id: 'a', day: 1, actual: '2027-01-04' }), visit({ id: 'b', name: 'B', day: 6 }), visit({ id: 'c', name: 'C', day: 13, minus: 1, plus: 1 })];
  const d = V.tryAnchors(v, base, '2027-01-04', 7);
  assert.deepEqual([d[0].level, d[0].none, d[0].moved], ['bad', ['B'], ['C']]);
  assert.equal(d[5].working, false);
  assert.equal(d[3].level, 'ok'); // Thursday: Day 6 is a Tuesday, Day 13 a Tuesday
});

test('agenda: period, overdue visits and visits on the same day', () => {
  const run = (anchorDate, extra) => V.compute([visit({ id: 'a', day: 1 }), visit(Object.assign({ id: 'b', day: 8 }, extra))], with_({ anchorDate, today: '2027-01-11' }));
  const items = V.agenda([{ subject: 1, results: run('2027-01-04') }, { subject: 2, results: run('2027-01-11', { day: 30 }) }], '2027-01-11', 14);
  assert.deepEqual(items.map((i) => [i.subject, i.date, i.overdue, i.sameDay]), [[1, '2027-01-04', true, 1], [1, '2027-01-11', false, 2], [2, '2027-01-11', false, 2]]);
});

test('ICS: emoji, reminder, not-done visits and several participants', () => {
  const res = V.compute([visit({ id: 'a', name: 'PK 🩸'.repeat(20) }), visit({ id: 'b', day: 8, notDone: true })], base);
  const ics = V.toIcsAll([{ results: res, opts: { label: 'S / 1', reminder: 2 } }, { results: res, opts: { label: 'S / 2' } }]);
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.equal(ics.match(/BEGIN:VCALENDAR/g).length, 1);
  assert.equal(new Set(ics.match(/^UID:.*$/gm)).size, 2);
  assert.equal(ics.match(/TRIGGER:-P2D/g).length, 1);
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(ics.replace(/\r\n /g, '').includes('PK 🩸'.repeat(20)));
});

test('ICS: event codes are the same as in version 1', () => {
  const uid = V.toIcs(V.compute([visit({ id: 'c1d1' })], base), { label: 'STUDY-001 / 0005' }).match(/^UID:(.*)$/m)[1];
  assert.equal(uid, '21gtxkq764a-gg3yebqrbz@visit-window-calculator');
});

test('CSV: text that looks like a formula stays text, numbers stay numbers', () => {
  assert.equal(V.toCsv([1], ['a'], () => ['=1+1', '-3', '+2', '-1 week', -28]), "\uFEFFa\r\n'=1+1;-3;+2;'-1 week;-28\r\n");
});

test('saved data: version 1 is read, with its dates and settings', () => {
  const s = S.read({ version: 1, lang: 'tr', settings: { anchorDate: '2027-01-04', label: 'X / 1', convention: 'day0', closuresText: 'a' },
    visits: [{ id: 'a', name: 'A', ref: 'anchor', day: 1, minus: 0, plus: 2, actual: '2027-01-05' }, { id: 'b', name: 'B', ref: 'a', day: null, minus: 0, plus: 0, actual: '' }] });
  assert.equal(s.subjects.length, 1);
  assert.equal(s.subjects[0].label, 'X / 1');
  assert.deepEqual(s.subjects[0].actuals, { a: '2027-01-05' });
  assert.equal(s.settings.convention, 'day0');
  assert.equal(s.visits[1].day, null);
  assert.deepEqual(S.read(JSON.parse(JSON.stringify(s))), s);
  assert.equal(S.visitsFor(s, s.subjects[0])[0].actual, '2027-01-05');
});

test('saved data: files that are not schedules are refused, wrong values are replaced', () => {
  const v = { id: 'a', name: 'A' };
  for (const bad of [null, 5, [], {}, { visits: [] }, { settings: {}, visits: [{ id: 'a' }] }, { settings: {}, visits: [v, v] }]) assert.equal(S.read(bad), null);
  const s = S.read({ settings: { closuresText: 5, prefer: 'x', reminder: 'y' }, visits: [v], subjects: [{ id: 7, actuals: { a: '2027-02-31', zz: '2027-01-01' } }, null] });
  assert.equal(s.settings.closuresText, '');
  assert.equal(s.settings.prefer, 'earlier');
  assert.equal(s.settings.reminder, 0);
  assert.deepEqual(s.subjects[0].actuals, {});
  assert.equal(s.current, s.subjects[0].id);
});

test('English and Turkish have the same texts with the same placeholders', () => {
  const { en, tr } = require('../js/i18n.js').VWC_I18N;
  assert.deepEqual(Object.keys(tr).sort(), Object.keys(en).sort());
  const marks = (x) => (String(x).match(/\{\w+\}/g) || []).sort().join();
  for (const k of Object.keys(en)) {
    assert.equal(marks(tr[k]), marks(en[k]), k);
    if (Array.isArray(en[k])) assert.equal(tr[k].length, en[k].length, k);
  }
});
