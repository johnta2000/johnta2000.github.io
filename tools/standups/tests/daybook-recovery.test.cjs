const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium, webkit } = require('playwright');
const { openStandups, assertNoOverflow } = require('./fixtures.cjs');
const browserType = process.env.STANDUPS_BROWSER === 'webkit' ? webkit : chromium;
const url = 'http://localhost/?view=Jenny&date=2026-12-11';

async function reload(page) {
  await page.reload();
  await page.waitForFunction(() => navigationReady);
}

test('a failed carry survives reload and restores only after user confirmation', async () => {
  const browser = await browserType.launch();
  try {
    for (const width of [320, 1440]) {
      const { page, mutations, entries, controls, errors } = await openStandups(browser, width, 844, { url });
      if (width < 760) await page.locator('#previousToggle').click();
      controls.failSave = true;
      await page.locator('#daybookTasks .plan-carry').click();
      assert.equal(await page.evaluate(() => flushAutosave()), false);
      const failed = mutations.at(-1).args;
      assert.match(failed.today, /Follow up on the previous plan/);
      entries.set('Jenny:2026-12-11', {
        ...failed, today: '<ul><li>Schedule posts for the week</li><li>Review campaign strategy</li></ul>',
        notes: '<div>Added elsewhere after the failure</div>', updatedAt: Date.now(),
      });
      controls.failSave = false;
      const before = mutations.length;
      await reload(page);
      const panel = page.locator('#daybookRecovery');
      assert.equal(await panel.isVisible(), true);
      await panel.locator('summary').click();
      assert.match(await panel.innerText(), /Follow up on the previous plan/);
      assert.doesNotMatch(await page.locator('#today').innerText(), /Follow up on the previous plan/);
      assert.equal(mutations.length, before, 'reloading is read only');
      await assertNoOverflow(page);
      await panel.getByRole('button', { name: 'Restore draft' }).click();
      assert.equal(await page.evaluate(() => flushAutosave()), true);
      assert.equal(entries.get('Jenny:2026-12-11').today, failed.today);
      assert.match(entries.get('Jenny:2026-12-11').notes, /Added elsewhere/);
      assert.equal(await panel.isVisible(), false);
      await reload(page);
      assert.equal(await panel.isVisible(), false);
      assert.equal(await page.locator('#today li[data-checked=false]').count(), 1);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally { await browser.close(); }
});

test('conflicts retain both versions and stay isolated by person, date, team and verified viewer', async () => {
  const browser = await browserType.launch();
  try {
    const { page, mutations, entries, controls, errors } = await openStandups(browser, 1280, 844, { url });
    controls.failSave = true;
    await page.locator('#notes').fill('Private draft');
    assert.equal(await page.evaluate(() => flushAutosave()), false);
    entries.set('Jenny:2026-12-11', { ...mutations.at(-1).args, notes: '<div>Team edit</div>', updatedAt: Date.now() });
    controls.failSave = false;
    await reload(page);
    const panel = page.locator('#daybookRecovery');
    assert.match(await panel.innerText(), /Private draft/);
    assert.equal(await panel.getByRole('button', { name: 'Restore draft' }).count(), 0);
    assert.equal(await page.locator('#notes').innerText(), 'Team edit');
    await page.evaluate(() => selectMeetingPerson('John'));
    assert.equal(await panel.textContent(), '');
    await page.evaluate(() => selectMeetingPerson('General'));
    assert.equal(await panel.textContent(), '');
    await page.goto(url.replace('12-11', '12-10'));
    await page.waitForFunction(() => navigationReady);
    assert.equal(await panel.textContent(), '');
    await page.goto(url);
    await page.waitForFunction(() => navigationReady);
    await page.evaluate(() => {
      DaybookRecovery.start('another@example.com', TEAM_ID);
      DaybookRecovery.load(activeEntryContext);
    });
    assert.equal(await panel.textContent(), '');
    await page.evaluate(() => {
      DaybookRecovery.start('a.long.account.address@example.com', 'another-team');
      DaybookRecovery.load(activeEntryContext);
    });
    assert.equal(await panel.textContent(), '');
    await reload(page);
    assert.match(await panel.innerText(), /Private draft/);
    await page.locator('#blockers').fill('New edit');
    await page.evaluate(() => flushAutosave());
    await reload(page);
    assert.equal(await page.locator('#blockers').innerText(), 'New edit');
    assert.equal(await page.locator('#notes').innerText(), 'Team edit');
    assert.match(await panel.innerText(), /Private draft/);
    assert.equal(mutations.length, 2);
    await panel.getByRole('button', { name: 'Discard draft' }).click();
    await reload(page);
    assert.equal(await panel.isVisible(), false);
    assert.equal(mutations.length, 2);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('a late save cannot remove newer unsaved work and unavailable storage does not block autosave', async () => {
  const browser = await browserType.launch();
  try {
    const { page, entries, errors } = await openStandups(browser, 1440, 844, { url });
    await page.locator('#today').fill('Earlier');
    const saved = await page.evaluate(() => {
      const firstRequest = saveStandup();
      setEditorHtml(els.today, 'Later');
      els.today.dispatchEvent(new Event('input', { bubbles: true }));
      clearTimeout(autosaveTimer);
      return firstRequest;
    });
    assert.equal(saved, true);
    await reload(page);
    assert.equal(await page.locator('#today').innerText(), 'Earlier');
    await page.locator('#daybookRecovery summary').click();
    assert.match(await page.locator('#daybookRecovery').innerText(), /Later/);
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new Error('Storage unavailable'); };
    });
    await page.locator('#daybookRecovery').getByRole('button', { name: 'Restore draft' }).click();
    assert.equal(await page.locator('#daybookRecovery .recovery-warning').isVisible(), true);
    await page.evaluate(() => flushAutosave());
    assert.match(entries.get('Jenny:2026-12-11').today, /Later/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
