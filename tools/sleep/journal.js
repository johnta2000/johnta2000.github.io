/* Journal uses the same authorized nights, check-ins and range as the rest of the app. */
(() => {
  const byId = id => document.getElementById(id);
  const metrics = [
    {id:"score", title:"Sleep performance", tone:"score", percent:true, note:"WHOOP sleep need met"},
    {id:"durationMinutes", title:"Time asleep", tone:"sleep", note:"Time spent asleep"},
    {id:"efficiency", title:"Sleep efficiency", tone:"recovery", percent:true, note:"Time asleep ÷ time in bed"},
    {id:"restorativeMinutes", title:"Deep + REM", tone:"workout", note:"WHOOP stage estimates"},
  ];
  const plot = byId("trendPlot");
  const cards = byId("metricCards");
  const select = byId("chartMetric");
  const steps = document.querySelectorAll(".j-inspect [data-j-step]");
  let draw;

  function route(key, value) {
    const url = new URL(location.href);
    url.searchParams.set(key, value);
    url.searchParams.delete("dialog");
    return url.pathname + url.search + url.hash;
  }
  function navigate(key, value) {
    const next = route(key, value);
    if (next !== location.pathname + location.search + location.hash) {
      history.pushState({}, "", next);
      syncNavigation();
    }
  }
  function chooseMetric(id) {
    navigate("journalMetric", id);
    window.renderSleepJournal();
    cards.querySelector("[aria-current]").focus({preventScroll:true});
  }
  select.addEventListener("change", () => chooseMetric(select.value));
  cards.addEventListener("click", event => {
    const link = event.target.closest("a[data-j-metric]");
    if (!link || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    chooseMetric(link.dataset.jMetric);
  });

  function format(value, percent) {
    if (!Number.isFinite(value)) return "—";
    return percent ? Math.round(value) + "%" : Daylight.duration(value);
  }
  function change(stats, percent) {
    if (selectedRange === "all" || !stats.count)
      return stats.count + (stats.count === 1 ? " night" : " nights");
    if (stats.delta === null) return "No prior data";
    const delta = Math.round(stats.delta);
    if (!delta) return "No change";
    if (!percent) return Daylight.duration(delta, true);
    return (delta < 0 ? "−" : "+") + Math.abs(delta) + (Math.abs(delta) === 1 ? " pt" : " pts");
  }
  function metricLinks() {
    cards.querySelectorAll("a").forEach(link => {
      link.href = route("journalMetric", link.dataset.jMetric);
    });
  }

  window.renderSleepJournal = () => {
    if (activeView !== "trends" || els.app.hidden) return;
    const params = new URLSearchParams(location.search);
    const metric = metrics.find(option => option.id === params.get("journalMetric")) || metrics[0];
    const end = todayPacific();
    select.value = metric.id;
    plot.closest(".j-trend").style.setProperty("--tone", "var(--" + metric.tone + ")");
    byId("trendPeriod").textContent = "WHOOP · " + (selectedRange === "all" ? "All available" : selectedDays + " days");
    const summaries = metrics.map(option => Daylight.stats(sleepNights, option.id, selectedDays, end));
    cards.innerHTML = metrics.map((option, i) => {
      const stats = summaries[i];
      return `<a data-j-metric="${option.id}" ${metric === option ? 'aria-current="true"' : ''}>
        <span>${option.title}</span><strong>${format(stats.average, option.percent)}</strong>
        <small>${change(stats, option.percent)}</small></a>`;
    }).join("");
    metricLinks();
    const stats = summaries[metrics.indexOf(metric)];
    byId("trendAverage").textContent = metric.note + " · " + stats.count + "/" + selectedDays + " nights";
    byId("trendComparison").textContent = selectedRange === "all" ? "All available averages" : "Averages vs. previous " + selectedDays + " days";
    byId("trendEmpty").hidden = stats.count > 0;
    plot.hidden = !stats.count;
    document.querySelector(".j-inspect").hidden = !stats.count;
    draw = null;
    plot.replaceChildren();
    if (!stats.count) {
      byId("chartDetail").textContent = "";
      plot.onpointermove = plot.onpointerleave = plot.onpointercancel = null;
      plot.onpointerdown = plot.onpointerup = plot.onkeydown = null;
      for (const button of steps) button.onclick = null;
      return;
    }

    const byDate = new Map(currentRows().filter(row => row.source === "whoop").map(row => [row.sleepDate, row]));
    const dates = Array.from({length:selectedDays}, (_, i) => addDays(end, i + 1 - selectedDays));
    const points = dates.map(date => byDate.has(date) ? Daylight.value(byDate.get(date), metric.id) : undefined);
    let selected = dates.indexOf(params.get("journalDate"));
    if (selected === -1) selected = points.findLastIndex(Number.isFinite);
    if (selected === -1) return;

    // Keep a single keyboard stop even for years of history. Hover previews,
    // while a tap or arrow key commits a date and updates its stage breakdown.
    plot.tabIndex = 0;
    plot.setAttribute("role", "slider");
    plot.setAttribute("aria-label", "Night for " + metric.title.toLowerCase());
    plot.setAttribute("aria-valuemin", "1");
    plot.setAttribute("aria-valuemax", dates.length);
    const last = dates.length - 1;
    let x, y, nearest;
    function inspect(i) {
      const value = points[i];
      const display = Number.isFinite(value) ? format(value, metric.percent) : "No reading";
      const date = formatTableDate(dates[i]);
      byId("chartDetail").innerHTML = date + "<strong>" + display + "</strong>";
      const marker = plot.querySelector("[data-j-marker]");
      marker.setAttribute("transform", "translate(" + x(i) + ",0)");
      marker.lastElementChild.setAttribute("cy", Number.isFinite(value) ? y(value) : -100);
    }
    function pick(i, commit = true) {
      selected = clamp(i, 0, last);
      const date = dates[selected];
      if (commit) {
        navigate("journalDate", date);
        metricLinks();
      }
      steps[0].disabled = selected === 0;
      steps[1].disabled = selected === last;
      plot.setAttribute("aria-valuenow", selected + 1);
      plot.setAttribute("aria-valuetext", formatTableDate(date) + ", " + (Number.isFinite(points[selected]) ? format(points[selected], metric.percent) : "No reading"));
      renderNight(byDate.get(date));
      byId("stageDate").textContent = "WHOOP · " + formatRangeDate(date);
      inspect(selected);
    }

    draw = () => {
      const width = plot.clientWidth;
      if (!width) return;
      const height = plot.clientHeight, left = 42, right = width - 8, top = 14, bottom = height - 28;
      const values = points.filter(Number.isFinite);
      const scale = metric.percent ? 5 : 60;
      const floor = Math.floor(Math.min(...values) / scale) * scale;
      const step = Math.max(1, Math.ceil((Math.max(...values) - floor) / (4 * scale))) * scale;
      const high = metric.percent ? Math.min(100, floor + step * 4) : floor + step * 4;
      const low = high - step * 4;
      x = i => last ? left + i / last * (right - left) : (left + right) / 2;
      y = v => bottom - (v - low) / (high - low) * (bottom - top);
      nearest = event => clamp(Math.round((event.clientX - plot.getBoundingClientRect().left - left) / (right - left) * last), 0, last);

      const ticks = Array.from({length:5}, (_, i) => {
        const v = low + i * step;
        return `<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/>
          <text x="0" y="${y(v) + 4}">${metric.percent ? v + "%" : Daylight.durationTick(v)}</text>`;
      });
      const tickCount = Math.min(last, Math.max(2, Math.min(6, Math.floor((right - left) / 90))));
      const labels = Array.from({length:tickCount + 1}, (_, n) => {
        const i = tickCount ? Math.round(n * last / tickCount) : 0;
        return `<text x="${x(i)}" y="${height-5}" text-anchor="${!last ? "middle" : !i ? "start" : i === last ? "end" : "middle"}">${formatShortDate(dates[i])}</text>`;
      });
      let path = "", dots = "";
      points.forEach((v, i) => {
        if (!Number.isFinite(v)) return;
        const connected = Number.isFinite(points[i-1]);
        path += (connected ? "L" : "M") + x(i) + "," + y(v);
        if (last < 29 || (!connected && !Number.isFinite(points[i+1])))
          dots += `<circle cx="${x(i)}" cy="${y(v)}" r="3.4"/>`;
      });
      plot.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true">
        ${ticks.join("")}${labels.join("")}
        <path d="${path}" fill="none" stroke="currentColor" stroke-width="${last > 90 ? 1.4 : 2.2}" stroke-linejoin="round" stroke-linecap="round"/>
        <g fill="currentColor">${dots}</g>
        <g data-j-marker><path d="M0 ${top}V${bottom}" stroke="currentColor" stroke-dasharray="3 4" opacity=".65"/>
          <circle r="5.5" stroke="var(--card)" stroke-width="2" fill="currentColor"/></g></svg>`;
      pick(selected, false);
    };
    draw();
    // The browser cancels a touch when it turns into a vertical scroll.
    // Only the final horizontal position enters history.
    plot.onpointerdown = e => {
      if (e.isPrimary && e.button === 0 && nearest) {
        plot.setPointerCapture(e.pointerId);
        inspect(nearest(e));
      }
    };
    plot.onpointermove = e => {
      if (nearest && (e.pointerType === "mouse" || plot.hasPointerCapture(e.pointerId))) inspect(nearest(e));
    };
    plot.onpointerleave = plot.onpointercancel = () => {if (nearest) inspect(selected);};
    plot.onpointerup = e => {if (nearest && plot.hasPointerCapture(e.pointerId)) pick(nearest(e));};
    plot.onkeydown = e => {
      const next = {ArrowLeft:selected-1, ArrowDown:selected-1, ArrowRight:selected+1, ArrowUp:selected+1, Home:0, End:last}[e.key];
      if (Number.isFinite(next)) {e.preventDefault(); pick(next);}
    };
    for (const button of steps) button.onclick = () => pick(selected + Number(button.dataset.jStep));
  };
  new ResizeObserver(() => draw?.()).observe(plot);
})();
