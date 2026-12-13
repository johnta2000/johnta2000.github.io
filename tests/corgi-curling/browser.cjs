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
    const controls = document.querySelector('.thumb-actions').getBoundingClientRect();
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
async function settle(page) {
  await page.clock.runFor(4100);
  if ((await state(page)).phase === 'sliding') await page.clock.runFor(3500);
}
async function chooseStages(page, context, lineup, device) {
  await visit(page, 'stages'); await layout(page);
  const theme = { phone: 'b2b', desktop: 'isoxo', solo: 'isoknock' }[device];
  const activeTheme = '[data-theme][aria-current="true"]';
  assert.equal(await page.locator(activeTheme).getAttribute('data-theme'), 'classic');
  await page.locator('[data-theme="' + theme + '"]').click();
  assert.equal(new URL(page.url()).searchParams.get('theme'), theme);
  await page.goBack(); assert.equal(await page.locator(activeTheme).getAttribute('data-theme'), 'classic');
  await page.goForward(); assert.equal(await page.locator(activeTheme).getAttribute('data-theme'), theme);
  const scoring = device === 'desktop' ? 'closest' : 'average';
  const selected = '[data-scoring][aria-current="true"]';
  assert.equal(await page.locator(selected).getAttribute('data-scoring'), 'closest');
  await page.locator('[data-scoring="average"]').click();
  assert.equal(new URL(page.url()).searchParams.get('scoring'), 'average');
  await page.goBack(); assert.equal(await page.locator(selected).getAttribute('data-scoring'), 'closest');
  await page.goForward(); assert.equal(await page.locator(selected).getAttribute('data-scoring'), 'average');
  assert.equal(await page.locator('#stage-cards .stage-card').count(), 9);
  const initial = page.url();
  await page.locator('#shuffle-stages').click();
  const shuffled = new URL(page.url()).searchParams.get('stages').split(',');
  assert.equal(new URL(page.url()).searchParams.get('scoring'), 'average');
  assert.equal(new Set(shuffled).size, 3); assert.notEqual(page.url(), initial);
  await page.goBack(); assert.equal(page.url(), initial);
  await page.locator('[data-stage="breakfast-nook"]').click();
  assert.equal(new URL(page.url()).searchParams.get('stages').split(',')[0], 'breakfast-nook');
  await page.goBack(); assert.equal(page.url(), initial);
  for (const [i, id] of lineup.entries()) {
    await page.locator('#stage-rounds a').nth(i).click();
    await page.locator('[data-stage="' + id + '"]').click();
    assert.equal(await page.locator('[data-stage="' + id + '"]').getAttribute('aria-current'), 'true');
  }
  const link = page.url();
  assert.deepEqual(new URL(link).searchParams.get('stages').split(','), lineup);
  await page.locator('#help-link').click(); await visit(page, 'rules');
  await page.locator('#rules-return').click(); assert.equal(page.url(), link);
  await page.reload(); await copied(context, page, 'stages');
  const fresh = await context.browser().newContext();
  const shared = await fresh.newPage(); await shared.goto(link); await visit(shared, 'stages');
  assert.equal(await shared.locator(activeTheme).getAttribute('data-theme'), theme);
  assert.equal(await shared.locator(selected).getAttribute('data-scoring'), 'average');
  assert.equal(await shared.locator('.stage-card[aria-current="true"]').getAttribute('data-stage'), lineup[2]);
  assert.equal(await shared.locator('#stage-rounds [aria-current="step"] span').innerText(), 'Round 3');
  await fresh.close(); await page.bringToFront();
  const mode = new URL(link).searchParams.get('mode');
  await page.getByRole('link', { name: 'Back to kitchen', exact: true }).click();
  await page.locator('#start-' + mode).click(); await visit(page, 'stages');
  assert.equal(await page.locator(activeTheme).getAttribute('data-theme'), theme);
  assert.deepEqual(new URL(page.url()).searchParams.get('stages').split(','), lineup);
  await page.locator('[data-scoring="' + scoring + '"]').click();
  await page.evaluate(() => scrollTo(0, 0));
  await page.screenshot({ path: path.join(out, device + '-stages.png') });
  await page.locator('#start-match').click(); await visit(page, 'play');
  await page.locator('#skip-practice').click();
  assert.deepEqual((await state(page)).stages, lineup);
  assert.equal((await state(page)).scoring, scoring);
  assert.equal((await state(page)).theme, theme);
}
async function playTogether(browser, mobile, errors) {
  const device = mobile ? 'phone' : 'desktop';
  const options = mobile ? { ...devices['iPhone 13'], deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 800 } };
  const context = await browser.newContext(options);
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.clock.install();
  await page.goto(BASE); await visit(page, 'home'); await layout(page);
  await copied(context, page, 'home'); await page.screenshot({ path: path.join(out, device + '-home.png') });
  await page.locator('#cover-art').screenshot({ path: path.join(out, device + '-plushies.png') });
  await page.locator('#help-link').click(); await visit(page, 'rules'); await copied(context, page, 'rules');
  await page.goBack(); await visit(page, 'home'); await page.goForward(); await visit(page, 'rules');
  await page.locator('#rules-return').click(); await page.locator('#start-duo').click();
  const lineup = mobile ? ['squeaky-gates', 'ice-floes', 'laundry-landing'] : ['ice-floes', 'hall-runner', 'toy-box'];
  const names = mobile ? ['Squeaky Gates', 'Ice Floes', 'Laundry Landing'] : ['Ice Floes', 'Hall Runner', 'Toy Box Pinball'];
  await chooseStages(page, context, lineup, device);
  const id = (await state(page)).id;
  await layout(page, true); await copied(context, page, 'play');
  await page.screenshot({ path: path.join(out, device + '-rink.png') });
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'true');
  await page.locator('#rink').focus(); await page.keyboard.press('ArrowUp');
  const power = (await state(page)).aim.power;
  await page.reload(); assert.equal((await state(page)).aim.power, power);
  await page.locator('#help-link').click(); await page.goBack(); await visit(page, 'play');
  await swipe(page, mobile);
  let saved = await state(page);
  assert.equal(saved.phase, 'sliding'); assert.equal(saved.dogs[0].team, 0);
  await page.clock.runFor(180);
  await page.locator('#toot-action').click(); saved = await state(page);
  assert.equal(saved.toots[0], false); assert.equal(saved.toots[1], true);
  await page.locator('#help-link').click(); const checkpoint = await state(page);
  await page.clock.runFor(500); assert.deepEqual((await state(page)).dogs, checkpoint.dogs);
  await page.reload(); await visit(page, 'rules');
  await page.locator('#rules-return').click(); await visit(page, 'play');
  await page.reload(); await settle(page);
  assert.equal((await state(page)).phase, 'aim');
  for (let round = 1; round <= 3; round++) {
    assert.equal(await page.locator('#stage-label').innerText(), names[round - 1]);
    const start = round === 1 ? 1 : 0;
    for (let n = start; n < 10; n++) {
      assert.equal(await page.locator('#throw-label').innerText(), 'Flick ' + (n + 1) + ' / 10');
      assert.match(await page.locator('#turn-label').innerText(), new RegExp('flick ' + (Math.floor(n / 2) + 1) + ' of 5'));
      if (round === 1 && n === 9) await copied(context, page, 'play');
      await swipe(page, mobile); await settle(page);
    }
    await visit(page, 'recap');
    assert.ok(await page.locator('#soundtrack').evaluate(track => track.paused));
    assert.ok((await page.locator('#result-kicker').textContent()).includes(names[round - 1]));
    const scored = await state(page);
    if (mobile) {
      assert.match(await page.locator('#result-kicker').innerText(), /Best Average/i);
      assert.match(await page.locator('#result-stats').innerText(), /Avg. tiles/i);
    }
    assert.equal(scored.ends.length, round);
    assert.deepEqual([0, 1].map(side => scored.dogs.filter(dog => dog.team === side).length), [5, 5]);
    assert.equal(new URL(page.url()).searchParams.get('round'), String(round));
    await copied(context, page, 'recap');
    await page.goBack(); await visit(page, 'play');
    assert.ok(await page.locator('#soundtrack').evaluate(track => track.paused), 'a scored rink stays quiet');
    if (round === 1) {
      assert.equal(await page.locator('#turn-hint').innerText(), 'All 10 corgis have landed.');
      await page.screenshot({ path: path.join(out, device + '-ten-corgis.png') });
    }
    if (round === 1) await page.getByRole('button', { name: 'Round score' }).click();
    else await page.goForward();
    await visit(page, 'recap');
    if (round < 3) await page.getByRole('button', { name: 'Play round ' + (round + 1) }).click();
  }
  await page.getByRole('link', { name: 'Final score', exact: true }).click(); await copied(context, page, 'recap');
  assert.equal(new URL(page.url()).searchParams.get('view'), 'result');
  await page.getByRole('link', { name: 'Round 1', exact: true }).click(); await visit(page, 'recap');
  await page.goBack(); assert.match(page.url(), /view=result/);
  await page.screenshot({ path: path.join(out, device + '-final.png') });
  assert.deepEqual(await page.locator('#result-stats tbody tr td:nth-child(2)').allTextContents(), [...names, '']);
  await page.getByRole('link', { name: 'Choose new stages' }).click(); await visit(page, 'stages');
  assert.equal(await page.locator('[data-scoring][aria-current="true"]').getAttribute('data-scoring'), mobile ? 'average' : 'closest');
  assert.deepEqual(new URL(page.url()).searchParams.get('stages').split(','), lineup);
  await page.goBack(); await visit(page, 'recap');
  await page.getByRole('button', { name: 'Play a rematch' }).click();
  assert.equal((await state(page)).scoring, mobile ? 'average' : 'closest');
  assert.equal((await state(page)).theme, mobile ? 'b2b' : 'isoxo');
  assert.deepEqual((await state(page)).stages, lineup);
  assert.notEqual((await state(page)).id, id); assert.deepEqual((await state(page)).toots, [true, true]);
  await page.goBack(); await visit(page, 'recap'); assert.equal((await state(page)).id, id);
  await context.close();
}
async function outfitMusic(browser, mobile, errors) {
  const context = await browser.newContext(mobile ? { ...devices['iPhone 13'] } : {});
  try {
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    const track = page.locator('#soundtrack');
    const playing = async file => {
      await page.waitForFunction(file => {
        const song = document.querySelector('#soundtrack');
        return song.currentSrc.endsWith(file) && !song.paused && song.currentTime > .1 && song.readyState >= 2;
      }, file, { timeout: 6000 });
    };
    await page.goto(BASE + '?view=stages&theme=isoknock');
    for (const theme of ['isoknock', 'huss', 'classic', 'isoxo', 'b2b']) {
      await page.locator('[data-theme="' + theme + '"]').click();
      await page.locator('#start-match').click();
      const file = theme === 'classic' ? 'sunbeam-waltz.mp3' : theme === 'huss' ? 'huss-huss-huss.mp3' : 'sunbeam-4evr.mp3';
      await playing(file);
      const time = await track.evaluate(song => song.currentTime);
      await page.locator('#skip-practice').click();
      await playing(file);
      assert.ok(await track.evaluate((song, time) => song.currentTime >= time, time));
      if (theme === 'isoknock' || theme === 'huss') {
        await page.locator('#music').click();
        await page.reload(); await visit(page, 'play');
        assert.ok(await track.evaluate(song => song.paused));
        await page.locator('#music').click(); await playing(file);
        await track.evaluate(song => { song.currentTime = song.duration - .25; });
        await page.waitForFunction(() => {
          const song = document.querySelector('#soundtrack');
          return song.loop && !song.paused && !song.seeking && song.currentTime > .02 && song.currentTime < 1;
        });
      }
      await page.goBack(); await visit(page, 'practice-complete');
      assert.ok(await track.evaluate(song => song.paused));
      await page.goForward(); await visit(page, 'play'); await playing(file);
      await page.goBack(); await page.goBack(); await visit(page, 'stages');
      assert.ok(await track.evaluate(song => song.paused));
    }
  } finally { await context.close(); }
}
async function musicPlayback(browser, errors) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const track = page.locator('#soundtrack');
  const music = page.getByRole('button', { name: 'Background music' });
  const effects = page.getByRole('button', { name: 'Sound effects' });
  const playing = tab => tab.waitForFunction(() => {
    const song = document.querySelector('#soundtrack');
    return !song.paused && song.currentTime > .1 && song.readyState >= 2;
  });
  try {
    await page.goto(BASE); await visit(page, 'home');
    assert.equal(await music.getAttribute('aria-pressed'), 'true');
    assert.ok(await track.evaluate(song => song.paused && song.currentTime === 0));
    await page.locator('#start-solo').tap(); await visit(page, 'stages');
    assert.ok(await track.evaluate(song => song.paused));
    await page.locator('#start-match').tap(); await playing(page);
    assert.equal(await effects.getAttribute('aria-pressed'), 'true');
    await effects.tap(); await music.tap();
    assert.equal(await effects.getAttribute('aria-pressed'), 'false');
    assert.ok(await track.evaluate(song => song.paused));
    await page.reload(); await visit(page, 'play');
    assert.equal(await music.getAttribute('aria-pressed'), 'false');
    assert.ok(await track.evaluate(song => song.paused));
    await music.tap(); await playing(page); await effects.tap(); await effects.tap();
    assert.ok(await track.evaluate(song => !song.paused));
    await page.locator('#help-link').tap(); await visit(page, 'rules');
    const pausedAt = await track.evaluate(song => song.paused && song.currentTime);
    assert.ok(pausedAt > 0);
    await page.goBack(); await visit(page, 'play'); await playing(page);
    assert.ok(await track.evaluate((song, time) => song.currentTime >= time, pausedAt));
    await track.evaluate(song => { song.currentTime = song.duration - .35; });
    await page.waitForFunction(() => {
      const song = document.querySelector('#soundtrack');
      return song.loop && !song.paused && !song.seeking && song.currentTime > .02 && song.currentTime < 1;
    });
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    assert.ok(await track.evaluate(song => song.paused));
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await playing(page);

    // A copied play link can open without the user gesture required by mobile autoplay.
    const other = await context.newPage();
    await other.addInitScript(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        HTMLMediaElement.prototype.play = play;
        return Promise.reject(new DOMException('Tap to play', 'NotAllowedError'));
      };
    });
    await other.goto(page.url()); await visit(other, 'play');
    assert.ok(await other.locator('#soundtrack').evaluate(song => song.paused));
    await other.locator('#rink').tap(); await playing(other);
    await other.locator('#music').tap();
    await page.waitForFunction(() => document.querySelector('#music').getAttribute('aria-pressed') === 'false');
    assert.ok(await track.evaluate(song => song.paused));

    await other.close();
    await page.evaluate(() => localStorage.removeItem('corgi-curling-v1:music'));
    await page.reload(); await visit(page, 'play');
    assert.equal(await music.getAttribute('aria-pressed'), 'false', 'preserve an explicit pre-music mute');
  } finally { await context.close(); }
}

async function rinkLayoutAndDifficulty(browser, errors) {
  const context = await browser.newContext({ ...devices['iPad (gen 7)'], deviceScaleFactor: 1 });
  const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
  try {
    for (const difficulty of ['normal', 'hard']) {
      await page.goto(BASE); await page.locator('#start-duo').click();
      if (difficulty === 'hard') {
        await page.locator('[data-scoring="average"]').click();
        await page.locator('[data-difficulty="hard"]').click();
        await page.locator('#shuffle-stages').click();
        await page.locator('[data-mode="quartet"]').click();
        await page.locator('#stage-rounds a').nth(1).click();
        await page.locator('[data-stage="ice-floes"]').click();
        const setup = page.url();
        await page.locator('#help-link').click(); await page.locator('#rules-return').click();
        assert.equal(page.url(), setup); await copied(context, page, 'stages');
        assert.equal(await page.locator('[data-difficulty="hard"]').getAttribute('aria-current'), 'true');
      }
      await page.locator('#start-match').click(); await visit(page, 'play');
      await page.reload(); await visit(page, 'play');
      for (const practice of [true, false]) {
        if (!practice) await page.locator('#skip-practice').click();
        assert.equal((await state(page)).difficulty, difficulty);
        assert.equal((await state(page)).scoring, difficulty === 'hard' ? 'average' : 'closest');
        await page.evaluate(() => document.fonts.ready);
        const same = await page.locator('#rink').evaluate(canvas => {
          canvas.focus();
          const aimRight = () => canvas.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true }));
          aimRight();
          const before = canvas.toDataURL();
          aimRight();
          return before === canvas.toDataURL();
        });
        assert.equal(same, difficulty === 'hard', 'only Normal draws the aim line');
      }
      if (difficulty === 'normal') continue;
      for (const [width, height] of [[820,1180],[1180,820],[390,844],[844,390],[320,568],[568,320]]) {
        await page.setViewportSize({ width, height }); await layout(page, true);
        const rect = await page.locator('#rink').boundingBox();
        assert.ok(rect.width * rect.height / (width * height) > .58, 'rink occupies the screen at ' + width);
        if (width === 820 || width === 390) await page.screenshot({path: path.join(out, 'hard-' + width + '.png')});
      }
      await page.setViewportSize({width: 820, height: 1180});
      if (await page.locator('#fullscreen').isVisible()) {
        await page.locator('#fullscreen').click();
        await page.waitForFunction(() => Boolean(document.fullscreenElement));
        await page.locator('#fullscreen').click();
        await page.waitForFunction(() => !document.fullscreenElement);
      }
      await swipe(page, true); assert.equal((await state(page)).phase, 'sliding');
      await copied(context, page, 'play'); assert.equal((await state(page)).difficulty, 'hard');
    }
  } finally { await context.close(); }
}

async function thumbControls(browser, errors) {
  for (const [width, height] of [[320,568],[390,844],[568,320],[844,390],[820,1180],[1180,820]]) {
    const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    try {
      await page.clock.install();
      await page.goto(BASE + '?view=stages&mode=quartet');
      await page.locator('#start-match').tap(); await page.locator('#skip-practice').tap();
      await page.evaluate(() => document.fonts.ready);
      const toot = page.getByRole('button', { name: 'Emergency toot' });
      assert.equal(await page.locator('.thumb-actions button:visible').count(), 1);
      assert.equal(await page.getByRole('button', { name: /flick/i }).count(), 0);
      const box = await toot.boundingBox(), rink = await page.locator('#rink').boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
      assert.ok(box.x + box.width > width - 24 && box.y + box.height > height - 22);
      assert.ok(box.y >= rink.y + rink.height || box.x >= rink.x + rink.width);
      assert.ok(await toot.isDisabled());
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      assert.equal((await state(page)).dogs.length, 0);
      await swipe(page, true);
      assert.ok(await toot.isEnabled());
      const after = await toot.boundingBox();
      assert.ok(Math.abs(after.x - box.x) <= 1 && Math.abs(after.y - box.y) <= 1, 'stable toot target at ' + width);
      await toot.tap(); assert.equal((await state(page)).toots[0], false); assert.ok(await toot.isDisabled());
    } finally { await context.close(); }
  }
}
async function gameEffects(browser, errors) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  try {
    await context.addInitScript(() => {
      window.cues = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        if (this.buffer) {
          const peak = this.buffer.getChannelData(0).reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
          window.cues.push({ duration: Math.round(this.buffer.duration * 1000), peak });
        }
        return start.apply(this, args);
      };
    });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    const cues = () => page.evaluate(() => window.cues.map(cue => cue.duration));
    await page.clock.install(); await page.goto(BASE);
    await page.locator('#start-duo').tap(); await page.locator('#start-match').tap();
    await page.locator('#rink').focus();
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space'); await settle(page);
    assert.deepEqual((await cues()).slice(0, 2), [210, 160], 'the flick and rail bounce have distinct sounds');
    await swipe(page, true); await page.locator('#toot-action').tap();
    assert.ok((await cues()).includes(520), 'the emergency toot plays its own sound');
    assert.ok(await page.evaluate(() => window.cues.every(cue => cue.peak > .13 && cue.peak < .9)));
    await page.locator('#sound').tap(); await page.reload(); await visit(page, 'play');
    assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#music').getAttribute('aria-pressed'), 'true');
    await page.locator('#skip-practice').tap(); await swipe(page, true); await settle(page);
    assert.deepEqual(await cues(), [], 'effects stay muted after a reload');
  } finally { await context.close(); }
}

async function restartAndLanding(browser, errors) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.clock.install();
    await page.goto(BASE + '?view=stages&mode=quartet&difficulty=hard&scoring=average');
    await page.locator('#start-match').tap();
    assert.deepEqual(await page.locator('.team strong').allTextContents(), ['Pepsi', 'Pepper', 'Pee', 'Poop']);
    await page.locator('#restart-match').tap(); assert.ok((await state(page)).practice);
    await page.locator('#skip-practice').tap();
    await swipe(page, true); await page.locator('#toot-action').tap();
    for (let i = 0; i < 100 && !(await state(page)).landingSteps; i++) await page.clock.runFor(80);
    assert.ok((await state(page)).landingSteps);
    assert.equal(await page.locator('#turn-label').innerText(), 'Pepsi landed!');
    assert.ok(await page.locator('#toot-action').isDisabled());
    await page.reload(); await page.locator('#rink').focus(); await page.keyboard.press('Space');
    assert.equal((await state(page)).dogs.length, 1);
    await page.clock.runFor(1300);
    assert.match(await page.locator('#turn-label').innerText(), /Pepper/);
    await swipe(page, true);
    const old = await state(page);
    await page.locator('#restart-match').tap();
    const reset = await state(page);
    assert.notEqual(reset.id, old.id);
    assert.equal(reset.round, 0); assert.deepEqual(reset.dogs, []); assert.deepEqual(reset.ends, []);
    assert.equal(reset.mode, 'quartet'); assert.equal(reset.difficulty, 'hard');
    assert.equal(reset.scoring, 'average');
    assert.deepEqual(reset.stages, old.stages); assert.deepEqual(reset.toots, [true,true,true,true]);
    await copied(context, page, 'play');
    await page.goBack(); assert.equal((await state(page)).id, old.id);
    await page.goForward(); assert.equal((await state(page)).id, reset.id);
  } finally { await context.close(); }
}

async function solo(browser, errors) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.clock.install(); await page.goto(BASE); await page.locator('#start-solo').click();
  await chooseStages(page, context, ['freezer-aisle', 'laundry-landing', 'squeaky-gates'], 'solo');
  for (const [width, height] of [[320,568],[375,667],[390,844],[568,320],[667,375],[844,390],[768,1024],[1024,768]]) {
    await page.setViewportSize({ width, height }); await layout(page, true);
  }
  for (let round = 1; round <= 3; round++) {
    for (let n = 0; n < 10; n++) {
      const before = await state(page);
      if ((before.round + n) % 2 === 0) {
        await page.locator('#rink').focus(); await page.keyboard.press('Space');
      } else assert.ok(await page.locator('#toot-action').isDisabled());
      // Advance to the exact turn change so the computer cannot start a second throw during this assertion.
      for (let steps = 0; steps < 95; steps++) {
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

async function localGroup(browser, mobile, errors) {
  const { NAMES, TILE } = await import('../../games/corgi-curling/engine.mjs');
  const count = mobile ? 4 : 3;
  const mode = mobile ? 'quartet' : 'trio';
  const scoring = mobile ? 'average' : 'closest';
  const context = await browser.newContext(mobile ? { ...devices['iPhone 13'], deviceScaleFactor: 1 } : {});
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  const events = [];
  await page.exposeFunction('collectGameEvent', (event, properties) => events.push({ event, ...properties }));
  await page.addInitScript(() => {
    window.__siteAnalytics = true;
    window.SiteAnalytics = { capture: window.collectGameEvent };
  });
  try {
    await page.clock.install();
    await page.goto(BASE);
    await page.locator('#start-duo').click();
    await page.locator('[data-scoring="' + scoring + '"]').click();
    await page.locator('[data-stage="ice-floes"]').click();
    await page.getByRole('link', { name: count + ' players' }).click();
    const lineup = page.url();
    assert.equal(new URL(lineup).searchParams.get('mode'), mode);
    assert.equal(await page.locator('[data-stage="ice-floes"]').getAttribute('aria-current'), 'true');
    await page.goBack(); assert.equal(await page.locator('[data-mode="duo"]').getAttribute('aria-current'), 'true');
    await page.goForward(); await copied(context, page, 'stages'); await layout(page);
    await page.locator('#start-match').click(); await visit(page, 'play');
    assert.match(page.url(), /view=practice/);
    assert.equal(await page.locator('#stage-label').innerText(), 'Sunny Kitchen');
    for (const [width, height] of (mobile ? [[320,568],[568,320],[390,844]] : [[1280,800]])) {
      await page.setViewportSize({ width, height }); await layout(page, true);
    }
    await page.screenshot({ path: path.join(out, mode + '-practice.png') });
    for (let shot = 0; shot < count; shot++) {
      await swipe(page, mobile);
      assert.equal((await state(page)).dogs.at(-1).team, shot);
      if (shot === 0) {
        await page.clock.runFor(180); await page.locator('#toot-action').click();
        assert.equal((await state(page)).toots[0], false);
        await page.locator('#help-link').click(); await copied(context, page, 'rules');
        await page.locator('#rules-return').click(); assert.match(page.url(), /view=practice/);
      }
      await settle(page);
      if (shot === 0) await copied(context, page, 'play');
    }
    assert.deepEqual((await state(page)).ends, []);
    assert.equal(await page.locator('#turn-label').innerText(), 'Practice complete');
    await page.reload(); await page.getByRole('button', { name: 'Start round 1' }).click();
    assert.match(page.url(), /view=play/);
    const began = await state(page);
    assert.equal(began.scoring, scoring);
    assert.deepEqual(began.dogs, []); assert.ok(began.toots.every(Boolean)); assert.equal(began.round, 0);
    assert.equal(await page.locator('#stage-label').innerText(), 'Ice Floes');
    await page.goBack(); await copied(context, page, 'practice-complete');
    await page.goForward(); await visit(page, 'play'); await layout(page, true);
    await page.screenshot({ path: path.join(out, mode + '-rink.png') });
    const limits = mobile ? [8, 8] : [9, 6];
    const points = Array(count).fill(0);
    for (let round = 0; round < 3; round++) {
      let firstCard, firstScores;
      for (let heat = 0; heat < 2; heat++) {
        const index = round * 2 + heat;
        assert.equal((await state(page)).dogs.length, 0);
        if (mobile) assert.deepEqual(await page.locator('.team small:visible').allTextContents(), Array(count).fill('Avg —'));
        assert.match(await page.locator('#heat-label').innerText(), new RegExp('Heat ' + (heat + 1) + ' / 2'));
        for (let shot = 0; shot < limits[heat]; shot++) {
          assert.equal(await page.locator('#throw-label').innerText(), 'Flick ' + (shot + 1) + ' / ' + limits[heat]);
          await swipe(page, mobile);
          assert.equal((await state(page)).dogs.at(-1).team, (index + shot) % count);
          if ((index + shot) % count === 0 && shot < count) {
            const toot = page.locator('#toot-action');
            if (heat === 0) await toot.click();
            assert.ok(await toot.isDisabled());
          }
          if (!index && shot + 1 === limits[heat]) {
            for (let n = 0; n < 90 && !(await state(page)).landingSteps; n++) await page.clock.runFor(80);
            assert.match(await page.locator('#turn-label').innerText(), /scores a point|Heat tied/);
            await page.reload(); await visit(page, 'play');
          }
          await settle(page);
          if (mobile && index === 0 && shot === 4) {
            const { stageFor } = await import('../../games/corgi-curling/stages.mjs');
            const game = await state(page), { target } = stageFor(game);
            const distances = game.dogs.filter(d => d.team === 0).map(d => Math.hypot(target.x - d.x, target.y - d.y));
            assert.equal(await page.locator('#team-0 small').innerText(), 'Avg ' + ((distances[0] + distances[1]) / (2 * TILE)).toFixed(2));
            await page.screenshot({ path: path.join(out, mode + '-averages.png') });
          }
        }
        const game = await state(page);
        assert.equal(game.ends.length, index + 1);
        assert.equal(game.toots[0], false);
        const winner = game.ends[index].winner;
        if (winner !== null) points[winner]++;
        if (heat === 0) {
          assert.equal(game.phase, 'aim');
          assert.deepEqual(game.dogs, []);
          await visit(page, 'recap'); await layout(page);
          firstCard = page.url();
          assert.equal(new URL(firstCard).searchParams.get('view'), 'heat');
          assert.equal(new URL(firstCard).searchParams.get('round'), String(round + 1));
          assert.equal(await page.locator('#result-heading').innerText(), winner === null ? 'Heat 1 tied!' : NAMES[winner] + ' wins Heat 1!');
          firstScores = await page.locator('#result-stats tbody td').allTextContents();
          assert.deepEqual(firstScores.slice(count + 1), ['Match points', ...points.map(String)]);
          for (const [i, d] of game.ends[index].distances.entries()) {
            assert.equal(firstScores[i + 1].startsWith('★ '), i === winner);
            assert.ok(Math.abs(Number(firstScores[i + 1].replace('★ ', '')) - d / TILE) <= .0051);
          }
          if (!round) {
            await page.screenshot({ path: path.join(out, mode + '-first-heat.png') });
            await page.clock.runFor(10000);
            await copied(context, page, 'recap');
            await page.reload(); await visit(page, 'recap');
            await page.locator('#help-link').click(); await page.locator('#rules-return').click();
            assert.equal(page.url(), firstCard);
            await page.getByRole('link', { name: 'Back to the kitchen' }).click();
            await page.locator('#resume').click();
            assert.equal(page.url(), firstCard);
          }
          await page.getByRole('link', { name: 'Play Heat 2' }).click();
          if (!round) {
            await page.goBack(); await visit(page, 'recap');
            assert.equal(page.url(), firstCard);
            await page.goForward(); await visit(page, 'play');
          }
          assert.deepEqual(await page.locator('.team:visible .points').allTextContents(), points.map(String));
          if (!round) {
            await copied(context, page, 'play');
            await page.reload(); await visit(page, 'play');
            assert.deepEqual(await state(page), game);
          }
        }
      }
      await copied(context, page, 'recap'); await layout(page);
      assert.match(await page.locator('#result-detail').innerText(), /Heat 2/);
      const roundCard = page.url();
      await page.goto(firstCard); await visit(page, 'recap');
      assert.deepEqual(await page.locator('#result-stats tbody td').allTextContents(), firstScores);
      await page.getByRole('link', { name: 'Round score', exact: true }).click();
      assert.equal(page.url(), roundCard);
      assert.equal(await page.locator('#result-stats thead th').count(), count + 1);
      if (mobile) assert.match(await page.locator('#result-detail').innerText(), /Average distance/);
      assert.deepEqual(await page.locator('#result-stats tbody tr td:first-child').allTextContents(), ['Heat 1', 'Heat 2', 'Match points']);
      assert.deepEqual(await page.locator('#result-stats tbody tr:last-child td').allTextContents(), ['Match points', ...points.map(String)]);
      if (round === 0) await page.screenshot({ path: path.join(out, mode + '-heats.png') });
      if (round < 2) await page.getByRole('button', { name: 'Play round ' + (round + 2) }).click();
    }
    await page.getByRole('link', { name: 'Final score', exact: true }).click();
    await visit(page, 'recap');
    assert.equal(await page.locator('#result-art canvas').count(), points.filter(n => n === Math.max(...points)).length);
    assert.equal(await page.locator('#result-stats thead th').count(), count + 2);
    assert.deepEqual(await page.locator('#result-stats tbody tr:last-child td').allTextContents(), ['Total', '', ...points.map(String)]);
    assert.equal(await page.locator('#result-stats tbody tr').count(), 4);
    if (mobile) await page.setViewportSize({ width: 320, height: 568 });
    assert.ok(await page.locator('#result-stats').evaluate(stats => stats.scrollWidth <= stats.clientWidth + 1));
    await copied(context, page, 'recap');
    await page.getByRole('link', { name: 'Round 1', exact: true }).click();
    await page.goBack(); assert.match(page.url(), /view=result/);
    const captured = name => events.filter(e => e.event === name);
    assert.equal(captured('curling_practice_started').length, 1);
    assert.equal(captured('curling_practice_completed').length, 1);
    assert.equal(captured('curling_match_started').length, 1);
    assert.equal(captured('curling_match_started')[0].start_type, 'practice_complete');
    assert.deepEqual(captured('curling_toot_used').map(e => e.round_number), [0, 1, 2, 3]);
    assert.equal(captured('curling_flick_landed').filter(e => !e.practice).length, 3 * (limits[0] + limits[1]));
    assert.deepEqual(captured('curling_heat_completed').map(e => e.heat_flicks), [...limits, ...limits, ...limits]);
    assert.deepEqual(captured('curling_heat_completed').map(e => e.last_player), Array.from({ length: 6 }, (_, i) => (i + count - 1) % count + 1));
    assert.equal(captured('curling_round_completed').length, 3);
    assert.equal(captured('curling_match_completed').length, 1);
    assert.equal(captured('curling_match_completed')[0].winning_points, Math.max(...points));
    assert.ok(events.every(e => e.scoring === scoring));
    assert.ok(captured('curling_heat_completed').every(e => ('winning_flick' in e) === (scoring === 'closest')));
    assert.ok(events.every(e => e.player_count === count && e.mode === mode && !JSON.stringify(e).includes(began.id)));
  } finally { await context.close(); }
}
async function olderMatches(browser, errors) {
  const { newMatch, nextRound, throwDog, tick } = await import('../../games/corgi-curling/engine.mjs');
  const finished = newMatch('original-scorecard', 'duo');
  delete finished.stages;
  let active;
  for (let round = 0; round < 3; round++) {
    // Recreate the four-piece boards recorded by the original release.
    finished.version = 1;
    for (let i = 0; i < 4; i++) {
      assert.ok(throwDog(finished, i % 2 ? .14 : -.08, .67));
      while (finished.phase === 'sliding') tick(finished);
      if (!round && i === 2) active = { ...structuredClone(finished), id: 'original-active' };
    }
    if (round < 2) assert.ok(nextRound(finished));
  }
  active.aim = { angle: .11, power: .68 };
  const context = await browser.newContext();
  const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
  await page.clock.install(); await page.goto(BASE);
  await page.evaluate(games => {
    for (const game of games) localStorage.setItem('corgi-curling-v1:match:' + game.id, JSON.stringify(game));
  }, [active, finished, { ...active, version: 2, id: 'five-flick-kitchen' }]);
  await page.goto(BASE + '?view=play&match=five-flick-kitchen'); await visit(page, 'play');
  assert.equal(await page.locator('#stage-label').innerText(), 'Sunny Kitchen');
  assert.equal(await page.locator('#throw-label').innerText(), 'Flick 4 / 10');
  await page.goto(BASE + '?view=result&match=' + finished.id); await visit(page, 'recap');
  await copied(context, page, 'recap');
  await page.getByRole('button', { name: 'Play a rematch' }).click(); await visit(page, 'play');
  assert.equal(await page.locator('#throw-label').innerText(), 'Flick 1 / 10');
  await page.goBack(); await visit(page, 'recap');
  assert.deepEqual(await state(page), JSON.parse(JSON.stringify(finished)));

  await page.goto(BASE + '?view=play&match=' + active.id); await visit(page, 'play');
  assert.equal(await page.locator('#throw-label').innerText(), 'Flick 4 / 10');
  assert.equal(await page.locator('#power-value').innerText(), '68%');
  await swipe(page, false); await settle(page); await page.reload(); await visit(page, 'play');
  const resumed = await state(page);
  assert.equal(resumed.id, active.id); assert.equal(resumed.phase, 'aim'); assert.equal(resumed.dogs.length, 4);
  assert.equal(await page.locator('#throw-label').innerText(), 'Flick 5 / 10');
  await page.locator('#help-link').click();
  await page.locator('#import-save').setInputFiles({ name: 'older-match.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(active)) });
  await visit(page, 'play');
  assert.equal(await page.locator('#throw-label').innerText(), 'Flick 4 / 10');
  const imported = await state(page);
  assert.notEqual(imported.id, active.id); assert.equal(imported.version, 2);
  assert.deepEqual(imported.dogs, JSON.parse(JSON.stringify(active.dogs)));
  await context.close();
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
  await page.locator('#start-match').click();
  await visit(page, 'save-warning'); await swipe(page, false);
  const filePromise = page.waitForEvent('download'); await page.locator('#export-save').click(); const file = await filePromise;
  const backup = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  assert.ok(backup.dogs.length > 0);
  assert.deepEqual(backup.stages, ['freezer-aisle', 'hall-runner', 'toy-box']);
  await page.evaluate(() => { window.allowSave = true; }); await page.locator('#retry-save').click();
  assert.ok(await page.locator('#save-warning').isHidden()); await page.locator('#help-link').click();
  await page.locator('#import-save').setInputFiles({ name: 'match.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await visit(page, 'play'); assert.notEqual((await state(page)).id, backup.id);
  assert.deepEqual((await state(page)).stages, backup.stages);
  await context.close();
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    await thumbControls(browser, errors);
    await restartAndLanding(browser, errors);
    await rinkLayoutAndDifficulty(browser, errors);
    console.log('Hard mode, saved links, tablet layouts and full screen passed.');
    await gameEffects(browser, errors);
    console.log('Flick, wall bounce, emergency toot and persistent effect mute passed.');
    await localGroup(browser, false, errors);
    await localGroup(browser, true, errors);
    console.log('Three- and four-player matches, practice, and saved links passed.');
    await outfitMusic(browser, false, errors); await outfitMusic(browser, true, errors);
    await musicPlayback(browser, errors); console.log('Soundtrack playback, looping and audio preferences passed.');
    await playTogether(browser, false, errors); console.log('Desktop match, scorecards and navigation passed.');
    await playTogether(browser, true, errors); console.log('Phone touch match, scorecards and navigation passed.');
    await solo(browser, errors); await olderMatches(browser, errors); await recovery(browser); assert.deepEqual(errors, []);
    console.log('Solo opponent, small screens, old scorecards, restored matches and save recovery passed. Screenshots: ' + out);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
