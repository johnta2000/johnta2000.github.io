/* Scores only the authorized histories returned by sleepGroups:history or the demo. */
(function (root) {
  'use strict';
  const commonJS = typeof module !== 'undefined' && module.exports;
  const model = commonJS ? require('./model.js') : root.Daylight;
  const columns = { sleep: 'durationMinutes', score: 'score', recovery: 'recovery', workout: 'workoutMinutes' };
  const metricKeys = Object.keys(columns);
  const metrics = Object.fromEntries(metricKeys.map(key => {
    const rule = model.competitions[columns[key]];
    return [key, { label: rule.label, minimum: rule.mode === 'total' ? 7 : 4 }];
  }));
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const shift = (date, offset) => new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
  const time = key => key === 'sleep' || key === 'workout';
  const round = (key, value) => time(key) ? Math.round(value) : Math.round(value * 10) / 10;

  function read(key, value) {
    if (!Number.isFinite(value)) return '—';
    return time(key) ? model.duration(value) : String(round(key, value)) + (key === 'recovery' ? '%' : '');
  }

  function difference(key, value) {
    if (time(key) || !Number.isFinite(value)) return read(key, value);
    const points = round(key, value);
    return points + (points === 1 ? ' pt' : ' pts');
  }

  function rowsFor(key, night, week) {
    const i = week.dates.indexOf(night);
    return i < 0 ? week.weekly[key] : week.nightly[key][i];
  }

  function medianReading(rows) {
    const values = rows.filter(row => row.rank && Number.isFinite(row.value)).map(row => row.value).sort((a, b) => a - b);
    const mid = Math.floor(values.length / 2);
    return !values.length ? null : values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2;
  }

  function switchWeek(current, target, night) {
    return { week: target.start, night: target.dates[current.dates.indexOf(night)] || '' };
  }

  // A daily reading can rank even if the full week doesn't qualify. Ties use
  // the same displayed precision and competition ranking as model.standings.
  function dailyRows(weekly, key, date, index) {
    const rows = weekly.map(row => {
      const raw = row.series[index];
      const value = raw === null ? null : round(key, raw);
      const reason = value !== null ? '' : row.count && date < row.person.since ? 'Outside sharing window'
        : row.count ? 'Missing' : row.reason;
      return { ...row, value, reason, rank: null };
    });
    rows.sort((a, b) => (a.value === null) - (b.value === null) ||
      (b.value ?? 0) - (a.value ?? 0) || a.person.name.localeCompare(b.person.name));
    const eligible = rows.filter(row => row.value !== null).length;
    rows.forEach((row, i) => {
      row.eligible = eligible;
      if (row.value !== null) row.rank = i && row.value === rows[i - 1].value ? rows[i - 1].rank : i + 1;
    });
    return rows;
  }

  function projectWeek(dates, roster, memberById) {
    const weekly = {}, nightly = {}, byPerson = {};
    const end = dates[6];
    const sevenDays = roster.map(({ id, name, provider, metrics, records }) => ({
      id, name, provider, metrics, nights: dates.map(date => records.get(date)).filter(Boolean),
    }));
    for (const key of metricKeys) {
      const field = columns[key];
      // Keep the existing weekly ranking rules, including verified zero-minute rest days.
      const { entries } = model.standings(sevenDays, field, shift(end, 1));
      const eligible = entries.filter(entry => entry.eligible).length;
      byPerson[key] = Object.create(null);
      weekly[key] = entries.map(entry => {
        const person = memberById[entry.id];
        const values = new Map(entry.nights.map(n => [n.sleepDate, model.value(n, field)]));
        const series = dates.map(date => values.get(date) ?? null);
        const observed = series.filter(Number.isFinite);
        const count = observed.length;
        const low = count ? Math.min(...observed) : null;
        const high = count ? Math.max(...observed) : null;
        const reason = entry.eligible ? '' : person.private ? 'Private'
          : !entry.metrics.includes(field) ? entry.reason
          : end < person.since ? 'Outside sharing window'
          : !count ? 'No readings' : count + ' of ' + metrics[key].minimum + ' days needed';
        const row = { person, series, count, low, high, span: count ? high - low : null, avg: entry.average,
          value: entry.result, rank: entry.rank ?? null, eligible, reason };
        byPerson[key][person.id] = row;
        return row;
      });
      nightly[key] = dates.map((date, i) => dailyRows(weekly[key], key, date, i));
    }
    return { weekly, nightly, byPerson };
  }

  function build(groupSample, today, requestedStart = '') {
    const members = [], memberById = Object.create(null);
    const yesterday = shift(today, -1);
    let earliest = yesterday;
    const roster = groupSample.map(member => {
      const { id } = member;
      const provider = member.provider || 'whoop';
      const name = member.metrics ? member.name : member.name.replace(/ \(sample\)$/, '');
      // The backend's sharing window includes today, even when browsing older weeks.
      const since = shift(today, 1 - (member.shareDays ?? 180));
      const shared = member.private ? [] : member.metrics ?? Object.values(columns);
      const metrics = Object.values(columns).filter(field => {
        const required = model.competitions[field].provider;
        return shared.includes(field) && (!required || required === provider);
      });
      const person = { id, name, self: member.self ?? id === 'you', provider: provider === 'garmin' ? 'Garmin' : 'WHOOP',
        private: !shared.length, since };
      members.push(person);
      memberById[id] = person;
      const records = new Map();
      for (const row of member.nights) {
        const { sleepDate } = row;
        if (row.source !== provider || sleepDate < since || sleepDate > today) continue;
        const night = { sleepDate, source: provider };
        for (const field of metrics) {
          const value = model.value(row, field);
          if (value === undefined) continue;
          night[field] = value;
          if (field === 'score') night.scoreKind = 'native';
          if (sleepDate < earliest) earliest = sleepDate;
        }
        records.set(sleepDate, night);
      }
      return { id, name, provider, metrics, records };
    });
    const selfId = members.find(person => person.self)?.id || members[0]?.id || '';

    function weekEnding(end) {
      const dates = Array.from({ length: 7 }, (_, index) => shift(end, index - 6));
      const start = dates[0];
      const weekdays = dates.map(date => weekday.format(Date.parse(date)));
      const label = shortDate.format(Date.parse(start)) + (start.slice(0, 7) === end.slice(0, 7)
        ? '–' + Number(end.slice(-2)) : ' – ' + shortDate.format(Date.parse(end)));
      const dateLabel = i => weekdays[i] + ', ' + shortDate.format(Date.parse(dates[i]));
      // Populate the rankings only for weeks the viewer opens.
      let scores;
      const load = () => scores ??= projectWeek(dates, roster, memberById);
      return { start, end, dates, weekdays, label, dateLabel,
        get weekly() { return load().weekly; },
        get byPerson() { return load().byPerson; },
        get nightly() { return load().nightly; },
      };
    }
    const latestWeek = weekEnding(yesterday);
    const todayWeek = weekEnding(today);
    const ladderWeeks = [latestWeek];
    // Anchor historical weeks to a bookmarked start even after the rolling
    // seven-day window moves. The newest available week still ends yesterday.
    if (/^\d{4}-\d{2}-\d{2}$/.test(requestedStart) && requestedStart < latestWeek.start &&
        Number.isFinite(Date.parse(requestedStart)) && shift(requestedStart, 0) === requestedStart &&
        shift(requestedStart, 6) >= earliest) {
      const offset = ((Date.parse(latestWeek.start) - Date.parse(requestedStart)) / 86400000) % 7;
      if (offset) ladderWeeks.unshift(weekEnding(shift(yesterday, -offset)));
    }
    while (ladderWeeks[0].start > earliest) ladderWeeks.unshift(weekEnding(shift(ladderWeeks[0].start, -1)));
    function ladderWeek(start, night) {
      if (night === today || start === todayWeek.start) return todayWeek;
      return ladderWeeks.find(week => week.start === start) ||
        (latestWeek.dates.includes(night) ? latestWeek : ladderWeeks.find(week => week.dates.includes(night))) || latestWeek;
    }
    return { members, memberById, selfId, weekdays: latestWeek.weekdays, todayWeek, latestWeek, ladderWeeks, ladderWeek };
  }

  const api = { build, metrics, metricKeys, rowsFor, medianReading, switchWeek, read, difference };
  if (commonJS) module.exports = api;
  else root.SleepScorecard = api;
})(typeof window === 'undefined' ? globalThis : window);
