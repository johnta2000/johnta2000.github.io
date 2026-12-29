const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { openStandups, assertNoOverflow } = require("./fixtures.cjs");
const browserType = process.env.STANDUPS_BROWSER === "webkit" ? webkit : chromium;
const date = "2026-12-11";
const url = view => "http://localhost/?date=" + date + "&view=" + view;

async function reload(page) {
  await page.reload();
  await page.waitForFunction(() => navigationReady);
}

for (const width of [1440, 390]) {
  test("previous plan picker returns to the same update at " + width, async () => {
    const browser = await browserType.launch();
    try {
      const { page, mutations, errors } = await openStandups(browser, width, 900, { url: url("Jenny") });
      if (width < 760) await page.locator("#previousToggle").click();
      const trigger = page.locator("#chooseComparison");
      await trigger.click();
      const dialog = page.locator("#comparisonDialog");
      const title = page.locator("#comparisonTitle");
      await title.click();
      const box = await title.boundingBox();
      await page.mouse.move(box.x + 4, box.y + 4);
      await page.mouse.down();
      await page.mouse.move(3, 3);
      await page.mouse.up();
      assert.ok(await dialog.isVisible());
      if (width < 760) await page.touchscreen.tap(3, 3);
      else await page.mouse.click(3, 3);
      await dialog.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement.id === "chooseComparison");
      await trigger.click();
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(await page.locator("#standupDate").inputValue(), date);
      assert.deepEqual(mutations, []);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test("old discussion links, saved replies and private drafts survive navigation at " + width, async () => {
    const browser = await browserType.launch();
    try {
      const commentsStore = ["Jenny", "Jenny", "John"].map((personName, i) => ({
        _id: "legacy-" + i, personName, personKey: personName.toLowerCase(), standupDate: date,
        fieldName: "today", itemKey: "old-key", itemText: "An item edited since then",
        comment: "Original message " + i, createdAt: i + 1,
      }));
      const { page, mutations, errors } = await openStandups(browser, width, 900, {
        url: url("Jenny") + "&tab=comments&comment=legacy-0", commentsStore
      });
      const panel = page.locator(".comment-thread-panel:visible");
      assert.equal(await panel.locator(".comment-message").count(), 2);
      assert.equal(await page.locator("#commentsCount").textContent(), "1");
      await panel.locator("textarea").fill("Unsent reply");
      assert.doesNotMatch(page.url(), /Unsent|edited/);
      await reload(page);
      assert.equal(await panel.locator("textarea").inputValue(), "Unsent reply");
      await page.keyboard.press("Escape");
      await page.goBack();
      await panel.waitFor();
      assert.equal(await panel.locator("textarea").inputValue(), "Unsent reply");
      await page.goForward();
      await panel.waitFor({ state: "hidden" });
      await page.locator("#commentsOverview button").first().click();
      const copy = await openStandups(browser, width, 900, { url: page.url(), commentsStore });
      assert.equal(await copy.page.locator(".comment-thread-panel:visible textarea").inputValue(), "");
      assert.deepEqual(copy.mutations, []);
      await copy.page.close();
      assert.deepEqual(mutations, []);
      await panel.getByRole("button", { name: "Reply", exact: true }).click();
      await panel.getByText("Comment added", { exact: true }).waitFor();
      await reload(page);
      assert.equal(await panel.locator("textarea").inputValue(), "");
      assert.equal(await panel.locator(".comment-message").count(), 3);
      assert.deepEqual(mutations.map(m => m.endpoint), ["standups:saveItemComment"]);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });

  test("an interrupted team note stays separate from imported meeting notes at " + width, async () => {
    const browser = await browserType.launch();
    try {
      const dayNotesStore = new Map([[date, { notes: "Saved team note", updatedAt: Date.now() }]]);
      const fathomNotes = [{ title: "Standup recap", html: "<p>Meeting summary</p>" }];
      const { page, controls, errors } = await openStandups(browser, width, 900, {
        url: url("general") + "&dialog=meeting-notes", dayNotesStore, fathomNotes
      });
      await page.locator("#notetakerModalContent h3").filter({ hasText: "Standup recap" }).waitFor();
      await page.locator("#notetakerModalTitle").click();
      assert.ok(await page.locator("#notetakerModal").isVisible());
      await page.keyboard.press("Escape");
      controls.failNotes = true;
      await page.locator("#dailyNotes").fill("Recover this note");
      assert.equal(await page.evaluate(() => flushDailyNotesAutosave()), false);
      controls.failNotes = false;
      await reload(page);
      const restore = page.locator("#teamNotesRecovery");
      await restore.waitFor();
      assert.equal(await page.locator("#dailyNotes").innerText(), "Saved team note");
      await restore.getByText("Restore draft").click();
      assert.equal(await page.evaluate(() => flushDailyNotesAutosave()), true);
      assert.match(dayNotesStore.get(date).notes, /Recover this note/);
      await reload(page);
      assert.ok(await restore.isHidden());
      const copy = await openStandups(browser, width, 900, { url: page.url(), dayNotesStore, fathomNotes });
      assert.match(await copy.page.locator("#dailyNotes").innerText(), /Recover this note/);
      await assertNoOverflow(copy.page);
      assert.deepEqual(copy.mutations, []);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  });
}
