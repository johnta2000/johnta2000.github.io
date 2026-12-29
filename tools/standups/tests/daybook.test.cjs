const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { openStandups, assertNoOverflow } = require("./fixtures.cjs");
const browserType = process.env.STANDUPS_BROWSER === "webkit" ? webkit : chromium;
const date = "2026-12-11";
const route = view => "http://localhost/?view=" + view + "&date=" + date;

test("General starts one presentation, Back returns directly to General and a shared presentation is read only", async () => {
  const browser = await browserType.launch();
  try {
    const { page, errors, mutations } = await openStandups(browser, 1440, 900, {url: route("general")});
    await page.locator("#startStandup").click();
    await page.waitForURL(/spotlight=1/);
    assert.equal(new URL(page.url()).searchParams.get("view"), "John");
    await page.locator("#spotlightCommentsToggle").click();
    await page.waitForURL(/comments=show/);
    const shared = page.url();
    for (const width of [390, 1280]) {
      const copy = await openStandups(browser, width, 850, {url: shared});
      assert.ok(await copy.page.locator(".comments-card").isVisible());
      assert.equal(await copy.page.locator("#today").getAttribute("contenteditable"), "false");
      await assertNoOverflow(copy.page);
      assert.deepEqual(copy.mutations, []);
      await copy.page.close();
    }
    await page.goBack();
    await page.waitForFunction(() => !restoringNavigation && spotlightMode && !spotlightCommentsVisible);
    await page.goBack();
    await page.waitForFunction(() => !restoringNavigation && isGeneralView() && !spotlightMode);
    await page.goForward();
    await page.waitForFunction(() => !restoringNavigation && spotlightMode && els.personName.value === "John");
    await page.reload();
    await page.waitForFunction(() => navigationReady && spotlightMode);
    assert.equal(await page.locator("#today").getAttribute("aria-readonly"), "true");
    assert.deepEqual(mutations, []);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("the phone plan disclosure survives refresh and one Back after switching people", async () => {
  const browser = await browserType.launch();
  try {
    const { page, errors, mutations } = await openStandups(browser, 390, 840, {url: route("Jenny")});
    await page.locator("#previousToggle").click();
    await page.waitForURL(/plan=open/);
    await page.reload();
    await page.locator("#daybookTasks").waitFor();
    const shared = await openStandups(browser, 320, 740, {url: page.url()});
    assert.ok(await shared.page.locator("#daybookTasks").isVisible());
    await shared.page.close();
    await page.evaluate(() => selectMeetingPerson("John"));
    assert.equal(new URL(page.url()).searchParams.has("plan"), false);
    await page.goBack();
    await page.waitForFunction(() => !restoringNavigation && els.personName.value === "Jenny");
    assert.ok(await page.locator("#daybookTasks").isVisible());
    await page.goForward();
    await page.waitForFunction(() => !restoringNavigation && els.personName.value === "John");
    assert.ok(await page.locator("#daybookTasks").isHidden());
    assert.deepEqual(errors, []);
    assert.deepEqual(mutations, []);
  } finally { await browser.close(); }
});

test("copying a prior plan leaves the active editor, date, and source untouched across zoom widths", async () => {
  const browser = await browserType.launch();
  try {
    const { page, errors, mutations } = await openStandups(browser, 1366, 900, {url: route("Jenny")});
    await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
      configurable: true, value: {write: async items => { window.copiedPlan = await (await items[0].getType("text/plain")).text(); }}
    }));
    await page.locator("#copyPlan").click();
    await page.waitForFunction(() => window.copiedPlan?.includes("Follow up on the previous plan"));
    for (const width of [1920, 1280, 1161, 1160, 971, 970, 820, 761, 760, 320, 1366]) {
      await page.setViewportSize({width, height: 800});
      await page.waitForFunction(() => document.querySelector(".topbar").parentNode.id ===
        (innerWidth <= 1160 && innerWidth > 760 ? "meetingControls" : "standupsApp"));
      await assertNoOverflow(page);
      assert.equal(await page.locator("#standupDate").inputValue(), date);
      assert.equal(await page.locator("#today").innerText().then(t => t.includes("Schedule posts")), true);
      assert.equal(await page.locator("#today").isVisible(), true);
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(mutations, []);
  } finally { await browser.close(); }
});

function comparisonEntries() {
  const entries = new Map();
  for (const [personName, standupDate, task] of [
    ["Jenny", date, "Publish the guide"],
    ["Jenny", "2026-12-10", "Finalize the newsletter"],
    ["John", "2026-12-09", "Review the budget"],
    ["Jenny", "2026-12-07", "Outline the guide"],
    ["John", "2026-12-07", "Confirm payouts"],
  ]) {
    entries.set(personName + ":" + standupDate, {
      personName, standupDate, updatedAt: Date.now(),
      today: "<ul><li>" + task + "</li></ul>", yesterday: "", notes: "", blockers: "",
    });
  }
  return entries;
}

test("comparing another date keeps edits on the current day and works on shared phone links", async () => {
  const browser = await browserType.launch();
  try {
    const entriesStore = comparisonEntries();
    const { page, mutations, errors } = await openStandups(browser, 1366, 900, { url: route("Jenny"), entriesStore });
    assert.match(await page.locator("#previousContent").innerText(), /Finalize the newsletter/);
    await page.locator("#chooseComparison").click();
    await page.locator("#recentPlans button").nth(1).click();
    await page.waitForFunction(() => activePrevious?.standupDate === "2026-12-07");
    assert.match(page.url(), /compare=2026-12-07/);
    assert.equal(await page.locator("#standupDate").inputValue(), date);
    assert.deepEqual(mutations, []);
    await page.locator(".plan-carry").first().click();
    await page.evaluate(() => flushAutosave());
    assert.deepEqual(mutations.map(m => [m.endpoint, m.args.personName, m.args.standupDate]), [["standups:save", "Jenny", date]]);
    const shared = await openStandups(browser, 320, 760, { url: page.url(), entriesStore });
    const phone = shared.page;
    await phone.locator("#previousToggle").click();
    assert.match(await phone.locator("#previousContent").innerText(), /Outline the guide/);
    await phone.locator("#chooseComparison").click();
    const field = phone.locator("#comparisonDate");
    assert.equal(await field.getAttribute("max"), "2026-12-10");
    await field.fill("2026-12-09");
    await phone.locator("#comparisonForm button[type=submit]").click();
    await phone.getByText(/No standup for Jenny/).waitFor();
    await phone.reload();
    await phone.getByText(/No standup for Jenny/).waitFor();
    await phone.goBack();
    await phone.waitForFunction(() => !restoringNavigation && activePrevious?.standupDate === "2026-12-07");
    await phone.goForward();
    await phone.getByText(/No standup for Jenny/).waitFor();
    await phone.locator("#resetComparison").click();
    await phone.waitForFunction(() => activePrevious?.standupDate === "2026-12-10");
    assert.ok(!new URL(phone.url()).searchParams.has("compare"));
    assert.match(await phone.locator("#today").innerText(), /Publish the guide[\s\S]*Outline the guide/);
    await assertNoOverflow(phone);
    assert.deepEqual([...shared.mutations, ...errors, ...shared.errors], []);
  } finally { await browser.close(); }
});

test("collapsing the plan expands the editor and keeps the date, selection and discussions accessible", async () => {
  const browser = await browserType.launch();
  try {
    const entriesStore = comparisonEntries();
    const { page, mutations, errors } = await openStandups(browser, 1440, 900, { url: route("Jenny") + "&compare=2026-12-07", entriesStore });
    const toggle = page.locator("#previousToggle");
    const comments = page.locator(".comments-card");
    const current = page.locator(".today-panel");
    const before = await current.boundingBox();
    await page.locator("#daybookTasks .plan-select").click();
    await page.locator(".plan-pick").first().check();
    const teamToggle = page.locator("#teamSidebar #teamToggle");
    assert.ok(await teamToggle.isVisible());
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(await page.locator("#previousDate").innerText(), "Dec 7");
    const expanded = await current.boundingBox();
    const rail = await toggle.boundingBox();
    assert.ok(expanded.width > before.width + 200);
    assert.ok(rail.width <= 60 && rail.x + rail.width <= expanded.x + 1);
    assert.ok((await comments.boundingBox()).y >= expanded.y + expanded.height - 1);
    await toggle.press("Enter");
    assert.equal(await toggle.getAttribute("aria-expanded"), "true");
    assert.ok(await page.locator(".plan-pick").first().isChecked());
    await toggle.press("Space");
    await page.locator("#teamToggle").click();
    assert.match(page.url(), /plan=closed/);
    assert.match(page.url(), /sidebar=closed/);
    await page.reload();
    await page.waitForFunction(() => navigationReady);
    for (const w of [1440, 1161, 1160, 970, 761]) {
      await page.setViewportSize({width: w, height: 840});
      assert.ok(await page.locator("#previousPanel").isHidden());
      assert.ok(await toggle.isVisible());
      assert.equal(await toggle.getAttribute("aria-expanded"), "false");
      assert.equal(await teamToggle.getAttribute("aria-expanded"), "false");
      assert.ok(await teamToggle.isVisible());
      if (w > 1160) {
        assert.ok((await page.locator("#teamSidebar").boundingBox()).width <= 64);
        assert.ok(await page.locator('[data-person-jump="John"]').isVisible());
      }
      assert.ok(await page.locator(".name-field .search-select-trigger").isVisible());
      assert.ok(await page.locator(".comments-card").isVisible());
      assert.ok(await page.locator(".daily-notes-card").isVisible());
      await assertNoOverflow(page);
    }
    await page.goBack();
    await page.locator('#teamToggle[aria-expanded=true]').waitFor();
    assert.ok(await page.locator("#previousPanel").isHidden());
    await page.goBack();
    await page.locator("#previousPanel").waitFor();
    await page.goForward();
    await page.locator("#previousPanel").waitFor({ state: "hidden" });
    await toggle.click();
    assert.match(await page.locator("#previousContent").innerText(), /Outline the guide/);
    await page.evaluate(() => selectMeetingPerson("John"));
    assert.match(await page.locator("#previousContent").innerText(), /Confirm payouts/);
    await page.locator("#spotlightToggle").click();
    await page.locator("#chooseComparison").click();
    await page.locator("#recentPlans button").first().click();
    await page.waitForFunction(() => activePrevious?.standupDate === "2026-12-09");
    assert.equal(await page.locator("#today").getAttribute("contenteditable"), "false");
    assert.deepEqual([...mutations, ...errors], []);
  } finally { await browser.close(); }
});

test("General can hide both sidebars and open discussions again directly", async () => {
  const browser = await browserType.launch();
  try {
    const { page, mutations, errors } = await openStandups(browser, 1280, 900, { url: route("general") });
    await page.locator("#teamToggle").click();
    await page.locator("#detailsToggle").click();
    const copy = await openStandups(browser, 1120, 850, { url: page.url() });
    assert.ok(await copy.page.locator("#dayDetails").isHidden());
    assert.equal(await copy.page.locator("#teamToggle").getAttribute("aria-expanded"), "false");
    await copy.page.locator("#spotlightCommentsToggle").click();
    assert.ok(await copy.page.locator(".comments-card").isVisible());
    assert.equal(await copy.page.locator("#teamToggle").getAttribute("aria-expanded"), "false");
    await assertNoOverflow(copy.page);
    assert.deepEqual([...mutations, ...copy.mutations, ...errors, ...copy.errors], []);
  } finally { await browser.close(); }
});
