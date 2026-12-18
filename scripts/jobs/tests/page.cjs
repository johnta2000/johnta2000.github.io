const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../../..');
const origin = 'https://jobs-preview.test';
const jobs = [
  { id:'one', name:'Weekly sample', status:'ACTIVE', schedule:'Weekdays · 9:00 AM PT', thread:'10000000-0000-4000-8000-000000000001',
    model:'gpt-6.2-astra', reasoningEffort:'max' },
  { id:'second-active', name:'Yearly inventory review', status:'ACTIVE', schedule:'Every 6 hours' },
  { id:'two', name:'Monthly sample', status:'PAUSED', schedule:'Every month · day 1 · 2:00 PM PT',
    model:'gpt-6.1-sol', reasoningEffort:'low' },
];

const cycle = {
  startsAt:1700000000000, endsAt:1700604800000, checkedAt:1700086400000, unpricedCalls:0,
  rows:[{id:'one',name:'Weekly sample',creditCents:1245,runCount:2}],
};

for (const width of [390, 1280]) test('Private inventory and URL navigation at width ' + width, async () => {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const ctx = await browser.newContext({ viewport:{ width, height:820 } });
    let usage = cycle, saved;
    await ctx.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) {
        const name = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
        return route.fulfill({ path:path.join(root, name) });
      }
      if(url.pathname==='/api/mutation'){
        saved=route.request().postDataJSON().args;
        return route.fulfill({json:{status:'success',value:1}});
      }
      if (url.pathname === '/api/query') {
        const allowed = route.request().headers().authorization === 'Bearer owner';
        return route.fulfill({ json:allowed ? {status:'success',value:{jobs,checkedAt:1700000000000,usage}} :
          {status:'error',errorData:'Owner access required'} });
      }
      return route.fulfill({body:''});
    });
    await ctx.addInitScript(() => {
      window.__internal_ClerkUICtor = {};
      const makeSession = id => id ? {id,getToken:async () => id} : null;
      window.Clerk = {session:makeSession('owner'), async load(){},
        addListener(fn){this.listener=fn;}, mountSignIn(_,opts){this.redirect=opts.forceRedirectUrl;}, unmountSignIn(){},
        change(id){this.session=makeSession(id);this.listener({session:this.session});},
        async signOut(){this.change(null);}
      };
    });
    const page = await ctx.newPage();
    const row = page.locator('#rows tr').first();
    await page.goto(origin + '/tools/jobs/');
    await row.first().waitFor();
    assert.match(await row.innerText(), /Weekly sample/);
    assert.equal(await row.locator('a').first().getAttribute('href'), 'codex://automations/one?automationSource=local&edit=true');
    assert.equal(await row.locator('a').nth(1).getAttribute('href'), 'codex://threads/10000000-0000-4000-8000-000000000001');
    assert.equal(await row.locator('.frequency').innerText(), 'Weekdays');
    assert.equal(await row.locator('.model').innerText(), 'gpt-6.2-astra\nMax');
    assert.equal(await row.locator('.model .intensive').innerText(), 'Max');
    assert.match(await row.locator('.time').innerText(), /9:00 AM/);
    const rows = page.locator('#rows tr');
    const names = () => rows.locator('.job-name').allTextContents();
    const sort = key => page.locator('[data-sort="' + key + '"]').click();
    assert.deepEqual(await rows.locator('.status').allTextContents(), ['Active','Active','Inactive']);
    assert.equal(await page.locator('#count').innerText(), '3 jobs');
    assert.equal(await page.locator('#usage-credits').innerText(), '12.45');
    assert.equal(await page.locator('#usage-runs').innerText(), '2');
    assert.equal(await row.locator('.credits').innerText(), '12.45');
    assert.equal(await rows.nth(1).locator('.credits').innerText(), '0');
    await row.getByRole('checkbox').check();
    await page.getByText('6.2 Sol',{exact:true}).click();
    await page.getByText('Low',{exact:true}).first().click();
    await page.locator('#budget').fill('250');
    await page.waitForURL(/budget=250/);
    const plan=page.url();
    await page.reload();
    await page.locator('#editor').waitFor();
    assert.equal(await page.locator('#budget').inputValue(),'250');
    assert.equal(await page.getByText('6.2 Sol',{exact:true}).getAttribute('aria-pressed'),'true');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    const check=await ctx.newPage();await check.goto(plan);await check.locator('#editor').waitFor();
    assert.equal(await check.locator('#budget').inputValue(),'250');
    await check.locator('#apply-plan').click();await check.getByText(/Saved 1 change/).waitFor();
    assert.equal(saved.model,'gpt-6.2-sol');assert.equal(saved.effort,'low');assert.deepEqual(saved.ids,['one']);
    const before=jobs[0];
    jobs[0]={...before,adjustable:true,model:'mac-script',reasoningEffort:undefined,
      localRun:{last:Date.now(),next:Date.now()+3600000,good:Date.now(),result:'healthy',count:1}};
    await check.reload();
    await check.getByText('Mac script',{exact:true}).waitFor();
    assert.equal(await check.getByText('6.2 Sol',{exact:true}).count(),0);
    assert.equal(await check.getByText('Reports ↗',{exact:true}).count(),1);
    await check.getByText('12h',{exact:true}).click();
    await check.locator('#apply-plan').click();
    await check.getByText(/Saved 1 change/).waitFor();
    assert.equal(saved.hours,12);
    assert.equal(saved.model,undefined);
    jobs[0]=before;
    await check.close();
    await page.locator('#clear-plan').click();
    await page.goBack();await page.locator('#editor').waitFor();
    await page.goForward();assert.ok(await page.locator('#editor').isHidden());
    await page.goto(origin+'/tools/jobs/'); await row.waitFor();
    const filters = page.getByRole('group', {name:'Filter by status'});
    const active = filters.getByRole('link', {name:'Active', exact:true});
    const inactive = filters.getByRole('link', {name:'Inactive', exact:true});
    const all = filters.getByRole('link', {name:'All jobs'});
    const inactiveRow = rows.filter({hasText:'Monthly sample'});
    assert.equal(await all.getAttribute('aria-current'), 'page');
    assert.deepEqual(await page.locator('#rows .inactive-job .job-name').allTextContents(), ['Monthly sample']);
    const background = locator => locator.evaluate(el => getComputedStyle(el).backgroundColor);
    const inactiveBackground = await background(inactiveRow);
    assert.notEqual(inactiveBackground, await background(row));
    assert.notEqual(inactiveBackground, await background(rows.nth(1)));
    await inactiveRow.getByRole('link', {name:/Manage/}).focus();
    assert.notEqual(await background(inactiveRow), await background(row));
    await page.locator('#search').focus();
    if (width < 760) {
      const box = await inactive.boundingBox();
      assert.ok(box.height >= 44 && box.x + box.width <= width);
      assert.equal(await background(inactiveRow.locator('.job-name')), inactiveBackground);
    }
    const sheet = page.locator('.sheet');
    assert.equal(await sheet.evaluate(el => el.scrollWidth > el.clientWidth), width < 760);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const left = (await row.locator('th').boundingBox()).x;
    await sheet.evaluate(el => { el.scrollLeft = el.scrollWidth; });
    assert.ok(Math.abs((await row.locator('th').boundingBox()).x - left) < 2);
    await sheet.evaluate(el => { el.scrollLeft = 0; });

    assert.deepEqual(await rows.locator('.model > span').allTextContents(), ['gpt-6.2-astra','Unknown','gpt-6.1-sol']);
    await sort('model');
    assert.deepEqual(await names(), ['Monthly sample','Weekly sample','Yearly inventory review']);
    await sort('model');
    assert.deepEqual(await names(), ['Weekly sample','Monthly sample','Yearly inventory review']);
    await page.locator('#search').fill('max');
    assert.deepEqual(await names(), ['Weekly sample']);
    const modelUrl = page.url();
    const modelTab = await ctx.newPage();
    await modelTab.goto(modelUrl);
    await modelTab.getByText('Weekly sample', {exact:true}).waitFor();
    await modelTab.reload();
    await modelTab.getByText('Weekly sample', {exact:true}).waitFor();
    assert.deepEqual(await modelTab.locator('#rows .job-name').allTextContents(), ['Weekly sample']);
    await modelTab.close();
    await page.goBack();
    assert.equal(await rows.count(), 3);
    await page.goForward();
    assert.deepEqual(await names(), ['Weekly sample']);
    await page.locator('#search').fill('');

    await active.click();
    assert.equal(await active.getAttribute('aria-current'), 'page');
    assert.equal(new URL(page.url()).searchParams.get('status'), 'active');
    assert.deepEqual(await names(), ['Weekly sample','Yearly inventory review']);
    await inactive.click();
    assert.equal(await inactive.getAttribute('aria-current'), 'page');
    assert.equal(new URL(page.url()).searchParams.get('sort'), 'model-desc');
    assert.deepEqual(await names(), ['Monthly sample']);
    await page.goBack();
    assert.equal(await active.getAttribute('aria-current'), 'page');
    await page.goForward();
    assert.deepEqual(await names(), ['Monthly sample']);
    await page.reload(); await rows.first().waitFor();
    assert.equal(await inactive.getAttribute('aria-current'), 'page');
    await all.click();
    assert.equal(new URL(page.url()).searchParams.has('status'), false);
    assert.equal(await rows.count(), 3);

    await sort('name');
    assert.deepEqual(await names(), ['Monthly sample','Weekly sample','Yearly inventory review']);
    await sort('name');
    assert.deepEqual(await names(), ['Yearly inventory review','Weekly sample','Monthly sample']);
    await sort('time');
    assert.deepEqual(await names(), ['Weekly sample','Monthly sample','Yearly inventory review']);
    await sort('time');
    assert.deepEqual(await names(), ['Monthly sample','Weekly sample','Yearly inventory review']);
    await sort('frequency');
    assert.deepEqual(await names(), ['Yearly inventory review','Monthly sample','Weekly sample']);
    await sort('status'); await sort('status');
    assert.equal(await row.locator('.status').innerText(), 'Inactive');
    await page.reload(); await row.waitFor();
    assert.equal(await row.locator('.status').innerText(), 'Inactive');
    await page.locator('#search').fill('active');
    assert.deepEqual(await rows.locator('.status').allTextContents(), ['Active','Active']);
    await page.locator('#search').fill('inactive');
    await page.waitForURL(url => url.hash === '#q=inactive');
    assert.equal(await rows.count(), 1);
    const copied = page.url();
    await page.goBack();
    assert.equal(await rows.count(), 3);
    await page.goForward();
    assert.equal(await rows.count(), 1);
    const fresh = await ctx.newPage();
    await fresh.goto(origin + '/tools/jobs/?status=paused');
    await fresh.locator('#rows tr').waitFor();
    assert.equal(await fresh.locator('#rows tr').count(),1);
    assert.equal(await fresh.getByRole('link',{name:'Inactive', exact:true}).getAttribute('aria-current'), 'page');
    await fresh.getByRole('link',{name:'All jobs'}).click();
    assert.equal(await fresh.locator('#rows tr').count(),3);
    await fresh.goto(copied); await fresh.locator('#rows tr').waitFor();
    assert.match(await fresh.locator('#rows tr').innerText(), /Monthly sample/);
    await fresh.evaluate(() => window.Clerk.change('outsider'));
    await fresh.getByText(/does not have access/).waitFor();
    assert.equal(await fresh.locator('#rows tr').count(),0);
    await fresh.locator('#signout').click();
    assert.equal(await fresh.evaluate(() => window.Clerk.redirect), copied);
    await fresh.evaluate(() => window.Clerk.change('owner'));
    await fresh.locator('#rows tr').waitFor();
    assert.equal(await fresh.locator('#search').inputValue(),'inactive');
    await fresh.locator('#search').fill('missing');
    await fresh.getByText('No matching jobs.').waitFor();
    usage = { ...cycle, rows:[...cycle.rows, {id:'past',name:'Removed sample',creditCents:2520,runCount:3}] };
    await fresh.goto(origin + '/tools/jobs/?sort=credits-desc#usage');
    await fresh.getByText('Removed sample', {exact:true}).waitFor();
    const past = fresh.locator('#rows tr').first();
    assert.equal(await past.locator('.job-name').innerText(), 'Removed sample');
    assert.equal(await past.locator('.status').innerText(), 'Past job');
    assert.equal(await past.locator('.credits').innerText(), '25.2');
    assert.equal(await past.locator('a').count(), 0);
    assert.equal(await fresh.locator('#usage-credits').innerText(), '37.65');
    await fresh.reload();
    await fresh.getByText('Removed sample', {exact:true}).waitFor();
    await fresh.getByRole('link', {name:'Active', exact:true}).click();
    assert.equal(await fresh.getByText('Removed sample', {exact:true}).count(), 0);
    assert.equal(await fresh.locator('#usage-credits').innerText(), '37.65');
    await fresh.goBack();
    await fresh.getByText('Removed sample', {exact:true}).waitFor();
    await fresh.locator('#signout').click();
    assert.equal(await fresh.locator('#rows tr').count(),0);
    assert.ok(await fresh.locator('#inventory').isHidden());
    assert.equal(await fresh.locator('#usage-credits').textContent(), '');
  } finally { await browser.close(); }
});
