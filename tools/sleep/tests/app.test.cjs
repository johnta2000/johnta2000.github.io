const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const Daylight = require("../model.js");
function load() {
  const elements = new Map();
  const element = () => ({
    value: "",
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    dataset: {},
    children: [],
    style: { setProperty() {} },
    classList: { add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    removeAttribute() {},
    addEventListener() {},
    prepend() {},
    closest() {return this;},
    querySelector() {return element();},
    querySelectorAll() {
      return [];
    },
    replaceChildren() {},
    append() {},
    getBoundingClientRect() {
      return { width: 0, height: 0 };
    },
  });
  const context = vm.createContext({
    Daylight,
    URLSearchParams,
    ResizeObserver: class { observe() {} },
    location: { search: "" },
    setTimeout,
    clearTimeout,
    document: {
      getElementById(id) { return this.querySelector("#" + id); },
      querySelector(selector) {
        if (!elements.has(selector)) elements.set(selector, element());
        return elements.get(selector);
      },
      querySelectorAll() {
        return [];
      },
      createElement: element,
    },
    window: {},
    console: { error() {} },
    fetch: async () => {
      throw new Error("Network access is forbidden in this test");
    },
  });
  vm.runInContext(
    fs
      .readFileSync(require.resolve("../app.js"), "utf8")
      .replace("init().catch((error) => showAuthError(error));", ""),
    context,
  );
  vm.runInContext(fs.readFileSync(require.resolve("../journal.js"), "utf8"), context);
  return { run: (code) => vm.runInContext(code, context), elements, context };
}
test("CSV duration is not divided by milliseconds just because an HRV field exists", () => {
  const app = load();
  const rows = app.run(
    `parseSleepExport('date,sleep_performance_percentage,duration_minutes,hrv_rmssd_milli\\n2026-10-03,89,462,65','whoop.csv')`,
  );
  assert.equal(rows[0].durationMinutes, 462);
  assert.equal(rows[0].hrv, 65);
});
test("an empty manual score is rejected instead of being imported as zero", () => {
  const app = load();
  app.elements.get("#manualDate").value = "2026-10-03";
  app.run("stageManualNight()");
  assert.match(app.elements.get("#importMessage").textContent, /score between/);
  assert.equal(app.run("stagedNights.length"), 0);
});
test("sample check-ins are ephemeral and external API actions are rejected", async () => {
  const app = load();
  app.run("isDemo=true; demoData={nights:[],alertness:[]}");
  await app.run(
    `convexCall('mutation','sleep:saveAlertness',{ratingDate:'2026-10-03',score:7})`,
  );
  assert.equal(app.run("demoData.alertness[0].score"), 7);
  await assert.rejects(
    app.run(`convexCall('action','whoop:beginConnect',{})`),
    /Sample workspace/,
  );
  await assert.rejects(
    app.run(`convexCall('mutation','sleep:importNights',{nights:[]})`),
    /Sample workspace/,
  );
});
test("ordinary API reads require an authenticated session", async () => {
  const app = load();
  await assert.rejects(
    app.run(`convexCall('query','sleep:dashboard',{})`),
    /Not authenticated/,
  );
});
test("load errors reveal a retry state and preserve current data", async () => {
  const app = load();
  app.run(
    `convexQuery=async()=>{throw new Error('Service unavailable')}; sleepNights=[{sleepDate:'2026-10-03',source:'whoop',score:89}]`,
  );
  await app.run("loadDashboard()");
  assert.equal(app.elements.get("#loadError").hidden, false);
  assert.equal(
    app.elements.get("#lastUpdated").textContent,
    "Could not refresh",
  );
  assert.equal(app.run("sleepNights.length"), 1);
});
test("empty dashboard renders missing values and source-aware empty states", () => {
  const app = load();
  app.elements.get("#app").hidden = false;
  app.run("setDashboard({}); activeView='connections'; renderDashboard()");
  assert.equal(app.elements.get("#whoopScore").textContent, "—");
  app.run("activeView='trends'; renderDashboard()");
  assert.equal(app.elements.get("#historyEmpty").hidden, false);
  assert.match(
    app.elements.get("#deviceComparison").innerHTML,
    /No overlapping nights/,
  );
  assert.doesNotMatch(
    app.elements.get("#metricCards").innerHTML,
    /NaN|undefined/,
  );
});
test("Health import keeps midnight stages together, deduplicates overlap, skips WHOOP, and keeps main sleep over naps", () => {
  const app = load();
  const record = (startDate, endDate, value, sourceName = "Apple Watch") => ({
    getAttribute: (key) => ({ startDate, endDate, value, sourceName })[key],
  });
  const records = [
    record(
      "2026-10-02 23:00:00 -0700",
      "2026-10-02 23:40:00 -0700",
      "AsleepCore",
    ),
    record(
      "2026-10-02 23:40:00 -0700",
      "2026-10-03 01:00:00 -0700",
      "AsleepDeep",
    ),
    record(
      "2026-10-03 01:00:00 -0700",
      "2026-10-03 07:00:00 -0700",
      "AsleepREM",
    ),
    record("2026-10-02 23:00:00 -0700", "2026-10-03 07:00:00 -0700", "Asleep"),
    record("2026-10-03 13:00:00 -0700", "2026-10-03 14:00:00 -0700", "Asleep"),
    record(
      "2026-10-03 14:00:00 -0700",
      "2026-10-03 19:00:00 -0700",
      "Asleep",
      "WHOOP",
    ),
  ];
  app.context.DOMParser = class {
    parseFromString() {
      return {
        querySelector() {
          return null;
        },
        querySelectorAll() {
          return records;
        },
      };
    }
  };
  const nights = app.run(`parseAppleHealthXml('<HealthData/>')`);
  assert.equal(nights.length, 1);
  assert.equal(nights[0].sleepDate, "2026-10-03");
  assert.equal(nights[0].durationMinutes, 480);
  assert.equal(nights[0].deepMinutes, 80);
  assert.equal(nights[0].source, "apple_health");
  assert.equal(nights[0].scoreKind, "derived");
});

test("All uses personal records or already-shared group records, and fixed ranges still work", () => {
  const app=load();
  app.run(`todayPacific=()=>"2026-10-25"; selectedRange="all"; activeView="overview";
    sleepNights=[{sleepDate:"2024-10-25"}]; whoopDays=[]; alertnessRatings=[]; updateSelectedDays()`);
  assert.equal(app.run("selectedDays"),731);
  app.run(`activeView="friends"; groupSample=[{nights:[{sleepDate:"2026-10-01"}]},{nights:[{sleepDate:"2026-10-20"}]}]; updateSelectedDays()`);
  assert.equal(app.run("selectedDays"),25);
  app.run(`selectedRange="28";updateSelectedDays()`);assert.equal(app.run("selectedDays"),28);
  app.run(`selectedRange="all";activeView="overview";updateSelectedDays()`);assert.equal(app.run("selectedDays"),731);
  app.run(`sleepNights=[];updateSelectedDays()`);assert.equal(app.run("selectedDays"),1);
});
test("dashboard requests complete owned history rather than truncating imports to one year", async () => {
  const app=load();
  app.run(`renderDashboard=()=>{}; convexQuery=async(path,args)=>{window.requestedRange=args; return {nights:[],whoopDays:[],alertness:[]}}`);
  await app.run("loadDashboard()");
  assert.equal(app.run("window.requestedRange.startDate"),"0001-01-01");
});

function signedEntry(view = "overview") {
  const app = load();
  app.elements.get("#app").hidden = true;
  app.context.calls = [];
  app.context.window.Clerk = {session: {id: "current"}, isSignedIn: true};
  app.run(`
    activeView = "${view}";
    var pendingSleepInvite = null;
    var reviewSleepInvite = async () => calls.push("review");
    var requestGroupIndex = () => ({list: convexQuery("sleepGroups:list", {})});
    var initializeGroups = async list => calls.push("groups " + list.length);
    var initializeGarmin = async () => calls.push("garmin");
    initializeWhoop = async () => calls.push("whoop");
    renderDashboard = () => calls.push("render " + activeView);
    convexQuery = async path => {
      calls.push(path);
      return path === "sleepGroups:list" ? [] : {nights: [{sleepDate: "2026-12-01"}]};
    };
  `);
  return app;
}
test("Home opens with its authorized data in one query and defers providers until Connections", async () => {
  const app = signedEntry();
  await app.run("unlockDashboard()");
  assert.deepEqual(app.context.calls, ["sleep:dashboard", "render overview"]);
  assert.equal(app.elements.get("#app").hidden, false);
  assert.equal(app.run("sleepNights.length"), 1);
  app.run("activeView='connections'; openCurrentView(); openCurrentView()");
  assert.equal(app.context.calls.filter(x => x === "whoop").length, 1);
  assert.equal(app.context.calls.filter(x => x === "garmin").length, 1);
});
test("Groups reuses its authorized list and does not wait for personal history", async () => {
  const app = signedEntry("friends");
  await app.run("unlockDashboard()");
  assert.deepEqual(app.context.calls, ["sleepGroups:list", "groups 0", "render friends"]);
  assert.equal(app.run("dashboardReady"), false);
  assert.equal(app.elements.get("#app").hidden, false);
});
test("invites take priority, denied accounts and transient failures stay gated", async () => {
  const invite = signedEntry("friends");
  await invite.run("pendingSleepInvite='pending'; unlockDashboard()");
  assert.deepEqual(invite.context.calls, ["review"]);
  assert.equal(invite.elements.get("#app").hidden, true);
  for (const view of ["overview", "friends"]) {
    for (const message of ["An invitation is required", "Service unavailable"]) {
      const app = signedEntry(view);
      app.context.failure = new Error(message);
      await app.run("convexQuery=async()=>{throw failure}; unlockDashboard()");
      assert.equal(app.elements.get("#app").hidden, true);
      assert.equal(app.elements.get("#accessGate").hidden, false);
      assert.equal(app.elements.get("#loadError").hidden, message !== "Service unavailable");
      assert.deepEqual(app.context.calls, []);
    }
  }
});
test("late results cannot populate a preview, a signed-out page or another session", async () => {
  for (const change of ["isDemo=true", "signingOut=true", "window.Clerk.session={id:'next'}"]) {
    const app = signedEntry();
    await app.run(`
      convexQuery=async()=>{ ${change}; return {nights:[{}]}; };
      unlockDashboard()
    `);
    assert.equal(app.run("sleepNights.length"), 0);
    assert.equal(app.elements.get("#app").hidden, true);
  }
});
test("only simultaneous requests from one session share a token lookup", async () => {
  const app = signedEntry();
  let count = 0;
  const getToken = async () => {count++;return "header.eyJhdWQiOiJjb252ZXgifQ.signature"};
  app.context.atob = atob;
  app.context.window.Clerk.session.getToken = getToken;
  await app.run("Promise.all([getConvexToken(),getConvexToken()])");
  assert.equal(count,1);
  await app.run("getConvexToken()");
  assert.equal(count,2);
});
