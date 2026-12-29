const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const { openStandups, assertNoOverflow } = require('./fixtures.cjs');

const browserType = process.env.STANDUPS_BROWSER === 'webkit' ? webkit : chromium;

async function loadPriorPlan(page, today) {
  await page.evaluate(html => {
    activePrevious = { ...activePrevious, today: html };
    renderPrevious(activePrevious, activeEntryContext.personName);
  }, today);
  if (!await page.locator('#daybookTasks').isVisible()) await page.locator('#previousToggle').click();
}

test('reviewing a plan appends rich tasks to the selected update and preserves prior records', async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [390, 1440]) {
      const { page, errors, mutations } = await openStandups(browser, width);
      const source = '<ul class="check-list"><li data-checked="true"><b>Inspect</b> <a href="https://example.com">the feed</a>' +
        '<ul class="check-list"><li data-checked="true">Check IDs</li><li>Check categories</li></ul></li></ul>' +
        '<div>Publish notes<br>Review campaign strategy</div>';
      await loadPriorPlan(page, source);
      const plan = page.locator('#daybookTasks');
      assert.equal(await plan.locator('.plan-carry').count(), 2, 'an exact match in Today needs no second copy');
      assert.equal(await plan.locator('.plan-checked').count(), 1, 'a previous check is not a new completion');
      assert.equal(mutations.length, 0);
      await plan.locator('.plan-carry').first().click();
      await plan.locator('.plan-done').click();
      await page.evaluate(() => flushAutosave());
      const record = mutations.filter(m => m.endpoint === 'standups:save').at(-1).args;
      assert.equal(record.personName, 'Jenny');
      assert.equal(record.standupDate, await page.locator('#standupDate').inputValue());
      assert.match(record.today, /Schedule posts for the week/);
      assert.match(record.today, /data-checked="false"><b>Inspect<\/b> <a href="https:\/\/example.com"/);
      assert.match(record.today, /data-checked="true">Check IDs<\/li><li data-checked="false">Check categories/);
      assert.match(record.yesterday, /Reviewed launch plans/);
      assert.match(record.yesterday, /<li>Publish notes<\/li>/);
      assert.equal(await page.evaluate(() => activePrevious.today), source);
      assert.equal(await plan.locator('.plan-undo').count(), 2);
      await plan.locator('.plan-undo').last().click();
      assert.doesNotMatch(await page.locator('#yesterday').innerText(), /Publish notes/);
      await page.evaluate(() => flushAutosave());
      await assertNoOverflow(page);
      await page.reload();
      await page.waitForFunction(() => navigationReady);
      await page.locator('#today li > ul.check-list').waitFor();
      assert.match(await page.locator('#today').innerText(), /Check categories/);
      await loadPriorPlan(page, source);
      assert.equal(await plan.locator('.plan-carry').count(), 1, 'already carried rich tasks stay matched after reload');
      assert.equal(await plan.locator('.plan-undo').count(), 0, 'reloading cannot grant Undo on pre-existing work');
      await page.evaluate(() => selectMeetingPerson('John'));
      assert.doesNotMatch(await page.locator('#today').innerText(), /Check categories/);
      assert.equal(mutations.filter(m => m.endpoint === 'standups:save').every(m => m.args.personName === 'Jenny'), true);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('bulk carry handles repeated rows, safe undo, failed saves and view-only mode', async () => {
  const browser = await browserType.launch();
  try {
    const { page, errors, controls, mutations } = await openStandups(browser, 1440);
    const plan = page.locator('#daybookTasks');
    await loadPriorPlan(page, 'Things to do:\n• First task\n• First task\n- Another task');
    assert.equal(await plan.locator('.plan-row').count(), 3);
    await plan.locator('.plan-select').click();
    await plan.locator('.plan-pick').nth(1).check();
    await plan.locator('.plan-pick').last().check();
    controls.failSave = true;
    await plan.locator('.plan-carry').click();
    assert.equal(await page.evaluate(() => flushAutosave()), false);
    assert.equal(await page.locator('#today li').last().textContent(), 'Another task');
    assert.equal(await page.locator('#saveRetry').isVisible(), true);
    assert.equal(await plan.locator('.plan-undo').count(), 2);
    assert.equal(await plan.locator('.plan-carry').count(), 1);
    controls.failSave = false;
    await page.locator('#saveRetry').click();
    await page.waitForFunction(() => !standupDirty);
    await plan.locator('.plan-undo').first().click();
    assert.doesNotMatch(await page.locator('#today').innerText(), /First task/);
    await page.locator('#today li').last().evaluate(item => {
      item.textContent += ' with changes';
      item.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await plan.locator('.plan-undo').count(), 0);
    await page.evaluate(() => flushAutosave());
    const record = mutations.filter(m => m.endpoint === 'standups:save').at(-1).args;
    assert.match(record.today, /Another task with changes/);
    await page.evaluate(() => toggleSpotlight());
    assert.equal(await plan.locator('[data-plan-action]').count(), 0);
    await page.evaluate(() => toggleSpotlight());
    assert.equal(await plan.locator('.plan-carry').count(), 3);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
