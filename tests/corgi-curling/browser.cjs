// Serve the website, then run this file with the repository's Playwright dependency.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const BASE = process.env.CORGI_CURLING_URL || 'http://127.0.0.1:8797/games/corgi-curling/';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'corgi-curling-qa-'));
const state = page => page.evaluate(() => JSON.parse(localStorage.getItem('corgi-curling-v1:match:' + new URLSearchParams(location.search).get('match'))));
const visit = (page, id) => page.locator('#' + id).waitFor({ state: 'visible' });

async function layout(page, play = false) {
  const sizes = await page.evaluate(() => {
    const board = document.querySelector('#rink').getBoundingClientRect();
    const controls = document.querySelector('#shot-action').getBoundingClientRect();
    return { scroll: document.documentElement.scrollWidth, width: innerWidth, height: innerHeight,
      board: board.toJSON(), controls: controls.toJSON() };
  });
  assert.ok(sizes.scroll <= sizes.width + 1, 'no horizontal overflow');
  if (play) {
    assert.ok(sizes.board.width > 130 && sizes.board.height > 130, 'usable kitchen rink');
    assert.ok(sizes.board.top >= 0 && sizes.controls.bottom <= sizes.height + 1, JSON.stringify(sizes));
  }
}
async function copied(context, source, id) {
  const link = source.url(), page = await context.newPage();
  await page.goto(link); await visit(page, id);
  await page.reload(); await visit(page, id);
  assert.equal(page.url(), link); await page.close();
  await source.bringToFront();
}
async function swipe(page, mobile) {
  const r = await page.locator('#rink').boundingBox();
  const vertical = r.height > r.width;
  const start = { x: r.x + r.width * (vertical ? .50 : .10), y: r.y + r.height * (vertical ? .89 : .50) };
  const end = { x: start.x + r.width * (vertical ? .06 : .18), y: start.y + r.height * (vertical ? -.18 : .06) };
  if (mobile) {
    const c = await page.context().newCDPSession(page);
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [end] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await c.detach();
  } else {
    await page.mouse.move(start.x, start.y); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 5 }); await page.mouse.up();
  }
}
async function settle(page) { await page.clock.runFor(4100); }
async function playTogether(browser, mobile, errors) {
  const device = mobile ? 'phone' : 'desktop';
  const options = mobile ? { ...devices['iPhone 13'], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } };
  const context = await browser.newContext(options);
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.clock.install();
  await page.goto(BASE); await visit(page, 'home'); await layout(page);
  await copied(context, page, 'home'); await page.screenshot({ path: path.join(out, device + '-home.png') });
  await page.locator('#help-link').click(); await visit(page, 'rules'); await copied(context, page, 'rules');
  await page.goBack(); await visit(page, 'home'); await page.goForward(); await visit(page, 'rules');
  await page.locator('#rules-return').click(); await page.locator('#start-duo').click(); await visit(page, 'play');
  const id = (await state(page)).id;
  await layout(page, true); await copied(context, page, 'play');
  await page.screenshot({ path: path.join(out, device + '-rink.png') });
  await page.locator('#sound').click(); assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'true');
  await page.locator('#rink').focus(); await page.keyboard.press('ArrowUp');
  const power = (await state(page)).aim.power;
  await page.reload(); assert.equal((await state(page)).aim.power, power);
  await page.locator('#help-link').click(); await page.goBack(); await visit(page, 'play');
  await swipe(page, mobile);
  let saved = await state(page);
  assert.equal(saved.phase, 'sliding'); assert.equal(saved.dogs[0].team, 0);
  await page.clock.runFor(180);
  await page.locator('#shot-action').click(); saved = await state(page);
  assert.equal(saved.toots[0], false); assert.equal(saved.toots[1], true);
  await page.locator('#help-link').click(); const checkpoint = await state(page);
  await page.clock.runFor(500); assert.deepEqual((await state(page)).dogs, checkpoint.dogs);
  await page.reload(); await visit(page, 'rules');
  await page.locator('#rules-return').click(); await visit(page, 'play');
  await page.reload(); await settle(page);
  assert.equal((await state(page)).phase, 'aim');
  for (let round = 1; round <= 3; round++) {
    const start = round === 1 ? 1 : 0;
    for (let n = start; n < 4; n++) {
      await page.locator('#shot-action').click(); await settle(page);
    }
    await visit(page, 'recap'); assert.equal((await state(page)).ends.length, round);
    assert.equal(new URL(page.url()).searchParams.get('round'), String(round));
    await copied(context, page, 'recap');
    await page.goBack(); await visit(page, 'play'); await page.goForward(); await visit(page, 'recap');
    if (round < 3) await page.getByRole('button', { name: 'Play round ' + (round + 1) }).click();
  }
  await page.getByRole('link', { name: 'Final score', exact: true }).click(); await copied(context, page, 'recap');
  assert.equal(new URL(page.url()).searchParams.get('view'), 'result');
  await page.getByRole('link', { name: 'Round 1', exact: true }).click(); await visit(page, 'recap');
  await page.goBack(); assert.match(page.url(), /view=result/);
  await page.screenshot({ path: path.join(out, device + '-final.png') });
  await page.getByRole('button', { name: 'Play a rematch' }).click();
  assert.notEqual((await state(page)).id, id); assert.deepEqual((await state(page)).toots, [true, true]);
  await page.goBack(); await visit(page, 'recap'); assert.equal((await state(page)).id, id);
  await context.close();
}
async function solo(browser, errors) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.clock.install(); await page.goto(BASE); await page.locator('#start-solo').click();
  for (const [width, height] of [[320,568],[375,667],[390,844],[568,320],[667,375],[844,390],[768,1024],[1024,768]]) {
    await page.setViewportSize({ width, height }); await layout(page, true);
  }
  for (let round = 1; round <= 3; round++) {
    for (let n = 0; n < 4; n++) {
      const before = await state(page);
      if ((before.round + n) % 2 === 0) {
        await page.locator('#rink').focus(); await page.keyboard.press('Space');
      } else assert.ok(await page.locator('#shot-action').isDisabled());
      // Advance to the exact turn change so the computer cannot start a second throw during this assertion.
      for (let steps = 0; steps < 58; steps++) {
        await page.clock.runFor(100);
        const g = await state(page);
        if (g.dogs.length === n + 1 && g.phase !== 'sliding') break;
      }
      const after = await state(page); assert.equal(after.dogs.length, n + 1); assert.notEqual(after.phase, 'sliding');
    }
    await visit(page, 'recap');
    if (round < 3) await page.getByRole('button', { name: 'Play round ' + (round + 1) }).click();
  }
  await page.getByRole('link', { name: 'Final score', exact: true }).click(); await visit(page, 'recap');
  const link = page.url();
  const fresh = await browser.newContext(); const other = await fresh.newPage(); await other.goto(link);
  await visit(other, 'missing');
  await fresh.close(); await context.close();
}
async function recovery(browser) {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const real = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key.startsWith('corgi-curling-v1:match:') && !window.allowSave) throw new DOMException('Full', 'QuotaExceededError');
      return real.call(this, key, value);
    };
  });
  const page = await context.newPage(); await page.goto(BASE); await page.locator('#start-duo').click();
  await visit(page, 'save-warning'); await page.locator('#shot-action').click();
  const filePromise = page.waitForEvent('download'); await page.locator('#export-save').click(); const file = await filePromise;
  const backup = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  assert.ok(backup.dogs.length > 0);
  await page.evaluate(() => { window.allowSave = true; }); await page.locator('#retry-save').click();
  assert.ok(await page.locator('#save-warning').isHidden()); await page.locator('#help-link').click();
  await page.locator('#import-save').setInputFiles({ name: 'match.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await visit(page, 'play'); assert.notEqual((await state(page)).id, backup.id);
  await context.close();
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    await playTogether(browser, false, errors); console.log('Desktop match, scorecards and navigation passed.');
    await playTogether(browser, true, errors); console.log('Phone touch match, scorecards and navigation passed.');
    await solo(browser, errors); await recovery(browser); assert.deepEqual(errors, []);
    console.log('Solo opponent, small screens and save recovery passed. Screenshots: ' + out);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
