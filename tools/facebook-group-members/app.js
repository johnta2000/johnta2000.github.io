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

  const available = latest.groups.filter((group) => hasCount(group) || hasLabel(group)).length;
  get("coverage").textContent = `${available} of ${latest.groups.length} counts available`;
  get("coverage").hidden = false;
  for (const row of get("group-list").children) {
    const group = latest.groups.find((entry) => slug(entry.url) === row.dataset.group);
    const count = row.querySelector(".count");
    count.textContent = countLabel(group);
    count.classList.toggle("unavailable", !hasCount(group) && !hasLabel(group));
    count.hidden = false;
    row.querySelector(".history-link").hidden = false;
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
    get("detail-facebook").href = group.url;
    document.title = group.name + " · Member counts";
    const total = history.filter((item) => item.reading).length;
    const note = total === 1 ? "1 count so far" : `${total} counts`;
    get("trend-note").textContent = total ? note : "No count available yet";
    const canvas = get("trend");
    canvas.hidden = total === 0;
    if (total) {
      canvas.setAttribute("aria-label", `Daily member count for ${group.name}`);
      observer = new ResizeObserver(() => drawTrend(canvas, history));
      observer.observe(canvas);
    }
    for (const item of history.slice().reverse()) {
      const row = get("history").insertRow();
      row.insertCell().textContent = fullDate.format(item.time);
      row.insertCell().textContent = countLabel(item.group);
    }
  }

  get("date").textContent = fullDate.format(asTime(latest.date)) + " · Pacific time";
  get("date").hidden = false;
  const pageTitle = document.title;
  let observer;
  function showCurrentView() {
    observer?.disconnect();
    get("history").replaceChildren();
    const selected = new URLSearchParams(location.search).get("group");
    const group = latest.groups.find((entry) => slug(entry.url) === selected);
    if (group) {
      showGroup(group);
      return;
    }
    get("overview").hidden = false;
    get("detail").hidden = true;
    get("back").hidden = true;
    get("title").textContent = pageTitle;
    document.title = pageTitle;
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-history]");
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.href === location.href) return;
    history.pushState(null, "", link.href);
    showCurrentView();
  });
  window.addEventListener("popstate", showCurrentView);
  showCurrentView();
}

function acceptsConvex(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { aud } = JSON.parse(atob(payload));
    return aud === "convex" || (Array.isArray(aud) && aud.includes("convex"));
  } catch {
    return false;
  }
}

async function openTracker() {
  const status = document.getElementById("access-status");
  const signIn = document.getElementById("sign-in");
  const returnUrl = new URL(location.pathname, location.origin);
  const selected = new URLSearchParams(location.search).get("group");
  if ([...document.getElementById("group-list").children].some((row) => row.dataset.group === selected)) {
    returnUrl.searchParams.set("group", selected);
  }
  const signInUrl = new URL(signIn.href);
  signInUrl.searchParams.set("redirect_url", returnUrl.href);
  signIn.href = signInUrl.href;
  const switchAccount = document.getElementById("sign-out");
  try {
    const clerk = window.Clerk;
    if (!clerk) throw new Error("Secure sign-in is unavailable.");
    await clerk.load({ runtimeEnvironment: "headless" });
    if (!clerk.session) return;

    status.textContent = "Loading member counts…";
    switchAccount.hidden = false;
    switchAccount.addEventListener("click", async () => {
      try {
        await clerk.signOut({ redirectUrl: window.location.href });
      } catch {
        status.textContent = "Sign-out failed. Please try again.";
      }
    });
    const sessionToken = await clerk.session.getToken();
    const token = acceptsConvex(sessionToken) ? sessionToken :
      await clerk.session.getToken({ template: "convex" }).catch(() => null) || sessionToken;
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
    status.textContent = "";
    signIn.hidden = true;
    switchAccount.hidden = true;
  } catch (error) {
    status.textContent = error.message;
  }
}

openTracker();
