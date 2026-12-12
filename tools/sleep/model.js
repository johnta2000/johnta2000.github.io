/* Pure, source-aware calculations shared by the dashboard and its regression tests. */
(function (root) {
  const finite = (value) => typeof value === "number" && Number.isFinite(value);
  function dateShift(date, amount) {
    const value = new Date(`${date}T12:00:00Z`);
    value.setUTCDate(value.getUTCDate() + amount);
    return value.toISOString().slice(0, 10);
  }
  function availableDays(rows, endDate) {
    const end = Date.parse(endDate + "T12:00:00Z");
    let earliest = end;
    for (const row of rows) {
      const date = row.sleepDate || row.ratingDate;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) continue;
      const time = Date.parse(date + "T12:00:00Z");
      if (Number.isFinite(time) && time <= end && new Date(time).toISOString().slice(0, 10) === date) earliest = Math.min(earliest, time);
    }
    return Math.round((end - earliest) / 86400000) + 1;
  }
  function range(rows, days, endDate) {
    const start = dateShift(endDate, 1 - days);
    return rows.filter(
      (row) => row.sleepDate >= start && row.sleepDate <= endDate,
    );
  }
  function value(row, metric) {
    if (metric === "score" && row.scoreKind !== "native") return undefined;
    if (metric === "restorativeMinutes")
      return finite(row.deepMinutes) && finite(row.remMinutes)
        ? row.deepMinutes + row.remMinutes
        : undefined;
    return finite(row[metric]) ? row[metric] : undefined;
  }
  function mean(values) {
    const valid = values.filter(finite);
    return valid.length
      ? valid.reduce((a, b) => a + b, 0) / valid.length
      : null;
  }
  function stats(rows, metric, days, endDate, source = "whoop") {
    const own = rows.filter((row) => row.source === source);
    const current = range(own, days, endDate)
      .map((row) => value(row, metric))
      .filter(finite);
    const previous = range(own, days, dateShift(endDate, -days))
      .map((row) => value(row, metric))
      .filter(finite);
    const avg = mean(current),
      prev = mean(previous);
    return {
      average: avg,
      previous: prev,
      delta: avg !== null && prev !== null ? avg - prev : null,
      count: current.length,
      previousCount: previous.length,
    };
  }
  function matchedDevices(rows, days, endDate) {
    const grouped = new Map();
    range(rows, days, endDate).forEach((row) => {
      if (
        !finite(row.durationMinutes) ||
        !["whoop", "apple_health"].includes(row.source)
      )
        return;
      if (!grouped.has(row.sleepDate)) grouped.set(row.sleepDate, {});
      grouped.get(row.sleepDate)[row.source] = row.durationMinutes;
    });
    const pairs = [...grouped.values()].filter(
      (row) => finite(row.whoop) && finite(row.apple_health),
    );
    return {
      count: pairs.length,
      whoop: mean(pairs.map((row) => row.whoop)),
      apple: mean(pairs.map((row) => row.apple_health)),
      difference: mean(pairs.map((row) => row.apple_health - row.whoop)),
    };
  }
  function stages(row) {
    if (
      !row ||
      !finite(row.durationMinutes) ||
      row.durationMinutes <= 0 ||
      !finite(row.deepMinutes) ||
      !finite(row.remMinutes)
    )
      return null;
    if (row.source === "garmin" && !finite(row.lightMinutes)) return null;
    const light = row.source === "garmin" ? row.lightMinutes : row.durationMinutes - row.deepMinutes - row.remMinutes;
    if (light < 0 || row.deepMinutes < 0 || row.remMinutes < 0) return null;
    const breakdown = [
      { label: "Light", minutes: light, color: "#bfd0b9" },
      { label: "Deep", minutes: row.deepMinutes, color: "#648877" },
      { label: "REM", minutes: row.remMinutes, color: "#c6bfd8" },
    ];
    if (row.source === "garmin") {
      const unknown = row.durationMinutes - (light + row.deepMinutes + row.remMinutes);
      // Garmin converts each duration from seconds to minutes independently.
      const tolerance = Number.EPSILON * row.durationMinutes * 4;
      if (unknown < -tolerance) return null;
      if (unknown > tolerance) breakdown.push({label:"Unclassified",minutes:unknown,color:"#dfe4e7"});
    }
    return breakdown;
  }
  function stageTotals(row) {
    const breakdown = stages(row);
    if (!breakdown) return null;
    const [light, deep, rem, unknown] = breakdown;
    // Only WHOOP's duration is a sum of three stages. Garmin reports light
    // directly. An import's remaining time can include unspecified sleep.
    const hasLight = row.source === "whoop" || row.source === "garmin";
    const parts = [
      { label: "REM", minutes: rem.minutes },
      { label: hasLight ? "Light" : "Other sleep", minutes: light.minutes },
      { label: "Deep", minutes: deep.minutes },
    ];
    if (unknown) parts.push({ label: unknown.label, minutes: unknown.minutes });
    return { total: row.durationMinutes, parts };
  }
  function durationTick(minutes) {
    return duration(minutes).replace(/h 00m$/, "h");
  }
  function duration(minutes, signed = false) {
    if (!finite(minutes)) return "—";
    const rounded = Math.round(Math.abs(minutes));
    const sign = minutes < 0 ? "−" : signed && minutes > 0 ? "+" : "";
    const label = rounded === 0 && minutes !== 0 ? "<1m" : rounded < 60 ? `${rounded}m` : `${Math.floor(rounded / 60)}h ${String(rounded % 60).padStart(2, "0")}m`;
    return sign + label;
  }
  function sample(endDate) {
    const nights = [],
      whoopDays = [],
      alertness = [];
    for (let i = 0; i < 98; i++) {
      const sleepDate = dateShift(endDate, i - 97);
      const score = Math.round(
        79 + Math.sin(i * 1.8) * 9 + Math.cos(i * 0.37) * 7,
      );
      const minutes = Math.round(
        430 + Math.sin(i * 1.8) * 44 + Math.cos(i * 0.37) * 28,
      );
      const deepMinutes = Math.round(minutes * 0.19),
        remMinutes = Math.round(minutes * 0.24);
      whoopDays.push({
        sleepDate,
        recovery: Math.round(65 + Math.sin(i * 0.45) * 19 + Math.cos(i * 1.7) * 12),
        workoutMinutes: i % 3 === 0 ? 0 : 22 + (i * 17) % 65,
      });
      nights.push({
        sleepDate,
        source: "whoop",
        score,
        scoreKind: "native",
        durationMinutes: minutes,
        efficiency: 91 + (i % 7),
        hrv: Math.round(60 + Math.sin(i * .45) * 14),
        restingHeartRate: Math.round(55 - Math.sin(i * .45) * 5),
        deepMinutes,
        remMinutes,
        asleepAt: `${dateShift(sleepDate, -1)}T23:12:00-07:00`,
        wokeAt: `${sleepDate}T07:18:00-07:00`,
      });
      if (i % 11 !== 3) nights.push({sleepDate,source:"eightsleep",scoreKind:"native",score:Math.min(100,score+4),durationMinutes:minutes+18,hrv:Math.round(65+Math.sin(i*.45+.2)*13),restingHeartRate:Math.round(57-Math.sin(i*.45+.2)*4)});
      if (i % 9 !== 2)
        nights.push({
          sleepDate,
          source: "apple_health",
          score: 88,
          scoreKind: "derived",
          durationMinutes: minutes + (i % 5) * 6 - 7,
        });
      if (i % 6 !== 0 && i < 97)
        alertness.push({
          ratingDate: sleepDate,
          score: Math.min(
            10,
            Math.max(1, Math.round(score / 12 + Math.sin(i) * 2)),
          ),
          note: "",
          updatedAt: new Date(`${sleepDate}T19:00:00Z`).getTime(),
        });
    }
    Object.assign(
      nights.find((row) => row.sleepDate === endDate && row.source === "whoop"),
      {
        score: 89,
        durationMinutes: 462,
        deepMinutes: 86,
        remMinutes: 112,
        efficiency: 95,
      },
    );
    const latestApple = nights.find(
      (row) => row.sleepDate === endDate && row.source === "apple_health",
    );
    if (latestApple) latestApple.durationMinutes = 474;
    return { nights, alertness, whoopDays };
  }
  // Receives separate, already-authorized member histories; this is not an access-control layer.
  const metrics = {
    durationMinutes: {label: "Time asleep", unit: "min"}, score: {label: "Sleep score", unit: "%"},
    efficiency: {label: "Sleep efficiency", unit: "%"}, deepMinutes: {label: "Deep sleep", unit: "min"},
    remMinutes: {label: "REM sleep", unit: "min"}, consistency: {label: "Sleep consistency", unit: "%"},
    recovery: {label: "Recovery", unit: "%"}, hrv: {label: "HRV", unit: "ms"},
    restingHeartRate: {label: "Resting heart rate", unit: "bpm"}, strain: {label: "Day strain", unit: "/21"},
    workoutMinutes: {label: "Workout time", unit: "min"}, workoutCount: {label: "Workouts", unit: "workouts"},
  };
  const competitions = {
    durationMinutes: {label: "Time asleep", metric: "durationMinutes", mode: "average", description: "Average time asleep per night, longest first. At least 4 of 7 nights to rank."},
    score: {label: "Sleep score", metric: "score", mode: "average", description: "Average score out of 100, using WHOOP sleep performance or Garmin sleep score. At least 4 of 7 days to rank."},
    recovery: {label: "Recovery", provider: "whoop", metric: "recovery", mode: "average", description: "Average recovery score. At least 4 of 7 days to rank."},
    consistency: {provider: "whoop", label: "Sleep consistency", metric: "consistency", mode: "average", description: "Average WHOOP sleep consistency. At least 4 of 7 days to rank."},
    strain: {provider: "whoop", label: "Day strain", metric: "strain", mode: "average", description: "Average completed-day strain. At least 4 of 7 days. Measures effort, not overall health."},
    workoutMinutes: {label: "Workout time", metric: "workoutMinutes", mode: "total", description: "Total workout time. All 7 days must be tracked to rank; rest days count as zero."},
    sleepGain: {label: "Sleep improvement", metric: "score", mode: "delta", description: "Sleep score change vs. your previous 7 days. At least 4 days in each week."},
    hrvGain: {label: "HRV improvement", metric: "hrv", mode: "percentChange", description: "HRV change vs. your own previous 7 days. At least 4 days in each week; requires 14 days of sharing."},
  };
  function standings(members, category, today, period = 7) {
    const baseRule = competitions[category] || competitions.score, end = dateShift(today, -1);
    const all = period === "all";
    const days = all ? availableDays(members.flatMap(member => member.nights.filter(n => n.source === (member.provider || "whoop"))), end) : [7, 28, 90].includes(Number(period)) ? Number(period) : 7;
    const minimum = Math.ceil(days / 2);
    const baseline = ["delta", "percentChange"].includes(baseRule.mode);
    const unit = baseRule.metric === "durationMinutes" ? "nights" : "days";
    const description = baseline
      ? all ? "No previous period to compare with All. Select 7, 28, or 90 days for improvement rankings."
        : `${baseRule.mode === "percentChange" ? "HRV change relative to your own baseline" : "Sleep score change"} vs. the previous ${days} days. At least ${minimum} days in each period.`
      : baseRule.mode === "total" ? `Total workout time. All ${days} days must be tracked to rank; rest days count as zero.`
        : `${baseRule.description.split(". ")[0]}. At least ${minimum} of ${days} ${unit} to rank.${baseRule.metric === "strain" ? " Measures effort, not overall health." : ""}`;
    const rule = {...baseRule, description};
    const entries = members.map(member => {
      const unique = [...new Map(member.nights.filter(n => n.source === (member.provider || "whoop")).map(n => [n.sleepDate, n])).values()];
      const data = stats(unique, rule.metric, days, end, member.provider || "whoop");
      const shared = !member.metrics || member.metrics.includes(rule.metric);
      
      const compatible = !rule.provider || rule.provider === (member.provider || "whoop");
      const eligible = compatible && shared && !(all && baseline) && data.count >= (rule.mode === "total" ? days : minimum) && (!baseline || data.previousCount >= minimum) && (rule.mode !== "percentChange" || data.previous > 0);
      const raw = !eligible ? null : rule.mode === "total" ? data.average * data.count : rule.mode === "delta" ? data.delta : rule.mode === "percentChange" ? data.delta / data.previous * 100 : data.average;
      // Rank at displayed precision, with competition-style ties (1, 1, 3).
      const result = raw === null ? null : (rule.mode === "total" || rule.metric === "durationMinutes") ? Math.round(raw) : Math.round(raw * 10) / 10;
      return {...member, ...data, result, eligible, reason: !compatible ? `${rule.provider === "garmin" ? "Garmin" : "WHOOP"} only` : !shared ? "Not shared" : all && baseline ? "No previous period for All" : baseline && data.previousCount < minimum ? "Needs previous-period history" : "Needs more tracked days"};
    }).sort((a,b) => Number(b.eligible) - Number(a.eligible) || (b.result ?? 0) - (a.result ?? 0) || a.name.localeCompare(b.name));
    let rank = 0;
    entries.forEach((entry,index) => { if (entry.eligible) { if (index === 0 || entry.result !== entries[index - 1].result) rank = index + 1; entry.rank = rank; }});
    return {entries, rule, days, minimum, start: dateShift(end, 1 - days), end};
  }
  function variability(points) {
    const observed = points.filter(p => finite(p.value));
    const average = mean(observed.map(p => p.value));
    const changes = points.flatMap((p, i) => i > 0 && finite(p.value) && finite(points[i - 1].value) && dateShift(points[i - 1].date, 1) === p.date
      ? [{date: p.date, previous: points[i - 1].value, current: p.value, value: p.value - points[i - 1].value}] : []);
    const xs = observed.map(p => (Date.parse(p.date) - Date.parse(points[0].date)) / 86400000);
    const xm = mean(xs), denominator = xs.reduce((sum, x) => sum + (x - xm) ** 2, 0);
    return {
      pairCount: changes.length,
      typicalSwing: mean(changes.map(p => Math.abs(p.value))),
      min: observed.length ? Math.min(...observed.map(p => p.value)) : null,
      max: observed.length ? Math.max(...observed.map(p => p.value)) : null,
      volatility: observed.length > 1 ? Math.sqrt(mean(observed.map(p => (p.value - average) ** 2))) : null,
      trend: denominator ? observed.reduce((sum, p, i) => sum + (xs[i] - xm) * (p.value - average), 0) / denominator : null,
      biggestJump: changes.filter(p => p.value > 0).sort((a,b) => b.value - a.value)[0] || null,
      biggestDrop: changes.filter(p => p.value < 0).sort((a,b) => a.value - b.value)[0] || null,
    };
  }
  function groupHistory(members, metric, days, endDate, mode = "values") {
    const dates = Array.from({ length: days }, (_, i) => dateShift(endDate, i - days + 1));
    return { dates, members: members.map((member) => {
      const byDate = new Map(member.nights.filter(row => row.source === (member.provider || "whoop") && (!member.metrics || member.metrics.includes(metric))).map(row => [row.sleepDate, row]));
      const nights = [...byDate.values()];
      const rawPoints = dates.map(date => ({ date, value: byDate.has(date) ? value(byDate.get(date), metric) : undefined }));
      const points = rawPoints.map((p, i) => {
        const previous = rawPoints[i - 1]?.value, beforePrevious = rawPoints[i - 2]?.value;
        const change = finite(p.value) && finite(previous) ? p.value - previous : undefined;
        const acceleration = finite(change) && finite(beforePrevious) ? change - (previous - beforePrevious) : undefined;
        return {...p, rawValue: p.value, previous, change, acceleration, value: mode === "changes" ? change : mode === "whiplash" ? acceleration : p.value};
      });
      const segments = [];
      let segment = [];
      points.forEach((point, index) => {
        if (finite(point.value)) segment.push({ ...point, index });
        else if (segment.length) { segments.push(segment); segment = []; }
      });
      if (segment.length) segments.push(segment);
      return { id: member.id, name: member.name, provider: member.provider || "whoop", color: member.color, dash: member.dash, points, segments, variability: variability(rawPoints), ...stats(nights, metric, days, endDate, member.provider || "whoop") };
    }) };
  }
  function sampleGroup(endDate) {
    return [
      { id: "you", name: "You (sample)", color: "#397967", dash: "" },
      { id: "alex", name: "Alex (sample)", color: "#b66b3d", dash: "7 4" },
      { id: "morgan", name: "Morgan (sample)", color: "#7c6da7", dash: "2 5" },
    ].map((member, person) => ({ ...member, nights: Array.from({ length: 180 }, (_, i) => ({
      sleepDate: dateShift(endDate, i - 179), source: "whoop", scoreKind: "native",
      durationMinutes: Math.round(433 + person * 15 + Math.sin(i * .8 + person * 2) * 43 + Math.cos(i * .21 + person) * 21),
      score: Math.round(78 + person * 3 + Math.sin(i * .8 + person * 2) * 12),
      efficiency: Math.round(91 + Math.sin(i * .55 + person) * 5),
      deepMinutes: Math.round(85 + Math.sin(i * .4 + person) * 22),
      remMinutes: Math.round(100 + Math.sin(i * .6 + person) * 28),
      consistency: Math.round(78 + person * 3 + Math.cos(i * .3) * 9),
      recovery: Math.round(64 + person * 4 + Math.sin(i * .5 + person) * 24),
      hrv: Math.round(45 + person * 18 + Math.sin(i * .2 + person) * 12),
      restingHeartRate: Math.round(57 + person * 3 + Math.cos(i * .2) * 5),
      strain: Math.round((10 + Math.sin(i * .8 + person) * 5) * 10) / 10,
      workoutMinutes: i % 3 === person ? 0 : 35 + (i % 4) * 12,
      workoutCount: i % 3 === person ? 0 : 1,

    })).filter((_, i) => (i + person * 3) % (13 + person * 4) !== 5) }));
  }
  // Synced daily readings take precedence only for WHOOP on the same date.
  // Imported sources keep their own measurements and native score provenance.
  function providerHistory(nights, whoopDays, days, endDate) {
    const dates = Array.from({length: days}, (_, i) => dateShift(endDate, i - days + 1));
    const byDate = new Map(dates.map(date => [date, {}]));
    for (const night of nights) {
      if (!byDate.has(night.sleepDate)) continue;
      byDate.get(night.sleepDate)[night.source] = {...night};
    }
    for (const day of whoopDays) {
      if (!byDate.has(day.sleepDate)) continue;
      const providers = byDate.get(day.sleepDate);
      providers.whoop ||= {sleepDate: day.sleepDate, source: "whoop"};
      for (const metric of ["hrv", "restingHeartRate", "recovery", "strain", "workoutMinutes", "workoutCount"])
        if (finite(day[metric])) providers.whoop[metric] = day[metric];
    }
    return {dates, rows: dates.map(date => byDate.get(date))};
  }
  const api = {
    providerHistory, availableDays,
    metrics, competitions, standings,
    groupHistory, variability,
    sampleGroup,
    range,
    stats,
    matchedDevices,
    stages, stageTotals,
    duration, durationTick,
    sample,
    value,
    mean,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Daylight = api;
})(typeof window !== "undefined" ? window : globalThis);
