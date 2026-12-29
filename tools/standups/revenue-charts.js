// Both views use published cents. Forecasts and private drafts stay separate.
window.StandupRevenueCharts = (() => {
  const M = window.StandupRevenueModel;
  const dollars = cents => cents === null ? 'Not entered' : '$' + M.comma(cents / 100);
  const annualAmount = cents => cents === null ? '—' : cents < 100000000 ? M.money(cents) :
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100);
  const monthName = date => new Date(date + 'T12:00:00').toLocaleDateString('en-US', { month: 'long' });

  function linkToReport(link, date, api) {
    link.setAttribute('href', api.dateUrl(date, 'summary'));
    link.addEventListener('click', event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      api.navigateDate(date, 'summary');
    });
  }

  function monthly(chart, detail, rows, record, target, forecast, api) {
    const description = row => dollars(row.totalCents) + ' through ' + M.dateLabel(row.date);
    detail.textContent = description(record);
    const width = chart.clientWidth;
    if (!width) return; // ResizeObserver draws once the panel has a width.
    const narrow = width < 450, height = narrow ? 174 : 206;
    const left = narrow ? 43 : 53, right = 15, bottom = height - 25;
    const days = M.daysInMonth(record.date);
    const step = (width - left - right) / days;
    const x = day => left + (day - .5) * step;
    const peak = Math.max(100, ...rows.map(row => row.totalCents), target || 0, forecast?.projectedCents || 0);
    const unit = 10 ** Math.floor(Math.log10(peak / 4));
    const tick = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(v => v * unit).find(v => v * 4 >= peak);
    const y = value => bottom - value / (4 * tick) * (bottom - 18);
    function draw(parent, name, attributes = {}, label) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', name);
      for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
      if (label !== undefined) node.textContent = label;
      parent.append(node);
      return node;
    }
    const svg = draw(document.createDocumentFragment(), 'svg', {
      class: 'revenue-chart', viewBox: '0 0 ' + width + ' ' + height, role: 'group',
      'aria-label': 'Month-to-date revenue. ' + description(record) +
        (forecast ? '. Projected ' + dollars(forecast.projectedCents) + ' by ' + M.dateLabel(forecast.date) : ''),
    });
    const blue = 'var(--rf-blue)', purple = 'var(--forecast-color)';
    const gradient = draw(draw(svg, 'defs'), 'linearGradient', { id: 'rf-area', x1: 0, x2: 0, y1: 0, y2: 1 });
    draw(gradient, 'stop', { offset: 0, 'stop-color': blue, 'stop-opacity': .17 });
    draw(gradient, 'stop', { offset: 1, 'stop-color': blue, 'stop-opacity': .015 });
    for (let i = 0; i <= 4; i++) {
      const value = i * tick;
      draw(svg, 'line', { x1: left, x2: width - right, y1: y(value), y2: y(value), stroke: 'var(--rf-line)', 'stroke-opacity': .7 });
      draw(svg, 'text', { x: left - 8, y: y(value) + 4, 'text-anchor': 'end' }, M.money(Math.round(value)));
    }
    const ticks = narrow ? [1, Math.ceil(days / 2), days] : [1, 7, 14, 21, days];
    for (const day of ticks) {
      const date = record.date.slice(0, 8) + String(day).padStart(2, '0');
      draw(svg, 'text', { x: x(day), y: height - 5, 'text-anchor': 'middle' }, M.dateLabel(date));
    }
    if (target) {
      const goal = draw(svg, 'line', { x1: left, x2: width - right, y1: y(target), y2: y(target),
        stroke: '#8493a9', 'stroke-dasharray': '4 4', 'stroke-width': 1.4 });
      draw(goal, 'title', {}, 'Target ' + dollars(target));
    }

    const points = rows.map(row => ({ row, cx: x(Number(row.date.slice(-2))), cy: y(row.totalCents) }));
    const first = points[0], last = points.at(-1);
    if (points.length > 1) {
      const path = points.map(({cx, cy}, i) => (i ? 'L' : 'M') + cx + ' ' + cy).join(' ');
      draw(svg, 'path', { d: path + 'V' + bottom + 'H' + first.cx + 'Z', fill: 'url(#rf-area)' });
      draw(svg, 'path', { d: path, stroke: blue, 'stroke-width': 2.7, 'stroke-linejoin': 'round', fill: 'none' });
    }
    if (forecast) {
      const end = y(forecast.projectedCents);
      draw(svg, 'line', { class: 'rf-projection', x1: last.cx, y1: last.cy, x2: x(days), y2: end,
        stroke: purple, 'stroke-width': 2.5, 'stroke-dasharray': '6 5' });
      draw(svg, 'circle', { cx: x(days), cy: end, r: 4, fill: 'white', stroke: purple, 'stroke-width': 2.5 });
    }
    for (const {row, cx, cy} of points) {
      const active = row.date === record.date;
      const point = draw(svg, 'a', { class: 'rf-point', 'aria-label': description(row) });
      linkToReport(point, row.date, api);
      draw(point, 'line', { x1: cx, x2: cx, y1: cy, y2: bottom, stroke: blue, 'stroke-dasharray': '3 3' });
      const dot = draw(point, 'circle', { cx, cy, r: active ? 5 : narrow ? 2 : 3, fill: blue,
        stroke: 'white', 'stroke-width': active ? 2 : 1 });
      draw(dot, 'title', {}, description(row));
      draw(point, 'rect', { x: cx - step / 2, width: step, y: 0, height: bottom, fill: 'transparent' });
      point.onpointerenter = point.onfocus = () => { detail.textContent = description(row); };
      point.onpointerleave = point.onblur = () => { detail.textContent = description(record); };
    }
    chart.replaceChildren(svg);
  }

  function append(parent, tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  }

  function annual(container, year, rows, api) {
    container.replaceChildren();
    if (!rows.length) {
      append(container, 'p', 'rf-empty', 'No published revenue for ' + year + ' yet.');
      return;
    }
    const {totalCents, averageCents, best, sources} = M.annualSummary(rows);
    const metrics = append(container, 'div', 'rf-metrics');
    function metric(label, amount, hint) {
      const item = append(metrics, 'div', 'rf-metric');
      append(item, 'h4', '', label);
      append(item, 'div', 'rf-total', annualAmount(amount)).title = dollars(amount);
      append(item, 'p', '', hint);
    }
    const latest = rows.at(-1);
    metric(year === String(new Date().getFullYear()) ? 'Year to date' : 'Annual revenue', totalCents, dollars(totalCents) + ' through ' + M.dateLabel(latest.date));
    metric('Monthly average', averageCents, rows.length + (rows.length === 1 ? ' reported month' : ' reported months'));
    metric('Best month', best.totalCents, monthName(best.date));
    const breakdown = append(container, 'div', 'rf-year-sources');
    for (const source of sources) {
      const line = append(breakdown, 'div', 'rf-source');
      append(line, 'span', '', source.label);
      append(line, 'strong', '', annualAmount(source.cents)).title = dollars(source.cents);
    }
    const heading = append(container, 'div', 'rf-chart-heading');
    append(heading, 'h4', '', 'Revenue by month');
    const hasTargets = rows.some(row => row.targetCents > 0);
    if (hasTargets) append(heading, 'span', 'rf-target-key', 'Monthly target');
    const peak = Math.max(1, ...rows.map(row => Math.max(row.totalCents, row.targetCents || 0)));
    const plot = append(container, 'div', 'rf-year-plot');
    for (const row of rows) {
      const link = append(plot, 'a', 'rf-year-row');
      link.dataset.month = row.date.slice(0, 7);
      linkToReport(link, row.date, api);
      const parts = M.sourceTotals([row]);
      const percent = row.targetCents ? (row.totalCents / row.targetCents * 100).toFixed(1) + '%' : '';
      link.title = M.dateLabel(row.date) + ' · ' + dollars(row.totalCents) +
        (percent ? ' of ' + dollars(row.targetCents) : '') + '\n' +
        parts.map(part => part.label + ' ' + dollars(part.cents)).join(' · ');
      link.setAttribute('aria-label', link.title + '. Open monthly view');
      append(link, 'span', 'rf-year-date', M.dateLabel(row.date));
      const track = append(link, 'span', 'rf-year-track');
      for (const part of parts) {
        const bar = append(track, 'span', 'rf-source');
        bar.style.width = (part.cents ?? 0) / peak * 100 + '%';
      }
      if (row.targetCents) {
        const marker = append(track, 'span', 'rf-year-marker');
        marker.style.left = row.targetCents / peak * 100 + '%';
      }
      const total = append(link, 'span', 'rf-year-money', annualAmount(row.totalCents));
      if (percent) append(total, 'small', '', percent + ' of target');
      append(link, 'span', 'rf-drill', '›').setAttribute('aria-hidden', 'true');
    }
    append(container, 'p', 'rf-year-note', 'Each month uses its latest saved total. Select a month to see daily changes.');
  }

  return { monthly, annual, monthName, linkToReport };
})();
