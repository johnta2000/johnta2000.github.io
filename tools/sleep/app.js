const CONVEX_URL = "https://rapid-shark-565.convex.cloud";
const SOURCE_LABELS = {
  whoop: "WHOOP",
  apple_health: "Apple Health",
  eightsleep: "Eight Sleep",
  garmin: "Garmin",
  manual: "Other",
};
const SOURCE_COLORS = {
  whoop: "#5578ec",
  apple_health: "#ed8f5b",
  eightsleep: "#22aea3",
  garmin: "#167ca5",
  manual: "#8b978f",
};

const els = {
  gate: document.querySelector("#accessGate"),
  clerkSignIn: document.querySelector("#clerkSignIn"),
  authStatus: document.querySelector("#authStatus"),
  authSignOut: document.querySelector("#authSignOut"),
  app: document.querySelector("#app"),
  lockButton: document.querySelector("#lockButton"),
  lastUpdated: document.querySelector("#lastUpdated"),
  heroDate: document.querySelector("#heroDate"),
  whoopScore: document.querySelector("#whoopScore"),
  appleScore: document.querySelector("#appleScore"),
  eightScore: document.querySelector("#eightScore"),
  whoopStatus: document.querySelector("#whoopStatus"),
  whoopAction: document.querySelector("#whoopAction"),
  whoopDisconnect: document.querySelector("#whoopDisconnect"),
  whoopMessage: document.querySelector("#whoopMessage"),
  appleStatus: document.querySelector("#appleStatus"),
  eightStatus: document.querySelector("#eightStatus"),
  trendEmpty: document.querySelector("#trendEmpty"),
  scatterChart: document.querySelector("#scatterChart"),
  scatterEmpty: document.querySelector("#scatterEmpty"),
  correlationBadge: document.querySelector("#correlationBadge"),
  pairedDays: document.querySelector("#pairedDays"),
  sweetSpot: document.querySelector("#sweetSpot"),
  signalLabel: document.querySelector("#signalLabel"),
  ratingScale: document.querySelector("#ratingScale"),
  alertnessNote: document.querySelector("#alertnessNote"),
  saveAlertness: document.querySelector("#saveAlertness"),
  checkinState: document.querySelector("#checkinState"),
  checkinMessage: document.querySelector("#checkinMessage"),
  reminderButton: document.querySelector("#reminderButton"),
  historyRows: document.querySelector("#historyRows"),
  historyEmpty: document.querySelector("#historyEmpty"),
  importDialog: document.querySelector("#importDialog"),
  fileInput: document.querySelector("#fileInput"),
  importPreview: document.querySelector("#importPreview"),
  previewCount: document.querySelector("#previewCount"),
  previewSources: document.querySelector("#previewSources"),
  confirmImport: document.querySelector("#confirmImport"),
  importMessage: document.querySelector("#importMessage"),
  manualSource: document.querySelector("#manualSource"),
  manualDate: document.querySelector("#manualDate"),
  manualScore: document.querySelector("#manualScore"),
  manualDuration: document.querySelector("#manualDuration"),
  addManual: document.querySelector("#addManual"),
};

let sleepNights = [];
let alertnessRatings = [];
let whoopDays = [];
let personalComparison;
let stagedNights = [];
let selectedRating = null;
let chartResizeTimer;
let groupSample;
let groupHistory;
let groupChartMode = "values";
let groupGeometry;
let groupSelectedDate;
let importOpener;
const visibleGroupMembers = new Set(["you", "alex", "morgan"]);
let selectedDays = 7;
let selectedRange = readRangeFromUrl();
let activeView = "overview";
let isDemo = ["1", "empty"].includes(
  new URLSearchParams(location.search).get("demo"),
);
let demoData;
const $ = (selector) => document.querySelector(selector);

let dashboardReady = false;
let dashboardPending = false;
let dashboardRequest = 0;
let groupsStarted = false;
let providersStarted = false;
let signingOut = false;
let tokenRequest;

init().catch((error) => showAuthError(error));

async function init() {
  captureSleepInvite();
  const cleanUrl = new URL(location.href);
  if (cleanUrl.searchParams.has("release")) {
    cleanUrl.searchParams.delete("release");
    history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
  }
  // Start the session handshake while the local controls are being prepared.
  const clerkReady = !isDemo && window.Clerk?.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });
  buildRatingScale();
  els.manualDate.value = todayPacific();
  els.heroDate.textContent = formatLongDate(todayPacific());
  personalComparison = new DaylightComparison($("#personalComparison"), () => {
    syncNavigation();
    updateSelectedDays();
  });
  bindEvents();
  const requestedView = new URLSearchParams(location.search).get("view");
  switchView(requestedView === "groups" ? "friends" : ["trends", "connections"].includes(requestedView) ? requestedView : "overview", "replace");
  document
    .querySelectorAll("select:not(#chartMetric)")
    .forEach((select) => SearchableSelect.enhance(select));
  if (isDemo) {
    restoreGroupRoute();
    return startPreview();
  }
  await initializeClerk(clerkReady);
}

function bindEvents() {
  window.initializeSleepFilters();
  bindGroupTabs();
  bindGarminControls();
  bindGroupEvents();
  const mobileLayout = window.matchMedia("(max-width:700px)");
  const arrangeMobile = () => {
    SearchableSelect.enhance($("#groupSelect")).close();
    const readout = $(".group-readout-heading"), members = $("#groupMembers"), plot = $(".group-plot-wrap");
    if (mobileLayout.matches) {
      plot.after(readout, members);
    } else {
      plot.before(readout, members);
    }
  };
  arrangeMobile();
  mobileLayout.addEventListener("change", arrangeMobile);
  $("#previewButton").addEventListener("click", startPreview);
  $("#retryLoad").addEventListener("click", () => {
    if (els.app.hidden) return unlockDashboard();
    loadDashboard();
  });
  document
    .querySelectorAll("[data-view], [data-go]")
    .forEach((button) =>
      button.addEventListener("click", (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        switchView(button.dataset.view || button.dataset.go);
        window.scrollTo({top: 0, behavior: "instant"});
      }),
    );
  document.querySelectorAll("[data-range]").forEach((button) =>
    button.addEventListener("click", () => {
      const url = new URL(location.href);
      url.searchParams.set("range", button.dataset.range);
      if (url.search !== location.search) history.pushState({}, "", url.pathname + url.search + url.hash);
      restoreRangeFromUrl();
    }),
  );
  window.addEventListener("popstate", () => {
    const route = new URLSearchParams(location.search);
    const view = route.get("view");
    if (view === "groups" && groupsStarted && !isDemo && route.get("group") && route.get("group") !== activeGroupId) {
      activeGroupId = route.get("group");
      clearLiveGroup();
      $('#groupSelect').value = activeGroupId;
      SearchableSelect.enhance($('#groupSelect')).sync();
      refreshLiveGroup();
    }
    switchView(view === "groups" ? "friends" : ["trends", "connections"].includes(view) ? view : "overview", "replace");
    restoreGroupRoute();
    if (activeView === "friends") renderCharts();
  });
  document.querySelectorAll("[data-range]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.range === selectedRange)));
  $("#chartMetric").addEventListener("change", renderCharts);
  $("#groupMetric").addEventListener("change", drawGroupChart);
  for (const [id, offset] of [["groupPreviousDay", -1], ["groupNextDay", 1]]) {
    $(`#${id}`).addEventListener("click", () => {
      if (!groupHistory) return;
      showGroupDay(groupHistory.dates.indexOf(groupSelectedDate) + offset);
      setGroupRoute({focusDay:groupSelectedDate});
    });
  }
  const changeGroupMode = mode => {
    groupChartMode = mode;
    document.querySelectorAll("[data-group-mode]").forEach(item => item.setAttribute("aria-pressed", String(item.dataset.groupMode === mode)));
    $("#groupChartView").value = mode;
    SearchableSelect.enhance($("#groupChartView")).sync();
    drawGroupChart();
  };
  document.querySelectorAll("[data-group-mode]").forEach(button => button.addEventListener("click", () => changeGroupMode(button.dataset.groupMode)));
  $("#groupChartView").addEventListener("change", () => changeGroupMode($("#groupChartView").value));

  els.lockButton.addEventListener("click", signOut);
  els.authSignOut.addEventListener("click", signOut);
  document.querySelectorAll("[data-open-import]").forEach((button) => {
    button.addEventListener("click", openImportDialog);
  });
  els.fileInput.addEventListener("change", handleFiles);
  els.addManual.addEventListener("click", stageManualNight);
  els.confirmImport.addEventListener("click", importStagedNights);
  els.saveAlertness.addEventListener("click", saveTodayAlertness);
  els.alertnessNote.addEventListener("input", () => {updateSaveButton();saveCheckinDraft();});
  els.reminderButton.addEventListener("click", downloadNoonReminder);
  els.whoopAction.addEventListener("click", handleWhoopAction);
  els.whoopDisconnect.addEventListener("click", disconnectWhoop);
  window.addEventListener("resize", () => {
    if (activeView !== "trends" && !(activeView==="friends" && currentGroupTab()==="trends")) return;
    clearTimeout(chartResizeTimer);
    chartResizeTimer = setTimeout(renderCharts, 100);
  });
}

async function initializeClerk(clerkReady) {
  try {
    if (!window.Clerk)
      throw new Error(
        "Secure sign-in did not load. Check your connection and try again.",
      );
    await clerkReady;

    if (isDemo) return;
    if (window.Clerk.isSignedIn) {
      await unlockDashboard();
      return;
    }

    els.gate.removeAttribute("data-opening");
    els.authStatus.hidden = true;
    window.Clerk.mountSignIn(els.clerkSignIn, {
      routing: "hash",
      withSignUp: true,
      forceRedirectUrl: window.location.href.split("#")[0],
      signUpForceRedirectUrl: window.location.href.split("#")[0],
      appearance: {
        variables: {
          colorPrimary: "#4b52bd",
          colorBackground: "#ffffff",
          colorText: "#202329",
          colorInputBackground: "#ffffff",
          colorInputText: "#202329",
          borderRadius: "4px",
          fontFamily:
            "Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        },
      },
    });
  } catch (error) {
    console.error(error);
    showAuthError(error);
  }
}

// Each entry query enforces requireSleepUser on the server. Only its successful
// response can open the workspace. An invite must be reviewed before either read.
async function unlockDashboard() {
  if (isDemo || signingOut) return;
  const session = window.Clerk?.session;
  const retry = $("#loadError");
  retry.hidden = true;
  els.authStatus.hidden = false;
  if (pendingSleepInvite) {
    els.gate.removeAttribute("data-opening");
    return reviewSleepInvite();
  }
  els.gate.setAttribute("data-opening", "");
  els.authStatus.textContent = "Opening Sleepington…";
  const groupEntry = activeView === "friends";
  try {
    const request = groupEntry ? requestGroupIndex() : null;
    const data = await (groupEntry ? request.list : fetchDashboard());
    if (!currentSession(session)) return;
    if (groupEntry) {
      groupsStarted = true;
      // Use the authorized list and any already-requested group history.
      void initializeGroups(data, request);
    } else {
      setDashboard(data);
    }
    $("#mainContent").prepend(retry);
    els.gate.hidden = true;
    els.app.hidden = false;
    els.lastUpdated.textContent = "Private workspace";
    openCurrentView();
  } catch (error) {
    if (!currentSession(session)) return;
    showAuthError(error);
    if (!accessError(error)) {
      els.authStatus.hidden = true;
      els.gate.querySelector(".gate-entry").append(retry);
      retry.hidden = false;
    }
  }
}

function currentSession(session) {
  const current = window.Clerk?.session;
  return !isDemo && !signingOut && (current === session || (!!session?.id && session.id === current?.id));
}

function accessError(error) {
  return /invitation is required|authorized|authenticated|verified email|auth provider|jwt|token|invalidauthheader/i.test(error?.message || "");
}

function openCurrentView() {
  if (els.app.hidden || signingOut) return;
  const groups = activeView === "friends";
  if (!isDemo) {
    if (groups && !groupsStarted) {
      groupsStarted = true;
      void initializeGroups();
    }
    // A return from WHOOP needs processing even when the link opens another tab.
    const callback = new URLSearchParams(location.search).has("whoop");
    if (!providersStarted && (activeView === "connections" || callback)) {
      providersStarted = true;
      void initializeWhoop();
      void initializeGarmin();
    }
    if (!groups && !dashboardReady && !dashboardPending) void loadDashboard();
  }
  renderDashboard();
}

async function signOut() {
  if (isDemo) {
    window.location.assign(location.pathname);
    return;
  }
  signingOut = true;
  els.app.hidden = true;
  els.gate.hidden = false;
  els.authStatus.textContent = "Signing out…";
  els.authStatus.hidden = false;
  clearInterval(groupPoll);
  sleepNights = [];
  whoopDays = [];
  alertnessRatings = [];
  sessionStorage.removeItem("daylightInviteLinks");
  for(const key of Object.keys(sessionStorage)){
    if(key.startsWith("sleepington-checkin:") || key.startsWith("sleepington-invite:"))sessionStorage.removeItem(key);
  }
  if (window.Clerk?.isSignedIn) {
    try { await window.Clerk.signOut(); }
    catch {
      signingOut = false;
      els.gate.removeAttribute("data-opening");
      els.authStatus.textContent = "Sign-out failed. Try again.";
      els.authSignOut.hidden = false;
      return;
    }
  }
  window.location.assign(window.location.href.split("#")[0]);
}

function showAuthError(error) {
  if (isDemo || signingOut) return;
  els.gate.removeAttribute("data-opening");
  const message = String(error?.message || error || "");
  els.app.hidden = true;
  els.gate.hidden = false;
  els.authStatus.hidden = false;
  els.authSignOut.hidden = !window.Clerk?.isSignedIn;
  if (/invitation is required/i.test(message)) {
    els.authStatus.textContent = "Ask a group owner for a Sleepington invitation, then open their link to join.";
  } else if (/not authorized/i.test(message)) {
    els.authStatus.textContent =
      "This Clerk account is signed in, but it is not approved for this private dashboard.";
  } else if (
    /auth provider|token|authenticated|verified email|jwt|invalidauthheader/i.test(
      message,
    )
  ) {
    els.authStatus.textContent =
      "Clerk sign-in is ready, but its Convex integration still needs to be activated in the Clerk dashboard.";
  } else {
    els.authStatus.textContent =
      "Secure sign-in could not finish loading. Refresh the page and try again.";
  }
}

function fetchDashboard() {
  // Keep All and older linked nights intact, including imports older than a year.
  return convexQuery("sleep:dashboard", {startDate: "0001-01-01", endDate: todayPacific()});
}

function setDashboard(data) {
  sleepNights = data.nights || [];
  whoopDays = data.whoopDays || [];
  alertnessRatings = data.alertness || [];
  dashboardReady = true;
}

async function loadDashboard() {
  const request = ++dashboardRequest;
  const session = window.Clerk?.session;
  const startedInDemo = isDemo;
  const stale = () => request !== dashboardRequest || (startedInDemo ? !isDemo : !currentSession(session));
  dashboardPending = true;
  els.lastUpdated.textContent = "Refreshing…";
  $("#loadError").hidden = true;
  try {
    const data = await fetchDashboard();
    if (stale()) return;
    setDashboard(data);
    if (activeView !== "friends") renderDashboard();
    els.lastUpdated.textContent = isDemo
      ? "Sample data"
      : `Updated ${formatTime(new Date())}`;
  } catch (error) {
    if (stale()) return;
    if (accessError(error)) {
      showAuthError(error);
      return;
    }
    els.lastUpdated.textContent = "Could not refresh";
    $("#loadError").hidden = false;
  } finally {
    if (request === dashboardRequest) {
      dashboardPending = false;
      if (!stale() && !dashboardReady && !els.app.hidden) updateLoadingState();
    }
  }
}

async function initializeWhoop() {
  const session = window.Clerk?.session;
  const url = new URL(window.location.href);
  const callbackStatus = url.searchParams.get("whoop");
  if (callbackStatus) {
    // Consume the return parameters now. A long sync must never undo navigation.
    url.searchParams.delete("whoop");
    url.searchParams.delete("reason");
    history.replaceState(history.state, "", url);
  }
  els.whoopAction.disabled = true;
  if (els.whoopAction.dataset.retryStatus) {
    els.whoopMessage.textContent = "";
    els.whoopAction.textContent = "Checking WHOOP…";
  }
  if (callbackStatus === "error") {
    els.whoopMessage.textContent =
      "WHOOP authorization did not finish. Try connecting again.";
  }

  try {
    const status = await convexQuery("whoopData:status", {});
    if (!currentSession(session)) return;
    setWhoopConnectionState(status);
    if (callbackStatus === "connected") {
      els.whoopMessage.textContent =
        "Connected. Importing your WHOOP sleep history…";
      await syncWhoop();
    }
  } catch (error) {
    if (!currentSession(session)) return;
    els.whoopMessage.textContent = readableWhoopError(error);
    els.whoopAction.dataset.retryStatus = "true";
    els.whoopAction.textContent = "Retry WHOOP status";
  } finally {
    if (currentSession(session)) els.whoopAction.disabled = false;
  }
}

function setWhoopConnectionState(status) {
  delete els.whoopAction.dataset.retryStatus;
  if (isDemo) {
    els.whoopAction.disabled = true;
    els.whoopAction.textContent = "Sample connection";
    els.whoopDisconnect.hidden = true;
    els.whoopMessage.textContent = "Sign in to connect your own WHOOP account.";
    return;
  }
  els.whoopAction.dataset.connected = status.connected && !status.needsUpgrade ? "true" : "false";
  els.whoopAction.textContent = status.needsUpgrade ? "Enable recovery & activity" : status.connected
    ? "Sync WHOOP"
    : "Connect WHOOP";
  els.whoopDisconnect.hidden = !status.connected;
  if (status.needsUpgrade) {
    els.whoopMessage.textContent = "Reconnect WHOOP to add recovery, strain, and workouts. Your existing sleep history and sharing choices stay in place.";
  } else if (status.connected && status.lastSyncedAt) {
    els.whoopMessage.textContent = `Last synced ${formatTime(new Date(status.lastSyncedAt))}`;
  }
}

async function disconnectWhoop() {
  els.whoopAction.disabled = true;
  els.whoopDisconnect.disabled = true;
  els.whoopMessage.textContent = "Disconnecting…";
  try {
    await convexAction("whoop:disconnect", {});
    setWhoopConnectionState({ connected: false });
    els.whoopMessage.textContent =
      "WHOOP disconnected. Imported history remains in your dashboard.";
  } catch (error) {
    console.error(error);
    els.whoopMessage.textContent = readableWhoopError(error);
  } finally {
    els.whoopAction.disabled = false;
    els.whoopDisconnect.disabled = false;
  }
}

async function handleWhoopAction() {
  if (els.whoopAction.dataset.retryStatus) return initializeWhoop();
  if (els.whoopAction.dataset.connected === "true") {
    await syncWhoop();
    return;
  }
  els.whoopAction.disabled = true;
  els.whoopAction.textContent = "Opening Whoop…";
  els.whoopMessage.textContent = "";
  try {
    const result = await convexAction("whoop:beginConnect", {});
    window.location.assign(result.url);
  } catch (error) {
    console.error(error);
    els.whoopMessage.textContent = readableWhoopError(error);
    els.whoopAction.disabled = false;
    els.whoopAction.textContent = "Connect WHOOP";
  }
}

async function syncWhoop() {
  els.whoopAction.disabled = true;
  els.whoopAction.textContent = "Syncing…";
  els.whoopMessage.textContent = "Syncing your WHOOP history. A full-year sync can take about a minute.";
  try {
    const result = await convexAction("whoop:sync", {});
    els.whoopMessage.textContent = `Synced ${result.inserted + result.updated} nights from Whoop.`;
    await loadDashboard();
    setWhoopConnectionState(await convexQuery("whoopData:status", {}));
  } catch (error) {
    console.error(error);
    els.whoopMessage.textContent = readableWhoopError(error);
  } finally {
    els.whoopAction.disabled = false;
    if (els.whoopAction.textContent === "Syncing…") els.whoopAction.textContent = "Sync WHOOP";
  }
}

function readableWhoopError(error) {
  const message = String(error?.message || error || "");
  if (/WHOOP_CLIENT/i.test(message))
    return "WHOOP developer credentials still need to be configured.";
  if (/connect WHOOP/i.test(message)) return "Connect WHOOP before syncing.";
  return "WHOOP could not finish that request. Try again.";
}

function startPreview() {
  resetGroupsPreview();
  isDemo = true;
  $("#loadError").hidden = true;
  $("#mainContent").prepend($("#loadError"));
  updateGroupPageIdentity();
  demoData =
    new URLSearchParams(location.search).get("demo") === "empty"
      ? { nights: [], alertness: [] }
      : Daylight.sample(todayPacific());
  sleepNights = demoData.nights;
  whoopDays = demoData.whoopDays || [];
  alertnessRatings = demoData.alertness;
  els.gate.hidden = true;
  els.app.hidden = false;
  $("#demoBanner").hidden = false;
  $("#sampleMark").hidden = false;
  if (!new URLSearchParams(location.search).has("demo")) {
    const demoUrl = new URL(location.href);
    demoUrl.searchParams.set("demo", "1");
    history.replaceState({}, "", demoUrl.pathname + demoUrl.search);
  }
  syncNavigation();
  els.lastUpdated.textContent = "Sample data";
  els.lockButton.textContent = "Exit demo";
  setWhoopConnectionState({ connected: false });
  initializeGarmin();
  $("#groupToolbar").hidden = true;
  $(".group-preview-label").hidden = false;
  renderDashboard();
}

function workspaceUrl(view) {
  const url = new URL(location.href);
  if (view === "overview") url.searchParams.delete("view");
  else url.searchParams.set("view", view === "friends" ? "groups" : view);
  if (view !== "friends") {
    for (const key of ["group", "memberStats", "metric", "chart", "tab", "member", "week", "groupDay", "detail", "pick", "vs", "display", "sort", "lines", "boards", "inviteFilter", "replaceInvite", "focusDay"]) url.searchParams.delete(key);
  }
  if (view !== "overview") for(const key of ["stat","night","panel","baseline","stage","hideSources"])url.searchParams.delete(key);
  if (view !== "trends") for(const key of ["journalDate","journalMetric"])url.searchParams.delete(key);
  if (view === "overview") url.searchParams.delete("dialog");
  return url;
}

function workspaceCopyUrl() {
  const url = new URL(location.pathname,location.origin);
  const params = new URLSearchParams(location.search);
  for (const key of ["demo","view","theme","range","journalDate","journalMetric","group","memberStats","metric","chart","tab","member","week","groupDay","detail","pick","vs","display","sort","lines","boards","inviteFilter","replaceInvite","focusDay","dialog"]) {
    const value = params.get(key);
    if(value && /^[a-zA-Z0-9_,-]+$/.test(value))url.searchParams.set(key,value);
  }
  return url.href;
}
function syncNavigation() {
  window.syncAppearance?.();
  if(activeView==='friends')syncGroupTabs();
  selectedRange = readRangeFromUrl();
  document.querySelectorAll("[data-range]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.range === selectedRange)));
  document.querySelectorAll("a[data-view], a[data-go]").forEach(link => {
    const view = link.dataset.view || link.dataset.go;
    const url = workspaceUrl(view);
    if (view !== activeView) url.searchParams.delete("dialog");
    link.href = url.pathname + url.search;
  });
  const privateUrl = workspaceUrl(activeView);
  privateUrl.searchParams.delete("demo");
  $("#openPrivateWorkspace").href = privateUrl.pathname + privateUrl.search;
}

function switchView(view, historyMode = "push") {
  const views = {
    overview: [
      "Home",
      "Sleep & recovery",
      "",
    ],
    trends: [
      "Journal",
      "Journal",
      "Your history, check-ins, and sleep patterns.",
    ],
    friends: [
      "Groups",
      "Groups",
      "Compare your trends. See who’s ahead this week.",
    ],
    connections: [
      "Connections",
      "Connections",
      "Connect WHOOP or Garmin. Import Apple Health. Compare each source.",
    ],
  };
  if (!views[view]) return;
  const changed = activeView !== view;
  activeView = view;
  els.app.classList.toggle("personal", view === "overview");
  els.app.classList.toggle("day-home", view === "overview");
  if (view !== "overview") $("#homeNotice").hidden = true;
  els.app.dataset.activeView = view;
  $("#pageLabel").textContent = views[view][0];
  $("#pageTitle").textContent = views[view][1];
  document.title = `${views[view][0]} · Sleepington`;
  const pageUrl = workspaceUrl(view);
  if (changed && historyMode === "push") pageUrl.searchParams.delete("dialog");
  const destination = pageUrl.pathname + pageUrl.search + pageUrl.hash;
  if (destination !== location.pathname + location.search + location.hash) history[historyMode === 'push' ? 'pushState' : 'replaceState']({}, '', destination);
  updateGroupPageIdentity();
  $(view==="friends"?"#groupRange":".page-heading").append($(".heading-controls"));
  $("#pageSubtitle").textContent = views[view][2];
  document
    .querySelectorAll("[data-panels]")
    .forEach(
      (panel) =>
        (panel.hidden = !panel.dataset.panels.split(" ").includes(view)),
    );
  document.querySelectorAll("[data-view]").forEach((button) => {
    if (button.dataset.view === view)
      button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
  syncNavigation();
  $("#rangeControl").hidden = !["trends", "friends"].includes(view);
  openCurrentView();
}

function readRangeFromUrl() {
  const range = new URLSearchParams(location.search).get("range");
  return ["7", "28", "90", "all"].includes(range) ? range : "7";
}
function restoreRangeFromUrl() {
  syncNavigation();
  updateSelectedDays();
  renderDashboard();
}

function updateSelectedDays() {
  if (selectedRange !== "all") { selectedDays = Number(selectedRange); return; }
  const rows = activeView === "friends"
    ? (groupSample || (isDemo ? Daylight.sampleGroup(todayPacific()) : [])).flatMap(member => member.nights)
    : [...sleepNights, ...whoopDays, ...alertnessRatings];
  selectedDays = Daylight.availableDays(rows, todayPacific());
}
function formatRangeDate(date) {
  return selectedRange === "all" ? new Intl.DateTimeFormat("en-US", {month:"short", day:"numeric", year:"numeric", timeZone:"UTC"}).format(new Date(date + "T12:00:00Z")) : formatShortDate(date);
}
function currentRows() {
  return Daylight.range(sleepNights, selectedDays, todayPacific());
}
function whoopGrouped() {
  return groupNightsByDate(
    currentRows().filter(
      (row) => row.source === "whoop" && row.scoreKind === "native",
    ),
  );
}

function updateLoadingState() {
  const pending = !isDemo && !dashboardReady && activeView !== "friends";
  els.app.classList.toggle("waiting-for-data", pending);
  $("#viewLoading").hidden = !pending || !dashboardPending;
  $("#app [data-copy]").disabled = pending;
  $("#app [data-appearance]").disabled = pending;
  return pending;
}

function renderDashboard() {
  if (updateLoadingState()) return;
  updateSelectedDays();
  // Avoid building hidden charts, check-ins and history tables on every visit.
  if (activeView === "trends") {
    const today = todayPacific();
    const latest = sleepNights
      .filter((row) => row.source === "whoop" && row.sleepDate <= today)
      .sort((a, b) => a.sleepDate.localeCompare(b.sleepDate)).at(-1);
    renderNight(latest);
    renderDeviceComparison();
    renderCheckin();
    renderHistory(groupNightsByDate(currentRows()));
  } else if (activeView === "connections") {
    renderSourceCard("whoop", els.whoopScore, els.whoopStatus);
    renderSourceCard("apple_health", els.appleScore, els.appleStatus);
    renderSourceCard("eightsleep", els.eightScore, els.eightStatus);
  }
  renderCharts();
  window.SleepFilters?.sync();
  window.restoreWorkspaceDialogs?.();
}

function renderMetrics() {
  const definitions = [
    ["score", "Sleep performance", "◷", "WHOOP sleep need met"],
    ["durationMinutes", "Time asleep", "☾", "WHOOP · sleep duration"],
    ["efficiency", "Sleep efficiency", "✧", "WHOOP · time asleep / in bed"],
    ["restorativeMinutes", "Deep + REM sleep", "≈", "WHOOP · estimated stages"],
  ];
  $("#metricCards").innerHTML = definitions
    .map(([metric, label, icon, note]) => {
      const stats = Daylight.stats(
        sleepNights,
        metric,
        selectedDays,
        todayPacific(),
      );
      const percent = ["score", "efficiency"].includes(metric);
      const display =
        stats.average === null
          ? "—"
          : percent
            ? `${Math.round(stats.average)}<small>%</small>`
            : formatDuration(stats.average);
      const roundedDelta = Math.round(stats.delta || 0);
      const difference =
        selectedRange === "all" ? "All available history" : stats.delta === null
          ? "No previous period to compare"
          : `${percent ? `${roundedDelta === 0 ? "" : roundedDelta > 0 ? "+" : "−"}${Math.abs(roundedDelta)} pts` : Daylight.duration(stats.delta, true)} vs previous ${selectedDays} days`;
      return `<article class="metric-card"><div><h3>${label}</h3><span class="metric-icon" aria-hidden="true">${icon}</span></div><strong>${display}</strong><p>${difference}</p><p class="metric-footnote">${stats.count}/${selectedDays} nights · ${note}</p></article>`;
    })
    .join("");
}

function renderNight(latest) {
  $("#stageDate").textContent = latest
    ? `WHOOP · ${formatShortDate(latest.sleepDate)}`
    : "LATEST WHOOP NIGHT";
  $("#nightDuration").textContent = formatDuration(latest?.durationMinutes);
  const stages = Daylight.stages(latest);
  $("#stageBar").innerHTML = stages
    ? stages
        .map(
          (stage) =>
            `<span style="width:${(stage.minutes / latest.durationMinutes) * 100}%;background:${stage.color}"></span>`,
        )
        .join("")
    : "";
  $("#stageBar").setAttribute(
    "aria-label",
    stages
      ? stages
          .map((stage) => `${stage.label}: ${formatDuration(stage.minutes)}`)
          .join(", ")
      : "Sleep stages unavailable",
  );
  $("#stageLegend").innerHTML = stages
    ? stages
        .map(
          (stage) =>
            `<div><i style="background:${stage.color}"></i>${stage.label}<strong>${formatDuration(stage.minutes)}</strong></div>`,
        )
        .join("")
    : '<p class="small-note">Stage details will appear when available from WHOOP.</p>';
  const time = (value) =>
    value && !Number.isNaN(new Date(value).getTime())
      ? formatTime(new Date(value))
      : "—";
  $("#bedtime").textContent = time(latest?.asleepAt);
  $("#waketime").textContent = time(latest?.wokeAt);
}

function renderDeviceComparison() {
  const pair = Daylight.matchedDevices(
    sleepNights,
    selectedDays,
    todayPacific(),
  );
  const max = Math.max(pair.whoop || 0, pair.apple || 0, 1);
  $("#deviceComparison").innerHTML =
    [
      ["WHOOP", pair.whoop, "#7a9b85"],
      ["Apple Health", pair.apple, "#dca886"],
    ]
      .map(
        ([label, value, color]) =>
          `<div class="device-row"><span>${label}</span><div class="device-track"><i style="width:${value === null ? 0 : (value / max) * 100}%;background:${color}"></i></div><strong>${formatDuration(value)}</strong></div>`,
      )
      .join("") +
    `<p class="comparison-note">${pair.count ? `Apple Health recorded ${formatDuration(Math.abs(pair.difference))} ${pair.difference >= 0 ? "more" : "less"} on average · ${pair.count} matched night${pair.count === 1 ? "" : "s"} in ${selectedRange === "all" ? "your available history" : `the last ${selectedDays} days`}.` : `No overlapping nights in ${selectedRange === "all" ? "your available history" : `the last ${selectedDays} days`}. Import Apple Health sleep records to compare.`}</p>`;
}

function renderSourceCard(source, scoreElement, statusElement) {
  const today = todayPacific();
  const latest = sleepNights
    .filter((row) => row.source === source && row.sleepDate <= today)
    .sort((a, b) => a.sleepDate.localeCompare(b.sleepDate))
    .at(-1);
  scoreElement.textContent = latest
    ? source === "whoop" && latest.scoreKind === "native"
      ? `${Math.round(latest.score)}%`
      : formatDuration(latest.durationMinutes)
    : "—";
  statusElement.textContent = latest
    ? `${formatShortDate(latest.sleepDate)} · ${source === "whoop" && latest.scoreKind === "native" ? "Sleep performance" : "Time asleep"}`
    : "No nights imported";
}

function buildRatingScale() {
  for (let score = 1; score <= 10; score += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "rating-button";
    button.textContent = score;
    button.setAttribute("role", "radio");
    button.setAttribute("aria-checked", "false");
    button.setAttribute("aria-label", `${score} out of 10 alertness`);
    button.addEventListener("click", () => selectRating(score));
    button.addEventListener("keydown", (event) => {
      if (
        ![
          "ArrowLeft",
          "ArrowRight",
          "ArrowUp",
          "ArrowDown",
          "Home",
          "End",
        ].includes(event.key)
      )
        return;
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 1
          : event.key === "End"
            ? 10
            : ((score -
                1 +
                (["ArrowLeft", "ArrowUp"].includes(event.key) ? 9 : 1)) %
                10) +
              1;
      selectRating(next);
      els.ratingScale.children[next - 1].focus();
    });
    els.ratingScale.append(button);
  }
}

function selectRating(score) {
  selectedRating = score;
  els.ratingScale
    .querySelectorAll(".rating-button")
    .forEach((button, index) => {
      const selected = index + 1 === score;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-checked", String(selected));
      button.tabIndex = selected || (!selectedRating && index === 0) ? 0 : -1;
    });
  updateSaveButton();
  saveCheckinDraft();
}

function checkinKey(){
  const id = !isDemo && window.Clerk?.user?.id;
  return id ? "sleepington-checkin:"+id+":"+todayPacific() : "";
}
function saveCheckinDraft(){
  const key=checkinKey();
  if(!key)return;
  try{
    sessionStorage.setItem(key,JSON.stringify({score:selectedRating,note:els.alertnessNote.value}));
    els.checkinMessage.textContent="Unsaved changes";
  }catch{els.checkinMessage.textContent="Save before leaving. Your browser could not keep this draft.";}
}
function renderCheckin() {
  const today = todayPacific();
  const existing = alertnessRatings.find((row) => row.ratingDate === today);
  let draft;
  try { if(checkinKey())draft=JSON.parse(sessionStorage.getItem(checkinKey())); } catch {}
  selectedRating = draft?.score ?? existing?.score ?? null;
  els.alertnessNote.value = draft?.note ?? existing?.note ?? "";
  els.ratingScale
    .querySelectorAll(".rating-button")
    .forEach((button, index) => {
      const selected = index + 1 === selectedRating;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-checked", String(selected));
      button.tabIndex = selected || (!selectedRating && index === 0) ? 0 : -1;
    });

  const hour = currentPacificHour();
  if (existing) {
    els.checkinState.textContent = "Logged today";
    els.checkinState.classList.add("complete");
    els.checkinMessage.textContent = `Saved at ${formatTime(new Date(existing.updatedAt))}`;
  } else if (hour < 12) {
    els.checkinState.textContent = "Due at 12:00";
    els.checkinState.classList.remove("complete");
    els.checkinMessage.textContent = "You can log early if you want.";
  } else {
    els.checkinState.textContent = "Ready now";
    els.checkinState.classList.remove("complete");
    els.checkinMessage.textContent = "";
  }
  if(draft)els.checkinMessage.textContent="Unsaved changes";
  updateSaveButton();
}

function updateSaveButton() {
  const existing = alertnessRatings.find(
    (row) => row.ratingDate === todayPacific(),
  );
  const changed =
    selectedRating &&
    (selectedRating !== existing?.score ||
      els.alertnessNote.value.trim() !== (existing?.note || ""));
  els.saveAlertness.disabled = !selectedRating || !changed;
  els.saveAlertness.textContent = existing
    ? "Update today’s check-in"
    : "Save today’s check-in";
}

async function saveTodayAlertness() {
  if (!selectedRating) return;
  els.saveAlertness.disabled = true;
  els.checkinMessage.textContent = "Saving…";
  const key=checkinKey(), score=selectedRating, note=els.alertnessNote.value;
  try {
    await convexMutation("sleep:saveAlertness", {
      ratingDate: todayPacific(),
      score: selectedRating,
      note: els.alertnessNote.value.trim() || undefined,
      timezone: "America/Los_Angeles",
    });
    if(key && selectedRating===score && note===els.alertnessNote.value){
      try{sessionStorage.removeItem(key);}catch{}
    }
    await loadDashboard();
    if(selectedRating!==score || note.trim()!==els.alertnessNote.value.trim())return;
    els.checkinMessage.textContent = isDemo
      ? "Sample check-in updated. This is not saved."
      : "Saved. One more useful data point.";
  } catch (error) {
    console.error(error);
    els.checkinMessage.textContent = "Could not save. Try again.";
    els.saveAlertness.disabled = false;
  }
}

function renderCharts() {
  if (els.app.hidden || (!isDemo && !dashboardReady && activeView !== "friends")) return;
  updateSelectedDays();
  if (activeView === "friends") return drawGroupChart();
  if (activeView === "overview") {
    personalComparison?.render(sleepNights, whoopDays, todayPacific());
    return;
  }
  if (activeView === "trends") {
    window.renderSleepJournal();
    drawScatterChart(whoopGrouped());
  }
}

function drawTrendChart() {
  const metric = $("#chartMetric").value;
  const percent = metric !== "durationMinutes";
  const stats = Daylight.stats(
    sleepNights,
    metric,
    selectedDays,
    todayPacific(),
  );
  $("#trendPeriod").textContent = selectedRange === "all" ? `ALL AVAILABLE · ${formatRangeDate(addDays(todayPacific(), 1 - selectedDays))} – ${formatRangeDate(todayPacific())}` : `THE LAST ${selectedDays} DAYS`;
  $("#trendAverage").textContent =
    stats.average === null
      ? "—"
      : percent
        ? `${Math.round(stats.average)}%`
        : formatDuration(stats.average);
  $("#trendComparison").textContent =
    `${stats.count} of ${selectedDays} nights · WHOOP average`;
  const byDate = new Map(
    currentRows()
      .filter((row) => row.source === "whoop")
      .map((row) => [row.sleepDate, row]),
  );
  const dates = Array.from({ length: selectedDays }, (_, index) =>
    addDays(todayPacific(), index - selectedDays + 1),
  );
  const points = dates.map((date, index) => ({
    date,
    index,
    value: byDate.has(date)
      ? Daylight.value(byDate.get(date), metric)
      : undefined,
  }));
  els.trendEmpty.hidden = stats.count > 0;
  const w = 640,
    h = 196,
    left = 64,
    right = 12,
    top = 20,
    bottom = 30;
  const upper = percent
    ? 100
    : Math.max(600, ...points.map((point) => point.value || 0));
  const x = (index) =>
    left + (index / Math.max(1, selectedDays - 1)) * (w - left - right);
  const y = (value) => top + (1 - value / upper) * (h - top - bottom);
  const pieces = [];
  let segment = [];
  points.forEach((point) => {
    if (Number.isFinite(point.value)) segment.push(point);
    else if (segment.length) {
      pieces.push(segment);
      segment = [];
    }
  });
  if (segment.length) pieces.push(segment);
  const grid = [0, 1, 2, 3, 4]
    .map((i) => {
      const value = (upper * i) / 4;
      return `<line x1="${left}" x2="${w - right}" y1="${y(value)}" y2="${y(value)}" stroke="#d6dce6" stroke-dasharray="3 5"/><text x="0" y="${y(value) + 3}" fill="#575f6c" font-size="9">${percent ? Math.round(value) : formatDuration(value)}</text>`;
    })
    .join("");
  const indices =
    selectedDays === 7
      ? [0, 1, 2, 3, 4, 5, 6]
      : [
          0,
          Math.round(selectedDays / 4),
          Math.round(selectedDays / 2),
          Math.round((selectedDays * 3) / 4),
          selectedDays - 1,
        ];
  const labels = [...new Set(indices.filter(i => i < selectedDays))]
    .map(
      (i) =>
        `<text x="${x(i)}" y="${h - 7}" text-anchor="${i === 0 ? "start" : i === selectedDays - 1 ? "end" : "middle"}" fill="#575f6c" font-size="9">${formatShortDate(dates[i])}</text>`,
    )
    .join("");
  const lines = pieces
    .map((piece) => {
      const path = piece
        .map(
          (point, i) => `${i ? "L" : "M"}${x(point.index)},${y(point.value)}`,
        )
        .join(" ");
      return `<path d="${path} L${x(piece.at(-1).index)},${y(0)} L${x(piece[0].index)},${y(0)} Z" fill="url(#trendFill)"/><path d="${path}" fill="none" stroke="#2349ce" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    })
    .join("");
  const dots = points
    .filter((point) => Number.isFinite(point.value))
    .map((point) => {
      const label = `${formatTableDate(point.date)}: ${percent ? `${Math.round(point.value)}%` : formatDuration(point.value)}`;
      return `<g tabindex="0" role="button" class="chart-point" aria-label="${escapeHtml(label)}" data-label="${escapeHtml(label)}"><circle class="point-halo" cx="${x(point.index)}" cy="${y(point.value)}" r="10" fill="transparent"/><circle cx="${x(point.index)}" cy="${y(point.value)}" r="${selectedDays > 28 ? 2 : 3.5}" fill="#2349ce" stroke="white" stroke-width="2"/><title>${escapeHtml(label)}</title></g>`;
    })
    .join("");
  $("#trendPlot").innerHTML =
    `<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="WHOOP ${percent ? "percentage" : "duration"} history. Missing days are gaps."><defs><linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3ebff" stop-opacity=".65"/><stop offset="1" stop-color="#f5f7fb" stop-opacity=".1"/></linearGradient></defs>${grid}${labels}${lines}${dots}</svg>`;
  $("#chartDetail").textContent = stats.count
    ? "Select a point to explore a night."
    : "No WHOOP data in this period.";
  $("#trendPlot")
    .querySelectorAll(".chart-point")
    .forEach((point) => {
      const reveal = () =>
        ($("#chartDetail").textContent = point.dataset.label);
      point.addEventListener("mouseenter", reveal);
      point.addEventListener("focus", reveal);
      point.addEventListener("click", reveal);
      point.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          reveal();
        }
      });
    });
}

function drawScatterChart(grouped) {
  const color = key => {
    const marker = document.createElement("span");
    marker.style.color = "var(--"+key+")";
    els.app.append(marker);
    const value = getComputedStyle(marker).color;
    marker.remove();
    return value;
  };
  const context = prepareCanvas(els.scatterChart);
  if (!context) return;
  const { ctx, width, height } = context;
  const ratingByDate = new Map(
    alertnessRatings.map((row) => [row.ratingDate, row]),
  );
  const pairs = [...grouped.entries()]
    .filter(([date]) => ratingByDate.has(date))
    .map(([date, night]) => ({
      x: night.aggregate,
      y: ratingByDate.get(date).score,
      date,
    }));
  els.scatterChart.setAttribute(
    "aria-label",
    `WHOOP sleep performance versus noon alertness for ${pairs.length} paired days in ${selectedRange === "all" ? "your available history" : `the last ${selectedDays} days`}.`,
  );

  els.pairedDays.textContent = pairs.length;
  els.scatterEmpty.hidden = pairs.length >= 3;
  if (pairs.length < 3) {
    els.correlationBadge.textContent = "Not enough data";
    els.correlationBadge.className = "correlation-badge";
    els.sweetSpot.textContent = "—";
    els.signalLabel.textContent = "Learning";
    return;
  }

  const pad = { top: 16, right: 18, bottom: 34, left: 38 };
  const plotWidth = width - pad.left - pad.right;
  const plotHeight = height - pad.top - pad.bottom;
  const x = (value) => pad.left + (value / 100) * plotWidth;
  const y = (value) => pad.top + (1 - (value - 1) / 9) * plotHeight;

  ctx.font = "10px ui-sans-serif, system-ui";
  ctx.fillStyle = color("muted");
  ctx.strokeStyle = color("line");
  ctx.lineWidth = 1;
  [1, 4, 7, 10].forEach((tick) => {
    ctx.beginPath();
    ctx.moveTo(pad.left, y(tick));
    ctx.lineTo(width - pad.right, y(tick));
    ctx.stroke();
    ctx.fillText(String(tick), 15, y(tick) + 3);
  });
  [0, 25, 50, 75, 100].forEach((tick) =>
    ctx.fillText(String(tick), x(tick) - 7, height - 8),
  );

  const regression = linearRegression(pairs);
  ctx.strokeStyle = color("muted");
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x(0), y(clamp(regression.intercept, 1, 10)));
  ctx.lineTo(
    x(100),
    y(clamp(regression.intercept + regression.slope * 100, 1, 10)),
  );
  ctx.stroke();
  ctx.setLineDash([]);

  pairs.forEach((pair) => {
    ctx.beginPath();
    ctx.fillStyle = color("recovery");
    ctx.arc(x(pair.x), y(pair.y), 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = color("card");
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  const correlation = pearson(
    pairs.map((pair) => pair.x),
    pairs.map((pair) => pair.y),
  );
  const strength =
    Math.abs(correlation) < 0.2
      ? "Very weak"
      : Math.abs(correlation) < 0.4
        ? "Weak"
        : Math.abs(correlation) < 0.65
          ? "Moderate"
          : "Strong";
  els.correlationBadge.textContent = `${correlation >= 0 ? "+" : ""}${correlation.toFixed(2)} correlation`;
  els.correlationBadge.className = `correlation-badge ${correlation >= 0.15 ? "positive" : correlation <= -0.15 ? "negative" : ""}`;
  els.signalLabel.textContent = `${strength} ${correlation >= 0 ? "positive" : "negative"}`;
  const best = [...pairs]
    .sort((a, b) => b.y - a.y)
    .slice(0, Math.max(1, Math.ceil(pairs.length / 3)));
  els.sweetSpot.textContent = `${Math.round(average(best.map((pair) => pair.x)))}%`;
}

function renderHistory(grouped) {
  const ratingByDate = new Map(
    alertnessRatings.map((row) => [row.ratingDate, row]),
  );
  const rows = [...grouped.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  els.historyEmpty.hidden = rows.length > 0;
  const hasOther = rows.some(([, night]) =>
    night.records.some(
      (record) => !["whoop", "apple_health"].includes(record.source),
    ),
  );
  $("#otherSourceHeading").hidden = !hasOther;
  $("#historyCount").textContent =
    `${rows.length} night${rows.length === 1 ? "" : "s"}`;
  els.historyRows.replaceChildren();
  rows.forEach(([date, night]) => {
    const whoop = night.records.find((record) => record.source === "whoop");
    const apple = night.records.find(
      (record) => record.source === "apple_health",
    );
    const row = document.createElement("tr");
    const score = whoop && Daylight.value(whoop, "score");
    const rating = ratingByDate.get(date);
    const other = night.records
      .filter((record) => !["whoop", "apple_health"].includes(record.source))
      .map(
        (record) =>
          `${escapeHtml(SOURCE_LABELS[record.source])}: ${formatDuration(record.durationMinutes)}${record.scoreKind === "native" ? ` · ${Math.round(record.score)} score` : ""}`,
      )
      .join("<br>");
    row.innerHTML = `<td>${escapeHtml(formatTableDate(date))}</td><td>${Number.isFinite(score) ? `<span class="score-pill">${Math.round(score)}%</span>` : "—"}</td><td>${formatDuration(whoop?.durationMinutes)}</td><td>${formatDuration(apple?.durationMinutes)}</td><td>${rating ? `${rating.score} <span class="muted">/ 10</span>` : "—"}</td>${hasOther ? `<td>${other || "—"}</td>` : ""}`;
    els.historyRows.append(row);
  });
}

function openImportDialog() {
  importOpener=document.activeElement;
  if(stagedNights.length){
    setGroupRoute({dialog:'import'});
    els.importDialog.showModal();
    return;
  }
  els.fileInput.value = "";
  els.importPreview.hidden = true;
  els.importMessage.textContent = "";
  if(!els.manualDate.value)els.manualDate.value = todayPacific();
  els.confirmImport.disabled = isDemo;
  if (isDemo)
    els.importMessage.textContent =
      "Preview only. You can inspect files here, but importing requires sign-in.";
  setGroupRoute({dialog:'import'});
  els.importDialog.showModal();
}

async function handleFiles(event) {
  const files = [...event.target.files];
  if (!files.length) return;
  els.importMessage.textContent = `Reading ${files.length} file${files.length === 1 ? "" : "s"}…`;

  try {
    const parsed = [];
    for (const file of files) {
      const text = await file.text();
      parsed.push(...parseSleepExport(text, file.name));
    }
    const parsedNights = dedupeNights(parsed);
    if (!parsedNights.length)
      throw new Error("No recognizable sleep rows were found.");
    stagedNights = dedupeNights([...stagedNights,...parsedNights]);
    renderImportPreview();
    els.importMessage.textContent = "Review the count, then import when ready.";
  } catch (error) {
    console.error(error);
    els.importPreview.hidden = !stagedNights.length;
    els.importMessage.textContent =
      error.message || "That export could not be read.";
  }
}

function stageManualNight() {
  const score = Number(els.manualScore.value);
  const hours = Number(els.manualDuration.value);
  if (
    !els.manualScore.value.trim() ||
    !els.manualDate.value ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > 100
  ) {
    els.importMessage.textContent =
      "Add a wake date and a score between 0 and 100.";
    return;
  }

  stagedNights = dedupeNights([
    ...stagedNights,
    cleanNight({
      sleepDate: els.manualDate.value,
      source: els.manualSource.value,
      score,
      scoreKind: "native",
      durationMinutes:
        Number.isFinite(hours) && hours > 0 ? hours * 60 : undefined,
    }),
  ]);
  renderImportPreview();
  els.importMessage.textContent = "Manual night added to this import.";
  els.manualScore.value = "";
  els.manualDuration.value = "";
}

function renderImportPreview() {
  const sources = [
    ...new Set(stagedNights.map((night) => SOURCE_LABELS[night.source])),
  ];
  els.previewCount.textContent = `${stagedNights.length} night${stagedNights.length === 1 ? "" : "s"} ready`;
  els.previewSources.textContent = sources.join(" · ");
  els.importPreview.hidden = false;
}

async function importStagedNights() {
  if (!stagedNights.length || isDemo) return;
  els.confirmImport.disabled = true;
  els.confirmImport.textContent = "Importing…";
  els.importMessage.textContent = "Saving your sleep history…";

  try {
    let inserted = 0;
    let updated = 0;
    const batchId = `web-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    for (let index = 0; index < stagedNights.length; index += 500) {
      const result = await convexMutation("sleep:importNights", {
        importBatchId: batchId,
        nights: stagedNights.slice(index, index + 500),
      });
      inserted += result.inserted;
      updated += result.updated;
    }
    stagedNights=[];
    els.importMessage.textContent = `${inserted} added · ${updated} updated.`;
    await loadDashboard();
    setTimeout(() => els.importDialog.close(), 700);
  } catch (error) {
    console.error(error);
    els.importMessage.textContent =
      error.message || "Import failed. Try again.";
  } finally {
    els.confirmImport.disabled = false;
    els.confirmImport.textContent = "Import to Sleepington";
  }
}

function parseSleepExport(text, filename) {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (
    trimmed.startsWith("<") &&
    /HealthData|HKCategoryTypeIdentifierSleepAnalysis/.test(trimmed)
  ) {
    return parseAppleHealthXml(trimmed);
  }
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return parseJsonExport(JSON.parse(trimmed), filename);
  }
  return parseCsvExport(trimmed, filename);
}

function parseJsonExport(data, filename) {
  const rows = Array.isArray(data)
    ? data
    : data.records || data.sleeps || data.data || [];
  if (!Array.isArray(rows)) return [];
  return normalizeRows(rows, filename);
}

function parseCsvExport(text, filename) {
  const matrix = parseCsv(text);
  if (matrix.length < 2) return [];
  const headers = matrix[0].map(normalizeHeader);
  const rows = matrix
    .slice(1)
    .map((cells) =>
      Object.fromEntries(
        headers.map((header, index) => [header, cells[index] || ""]),
      ),
    );
  return normalizeRows(rows, filename);
}

function normalizeRows(rows, filename) {
  const fallbackSource = inferSource(filename);
  return rows
    .map((row) => {
      const normalized = Object.fromEntries(
        Object.entries(row).map(([key, value]) => [
          normalizeHeader(key),
          value,
        ]),
      );
      const source =
        inferSource(
          String(
            firstValue(normalized, [
              "source",
              "provider",
              "device",
              "source_name",
            ]) || filename,
          ),
        ) || fallbackSource;
      const dateValue = firstValue(normalized, [
        "wake_onset",
        "woke_at",
        "end",
        "end_time",
        "sleep_end",
        "date",
        "sleep_date",
        "cycle_start_time",
        "start",
      ]);
      const scoreValue = firstValue(normalized, [
        "sleep_performance_percentage",
        "sleep_performance",
        "sleep_score",
        "quality_score",
        "overall_score",
        "score",
      ]);
      const durationValue = firstValue(normalized, [
        "asleep_duration_min",
        "asleep_duration",
        "sleep_duration_minutes",
        "total_sleep_minutes",
        "total_sleep_time",
        "duration_minutes",
        "duration",
      ]);
      const durationMinutes = parseDurationMinutes(durationValue, normalized);
      const scoreNumber = parseMetric(scoreValue);
      const sleepDate = normalizeDate(dateValue);
      if (
        !sleepDate ||
        (!Number.isFinite(scoreNumber) && !Number.isFinite(durationMinutes))
      )
        return null;
      const nativeScore = Number.isFinite(scoreNumber);

      return cleanNight({
        sleepDate,
        source: source || "manual",
        score: nativeScore ? scoreNumber : durationScore(durationMinutes),
        scoreKind: nativeScore ? "native" : "derived",
        durationMinutes,
        efficiency: parseMetric(
          firstValue(normalized, [
            "sleep_efficiency_percentage",
            "sleep_efficiency",
            "efficiency",
          ]),
        ),
        hrv: parseMetric(
          firstValue(normalized, ["hrv_rmssd_milli", "hrv", "average_hrv"]),
        ),
        restingHeartRate: parseMetric(
          firstValue(normalized, [
            "resting_heart_rate",
            "rhr",
            "average_heart_rate",
          ]),
        ),
        deepMinutes: parseDurationMinutes(
          firstValue(normalized, [
            "deep_sleep_minutes",
            "slow_wave_sleep_minutes",
            "deep_minutes",
          ]),
          normalized,
        ),
        remMinutes: parseDurationMinutes(
          firstValue(normalized, ["rem_sleep_minutes", "rem_minutes"]),
          normalized,
        ),
        asleepAt: normalizeTimestamp(
          firstValue(normalized, [
            "sleep_onset",
            "asleep_at",
            "start",
            "start_time",
          ]),
        ),
        wokeAt: normalizeTimestamp(
          firstValue(normalized, ["wake_onset", "woke_at", "end", "end_time"]),
        ),
      });
    })
    .filter(Boolean);
}

function parseAppleHealthXml(text) {
  const documentNode = new DOMParser().parseFromString(text, "application/xml");
  if (documentNode.querySelector("parsererror"))
    throw new Error("Apple Health XML is not valid.");
  const groups = new Map();
  const records = [
    ...documentNode.querySelectorAll(
      "Record[type='HKCategoryTypeIdentifierSleepAnalysis']",
    ),
  ];

  records.forEach((record) => {
    const value = record.getAttribute("value") || "";
    if (!/(Asleep|Core|Deep|REM)/i.test(value) || /Awake|InBed/i.test(value))
      return;
    const start = parseAppleDate(record.getAttribute("startDate"));
    const end = parseAppleDate(record.getAttribute("endDate"));
    if (!start || !end || end <= start) return;
    const sourceName = record.getAttribute("sourceName") || "Apple Health";
    if (/whoop/i.test(sourceName)) return; // Do not compare WHOOP with its own Health export.
    const source = /eight/i.test(sourceName) ? "eightsleep" : "apple_health";
    if (!groups.has(source)) groups.set(source, []);
    groups
      .get(source)
      .push({ start: start.getTime(), end: end.getTime(), value });
  });

  // Keep an overnight session together across midnight. Separate naps after a
  // three-hour gap; choose the longest session for each Pacific wake date.
  const byWakeDate = new Map();
  groups.forEach((records, source) => {
    const sessions = [];
    records
      .sort((a, b) => a.start - b.start)
      .forEach((record) => {
        let session = sessions.at(-1);
        if (!session || record.start - session.end > 3 * 60 * 60 * 1000) {
          session = {
            start: record.start,
            end: record.end,
            intervals: [],
            deep: [],
            rem: [],
          };
          sessions.push(session);
        }
        session.end = Math.max(session.end, record.end);
        const interval = [record.start, record.end];
        session.intervals.push(interval);
        if (/Deep/i.test(record.value)) session.deep.push(interval);
        if (/REM/i.test(record.value)) session.rem.push(interval);
      });
    sessions.forEach((session) => {
      const durationMinutes = mergedIntervalMinutes(session.intervals);
      if (durationMinutes < 60) return;
      const sleepDate = dateInTimeZone(
        new Date(session.end),
        "America/Los_Angeles",
      );
      const key = `${source}:${sleepDate}`;
      if ((byWakeDate.get(key)?.durationMinutes || 0) >= durationMinutes)
        return;
      byWakeDate.set(
        key,
        cleanNight({
          sleepDate,
          source,
          score: durationScore(durationMinutes),
          scoreKind: "derived",
          durationMinutes,
          deepMinutes: session.deep.length
            ? mergedIntervalMinutes(session.deep)
            : undefined,
          remMinutes: session.rem.length
            ? mergedIntervalMinutes(session.rem)
            : undefined,
          asleepAt: new Date(session.start).toISOString(),
          wokeAt: new Date(session.end).toISOString(),
        }),
      );
    });
  });
  return [...byWakeDate.values()];
}

function cleanNight(night) {
  const cleaned = {
    sleepDate: night.sleepDate,
    source: SOURCE_LABELS[night.source] ? night.source : "manual",
    score: clamp(Math.round(Number(night.score) * 10) / 10, 0, 100),
    scoreKind: night.scoreKind === "derived" ? "derived" : "native",
  };
  [
    "durationMinutes",
    "efficiency",
    "hrv",
    "restingHeartRate",
    "deepMinutes",
    "remMinutes",
  ].forEach((key) => {
    if (Number.isFinite(night[key]))
      cleaned[key] = Math.round(Number(night[key]) * 10) / 10;
  });
  if (night.asleepAt) cleaned.asleepAt = night.asleepAt;
  if (night.wokeAt) cleaned.wokeAt = night.wokeAt;
  return cleaned;
}

function dedupeNights(nights) {
  const map = new Map();
  nights
    .filter(Boolean)
    .forEach((night) => map.set(`${night.source}:${night.sleepDate}`, night));
  return [...map.values()].sort((a, b) =>
    a.sleepDate.localeCompare(b.sleepDate),
  );
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (character === "," && !quoted) {
      row.push(cell.trim());
      cell = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += character;
    }
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

function normalizeHeader(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/%/g, " percentage ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function firstValue(object, keys) {
  for (const key of keys) {
    if (object[key] !== undefined && object[key] !== null && object[key] !== "")
      return object[key];
  }
  return undefined;
}

function inferSource(value) {
  const text = String(value || "").toLowerCase();
  if (text.includes("whoop")) return "whoop";
  if (text.includes("eight") || text.includes("8sleep")) return "eightsleep";
  if (text.includes("apple") || text.includes("health")) return "apple_health";
  return "manual";
}

function parseMetric(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(String(value).replace(/[%,$]/g, "").trim());
  return Number.isFinite(number) ? number : undefined;
}

function parseDurationMinutes(value, row = {}) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(text)) {
    const parts = text.split(":").map(Number);
    return parts.length === 3
      ? parts[0] * 60 + parts[1] + parts[2] / 60
      : parts[0] * 60 + parts[1];
  }
  const number = parseMetric(text);
  if (!Number.isFinite(number)) return undefined;
  const headerText = Object.entries(row)
    .filter(([, candidate]) => candidate === value)
    .map(([key]) => key)
    .join(" ");
  if (number > 100000 || /milli/.test(headerText)) return number / 60000;
  if (number <= 24 && /hour/.test(headerText)) return number * 60;
  if (number > 1440 && number < 100000) return number / 60;
  return number;
}

function normalizeDate(value) {
  if (!value) return null;
  const text = String(value).trim();
  const isoMatch = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const date = new Date(text);
  return Number.isNaN(date.getTime())
    ? null
    : dateInTimeZone(date, "America/Los_Angeles");
}

function normalizeTimestamp(value) {
  if (!value) return undefined;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function parseAppleDate(value) {
  if (!value) return null;
  const normalized = value
    .replace(/ ([+-]\d{2})(\d{2})$/, "$1:$2")
    .replace(" ", "T");
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

function mergedIntervalMinutes(intervals) {
  if (!intervals.length) return 0;
  const sorted = intervals.slice().sort((a, b) => a[0] - b[0]);
  let total = 0;
  let [start, end] = sorted[0];
  sorted.slice(1).forEach(([nextStart, nextEnd]) => {
    if (nextStart <= end) end = Math.max(end, nextEnd);
    else {
      total += end - start;
      start = nextStart;
      end = nextEnd;
    }
  });
  total += end - start;
  return Math.round(total / 6000) / 10;
}

function durationScore(minutes) {
  if (!Number.isFinite(minutes)) return 0;
  if (minutes <= 480) return clamp((minutes / 480) * 100, 0, 100);
  return clamp(100 - ((minutes - 480) / 240) * 15, 70, 100);
}

function groupNightsByDate(rows) {
  const grouped = new Map();
  rows.forEach((record) => {
    if (!grouped.has(record.sleepDate))
      grouped.set(record.sleepDate, { records: [], aggregate: 0 });
    grouped.get(record.sleepDate).records.push(record);
  });
  grouped.forEach((night) => {
    night.aggregate = average(night.records.map((record) => record.score));
  });
  return grouped;
}

function linearRegression(points) {
  const xMean = average(points.map((point) => point.x));
  const yMean = average(points.map((point) => point.y));
  const numerator = points.reduce(
    (sum, point) => sum + (point.x - xMean) * (point.y - yMean),
    0,
  );
  const denominator = points.reduce(
    (sum, point) => sum + (point.x - xMean) ** 2,
    0,
  );
  const slope = denominator ? numerator / denominator : 0;
  return { slope, intercept: yMean - slope * xMean };
}

function pearson(xs, ys) {
  const xMean = average(xs);
  const yMean = average(ys);
  const numerator = xs.reduce(
    (sum, xValue, index) => sum + (xValue - xMean) * (ys[index] - yMean),
    0,
  );
  const xSpread = Math.sqrt(
    xs.reduce((sum, value) => sum + (value - xMean) ** 2, 0),
  );
  const ySpread = Math.sqrt(
    ys.reduce((sum, value) => sum + (value - yMean) ** 2, 0),
  );
  return xSpread && ySpread ? numerator / (xSpread * ySpread) : 0;
}

function prepareCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const ctx = canvas.getContext("2d");
  ctx.scale(ratio, ratio);
  return { ctx, width: rect.width, height: rect.height };
}

function downloadNoonReminder() {
  const date = todayPacific().replaceAll("-", "");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sleepington Sleep Lab//Noon Alertness//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:daylight-noon-${date}@johnta.com`,
    `DTSTART;TZID=America/Los_Angeles:${date}T120000`,
    "DURATION:PT5M",
    "RRULE:FREQ=DAILY",
    "SUMMARY:Rate noon alertness in Sleepington",
    "DESCRIPTION:Log a 1–10 alertness rating in your personal sleep dashboard.",
    "BEGIN:VALARM",
    "TRIGGER:PT0M",
    "ACTION:DISPLAY",
    "DESCRIPTION:How alert do you feel right now?",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "sleepington-noon-alertness.ics";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function convexQuery(path, args) {
  return convexCall("query", path, args);
}
async function convexMutation(path, args) {
  return convexCall("mutation", path, args);
}
async function convexAction(path, args) {
  return convexCall("action", path, args);
}

async function convexCall(kind, path, args) {
  if (isDemo) {
    if (kind === "query" && path === "sleep:dashboard") return demoData;
    if (kind === "mutation" && path === "sleep:saveAlertness") {
      demoData.alertness = demoData.alertness.filter(
        (row) => row.ratingDate !== args.ratingDate,
      );
      demoData.alertness.push({ ...args, updatedAt: Date.now() });
      return;
    }
    throw new Error("Sample workspace: sign in to connect or save data.");
  }
  const token = await getConvexToken();
  if (!token) throw new Error("Not authenticated with Clerk.");
  const response = await fetch(`${CONVEX_URL}/api/${kind}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ path, args }),
  });
  const result = await response.json();
  if (!response.ok || result.status !== "success") {
    const detail = path === "garmin:syncPersonal" && typeof result.errorData === "string"
      ? result.errorData : result.errorMessage || result.message || result.code;
    throw new Error(detail || `Data ${kind} failed.`);
  }
  return result.value;
}

// Concurrent requests share one in-flight token lookup. Clerk remains the only
// token cache and a different session never reuses the previous lookup.
async function getConvexToken() {
  const session = window.Clerk?.session;
  if (!session) return null;
  if (tokenRequest?.session === session) return tokenRequest.promise;
  const promise = readSessionToken(session).finally(() => {
    if (tokenRequest?.promise === promise) tokenRequest = undefined;
  });
  tokenRequest = { session, promise };
  return promise;
}

async function readSessionToken(session) {

  const sessionToken = await session.getToken();
  const audience = readJwtPayload(sessionToken)?.aud;
  if (
    audience === "convex" ||
    (Array.isArray(audience) && audience.includes("convex"))
  ) {
    return sessionToken;
  }

  try {
    return await session.getToken({ template: "convex" });
  } catch {
    return sessionToken;
  }
}

function readJwtPayload(token) {
  if (!token) return null;
  try {
    const encoded = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(decodeURIComponent(escape(atob(encoded))));
  } catch {
    return null;
  }
}

function todayPacific() {
  return dateInTimeZone(new Date(), "America/Los_Angeles");
}

function dateInTimeZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

function currentPacificHour() {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );
}

function addDays(isoDate, amount) {
  const date = new Date(`${isoDate}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function formatLongDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatShortDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatTinyDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatTableDate(value) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    ...(selectedRange === "all" ? {year: "numeric"} : {}),
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T12:00:00Z`));
}

function formatTime(date) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Los_Angeles",
  }).format(date);
}

function formatDuration(minutes) {
  return Daylight.duration(minutes);
}

function average(values) {
  return values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;
}
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = String(value);
  return span.innerHTML.replaceAll('"','&quot;').replaceAll("'","&#39;");
}

function drawGroupChart() {
  $("#friendSample").hidden = !isDemo && !liveGroup;
  if (!isDemo && !liveGroup) {syncGroupTabs();renderGroupScorecard(null);return;}
  if (!groupSample && isDemo) groupSample = Daylight.sampleGroup(todayPacific());
  if(activeView!=="friends" || !groupSample)return;
  const tab = syncGroupTabs();
  if(tab==="scorecard")return renderGroupScorecard(groupSample,todayPacific());
  if(tab==="members")return;
  if(tab==="standings"){renderStandings();return;}
  updateSelectedDays();
  const route=new URLSearchParams(location.search);
  const omitted=new Set((route.get("lines")||"").split(","));
  visibleGroupMembers.clear();
  for(const m of groupSample)if(!omitted.has(m.id))visibleGroupMembers.add(m.id);
  for(const button of $("#groupMembers").querySelectorAll("[data-member]"))
    button.setAttribute("aria-pressed",String(visibleGroupMembers.has(button.dataset.member)));
  const metric = $("#groupMetric").value;
  const metricName = $("#groupMetric").selectedOptions[0].textContent;
  groupHistory = Daylight.groupHistory(groupSample.filter(member => visibleGroupMembers.has(member.id)), metric, selectedDays, todayPacific(), groupChartMode);
  $("#groupPeriod").textContent = `${selectedRange === "all" ? "All shared · " : ""}${formatRangeDate(groupHistory.dates[0])} – ${formatRangeDate(groupHistory.dates.at(-1))} · ${[...new Set(groupSample.map(providerName))].join(" + ")}`;
  $("#groupMetricHeading").textContent = metricName;
  $("#groupConsistencyMetric").textContent = metric === "score" ? `${metricName} · out of 100` : metricName;
  $('.group-chart-note').textContent = metric === 'score' ? 'WHOOP sleep performance and Garmin sleep score are compared together out of 100. Each provider calculates its score differently.' : ['hrv','restingHeartRate'].includes(metric) ? 'Provider measurements can differ. Compare each person’s trend in context; missing days stay gaps.' : 'Each person’s selected provider · Missing days appear as gaps. Select a person to hide or show their line.';
  $("#groupBaselineNote").textContent = selectedRange === "all" ? "All available shared history. Each person’s sharing window still applies; coverage may differ. There is no previous period for All." : `Compared with each person’s previous ${selectedDays} days. Only tracked days count. HRV and resting heart rate are personal measures.`;
  if (!$("#groupMembers").children.length) {
    $("#groupMembers").innerHTML = groupSample.map(member => `<button type="button" data-member="${member.id}" aria-pressed="${visibleGroupMembers.has(member.id)}" style="--member-color:${member.color}"><span class="group-member-name"><svg width="22" height="12" aria-hidden="true"><line x1="0" x2="22" y1="6" y2="6" stroke="currentColor" stroke-width="3" stroke-dasharray="${member.dash}"/></svg>${escapeHtml(member.name.replace(' (sample)', ''))}${providerBadge(member)}</span><strong class="group-member-value"></strong><small class="group-member-change"></small></button>`).join("");
    $("#groupMembers").querySelectorAll("button").forEach(button => button.addEventListener("click", () => {
      const id = button.dataset.member;
      if (visibleGroupMembers.has(id)) visibleGroupMembers.delete(id); else visibleGroupMembers.add(id);
      setGroupRoute({lines:groupSample.filter(m=>!visibleGroupMembers.has(m.id)).map(m=>m.id).join(",")||null});
      drawGroupChart();
    }));
  }
  renderGroupVariability(metric);
  const difference = groupChartMode !== "values";
  $("#groupModeNote").textContent = groupChartMode === "changes" ? "Today minus yesterday. Above zero = an increase; below zero = a decrease. Gaps stay gaps."
    : groupChartMode === "whiplash" ? "Change in the daily change: today − 2 × yesterday + the day before. Needs three consecutive days; sharp reversals stand out."
    : "Actual daily readings. Hover, tap, or use the arrow keys to inspect values and changes.";
  const unit = Daylight.metrics[metric].unit;
  const percent = unit === "%";
  const w = Math.max(240, $("#groupPlot").clientWidth || 900);
  const h = w < 500 ? 185 : 225, left = w < 500 ? 54 : 70, right = 16, top = 20, bottom = 34;
  const values = groupHistory.members.flatMap(member => member.points.map(point => point.value)).filter(Number.isFinite);
  const maximum = Math.max(...values, percent ? 100 : metric === "strain" ? 21 : 1);
  const span = maximum - Math.min(...values, 0);
  const rawStep = span / 5;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep || 1));
  let step = percent ? 25 : metric === "strain" ? 7 : unit === "min" ? (rawStep <= 30 ? 30 : rawStep <= 60 ? 60 : Math.ceil(rawStep / 60) * 60) : Math.max(metric === "workoutCount" ? 1 : .1, [1,2,5,10].find(n => n * magnitude >= rawStep) * magnitude);
  let lower = 0;
  let upper = percent ? Math.max(100, Math.ceil(maximum / step) * step) : Math.ceil(maximum / step) * step;
  if (difference) {
    const extent = Math.max(1, ...values.map(Math.abs));
    const raw = extent / 3, power = 10 ** Math.floor(Math.log10(raw));
    step = [1, 2, 5, 10].find(n => n * power >= raw) * power;
    upper = Math.ceil(extent / step) * step;
    lower = -upper;
  }
  const x = index => left + index / Math.max(1, selectedDays - 1) * (w - left - right);
  const y = value => top + (1 - (value - lower) / (upper - lower)) * (h - top - bottom);
  groupGeometry = { w, h, x, y, left, right };
  const ticks = Array.from({length: Math.round((upper - lower) / step) + 1}, (_, i) => lower + i * step);
  const grid = ticks.map(value => `<line x1="${left}" x2="${w - right}" y1="${y(value)}" y2="${y(value)}" stroke="${difference && value === 0 ? "#a5afbf" : "#d6dce6"}" stroke-dasharray="${difference && value === 0 ? "none" : "3 5"}"/><text x="0" y="${y(value) + 4}" fill="#575f6c" font-size="12">${percent ? `${value}${difference ? "pt" : metric === "score" ? "" : "%"}` : unit === "min" ? Daylight.durationTick(value) : Number(value.toFixed(1))}</text>`).join("");
  const labelCount = Math.min(selectedDays, selectedDays === 7 && w > 500 ? 7 : w < 400 ? 3 : 5);
  const labels = Array.from({length: labelCount}, (_, i) => Math.round(i * (selectedDays - 1) / Math.max(1, labelCount - 1))).map(i => `<text x="${x(i)}" y="${h - 5}" text-anchor="${i === 0 ? "start" : i === selectedDays - 1 ? "end" : "middle"}" fill="#575f6c" font-size="12">${formatShortDate(groupHistory.dates[i])}</text>`).join("");
  const series = groupHistory.members.map(member => member.segments.map(segment => `<path d="${segment.map((point, i) => `${i ? "L" : "M"}${x(point.index)},${y(point.value)}`).join(" ")}" fill="none" stroke="${member.color}" stroke-width="2.5" stroke-dasharray="${member.dash}" stroke-linecap="round" stroke-linejoin="round"/>${segment.map(point => `<circle cx="${x(point.index)}" cy="${y(point.value)}" r="${selectedDays > 28 ? 1.8 : 3.5}" fill="${member.color}"/>`).join("")}`).join("")).join("");
  $("#groupPlot").innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${grid}${labels}${series}<line id="groupCursor" y1="${top}" y2="${h - bottom}" stroke="#a5afbf" stroke-dasharray="3 3"/><g id="groupActivePoints"></g></svg>`;
  const plot = $("#groupPlot");
  const explore = event => {
    if (!groupHistory.members.length) return;
    const rect = plot.getBoundingClientRect();
    const px = (event.clientX - rect.left) * w / rect.width;
    showGroupDay(Math.round((px - left) / (w - left - right) * (selectedDays - 1)), true);
  };
  plot.onpointermove = event => { if (!window.matchMedia("(max-width:700px)").matches && event.pointerType !== "touch") explore(event); };
  plot.onclick = event => {explore(event);setGroupRoute({focusDay:groupSelectedDate});};
  plot.onpointerleave = event => { if (!$("#groupTooltip").contains(event.relatedTarget)) $("#groupTooltip").hidden = true; };
  $("#groupTooltip").onpointerleave = event => { if (!plot.contains(event.relatedTarget)) $("#groupTooltip").hidden = true; };
  plot.onblur = () => { $("#groupTooltip").hidden = true; };
  plot.onkeydown = event => {
    const current = groupHistory.dates.indexOf(groupSelectedDate);
    const moves = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: selectedDays - 1 };
    if (event.key in moves) { event.preventDefault(); showGroupDay(moves[event.key], true);setGroupRoute({focusDay:groupSelectedDate},true); }
    if (event.key === "Escape") $("#groupTooltip").hidden = true;
  };
  $("#groupEmpty").hidden = values.length > 0;
  $("#groupEmpty").textContent = !groupHistory.members.length
    ? "Select a person to show their history."
    : !isDemo && !liveGroup.members.some(member => member.metrics.includes(metric))
      ? "This metric isn’t shared yet. Use Edit sharing in Members below to choose what to share."
      : difference ? `No ${groupChartMode === "whiplash" ? "three-day runs" : "consecutive-day pairs"} in this period. Try Values or a longer period.`
      : "No shared data in this period. Check your selected provider in Connections and your sharing choices in Members.";
  $("#groupSummaryRows").innerHTML = groupHistory.members.map(member => {
    const delta = selectedRange === "all" ? "—" : member.delta === null ? "Not enough history" : formatGroupDifference(member.delta);
    return `<tr><th scope="row"><span class="group-person-marker" style="background:${member.color}"></span>${escapeHtml(member.name.replace(' (sample)', ''))}${providerBadge(member)}</th><td>${formatMemberValue(member, member.average)}</td><td>${delta}<small class="group-coverage">${selectedRange === "all" ? "No previous period" : `${member.previousCount} / ${selectedDays} previous days`}</small></td><td>${member.count} / ${selectedDays}</td></tr>`;
  }).join("") || '<tr><td colspan="4">Select a person above to compare.</td></tr>';
  const selected = groupHistory.dates.indexOf(route.get("focusDay"));
  showGroupDay(selected >= 0 ? selected : selectedDays - 1);
  renderStandings();
}

function formatGroupValue(value) {
  if (!Number.isFinite(value)) return "No data";
  return $("#groupMetric").value === "score" ? `${Number(value.toFixed(1))} / 100` : formatMetricValue(value, $("#groupMetric").value);
}

function showGroupDay(index, tooltip = false) {
  if (!groupHistory || !groupGeometry) return;
  index = clamp(index, 0, groupHistory.dates.length - 1);
  groupSelectedDate = groupHistory.dates[index];
  const {x, y, w} = groupGeometry;
  $("#groupSelectedDate").textContent = formatTableDate(groupSelectedDate);
  $("#groupPreviousDay").disabled = index === 0;
  $("#groupNextDay").disabled = index === groupHistory.dates.length - 1;
  $("#groupCursor").setAttribute("x1", x(index));
  $("#groupCursor").setAttribute("x2", x(index));
  $("#groupCursor").setAttribute("visibility", groupHistory.members.length ? "visible" : "hidden");
  $("#groupActivePoints").innerHTML = groupHistory.members.filter(member => Number.isFinite(member.points[index].value)).map(member => `<circle cx="${x(index)}" cy="${y(member.points[index].value)}" r="6" fill="${member.color}" stroke="white" stroke-width="2.5"/>`).join("");
  $("#groupMembers").querySelectorAll("button").forEach(button => {
    const member = groupHistory.members.find(member => member.id === button.dataset.member);
    button.querySelector(".group-member-value").textContent = member ? formatGroupPoint(member, member.points[index]) : "Hidden";
    const point = member?.points[index];
    const detail = !member ? "Tap to show" : groupChartMode === "values"
      ? Number.isFinite(point.change) ? `${formatGroupDifference(point.change)} vs. yesterday` : ""
      : Number.isFinite(point.rawValue) ? `Daily value: ${formatGroupValue(point.rawValue)}` : "";
    button.querySelector(".group-member-change").textContent = detail;
  });
  const rows = groupHistory.members.map(member => {
    const p = member.points[index];
    let detail = Number.isFinite(p.change) ? `${formatGroupValue(p.previous)} → ${formatGroupValue(p.rawValue)} · ${formatGroupDifference(p.change)} vs. yesterday` : "No consecutive-day comparison";
    if (groupChartMode === "whiplash" && Number.isFinite(p.acceleration)) detail += `<br>Daily change: ${formatGroupDifference(p.change - p.acceleration)} → ${formatGroupDifference(p.change)}`;
    return `<div><span><i class="group-person-marker" style="background:${member.color}"></i>${escapeHtml(member.name.replace(' (sample)', ''))}${providerBadge(member)}</span><strong>${formatGroupPoint(member, p)}</strong></div><small>${detail}</small>`;
  }).join("");
  const tip = $("#groupTooltip");
  tip.innerHTML = `<p>${formatTableDate(groupSelectedDate)}</p>${rows}`;
  tip.hidden = window.matchMedia("(max-width:700px)").matches || !tooltip || !groupHistory.members.length;
  const tipWidth = Math.min(310, w - 16);
  tip.style.width = `${tipWidth}px`;
  tip.style.left = `${clamp(x(index) + (x(index) < w / 2 ? 18 : -tipWidth - 18), 8, w - tipWidth - 8)}px`;
  $("#groupChartStatus").textContent = `${formatTableDate(groupSelectedDate)}. ${groupHistory.members.map(member => `${member.name}: ${formatGroupPoint(member, member.points[index])}`).join('. ')}`;
}

function formatMemberValue(member, value) {
  const sharing = !isDemo && liveGroup?.members.find(item => item.id === member.id);
  if (sharing && !sharing.metrics.includes($("#groupMetric").value)) return "Not shared";
  return formatGroupValue(value);
}

function formatGroupDifference(value, signed = true) {
  if (!Number.isFinite(value)) return "—";
  const unit = Daylight.metrics[$("#groupMetric").value].unit;
  if (unit === "min") return Daylight.duration(signed ? value : Math.abs(value), signed);
  const magnitude = Math.round(Math.abs(value) * 10) / 10;
  const label = `${Number(magnitude.toFixed(1))} ${unit === "%" ? "pts" : unit === "/21" ? "strain" : unit}`;
  return `${signed && magnitude !== 0 ? (value > 0 ? "+" : "−") : ""}${label}`;
}
function formatGroupPoint(member, point) {
  if (!isDemo && !liveGroup?.members.find(m => m.id === member.id)?.metrics.includes($("#groupMetric").value)) return "Not shared";
  return groupChartMode === "values" ? formatGroupValue(point.value) : Number.isFinite(point.value) ? formatGroupDifference(point.value) : "No comparison";
}
function renderGroupVariability(metric) {
  const members = groupHistory.members;
  // Compare playful distinctions only where every shown person has substantial coverage.
  const sameScoreScale = !["hrv","restingHeartRate"].includes(metric) || new Set(members.map(providerName)).size <= 1;
  const comparable = sameScoreScale && members.length > 1 && members.every(m => m.count >= Math.ceil(selectedDays * .8) && m.variability.pairCount >= Math.max(4, Math.ceil((selectedDays - 1) * .8)));
  const displayed = value => Daylight.metrics[metric].unit === "min" ? Math.round(value) : Math.round(value * 10) / 10;
  const swings = members.map(m => displayed(m.variability.typicalSwing));
  const minSwing = Math.min(...swings), maxSwing = Math.max(...swings);
  const comeback = Math.max(0, ...members.map(m => displayed(m.variability.biggestJump?.value || 0)));
  const container = $("#groupVariability");
  const expanded = new URLSearchParams(location.search).get("memberStats");
  const scale = Math.max(0, ...members.map(member => member.variability.typicalSwing ?? 0)) || 1;
  const badgesFor = member => {
    const v = member.variability;
    return comparable ? [maxSwing > minSwing && displayed(v.typicalSwing) === minSwing ? "Most consistent" : "", maxSwing > minSwing && displayed(v.typicalSwing) === maxSwing ? "Biggest roller coaster" : "", comeback > 0 && displayed(v.biggestJump?.value || 0) === comeback ? "Biggest jump" : ""].filter(Boolean) : [];
  };
  const nameOf = member => escapeHtml(member.name.replace(' (sample)', ''));
  const number = text => `<span class="stat-number">${text}</span>`;
  const highlights = ["Most consistent", "Biggest roller coaster", "Biggest jump"].map(label => {
    const winners = members.filter(m => badgesFor(m).includes(label));
    return winners.length ? `<div><dt>${label}</dt><dd>${winners.map(nameOf).join(", ")}</dd></div>` : "";
  }).join("");
  const rows = members.map((member, index) => {
    const v = member.variability, name = nameOf(member);
    const shared = isDemo || liveGroup?.members.find(m => m.id === member.id)?.metrics.includes(metric);
    const hasData = shared && member.count > 0;
    const open = hasData && expanded === member.id;
    const detailId = `variability-detail-${index}`;
    const nameId = `variability-name-${index}`;
    const range = v.min !== null ? `${number(formatGroupValue(v.min))} <span class="stat-range-arrow">→</span> ${number(formatGroupValue(v.max))}` : "—";
    const event = item => item ? `<strong>${formatGroupDifference(item.value)}</strong><small>${formatTableDate(item.date)}<br>${number(formatGroupValue(item.previous))} → ${number(formatGroupValue(item.current))}</small>` : v.pairCount ? "None" : "—";
    const swing = hasData && Number.isFinite(v.typicalSwing)
      ? `<div class="stat-swing">${number(formatGroupDifference(v.typicalSwing, false))}<span class="stat-swing-track" aria-hidden="true"><i style="width:${100 * v.typicalSwing / scale}%;background:${member.color}"></i></span></div>`
      : "—";
    const action = hasData ? `<button type="button" data-stat-details="${escapeHtml(member.id)}" aria-expanded="${open}" aria-controls="${detailId}" aria-labelledby="variabilityDetailsLabel ${nameId}"><span class="stat-chevron" aria-hidden="true"></span></button>` : "";
    const average = metric === "score" && hasData ? String(Number(member.average.toFixed(1))) : formatGroupValue(member.average);
    const row = `<tr class="variability-person${hasData ? "" : " stat-unavailable"}">
      <th scope="row"><span class="stat-person"><i class="group-person-marker" style="background:${member.color}"></i><span id="${nameId}">${name}</span></span>${hasData ? "" : `<small>${shared ? "No readings" : "Not shared"}</small>`}</th>
      <td>${hasData ? number(average) : "—"}</td><td>${swing}</td><td class="stat-action">${action}</td></tr>`;
    if (!hasData) return row;
    return `${row}<tr class="variability-detail-row" id="${detailId}"${open ? "" : " hidden"}><td colspan="4"><div class="variability-detail-body">
      <p>${providerName(member)} · ${member.count} of ${selectedDays} days tracked · ${v.pairCount} consecutive-day ${v.pairCount === 1 ? "pair" : "pairs"}</p><dl>
      <div><dt>Low → high</dt><dd>${range}</dd></div><div><dt>Range width</dt><dd>${v.min !== null ? formatGroupDifference(v.max - v.min, false) : "—"}</dd></div><div><dt>Volatility (SD)</dt><dd>${formatGroupDifference(v.volatility, false)}</dd></div><div><dt>Trend per day</dt><dd>${formatGroupDifference(v.trend)}</dd></div>
      <div class="stat-event"><dt>Biggest drop</dt><dd>${event(v.biggestDrop)}</dd></div><div class="stat-event"><dt>Biggest jump</dt><dd>${event(v.biggestJump)}</dd></div></dl></div></td></tr>`;
  }).join("");
  container.innerHTML = members.length ? `<table class="variability-table">
    <caption class="sr-only">${escapeHtml(Daylight.metrics[metric].label)} comparison for selected members</caption>
    <colgroup><col class="stat-person-col"><col><col><col class="stat-action-col"></colgroup>
    <thead><tr><th scope="col">Person</th><th scope="col">Average</th><th scope="col">Typical swing</th><th scope="col"><span id="variabilityDetailsLabel" class="sr-only">Details for</span></th></tr></thead>
    <tbody>${rows}</tbody></table>${highlights ? `<dl class="variability-highlights" aria-label="Highlights">${highlights}</dl>` : ""}`
    : '<p class="small-note">Select a person above to explore their stats.</p>';
  const buttons = Array.from(container.querySelectorAll("[data-stat-details]"));
  buttons.forEach(button => button.addEventListener("click", () => {
    const selected = button.getAttribute("aria-expanded") === "true" ? null : button.dataset.statDetails;
    setGroupRoute({memberStats: selected});
    buttons.forEach(toggle => {
      const open = toggle.dataset.statDetails === selected;
      toggle.setAttribute("aria-expanded", String(open));
      document.getElementById(toggle.getAttribute("aria-controls")).hidden = !open;
    });
  }));
}
