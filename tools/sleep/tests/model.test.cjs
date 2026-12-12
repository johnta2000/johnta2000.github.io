const { test } = require("node:test");
const assert = require("node:assert/strict");
const model = require("../model.js");
const row = (sleepDate, source, durationMinutes, extra = {}) => ({
  sleepDate,
  source,
  durationMinutes,
  score: 80,
  scoreKind: "native",
  ...extra,
});
test("date windows use calendar days and exclude future records", () => {
  const rows = [
    row("2026-09-26", "whoop", 400),
    row("2026-09-27", "whoop", 420),
    row("2026-10-03", "whoop", 450),
    row("2026-10-04", "whoop", 480),
  ];
  assert.deepEqual(
    model.range(rows, 7, "2026-10-03").map((r) => r.sleepDate),
    ["2026-09-27", "2026-10-03"],
  );
});
test("WHOOP averages never blend Apple-derived scores or interpret missing scores as zero", () => {
  const rows = [
    row("2026-10-01", "whoop", 450),
    row("2026-10-02", "whoop", 420, { score: 100, scoreKind: "derived" }),
    row("2026-10-01", "apple_health", 500, { score: 100 }),
  ];
  const stats = model.stats(rows, "score", 7, "2026-10-03");
  assert.equal(stats.average, 80);
  assert.equal(stats.count, 1);
  assert.equal(stats.delta, null);
});
test("comparison periods are adjacent and use only observations in each period", () => {
  const rows = [
    row("2026-10-01", "whoop", 480),
    row("2026-09-26", "whoop", 420),
    row("2026-09-19", "whoop", 100),
  ];
  const stats = model.stats(rows, "durationMinutes", 7, "2026-10-03");
  assert.equal(stats.delta, 60);
  assert.equal(stats.previousCount, 1);
  assert.equal(stats.count, 1);
});
test("device comparisons use only matched nights with valid durations", () => {
  const rows = [
    row("2026-10-01", "whoop", 420),
    row("2026-10-01", "apple_health", 440),
    row("2026-10-02", "whoop", 900),
    row("2026-10-03", "apple_health", 50),
    row("2026-10-03", "whoop", undefined),
  ];
  assert.deepEqual(model.matchedDevices(rows, 7, "2026-10-03"), {
    count: 1,
    whoop: 420,
    apple: 440,
    difference: 20,
  });
});
test("no matched nights are missing, not zeros", () => {
  assert.deepEqual(model.matchedDevices([], 7, "2026-10-03"), {
    count: 0,
    whoop: null,
    apple: null,
    difference: null,
  });
  assert.equal(model.stats([], "score", 7, "2026-10-03").average, null);
});
test("restorative sleep requires both stage measurements", () => {
  assert.equal(
    model.value({ deepMinutes: 80 }, "restorativeMinutes"),
    undefined,
  );
  assert.equal(
    model.value({ deepMinutes: 0, remMinutes: 100 }, "restorativeMinutes"),
    100,
  );
});
test("invalid stage totals are not graphed as negative light sleep", () => {
  assert.equal(
    model.stages({ durationMinutes: 100, deepMinutes: 80, remMinutes: 80 }),
    null,
  );
  assert.equal(model.stages({ durationMinutes: 400 }), null);
  const stages = model.stages({
    durationMinutes: 400,
    deepMinutes: 80,
    remMinutes: 100,
  });
  assert.equal(
    stages.reduce((sum, stage) => sum + stage.minutes, 0),
    400,
  );
});
test("stage totals use asleep time and preserve the provenance of the remainder", () => {
  const night = row("2026-10-03", "whoop", 430, {
    asleepAt: "2026-10-02T23:00:00Z", wokeAt: "2026-10-03T07:00:00Z",
    deepMinutes: 80, remMinutes: 100,
  });
  const totals = model.stageTotals(night);
  assert.deepEqual(totals, {
    total: 430,
    parts: [
      { label: "REM", minutes: 100 },
      { label: "Light", minutes: 250 },
      { label: "Deep", minutes: 80 },
    ],
  });
  for (const source of ["apple_health", "eightsleep", "manual"]) {
    const imported = model.stageTotals({ ...night, source });
    assert.deepEqual(imported.parts[1], { label: "Other sleep", minutes: 250 });
  }
  const garmin = model.stageTotals({ ...night, source: "garmin", lightMinutes: 240 });
  assert.deepEqual(garmin.parts[1], { label: "Light", minutes: 240 });
  assert.deepEqual(garmin.parts[3], { label: "Unclassified", minutes: 10 });
});
test("stage totals reject incomplete and inconsistent data without inventing missing stages", () => {
  const night = row("2026-10-03", "garmin", 400, { deepMinutes: 90, remMinutes: 100 });
  assert.equal(model.stageTotals(null), null);
  assert.equal(model.stageTotals(night), null);
  assert.equal(model.stageTotals({ ...night, lightMinutes: 211 }), null);
  assert.equal(model.stageTotals({ ...night, lightMinutes: 200, deepMinutes: -1 }), null);
  assert.equal(model.stageTotals({ ...night, source: "whoop", remMinutes: undefined }), null);
  const fractional = model.stageTotals({
    ...night, durationMinutes: 400.3, lightMinutes: 210.1, remMinutes: 100.2,
  });
  assert.equal(fractional.parts.length, 3);
  assert.equal(model.stageTotals({ ...night, lightMinutes: 200, remMinutes: 0 }).parts[0].minutes, 0);
});
test("durations round across hour boundaries and preserve genuine zero", () => {
  assert.equal(model.duration(479.8), "8h 00m");
  assert.equal(model.duration(0), "0m");
  assert.equal(model.duration(45), "45m");
  assert.equal(model.duration(59.8), "1h 00m");
  assert.equal(model.duration(-72), "−1h 12m");
  assert.equal(model.duration(72, true), "+1h 12m");
  assert.equal(model.duration(0, true), "0m");
  assert.equal(model.duration(-0.2, true), "−<1m");
  assert.equal(model.duration(0.2), "<1m");
  assert.equal(model.duration(Infinity), "—");
  assert.equal(model.duration(undefined), "—");
  assert.equal(model.duration(null), "—");
});
test("sample data is deterministic, separate, and covers all ranges with a previous period", () => {
  const first = model.sample("2026-10-03"),
    second = model.sample("2026-10-03");
  assert.deepEqual(first, second);
  first.nights[0].score = -1;
  assert.notEqual(first.nights[0].score, second.nights[0].score);
  assert.equal(second.whoopDays.length, 98);
  assert.equal(second.whoopDays.at(-1).sleepDate, "2026-10-03");
  assert.ok(second.whoopDays.every(day => day.recovery >= 0 && day.recovery <= 100));
  assert.ok(second.whoopDays.some(day => day.workoutMinutes === 0));
  assert.ok(second.whoopDays.some(day => day.workoutMinutes > 0));
  assert.equal(model.stats(second.nights, "score", 90, "2026-10-03").count, 90);
  assert.equal(
    model.stats(second.nights, "score", 90, "2026-10-03").previousCount,
    8,
  );
});

test("group history separates people, sources, and calendar gaps", () => {
  const group = model.groupHistory([
    { id: "a", nights: [row("2026-10-01", "whoop", 420), row("2026-10-03", "whoop", 480), row("2026-10-03", "apple_health", 900)] },
    { id: "b", nights: [row("2026-10-03", "whoop", 600)] },
  ], "durationMinutes", 3, "2026-10-03");
  assert.equal(group.members[0].average, 450);
  assert.equal(group.members[1].average, 600);
  assert.equal(group.members[0].points[1].value, undefined);
  assert.equal(group.members[0].segments.length, 2);
  assert.equal(group.members[1].count, 1);
});

test("group baselines remain personal and missing history is never zero", () => {
  const group = model.groupHistory([
    { id: "a", nights: [row("2026-09-30", "whoop", 400), row("2026-10-03", "whoop", 460)] },
    { id: "b", nights: [row("2026-10-03", "whoop", 600)] },
  ], "durationMinutes", 3, "2026-10-03");
  assert.equal(group.members[0].delta, 60);
  assert.equal(group.members[1].delta, null);
  assert.equal(group.members[1].previousCount, 0);
  assert.deepEqual(model.groupHistory([], "score", 7, "2026-10-03").members, []);
});

test("group coverage counts unique dates and ignores derived WHOOP scores", () => {
  const group = model.groupHistory([{id:"a", nights:[
    row("2026-10-03", "whoop", 400), row("2026-10-03", "whoop", 460),
    row("2026-10-02", "whoop", 400, {scoreKind:"derived"}),
  ]}], "score", 7, "2026-10-03");
  assert.equal(group.members[0].count, 1);
  assert.equal(group.members[0].points[5].value, undefined);
});

test('personal history aligns sources by date without mixing native scores or filling gaps', () => {
  const nights=[
    {sleepDate:'2026-10-01',source:'whoop',score:88,scoreKind:'native',hrv:50},
    {sleepDate:'2026-10-01',source:'apple_health',score:99,scoreKind:'derived',durationMinutes:430,hrv:42},
    {sleepDate:'2026-10-01',source:'eightsleep',score:92,scoreKind:'native'},
    {sleepDate:'2026-10-04',source:'whoop',score:100,scoreKind:'native'},
  ];
  const history=model.providerHistory(nights,[{sleepDate:'2026-10-01',hrv:65,restingHeartRate:52},{sleepDate:'2026-10-03',hrv:61}],3,'2026-10-03');
  assert.deepEqual(history.dates,['2026-10-01','2026-10-02','2026-10-03']);
  assert.equal(history.rows[0].whoop.hrv,65);assert.equal(nights[0].hrv,50);
  assert.equal(history.rows[0].apple_health.hrv,42);
  assert.equal(model.value(history.rows[0].apple_health,'score'),undefined);
  assert.equal(model.value(history.rows[0].eightsleep,'score'),92);
  assert.deepEqual(history.rows[1],{});
  assert.equal(model.value(history.rows[2].whoop,'score'),undefined);
  assert.equal(history.rows[2].whoop.hrv,61);
});

test("daily WHOOP recovery and activity preserve zeros, missing days and Garmin readings", () => {
  const night = row("2026-10-01", "whoop", 425, { hrv: 65 });
  const garmin = row("2026-10-01", "garmin", 430, { workoutMinutes: 55, workoutCount: 1 });
  const days = [
    { sleepDate: "2026-10-01", recovery: 70, strain: 9, workoutMinutes: 0, workoutCount: 0, hrv: null, score: 12 },
    { sleepDate: "2026-10-03", workoutMinutes: 30.5, workoutCount: 1, recovery: NaN },
  ];
  const history = model.providerHistory([night, garmin], days, 3, "2026-10-03");
  assert.deepEqual(history.rows[0].whoop, {
    ...night, recovery: 70, strain: 9, workoutMinutes: 0, workoutCount: 0,
  });
  assert.equal(night.recovery, undefined);
  assert.deepEqual(history.rows[0].garmin, garmin);
  assert.deepEqual(history.rows[1], {});
  assert.deepEqual(history.rows[2].whoop, {
    source: "whoop", sleepDate: "2026-10-03", workoutMinutes: 30.5, workoutCount: 1,
  });
});

test("All spans the actual calendar history, includes old imports, and ignores invalid/future dates", () => {
  assert.equal(model.availableDays([], "2026-10-25"), 1);
  assert.equal(model.availableDays([{sleepDate:"2026-10-25"}], "2026-10-25"), 1);
  assert.equal(model.availableDays([{sleepDate:"2024-10-25"},{sleepDate:"2026-10-24"}], "2026-10-25"), 731);
  assert.equal(model.availableDays([{ratingDate:"2026-10-01"},{sleepDate:"2027-01-01"},{sleepDate:"bad"},{sleepDate:"2026-02-31"}], "2026-10-25"), 25);
  const days=model.availableDays([{sleepDate:"2026-10-25"}], "2026-10-25");
  assert.equal(model.providerHistory([],[],days,"2026-10-25").dates.length,1);
});
