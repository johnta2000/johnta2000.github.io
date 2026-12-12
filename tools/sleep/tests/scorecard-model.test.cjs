const { test } = require('node:test');
const assert = require('node:assert/strict');
const D = require('../model.js');
const S = require('../scorecard-model.js');

const today = '2026-11-26';
const days = ['2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25'];
const fields = ['durationMinutes', 'score', 'recovery', 'workoutMinutes'];
function member(id, rows, options = {}) {
  const provider = options.provider || 'whoop';
  const nights = rows.map((row, index) => ({ sleepDate: days[index], source: provider, scoreKind: 'native', ...row }));
  return { id, name: id, provider, metrics: fields, shareDays: 90, self: false, nights, ...options };
}
const full = (id, row, options) => member(id, days.map(() => row), options);
const person = (rows, id) => rows.find(row => row.person.id === id);
const result = row => [row.person.id, row.value, row.rank];

test('weekly results match established standings for every demo week and all four metrics', () => {
  const input = D.sampleGroup(today);
  const original = structuredClone(input);
  const model = S.build(input, today);
  assert.equal(model.selfId, 'you');
  assert.equal(model.memberById.you.name, 'You');
  assert.equal(model.memberById.you.provider, 'WHOOP');
  assert.equal(model.ladderWeeks.length, 26);
  for (const week of model.ladderWeeks) {
    const next = new Date(Date.parse(week.end) + 86400000).toISOString().slice(0, 10);
    S.metricKeys.forEach((key, index) => {
      const { entries } = D.standings(input, fields[index], next);
      assert.deepEqual(week.weekly[key].map(result), entries.map(e => [e.id, e.result, e.rank ?? null]));
      for (const row of week.weekly[key]) {
        assert.equal(week.byPerson[key][row.person.id], row);
        assert.equal(row.eligible, entries.filter(e => e.eligible).length);
        assert.equal(row.count, row.series.filter(Number.isFinite).length);
      }
    });
  }
  assert.deepEqual(input, original);
});

test('complete weeks exclude today, while the separate today view can inspect incoming readings', () => {
  const group = [member('peer', [{ sleepDate: '2026-11-18', score: 50 }]),
    member('selfId', [{ sleepDate: today, score: 97 }, { sleepDate: '2026-11-27', score: 98 }], { self: true })];
  const { selfId, latestWeek, todayWeek, ladderWeeks, ladderWeek, weekdays } = S.build(group, today);
  assert.equal(selfId, 'selfId');
  assert.deepEqual(weekdays, ['Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue', 'Wed']);
  assert.deepEqual(latestWeek.dates, days);
  assert.equal(latestWeek.label, 'Nov 19–25');
  assert.equal(todayWeek.dateLabel(6), 'Thu, Nov 26');
  assert.equal(todayWeek.weekdays[0], 'Fri');
  assert.equal(latestWeek.byPerson.score.selfId.count, 0);
  assert.deepEqual(S.rowsFor('score', today, todayWeek).map(result), [['selfId', 97, 1], ['peer', null, null]]);
  assert.equal(ladderWeeks.length, 2);
  assert.equal(ladderWeeks.at(-1), latestWeek);
  assert.equal(ladderWeek(null, today), todayWeek);
  assert.equal(ladderWeek(todayWeek.start, days[5]), todayWeek);
  assert.equal(ladderWeek('', '2026-11-18'), ladderWeeks[0]);
  assert.equal(ladderWeek('2026-11-12'), ladderWeeks[0]);
  assert.equal(ladderWeek('bad', '2026-11-27'), latestWeek);
  assert.deepEqual(S.switchWeek(latestWeek, ladderWeeks[0], days[1]), { week: '2026-11-12', night: '2026-11-13' });
  assert.deepEqual(S.switchWeek(ladderWeeks[0], latestWeek, ''), { week: days[0], night: '' });
});

test('the server sharing window is relative to today, even for historical details and medians', () => {
  const short = full('short', { durationMinutes: 500, workoutMinutes: 100 }, { shareDays: 7 });
  short.nights.push({ source: 'whoop', sleepDate: '2026-11-18', workoutMinutes: 999 });
  const long = full('long', { durationMinutes: 400, workoutMinutes: 0 });
  long.nights.push({ source: 'whoop', sleepDate: '2026-11-18', workoutMinutes: 20 });
  const { latestWeek: week, ladderWeeks } = S.build([short, long], today);
  assert.equal(week.byPerson.sleep.short.count, 6);
  assert.equal(week.byPerson.sleep.short.value, 500);
  assert.equal(week.byPerson.workout.short.rank, null);
  assert.match(week.byPerson.workout.short.reason, /6 of 7/);
  assert.equal(week.byPerson.workout.long.value, 0);
  assert.equal(S.medianReading(week.weekly.workout), 0);
  assert.equal(person(week.nightly.workout[0], 'short').reason, 'Outside sharing window');
  assert.equal(S.medianReading(week.nightly.workout[0]), 0);
  assert.equal(S.medianReading(week.nightly.workout[1]), 50);
  assert.equal(ladderWeeks[0].byPerson.workout.short.reason, 'Outside sharing window');
  assert.equal(ladderWeeks[0].byPerson.workout.short.count, 0);
});

test('hidden metrics, unsupported providers and derived scores do not enter any series or median', () => {
  const hidden = full('hidden', { score: 100, recovery: 100, durationMinutes: 999 }, { metrics: [] });
  const partial = full('partial', { score: 100, recovery: 50, durationMinutes: 999 }, { metrics: ['recovery'] });
  const watch = full('watch', { score: 90, recovery: 99, durationMinutes: 420 }, { provider: 'garmin' });
  watch.nights.push(...days.map(sleepDate => ({ sleepDate, source: 'whoop', durationMinutes: 888, recovery: 98 })));
  const derived = full('derived', { score: 95, scoreKind: 'derived' });
  const { latestWeek: week, memberById } = S.build([hidden, partial, watch, derived], today);
  assert.equal(memberById.hidden.private, true);
  assert.equal(memberById.partial.private, false);
  assert.equal(memberById.watch.provider, 'Garmin');
  assert.equal(week.byPerson.score.hidden.reason, 'Private');
  assert.equal(week.byPerson.score.partial.reason, 'Not shared');
  assert.equal(week.byPerson.recovery.watch.reason, 'WHOOP only');
  assert.equal(week.byPerson.score.derived.reason, 'No readings');
  for (const row of [week.byPerson.sleep.hidden, week.byPerson.sleep.partial, week.byPerson.recovery.watch, week.byPerson.score.derived]) {
    assert.deepEqual(row.series, Array(7).fill(null));
    assert.deepEqual([row.avg, row.low, row.high, row.value, row.rank], Array(5).fill(null));
    assert.equal(row.person.nights, undefined);
  }
  assert.equal(S.medianReading(week.weekly.sleep), 420);
  assert.deepEqual(week.nightly.recovery.map(S.medianReading), Array(7).fill(50));
  assert.deepEqual(week.nightly.score.map(S.medianReading), Array(7).fill(90));
});

test('day ranks include sparse readings, distinguish gaps from rest and honor displayed ties', () => {
  const a = full('a', { durationMinutes: 480.2, workoutMinutes: 0 });
  const b = full('b', { durationMinutes: 480.4, workoutMinutes: 0 });
  const c = full('c', { durationMinutes: 410, workoutMinutes: 3 });
  const d = member('d', [{ durationMinutes: 550, workoutMinutes: 0 }, { durationMinutes: null }]);
  const { latestWeek: week } = S.build([c, b, a, d], today);
  assert.deepEqual(S.rowsFor('sleep', '', week).map(result), [['a',480,1],['b',480,1],['c',410,3],['d',null,null]]);
  assert.deepEqual(S.rowsFor('sleep', days[0], week).map(result), [['d',550,1],['a',480,2],['b',480,2],['c',410,4]]);
  assert.match(week.byPerson.sleep.d.reason, /1 of 4/);
  assert.equal(week.byPerson.sleep.d.eligible, 3);
  assert.equal(person(week.nightly.sleep[0], 'd').eligible, 4);
  assert.equal(person(week.nightly.workout[0], 'd').rank, 2);
  assert.equal(person(week.nightly.workout[1], 'd').reason, 'Missing');
  assert.equal(week.byPerson.workout.c.value, 21);
  assert.equal(week.byPerson.workout.c.avg, 3);
  assert.equal(week.byPerson.workout.d.value, null);
});

test('duplicates use the last value for that source and date, with weekly range and gaps preserved', () => {
  const a = member('a', [{score:65},{score:82},{score:NaN},{score:85},{score:91}]);
  a.nights.push({ sleepDate: days[0], source: 'whoop', scoreKind: 'native', score: 80 });
  const week = S.build([a], today).latestWeek;
  const row = week.byPerson.score.a;
  assert.deepEqual(row.series, [80,82,null,85,91,null,null]);
  assert.deepEqual([row.low,row.high,row.span,row.count,row.avg,row.value], [80,91,11,4,84.5,84.5]);
  assert.equal(row.reason, '');
  assert.equal(S.medianReading(week.nightly.score[2]), null);
});

test('empty histories, UTC calendar boundaries, stable id lookups and formatting', () => {
  const model = S.build([], '2027-01-04');
  assert.equal(model.selfId, '');
  assert.equal(model.latestWeek.label, 'Dec 28 – Jan 3');
  assert.equal(model.memberById.constructor, undefined);
  assert.deepEqual(model.latestWeek.weekly.sleep, []);
  assert.equal(S.medianReading([]), null);
  const name = 'Taylor';
  const m = S.build([member('x', [], { name }), member('y', [], { name })], '2026-11-03');
  assert.equal(m.members.length, 2);
  assert.equal(m.latestWeek.dateLabel(5), 'Sun, Nov 1');
  assert.equal(S.read('sleep', 485), '8h 05m');
  assert.equal(S.read('workout', 0), '0m');
  assert.equal(S.read('score', null), '—');
  assert.equal(S.read('recovery', 81.26), '81.3%');
  assert.equal(S.difference('score', 1), '1 pt');
});

test('bookmarked weeks keep their original dates after the rolling window advances', () => {
  const sample = D.sampleGroup(today);
  const start = '2026-11-12';
  const original = S.build(sample, today).ladderWeek(start);
  const later = S.build(sample, '2026-11-29', start);
  const restored = later.ladderWeek(start);
  assert.deepEqual(restored.dates, original.dates);
  assert.deepEqual(restored.weekly.sleep.map(result), original.weekly.sleep.map(result));
  assert.equal(later.ladderWeeks[later.ladderWeeks.indexOf(restored) - 1].start, '2026-11-05');
  assert.equal(later.latestWeek.end, '2026-11-28');
  for (const invalid of ['2026-11-31', '2026-02-30', '2026-99-30', '1900-01-01', 'invalid']) {
    const model = S.build(sample, today, invalid);
    assert.equal(model.ladderWeek(invalid), model.latestWeek);
  }
});
