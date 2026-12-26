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
