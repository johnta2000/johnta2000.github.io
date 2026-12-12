/* Personal Home. The only input is the owner's authorized dashboard response. */
(function (root) {
  'use strict';
  const symbols = {
  scorecard:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16m6-16v16"/>',
  rank:'<path d="M10 5h11M10 12h8M10 19h5"/><circle cx="4" cy="5" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="19" r="1"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  down:'<path d="M12 4v16m-6-6 6 6 6-6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
    home: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
    journal:
      '<path d="M6 3h13a1 1 0 0 1 1 1v16H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm-3 14a3 3 0 0 1 3-3h14M8 7h7M8 10h4"/>',
    connections:
      '<path d="m14 7 2-2a4.25 4.25 0 0 1 6 6l-4 4a4.3 4.3 0 0 1-6 0m-2 2-2 2a4.25 4.25 0 0 1-6-6l4-4a4.3 4.3 0 0 1 6 0m-4 7 8-8"/>',
    hrv: '<path d="M2 12h4l3-9 5 18 3-12 2 3h3"/>',
    pulse:
      '<path d="M12 21C9 18.5 2 14 2 8.3a5.4 5.4 0 0 1 10-2.8 5.4 5.4 0 0 1 10 2.8C22 14 15 18.5 12 21Z"/>',
    trend: '<path d="M3 18 10 11l4 4 7-9M15 6h6v6"/>',
    readings: '<path d="M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1" stroke-width="2"/>',
    moon: '<path fill="currentColor" stroke="none" d="M20.8 14.1A9.6 9.6 0 0 1 10 2.4a9.85 9.85 0 1 0 10.8 11.7Z"/><path fill="currentColor" stroke="none" d="M17 1c.65 3.8 1.5 4.6 5.3 5.4-3.8.8-4.65 1.6-5.3 5.4-.8-3.8-1.6-4.6-5.4-5.4C15.4 5.6 16.2 4.8 17 1Z"/>',
    sleep: '<path d="M21 14a9.5 9.5 0 0 1-11-11A9.5 9.5 0 1 0 21 14Z"/><path d="M17.5 3v5m-2.5-2.5h5"/>',
    score:
      '<path d="M3.5 17.5a10 10 0 1 1 17 0M12 13l5-5"/><circle cx="12" cy="13" r="1.4"/><path d="M8 20h8"/>',
    recovery:
      '<path d="M3.5 11.5C-.5 5.8 6.4.3 12 6c5.6-5.7 12.5-.2 8.5 5.5M5.6 15.7 12 21l6.4-5.3"/><path d="M2 13h5l2-4 3 7 2-4 1 1h7"/>',
    workout: '<path d="m13 2-10 12h8l-1 8 11-13h-9z"/>',
    compare: '<path d="M3 8h17l-4-4m5 12H4l4 4"/>',
    users:
      '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 6 0 0 1 6-5h2a6 6 0 0 1 6 5v1M16 4.7a3.5 3.5 0 0 1 0 6.6m2 3.1q4 1.1 4 5.6"/>',
    share:
      '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    auto: '<circle cx="12" cy="12" r="8.7"/><path d="M12 3.3a8.7 8.7 0 0 0 0 17.4Z" stroke="none" fill="currentColor"/>',
    light:
      '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    left: '<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',
    right: '<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  };
  root.sleepIcon=icon;
  function icon(name) {
    return `<svg class="s-icon" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${symbols[name]}</svg>`;
  }

  const sources = {
    whoop: 'WHOOP',
    eightsleep: 'Eight Sleep',
    apple_health: 'Apple Health',
    garmin: 'Garmin',
    manual: 'Other',
  };
  const fields = {
    sleep: ['Time asleep', 'Sleep'],
    score: ['Sleep score', 'Score'],
    recovery: ['Recovery', 'Recovery'],
    hrv: ['Heart rate variability', 'HRV'],
    pulse: ['Resting heart rate', 'Resting HR'],
    workout: ['Workout time', 'Workouts'],
  };

  const columns = {
    sleep: 'durationMinutes',
    score: 'score',
    recovery: 'recovery',
    hrv: 'hrv',
    pulse: 'restingHeartRate',
    workout: 'workoutMinutes',
  };
  const metrics = Object.keys(fields);
  const durations = ['7', '28', '90', 'all'];
  const pick = (options, value) => (options.includes(value) ? value : options[0]);
  const calendar = new Map();
  function dateText(date, options = { month: 'short', day: 'numeric' }) {
    const id = JSON.stringify(options);
    if (!calendar.has(id))
      calendar.set(id, new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }));
    return calendar.get(id).format(new Date(date + 'T12:00:00Z'));
  }
  const fullDay = (day) => dateText(day, { weekday: 'short', month: 'short', day: 'numeric' });
  const tick = (day) => dateText(day, { weekday: 'short' });

  const dayLabel = (day) => dateText(day, { weekday: 'long', month: 'short', day: 'numeric' });
  function display(key, value) {
    if (!Number.isFinite(value)) return '—';
    if (key === 'workout' || key === 'sleep') return Daylight.duration(value);
    const unit = { hrv: ' ms', pulse: ' bpm', recovery: '%', score: '' }[key];
    return Math.round(value) + unit;
  }
  function diff(key, a, b) {
    if (!Number.isFinite(a) || !Number.isFinite(b)) return '—';
    const d = Math.round(a) - Math.round(b);
    if (!d) return 'Even';
    return (
      (d > 0 ? '+' : '−') +
      (['score', 'recovery'].includes(key)
        ? Math.abs(d) + (Math.abs(d) === 1 ? ' pt' : ' pts')
        : display(key, Math.abs(d)))
    );
  }

  function stats(series, key, source) {
    const readings = series.map((r) => r[source][key]);
    const values = readings.filter(Number.isFinite);
    const steps = readings
      .slice(1)
      .flatMap((v, i) =>
        Number.isFinite(v) && Number.isFinite(readings[i]) ? [Math.abs(v - readings[i])] : [],
      );
    return {
      mean: Daylight.mean(values),
      low: values.length ? Math.min(...values) : null,
      high: values.length ? Math.max(...values) : null,
      swing: Daylight.mean(steps),
      count: values.length,
    };
  }

  // Always build a continuous calendar. Gaps stay empty and break the lines and day-to-day changes.
  function historyForHome(nights, whoopDays, today) {
    const span = Daylight.availableDays([...nights, ...whoopDays], today);
    const { dates, rows } = Daylight.providerHistory(nights, whoopDays, Math.max(90, span), today);
    const sourceIds = Object.keys(sources).filter((id) => rows.some((row) => row[id]));
    const records = rows.map((row, i) => {
      const entry = { day: dates[i], raw: row };
      for (const id of sourceIds) {
        entry[id] = {};
        if (row[id]) for (const key of metrics) entry[id][key] = Daylight.value(row[id], columns[key]);
      }
      return entry;
    });
    const devices = {};
    for (const key of metrics)
      devices[key] = sourceIds.filter((id) => records.some((r) => Number.isFinite(r[id][key])));
    return { sourceIds, records, devices, days: dates, span };
  }

  function DaylightComparison(main, onNavigate) {
    let sourceIds = [],
      records = [],
      devices = {},
      days = [],
      span,
      state;
    const index = () => days.indexOf(state.night);
    const dark = matchMedia('(prefers-color-scheme: dark)');
    const app = document.querySelector('#app'),
      appearance = app.querySelector('[data-appearance]');
    const notice = document.querySelector('#homeNotice');
    const copyButton = app.querySelector('[data-copy]');
    appearance.disabled = copyButton.disabled = false;
    function parse() {
      const q = new URLSearchParams(location.search);
      const metric = metrics.includes(q.get('stat'))
        ? q.get('stat')
        : metrics.find((key) => devices[key]?.length) || 'sleep';
      const hide = devices[metric].filter((id) => q.get('hideSources')?.split(',').includes(id));
      const last =
        records.findLast((r) => sourceIds.some((id) => Number.isFinite(r[id].sleep))) ||
        records.findLast((r) => sourceIds.some((id) => r.raw[id]));
      const duration = pick(durations, q.get('range'));
      const earliest = days[Math.max(0, days.length - Math.max(span, Number(duration) || 0))];
      const requested = q.get('night');
      const night = days.includes(requested) && requested >= earliest ? requested : last?.day || days.at(-1);
      return {
        metric,
        night,
        duration,
        earliest,
        stage: sourceIds.includes(q.get('stage')) ? q.get('stage') : '',
        panel: q.get('panel') === 'trends' ? 'trends' : '',
        hide: hide.length < devices[metric].length ? hide : [],
        baseline: sourceIds.includes(q.get('baseline')) ? q.get('baseline') : '',
        theme: pick(['auto', 'dark', 'light'], q.get('theme')),
      };
    }
    // Only copy known navigation fields. A private link opens the viewer's own data.
    function urls(change = {}) {
      const s = { ...state, ...change },
        q = new URLSearchParams();
      const demo = new URLSearchParams(location.search).get('demo');
      if (['1', 'empty'].includes(demo)) q.set('demo', demo);
      for (const [key, value] of Object.entries({
        night: s.night,
        range: s.duration,
        stat: s.metric,
        hideSources: s.hide.join(','),
        stage: s.stage,
        panel: s.panel,
        baseline: s.baseline,
        theme: s.theme === 'auto' ? '' : s.theme,
      }))
        if (value) q.set(key, value);
      return '?' + q;
    }
    function period(i, duration) {
      if (duration === 'all') return records.slice(-span);
      const size = Number(duration);
      const end = days.length - Math.floor((days.length - 1 - i) / size) * size;
      return records.slice(Math.max(days.indexOf(state.earliest), end - size), end);
    }
    function link(change, body, attrs = '', active = false) {
      return `<a href="${urls(change)}" data-local ${attrs}${active ? ' aria-current="true"' : ''}>${body}</a>`;
    }

    function move(by, label) {
      const day = days[index() + by],
        mark = icon(by < 0 ? 'left' : 'right');
      return day && day >= state.earliest
        ? link({ night: day }, mark, `aria-label="${label}" data-shift="${by}"`)
        : `<button disabled aria-label="${label}">${mark}</button>`;
    }

    function metricLabel(key) {
      const [name, short] = fields[key];
      return `<span class="h-key">${icon(key)}<span>${key === 'hrv' ? 'HRV' : key === 'pulse' ? 'Resting HR' : name}</span><span>${short}</span></span>`;
    }
    const sourceLabel = (id) => `<span data-src="${id}" class="h-source"><i></i>${sources[id]}</span>`;
    const pretty = (key, value) => display(key, value).replace(/(ms|bpm|h|m|%)/g, '<small>$1</small>');
    function magnitude(key, n) {
      if (!Number.isFinite(n)) return '—';
      if (key === 'recovery' || key === 'score')
        return Math.round(n) + (Math.round(n) === 1 ? ' pt' : ' pts');
      return display(key, n);
    }
    function readouts(day) {
      const row = records[days.indexOf(day)],
        key = state.metric;
      const shown = devices[key].filter((id) => !state.hide.includes(id));
      return devices[key]
        .map((id) => {
          const hidden = state.hide.includes(id);
          const hide = hidden ? state.hide.filter((d) => d !== id) : [...state.hide, id];
          const value = pretty(key, row[id][key]);
          const body = sourceLabel(id) + `<strong>${value}</strong>`;
          const label = `${hidden ? 'Show' : 'Hide'} ${sources[id]} on the chart`;
          return shown.length === 1 && !hidden
            ? `<div data-legend="${id}">${body}</div>`
            : link(
                { hide },
                body,
                `data-legend="${id}" aria-label="${label}, ${display(key, row[id][key])}" title="${label}" ${hidden ? 'data-off' : ''}`,
              );
        })
        .join('');
    }

    function scale(key, all) {
      const lo = all.length ? Math.min(...all) : 0,
        hi = all.length ? Math.max(...all) : 0;
      const isTime = key === 'sleep' || key === 'workout';
      const unit = isTime ? 60 : hi - lo > 30 ? 10 : 5;
      const step = unit * Math.max(1, Math.ceil((hi - lo) / (unit * 4)));
      const min = Math.max(0, Math.floor(lo / step) * step);
      const minHeight = step * (isTime ? 2 : 3);
      let top = Math.max(min + minHeight, Math.ceil(hi / step) * step);
      if (['recovery', 'score'].includes(key)) top = Math.min(100, top);
      const bottom = Math.max(0, Math.min(min, top - minHeight));
      const marks = [];
      for (let n = top; n >= bottom; n -= step)
        marks.push({ value: n, label: isTime ? n / 60 + 'h' : n + (key === 'recovery' ? '%' : '') });
      return { marks, at: (n) => 6 + (88 * (top - n)) / (top - bottom) };
    }
    // Use the slope on both sides of each point. Flatten local extrema and keep gaps.
    function path(points) {
      function tangent(i) {
        const a = points[i - 1],
          b = points[i],
          c = points[i + 1];
        if (!a) return c ? c[1] - b[1] : 0;
        if (!c) return b[1] - a[1];
        const left = b[1] - a[1],
          right = c[1] - b[1];
        return left * right <= 0 ? 0 : (2 * left * right) / (left + right);
      }
      return points
        .map((p, i) => {
          if (!p) return '';
          const [x, y] = p,
            prev = points[i - 1];
          if (!prev) return `M${x} ${y}`;
          const dx = (x - prev[0]) / 3;
          return `C${prev[0] + dx} ${prev[1] + tangent(i - 1) / 3} ${x - dx} ${y - tangent(i) / 3} ${x} ${y}`;
        })
        .join(' ');
    }
    function plot(series) {
      const key = state.metric,
        len = series.length;
      const ids = devices[key].filter((id) => !state.hide.includes(id));
      const values = ids.flatMap((id) => series.map((r) => r[id][key])).filter(Number.isFinite);
      const axis = scale(key, values);
      const x = (i) => (len === 1 ? 50 : 3 + (i / (len - 1)) * 94);
      const guides = !values.length
        ? '<p class="h-no-points">No readings for this period</p>'
        : axis.marks
            .map(
              ({ value, label }) =>
                `<div class="h-guide" style="top:${axis.at(value)}%"><span>${label}</span></div>`,
            )
            .join('');
      const lines = ids
        .slice()
        .reverse()
        .map((id) => {
          const points = series.map((r, i) =>
            Number.isFinite(r[id][key]) ? [x(i) * 10, axis.at(r[id][key])] : null,
          );
          return `<path data-src="${id}" d="${path(points)}"/>`;
        })
        .join('');
      const labels = new Set(Array.from({ length: 5 }, (_, n) => Math.round((n * (len - 1)) / 4)));
      const zones = series
        .map((r, i) => {
          const dots = ids
            .map((id) => {
              if (!Number.isFinite(r[id][key])) return '';
              const isolated = ![series[i - 1], series[i + 1]].some((neighbor) =>
                Number.isFinite(neighbor?.[id][key]),
              );
              return `<i data-src="${id}" ${isolated ? 'data-isolated' : ''} style="top:${axis.at(r[id][key])}%"></i>`;
            })
            .join('');
          const desc = ids.map((id) => sources[id] + ' ' + display(key, r[id][key])).join(', ');
          const day = len === 7 ? tick(r.day) : labels.has(i) ? dateText(r.day) : '';
          const date = day ? `<span>${day}</span>` : '';
          return link(
            { night: r.day },
            dots + date,
            `data-night="${r.day}" tabindex="${r.day === state.night ? 0 : -1}" aria-label="${fullDay(r.day)}, ${desc}" style="left:${x(i)}%"`,
            r.day === state.night,
          );
        })
        .join('');
      return `<div class="h-chart ${len !== 7 ? 'h-dense' : ''}" style="--step:${94 / Math.max(1, len - 1)}%" role="group" aria-label="${fields[key][0]} by day">
    ${guides}<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
    <div class="h-plot-zone">${zones}</div></div>`;
    }
    function dateRange(series) {
      const a = series[0].day,
        b = series.at(-1).day;
      if (a === b) return dateText(a);
      if (series.length > 90 && a.slice(0, 4) !== b.slice(0, 4)) return a.slice(0, 4) + ' – ' + b.slice(0, 4);
      return dateText(a) + ' – ' + (a.slice(0, 7) === b.slice(0, 7) ? Number(b.slice(-2)) : dateText(b));
    }
    function rangeLabel(series) {
      const shortDate = (day) => dateText(day, { month: 'numeric', day: 'numeric' });
      const compact =
        series.length > 90 && series[0].day.slice(0, 4) !== series.at(-1).day.slice(0, 4)
          ? dateRange(series)
          : shortDate(series[0].day) + '–' + shortDate(series.at(-1).day);
      return `<b><span>${dateRange(series)}</span><span>${compact}</span></b>`;
    }
    function fieldTitle(key) {
      return fields[key][key === 'hrv' || key === 'pulse' ? 1 : 0];
    }
    function dashboard() {
      const { metric, duration, night } = state;
      const series = period(index(), duration);
      const periods = durations
        .map((d) =>
          link(
            { duration: d },
            d === 'all' ? 'All' : d + 'D',
            `data-duration="${d}" aria-label="${d === 'all' ? 'All available' : d + ' days'}"`,
            d === duration,
          ),
        )
        .join('');
      const step = duration === 'all' ? days.length : Number(duration);
      const first = days.indexOf(state.earliest);
      const canReverse = series[0] !== records[first];
      const week = duration === '7';
      const earlier = canReverse ? -Math.min(index() - first, step) : -step;
      const later = series.at(-1) === records.at(-1) ? step : Math.min(step, days.length - index() - 1);
      const summary = state.panel === 'trends';
      const toggle = link(
        { panel: summary ? '' : 'trends' },
        icon(summary ? 'trend' : 'readings') + (summary ? 'Chart' : 'Stats'),
        `class="h-open" data-panel="trends" aria-label="${summary ? 'Show chart' : 'Show trend summary'}"`,
      );
      return `<div class="h-dashboard">
    <nav class="s-week h-date" aria-label="Choose day">
      <h1 tabindex="-1" data-chosen-date>${dayLabel(night)}</h1>
      ${move(-1, 'Previous day')}${move(1, 'Next day')}
    </nav>
    <div class="h-controls">
      <nav class="s-week h-span" aria-label="Browse periods">${duration === 'all' ? '' : move(earlier, week ? 'Previous week' : 'Previous period')}${rangeLabel(series)}${duration === 'all' ? '' : move(later, week ? 'Next week' : 'Next period')}</nav>
      <nav class="h-ranges" aria-label="Chart range">${periods}</nav>
    </div>
    <section class="h-card h-trend" aria-label="Compare sources">
      <div class="h-title"><h2>${fieldTitle(metric)}</h2>${toggle}</div>
      ${summary ? trends() : `<div class="h-legend" data-count="${devices[metric].length}">${readouts(night)}</div>${plot(series)}`}
    </section>
    ${matrix()}
    ${stages(night)}
  </div>`;
    }
    function trends() {
      const series = period(index(), state.duration),
        key = state.metric;
      const rows = devices[key]
        .filter((id) => !state.hide.includes(id))
        .map((id) => {
          const { mean, low, high, swing, count } = stats(series, key, id);
          return `<tr><th scope="row">${sourceLabel(id)}<small>${count} of ${series.length} days</small></th>
      <td>${display(key, mean)}</td><td>${display(key, low)}</td><td>${display(key, high)}</td><td>${magnitude(key, swing)}</td></tr>`;
        })
        .join('');
      if (!rows) return '<p class="h-none">No readings available for this metric.</p>';
      return `<section class="h-summary">
    <table><caption>${dateRange(series)}</caption>
      <thead><tr><th scope="col">Source</th><th scope="col">Avg</th><th scope="col">Low</th><th scope="col">High</th><th scope="col">Swing</th></tr></thead>
      <tbody>${rows}</tbody>
    </table><p>Swing is the average size of the change between consecutive tracked days.</p>
    ${key === 'score' ? '<p>Each tracker uses its own scoring method. WHOOP reports Sleep Performance. Only scores from a provider are shown.</p>' : ''}
    ${key === 'hrv' || key === 'pulse' ? '<p>Trackers can measure at different times and use different calculations.</p>' : ''}</section>`;
    }

    function switches(ids, filter, selected, title) {
      return (
        '<nav class="h-stages" aria-label="' +
        title +
        '">' +
        ids
          .map((id) =>
            link({ [filter]: id }, sources[id], 'data-' + filter + '-source="' + id + '"', id === selected),
          )
          .join('') +
        '</nav>'
      );
    }
    function matrixRows(day) {
      const i = days.indexOf(day),
        record = records[i],
        id = state.baseline;
      const prior = records.slice(Math.max(0, i - 28), i);
      return metrics
        .map((key) => {
          let values;
          if (id) {
            const current = record[id][key],
              mean = Daylight.mean(prior.map((row) => row[id][key]));
            values = [
              ['Day', display(key, current)],
              ['Usual', display(key, mean)],
              ['Change', diff(key, current, mean)],
            ];
          } else values = sourceIds.map((source) => [sources[source], display(key, record[source][key])]);
          const cells = values
            .map(([, v]) => `<span class="${v === '—' ? 's-gap' : ''}">${v}</span>`)
            .join('');
          const desc = values.map(([label, value]) => label + ' ' + value).join(', ');
          return link(
            { metric: key, hide: [], panel: '' },
            metricLabel(key) + cells,
            `data-stat="${key}" data-key="${key}" aria-label="Chart ${fields[key][0]}, ${desc}"`,
            key === state.metric,
          );
        })
        .join('');
    }
    function baselineLabel(day) {
      const count = Math.min(28, Math.max(0, days.indexOf(day) - (days.length - span)));
      return count
        ? 'Average over the prior ' + count + (count === 1 ? ' day' : ' days')
        : 'No earlier readings';
    }
    function matrix() {
      const mode = state.baseline,
        count = mode ? 3 : sourceIds.length;
      return `<section class="h-card h-matrix">
    <div class="h-title">
      <h2>Daily readings</h2>
      ${link({ baseline: mode ? '' : sourceIds[0] }, icon('compare') + (mode ? 'Sources' : 'Vs. usual'), 'data-baseline')}
    </div>
    ${mode ? switches(sourceIds, 'baseline', mode, 'Compare with usual readings from') + `<div class="h-sub" data-table-note>${baselineLabel(state.night)}</div>` : ''}
    <div class="h-table" data-count="${count}" style="--cols:${count}">
      <div class="h-table-top"><span>Metric</span>${mode ? '<span>Day</span><span>Usual</span><span>Change</span>' : sourceIds.map(sourceLabel).join('')}</div>
      <div class="h-table-body">${matrixRows(state.night)}</div>
    </div>
  </section>`;
    }

    // Endpoints describe a session. There are no timed stage samples in the stored history.
    function sessionWindow(row) {
      if (!row?.asleepAt || !row.wokeAt) return '';
      const start = new Date(row.asleepAt),
        end = new Date(row.wokeAt);
      if (!(start < end)) return '';
      const clock = (d) =>
        d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase();
      return clock(start) + ' – ' + clock(end) + ' · ';
    }
    function stages(night) {
      const row = records[days.indexOf(night)].raw;
      const ids = sourceIds.filter((id) => devices.sleep.includes(id));
      const stage = pick(
        ids,
        state.stage || ids.find((id) => Daylight.stageTotals(row[id])) || ids.find((id) => row[id]),
      );
      if (!stage) return '';
      const sleep = Daylight.stageTotals(row[stage]);
      const header = `<div class="h-title"><h2>Sleep stages</h2>${switches(ids, 'stage', stage, 'Stage source')}</div>`;
      const session = sessionWindow(row[stage]);
      if (!sleep) {
        const n = row[stage]?.durationMinutes;
        const line = Number.isFinite(n) ? session + display('sleep', n) + ' asleep' : '';
        return `<section class="h-card h-sleep h-missing">${header}
      <p class="h-sub">${line}</p><p class="h-none">No ${sources[stage]} stage breakdown for ${fullDay(night)}.</p></section>`;
      }
      const { parts, total } = sleep;
      let offset = 0;
      const arcs = parts
        .map(({ minutes }, i) => {
          const pct = (minutes / total) * 100;
          const arc = `<circle data-phase="${i}" cx="60" cy="60" r="53" pathLength="100"
      stroke-dasharray="${Math.max(0, pct - 0.65)} 100" stroke-dashoffset="${-offset}"/>`;
          offset += pct;
          return arc;
        })
        .join('');
      const rows = parts
        .map(({ label, minutes }, i) => {
          const pct = (minutes / total) * 100;
          return `<div data-phase="${i}">
      <span>${label}</span><i><b style="width:${pct}%"></b></i>
      <small>${Math.round(pct)}%</small><strong>${display('sleep', minutes)}</strong>
    </div>`;
        })
        .join('');
      return `<section class="h-card h-sleep">${header}
    <div class="h-sub">${session}${display('sleep', total)} asleep</div>
    <div class="h-night">
      <div class="h-ring" aria-hidden="true"><svg viewBox="0 0 120 120">${arcs}</svg>
        <b>${display('sleep', total)}</b><small>Asleep</small>
      </div>
      <div class="h-phase-list">${rows}</div>
    </div></section>`;
    }
    function mountStages() {
      const night = main.querySelector('.h-night');
      if (!night) return;
      const ring = night.querySelector('.h-ring'),
        total = ring.querySelector('b').textContent;
      const rows = night.querySelectorAll('.h-phase-list>div');
      function inspect(target) {
        const phase = target?.closest('[data-phase]')?.dataset.phase;
        const row = rows[phase];
        ring.querySelector('b').textContent = row?.querySelector('strong').textContent || total;
        ring.querySelector('small').textContent = row?.querySelector('span').textContent || 'Asleep';
        for (const el of night.querySelectorAll('[data-phase]')) {
          el.toggleAttribute('data-muted', phase !== undefined && el.dataset.phase !== phase);
        }
      }
      night.addEventListener('pointerover', (e) => inspect(e.target));
      night.addEventListener('pointerleave', () => inspect(null));
    }

    function mountChart() {
      const zone = main.querySelector('.h-plot-zone');
      if (!zone) return;
      const targets = [...zone.querySelectorAll('[data-night]')];
      const original = zone.querySelector('[aria-current]');
      let selected = original,
        drag;
      function point(event) {
        const b = zone.getBoundingClientRect();
        const t = ((event.clientX - b.left) / b.width - 0.03) / 0.94;
        return targets[Math.max(0, Math.min(targets.length - 1, Math.round(t * (targets.length - 1))))];
      }
      function inspect(target) {
        if (!target || target === selected) return;
        selected?.removeAttribute('aria-current');
        target.setAttribute('aria-current', 'true');
        selected = target;
        const day = target.dataset.night,
          record = records[days.indexOf(day)];
        main.querySelector('[data-chosen-date]').textContent = dayLabel(day);
        if (state.baseline) main.querySelector('[data-table-note]').textContent = baselineLabel(day);
        main.querySelector('.h-table-body').innerHTML = matrixRows(day);
        const sleep = main.querySelector('.h-sleep');
        if (sleep) {
          sleep.outerHTML = stages(day);
          mountStages();
        }
        for (const label of main.querySelectorAll('[data-legend]')) {
          const reading = record[label.dataset.legend][state.metric];
          label.querySelector('strong').innerHTML = pretty(state.metric, reading);
          if (label.title)
            label.setAttribute('aria-label', label.title + ', ' + display(state.metric, reading));
        }
      }
      zone.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse') return;
        drag = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
      });
      zone.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse') inspect(point(e));
        if (!drag || drag.id !== e.pointerId) return;
        const dx = Math.abs(e.clientX - drag.x),
          dy = Math.abs(e.clientY - drag.y);
        if (!drag.moved && dx > 6 && dx > dy) {
          drag.moved = true;
          zone.setPointerCapture(e.pointerId);
        }
        if (drag.moved) inspect(point(e));
      });
      zone.addEventListener('pointerup', (e) => {
        if (drag?.moved && e.pointerId === drag.id) visit(point(e).search);
        drag = null;
      });
      zone.addEventListener('pointercancel', () => {
        drag = null;
        inspect(original);
      });
      zone.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse') inspect(original);
      });
      zone.addEventListener('focusin', (e) => inspect(e.target.closest('[data-night]')));
      zone.addEventListener('focusout', (e) => {
        if (!zone.contains(e.relatedTarget)) inspect(original);
      });
      zone.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          original.focus();
          return;
        }
        if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        e.preventDefault();
        targets[targets.indexOf(e.target) + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus({ preventScroll: true });
      });
    }

    function applyTheme() {
      const theme=currentTheme();
      const isDark = theme === 'auto' ? dark.matches : theme === 'dark';
      app.dataset.scheme = isDark ? 'dark' : 'light';
      appearance.innerHTML = icon(theme === 'dark' ? 'moon' : theme);
      appearance.title = 'Appearance · ' + (theme === 'auto' ? 'System' : theme);
      appearance.setAttribute('aria-label', appearance.title + '. Switch to ' + nextTheme());
    }
    function currentTheme(){const scheme=new URLSearchParams(location.search).get('theme');return ['light','dark'].includes(scheme)?scheme:'auto';}
    root.syncAppearance=applyTheme;
    function nextTheme() {
      if (currentTheme() === 'auto') return dark.matches ? 'light' : 'dark';
      return currentTheme() === (dark.matches ? 'light' : 'dark') ? (dark.matches ? 'dark' : 'light') : 'auto';
    }
    function draw() {
      state = parse();
      appearance.disabled = copyButton.disabled = false;
      applyTheme();
      if (!sourceIds.length) {
        const destination = new URL(urls(), location.href);
        destination.searchParams.set('view', 'connections');
        main.innerHTML = `<section class="h-card h-welcome">
      ${icon('moon')}<h1>See your first night here</h1>
      <p>Connect WHOOP or Garmin, or import a sleep history to compare your readings.</p>
      <a href="${destination.pathname + destination.search}">Go to Connections ${icon('right')}</a>
    </section>`;
        return;
      }
      main.innerHTML = dashboard();
      mountChart();
      mountStages();
    }
    function visit(target, anchor, keyboard = false) {
      const scroll = scrollY;
      if (target !== location.search) history.pushState({}, '', target);
      draw();
      onNavigate();
      if (anchor?.hasAttribute('data-stat')) {
        window.scrollTo(0, 0);
        if (keyboard) main.querySelector('h1').focus({ preventScroll: true });
        return;
      }
      window.scrollTo(0, scroll);
      if (keyboard && anchor) {
        const key = Object.keys(anchor.dataset).find((k) => !['local', 'key'].includes(k));
        const match = [...main.querySelectorAll('a[data-local]')].find(
          (a) => key && a.dataset[key] === anchor.dataset[key] && a.getClientRects().length,
        );
        (match || main.querySelector('h1'))?.focus({ preventScroll: true });
      }
    }
    main.addEventListener('click', (e) => {
      const anchor = e.target.closest('a[data-local]');
      if (!anchor || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey)
        return;
      e.preventDefault();
      visit(anchor.search, anchor, e.detail === 0);
    });
    appearance.addEventListener('click', () => {
      if(app.classList.contains('day-home'))return visit(urls({theme:nextTheme()}));
      const url=new URL(location.href), theme=nextTheme();
      if(theme==='auto')url.searchParams.delete('theme');else url.searchParams.set('theme',theme);
      history.pushState(history.state,'',url);
      applyTheme();syncNavigation();
      if(activeView==='friends')drawGroupChart();
      if(activeView==='trends')renderCharts();
    });
    dark.addEventListener('change', applyTheme);
    let timer;
    copyButton.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(app.classList.contains('day-home') ? location.origin + location.pathname + urls() : workspaceCopyUrl());
        notice.textContent = 'View link copied';
      } catch {
        notice.textContent = 'Couldn’t copy. Use the link in the address bar.';
      }
      notice.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => (notice.hidden = true), 2600);
    });
    this.render = (nights, whoopDays, today) => {
      ({ sourceIds, records, devices, days, span } = historyForHome(nights, whoopDays, today));
      draw();
    };
  }
  root.DaylightComparison = DaylightComparison;
})(window);
