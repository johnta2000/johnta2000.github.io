function renderTracker(snapshots) {
  const latest = snapshots.at(-1);
  const get = (id) => document.getElementById(id);
  const slug = (url) => new URL(url).pathname.split("/")[2];
  const number = new Intl.NumberFormat("en-US");
  const fullDate = new Intl.DateTimeFormat("en-US", {
    month: "long", day: "numeric", year: "numeric", timeZone: "UTC"
  });
  const shortDate = new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", timeZone: "UTC"
  });
  const day = 86400000;
  const asTime = (value) => Date.parse(value + "T00:00:00Z");
  const hasCount = (group) => Number.isSafeInteger(group?.member_count) && group.member_count >= 0;
  const hasLabel = (group) => Boolean(group?.displayed_count);
  function plottedCount(group) {
    if (hasCount(group)) return { value: group.member_count, precision: 1 };
    const rounded = group?.displayed_count?.match(/^(\d+(?:\.\d+)?)\s*([KM])\s+members?$/i);
    if (!rounded) return null;
    const multiplier = rounded[2].toUpperCase() === "K" ? 1e3 : 1e6;
    const decimals = rounded[1].split(".")[1]?.length || 0;
    return { value: Number(rounded[1]) * multiplier, precision: multiplier / (10 ** decimals) };
  }

  const countLabel = (group) => {
    if (hasCount(group)) return number.format(group.member_count);
    if (hasLabel(group)) return group.displayed_count.replace(/\s+members?$/i, "").toLowerCase();
    if (group?.status === "sign_in_redirect") return "Sign-in required";
    return "Unavailable";
  };

  function showOverview() {
    const coverage = latest.groups.filter((group) => hasCount(group) || hasLabel(group)).length;
    get("coverage").textContent = `${coverage} of ${latest.groups.length} counts available`;
    const largest = Math.max(1, ...latest.groups.map((group) => plottedCount(group)?.value || 0));
    for (const group of latest.groups) {
      const row = document.createElement("li");
      const link = document.createElement("a");
      link.href = "?group=" + encodeURIComponent(slug(group.url));
      const name = document.createElement("span");
      name.className = "group-name";
      name.textContent = group.name;
      const reading = plottedCount(group);
      const track = document.createElement("span");
      track.className = "track";
      track.hidden = !reading;
      track.setAttribute("aria-hidden", "true");
      const bar = document.createElement("span");
      bar.className = "bar";
      if (reading) {
        bar.style.width = `${reading.value / largest * 100}%`;
        bar.hidden = reading.value === 0;
      }
      track.append(bar);
      const count = document.createElement("span");
      count.className = hasCount(group) || hasLabel(group) ? "count" : "count unavailable";
      count.textContent = countLabel(group);
      link.append(name, track, count);
      row.append(link);
      get("group-list").append(row);
    }
  }

  function drawTrend(canvas, history) {
    const values = history.filter(({ reading }) => reading);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d");
    context.scale(scale, scale);
    context.font = "12px system-ui";
    const colors = getComputedStyle(document.documentElement);
    const topValue = Math.max(1, ...values.map(({ reading }) => reading.value));
    const step = Math.max(1, Math.ceil(topValue / 4));
    const max = step * 4;
    const left = Math.max(42, context.measureText(number.format(max)).width + 12);
    const right = width - 20;
    const top = 16;
    const bottom = height - 29;
    const start = history[0].time;
    const end = history.at(-1).time;
    const x = (time) => start === end ? (left + right) / 2 : left + (time - start) * (right - left) / (end - start);
    const y = (count) => bottom - count * (bottom - top) / max;

    context.textAlign = "right";
    context.textBaseline = "middle";
    for (let count = 0; count <= max; count += step) {
      const position = y(count);
      context.strokeStyle = colors.getPropertyValue("--line");
      context.beginPath();
      context.moveTo(left, position);
      context.lineTo(right, position);
      context.stroke();
      context.fillStyle = colors.getPropertyValue("--muted");
      context.fillText(number.format(count), left - 8, position);
    }
    context.textBaseline = "bottom";
    context.fillStyle = colors.getPropertyValue("--muted");
    const tickTimes = start === end ? [start] : [start, end];
    for (const time of tickTimes) {
      context.textAlign = start === end ? "center" : (time === start ? "left" : "right");
      context.fillText(shortDate.format(time), x(time), height - 2);
    }
    const plotColor = colors.getPropertyValue("--plot");
    context.strokeStyle = plotColor;
    context.fillStyle = plotColor;
    context.lineWidth = 2.5;
    let previous;
    for (const point of values) {
      const px = x(point.time);
      const py = y(point.reading.value);
      if (previous && point.time - previous.time === day &&
          point.reading.precision === previous.reading.precision &&
          hasCount(point.group) === hasCount(previous.group)) {
        context.beginPath();
        context.moveTo(x(previous.time), y(previous.reading.value));
        context.lineTo(px, py);
        context.stroke();
      }
      context.beginPath();
      context.arc(px, py, 4, 0, Math.PI * 2);
      context.fill();
      previous = point;
    }
  }

  function showGroup(group) {
    const groupSlug = slug(group.url);
    const history = snapshots.map((snapshot) => {
      const entry = snapshot.groups.find((candidate) => slug(candidate.url) === groupSlug);
      return { time: asTime(snapshot.date), group: entry, reading: plottedCount(entry) };
    });
    get("overview").hidden = true;
    get("detail").hidden = false;
    get("back").hidden = false;
    get("title").textContent = group.name;
    document.title = group.name + " · Member counts";
    const total = history.filter((item) => item.reading).length;
    const note = total === 1 ? "1 count so far" : `${total} counts`;
    get("trend-note").textContent = total ? note : "No count available yet";
    const canvas = get("trend");
    canvas.hidden = total === 0;
    if (total) {
      canvas.setAttribute("aria-label", `Daily member count for ${group.name}`);
      new ResizeObserver(() => drawTrend(canvas, history)).observe(canvas);
    }
    for (const item of history.slice().reverse()) {
      const row = get("history").insertRow();
      row.insertCell().textContent = fullDate.format(item.time);
      row.insertCell().textContent = countLabel(item.group);
    }
  }

  get("date").textContent = fullDate.format(asTime(latest.date)) + " · Pacific time";
  const selected = new URLSearchParams(location.search).get("group");
  const group = latest.groups.find((entry) => slug(entry.url) === selected);
  if (group) showGroup(group);
  else showOverview();
}

async function openTracker() {
  const status = document.getElementById("access-status");
  const switchAccount = document.getElementById("sign-out");
  try {
    const clerk = window.Clerk;
    if (!clerk) throw new Error("Secure sign-in is unavailable.");
    await clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
    if (!clerk.session) {
      status.textContent = "Sign in with an approved email to see the tracker.";
      clerk.mountSignIn(document.getElementById("clerk-sign-in"), {
        fallbackRedirectUrl: window.location.href,
        signUpFallbackRedirectUrl: window.location.href,
      });
      return;
    }

    switchAccount.hidden = false;
    switchAccount.addEventListener("click", async () => {
      try {
        await clerk.signOut({ redirectUrl: window.location.href });
      } catch {
        status.textContent = "Sign-out failed. Please try again.";
      }
    });
    const token = await clerk.session.getToken({ template: "convex" }).catch(() => null) ||
      await clerk.session.getToken();
    if (!token) throw new Error("Your sign-in session expired.");
    const response = await fetch("https://merry-zebra-914.convex.cloud/api/query", {
      method: "POST",
      cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ path: "facebookGroupCounts:history", args: {} }),
    });
    const result = await response.json();
    if (!response.ok || result.status !== "success") {
      const denied = typeof result.errorData === "string" && result.errorData.includes("approved email");
      throw new Error(denied
        ? "This account does not have access to the tracker."
        : "The tracker could not load. Refresh to try again.");
    }
    if (!result.value.length) {
      status.textContent = "No group snapshots are available yet.";
      return;
    }
    renderTracker(result.value);
    document.getElementById("sign-in").hidden = true;
    document.getElementById("tracker").hidden = false;
  } catch (error) {
    status.textContent = error.message;
  }
}

openTracker();
