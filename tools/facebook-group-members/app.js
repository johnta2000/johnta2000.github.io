const get = id => document.getElementById(id);
const pageTitle = document.title;
const trackerUrl = new URL("https://www.john-ta.com/tools/facebook-group-members/");

// Keep group names and Facebook addresses out of copied links and sign-in redirects.
async function groupId(slug) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(slug));
  const hex = Array.from(new Uint8Array(hash, 0, 12), byte => byte.toString(16).padStart(2, "0"));
  return "g-" + hex.join("");
}

async function directoryFor(snapshots) {
  const directory = new Map();
  await Promise.all(snapshots.at(-1).groups.map(async group => {
    const match = /^https:\/\/www\.facebook\.com\/groups\/([a-z0-9]+)\/$/.exec(group.url);
    if (!match) throw new Error("Invalid group address.");
    directory.set(group.url, await groupId(match[1]));
  }));
  return directory;
}

function renderTracker(snapshots, directory, signal) {
  const latest = snapshots.at(-1);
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
  for (const group of latest.groups) {
    const row = get("group-row").content.firstElementChild.cloneNode(true);
    row.querySelector(".group-name").textContent = group.name;
    const count = row.querySelector(".count");
    count.textContent = countLabel(group);
    count.classList.toggle("unavailable", !hasCount(group) && !hasLabel(group));
    const link = row.querySelector(".open-group");
    link.href = group.url;
    link.setAttribute("aria-label", "Open " + group.name + " on Facebook");
    const detail = row.querySelector(".history-link");
    detail.href = "?group=" + directory.get(group.url);
    detail.setAttribute("aria-label", "View " + group.name + " member history");
    get("group-list").append(row);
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
    const history = snapshots.map((snapshot) => {
      const entry = snapshot.groups.find((candidate) => candidate.url === group.url);
      return { time: asTime(snapshot.date), group: entry, reading: plottedCount(entry) };
    });
    get("overview").hidden = true;
    get("detail").hidden = false;
    get("back").hidden = false;
    get("title").textContent = group.name;
    const facebookLink = get("detail-facebook");
    facebookLink.href = group.url;
    facebookLink.setAttribute("aria-label", `Open ${group.name} on Facebook`);
    const total = history.filter((item) => item.reading).length;
    const note = total === 1 ? "1 count so far" : `${total} counts`;
    get("trend-note").textContent = total ? note : "No count available yet";
    const canvas = get("trend");
    canvas.hidden = total === 0;
    if (total) {
      canvas.setAttribute("aria-label", `Daily member count for ${group.name}`);
      observer = new ResizeObserver(() => {
        if (!signal.aborted) drawTrend(canvas, history);
      });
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
  let observer;
  function showCurrentView() {
    observer?.disconnect();
    get("history").replaceChildren();
    const selected = new URLSearchParams(location.search).get("group");
    const group = latest.groups.find((entry) => directory.get(entry.url) === selected);
    if (group) {
      showGroup(group);
      return;
    }
    get("overview").hidden = false;
    get("detail").hidden = true;
    get("back").hidden = true;
    get("title").textContent = pageTitle;
  }
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[data-history]");
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.href === location.href) return;
    history.pushState(null, "", link.href);
    showCurrentView();
  }, { signal });
  window.addEventListener("popstate", showCurrentView, { signal });
  signal.addEventListener("abort", () => observer?.disconnect(), { once: true });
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

function loadClerk() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://clerk.john-ta.com/npm/@clerk/clerk-js@6/dist/clerk.browser.js";
    script.dataset.clerkPublishableKey = "pk_live_Y2xlcmsuam9obi10YS5jb20k";
    script.onload = () => window.Clerk ? resolve(window.Clerk) : reject(new Error("Secure sign-in is unavailable."));
    script.onerror = () => reject(new Error("Secure sign-in is unavailable."));
    document.head.append(script);
  });
}

let activeSession;
let controller;
let suspended = false;

function clearTracker() {
  controller?.abort();
  controller = null;
  activeSession = undefined;
  for (const id of ["overview", "detail", "back", "date", "coverage", "sign-in", "sign-out"]) {
    get(id).hidden = true;
  }
  for (const id of ["group-list", "history", "date", "coverage", "trend-note", "access-status"]) {
    get(id).replaceChildren();
  }
  get("title").textContent = pageTitle;
  get("detail-facebook").removeAttribute("href");
  get("detail-facebook").removeAttribute("aria-label");
  get("trend").removeAttribute("aria-label");
  get("trend").width = 0;
}

function destination() {
  const url = new URL(trackerUrl);
  const selected = new URLSearchParams(location.search).get("group");
  if (/^g-[a-f0-9]{24}$/.test(selected)) url.searchParams.set("group", selected);
  return url;
}

function showSignIn() {
  const signIn = get("sign-in");
  const link = new URL(signIn.href);
  link.searchParams.set("redirect_url", destination().href);
  signIn.href = link.href;
  signIn.hidden = false;
}

async function sessionChanged({ session }) {
  if (suspended || session === undefined || activeSession === (session?.id ?? null)) return;
  clearTracker();
  activeSession = session?.id ?? null;
  if (!session) {
    showSignIn();
    return;
  }
  controller = new AbortController();
  const { signal } = controller;
  const status = get("access-status");
  status.textContent = "Loading groups…";
  try {
    const current = await session.getToken().catch(() => null);
    const token = acceptsConvex(current) ? current : await session.getToken({ template: "convex" });
    if (signal.aborted) return;
    if (!acceptsConvex(token)) throw new Error("Invalid session.");
    const response = await fetch("https://merry-zebra-914.convex.cloud/api/query", {
      method: "POST",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ path: "facebookGroupCounts:history", args: {} }),
    });
    const result = await response.json();
    if (signal.aborted) return;
    get("sign-out").hidden = false;
    if (!response.ok || result.status !== "success") {
      const denied = typeof result.errorData === "string" && result.errorData.includes("approved email");
      status.textContent = denied
        ? "This account does not have access to the tracker."
        : "The tracker could not load. Refresh to try again.";
      return;
    }
    if (!result.value.length) {
      status.textContent = "No group snapshots are available yet.";
      return;
    }
    const directory = await directoryFor(result.value);
    if (signal.aborted) return;
    renderTracker(result.value, directory, signal);
    status.textContent = "";
  } catch {
    if (signal.aborted) return;
    clearTracker();
    status.textContent = "The tracker could not load. Refresh to try again.";
    get("sign-out").hidden = false;
  }
}

async function openTracker() {
  const status = get("access-status");
  const selected = new URLSearchParams(location.search).get("group");
  if (selected && /^[a-z0-9]{1,128}$/.test(selected)) {
    // Upgrade previously bookmarked group links before starting authentication.
    history.replaceState(null, "", "?group=" + await groupId(selected));
  }
  if (location.origin !== trackerUrl.origin) {
    status.textContent = "";
    get("sign-in").href = destination().href;
    get("sign-in").textContent = "Open live tracker";
    get("sign-in").hidden = false;
    return;
  }
  try {
    const clerk = await loadClerk();
    await clerk.load({ runtimeEnvironment: "headless" });
    get("sign-out").addEventListener("click", async () => {
      clearTracker();
      suspended = true;
      try {
        await clerk.signOut({ redirectUrl: destination().href });
        showSignIn();
      } catch {
        status.textContent = "Sign-out failed. Please try again.";
        get("sign-out").hidden = false;
      } finally {
        suspended = false;
      }
    });
    window.addEventListener("pagehide", () => {
      suspended = true;
      clearTracker();
    });
    window.addEventListener("pageshow", event => {
      if (event.persisted) location.reload();
    });
    window.addEventListener("popstate", () => {
      if (!get("sign-in").hidden) showSignIn();
    });
    clerk.addListener(sessionChanged);
    await sessionChanged({ session: clerk.session ?? null });
  } catch {
    clearTracker();
    status.textContent = "Secure sign-in is unavailable. Refresh to try again.";
    showSignIn();
  }
}

openTracker();
