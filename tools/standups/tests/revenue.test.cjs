const {test}=require('node:test'),assert=require('node:assert/strict');
const {chromium,webkit}=require('playwright');
const {openStandups,assertNoOverflow}=require('./fixtures.cjs');
const M=require('../revenue-model.js');
const values={compliance:10000,chase:2000,bofa:3000,bofaMonthly:5000,bilt:null,nextcard:4000,chaseCount:2,bofaCount:3,biltCount:1,nextcardSubscriptions:4};
const seeded=date=>({snapshots:new Map([[date,{date,values:{...values},totalCents:24000,version:1,updatedAt:Date.now()}]]),targets:new Map([[date.slice(0,7),{targetCents:100000,version:1}]]),drafts:new Map()});
const launch=()=> (process.env.STANDUPS_BROWSER==='webkit'?webkit:chromium).launch();
const ready=page=>page.waitForFunction(()=>!document.querySelector('#standupRevenue').getAttribute('aria-busy')||document.querySelector('#standupRevenue').getAttribute('aria-busy')==='false');

function report(date,amounts){
 const values={...M.empty(),...amounts};
 return {date,values,totalCents:M.total(values),version:1,updatedAt:Date.now()};
}

test('annual reporting uses integer cents including zero months and omits gaps from averages',()=>{
 const jan=report('2026-01-23',{bofa:20001,bofaMonthly:5000000,compliance:3000});
 const apr=report('2026-04-30',{nextcard:0});
 const summary=M.annualSummary([jan,apr]);
 assert.equal(summary.totalCents,5023001);
 assert.equal(summary.averageCents,2511501);
 assert.equal(summary.best.date,jan.date);
 assert.deepEqual(summary.sources.map(s=>s.cents),[3000,5020001,0]);
 assert.equal(M.annualSummary([]).averageCents,null);
 assert.equal(M.periodDate('2028-03-31',-1,false,'2028-03-31'),'2028-02-29');
 assert.equal(M.periodDate('2026-12-31',1,false,'2027-01-06'),'2027-01-06');
 assert.equal(M.periodDate('2026-12-31',1,true,'2027-01-06'),'2027-01-06');
 assert.equal(M.periodDate('2028-02-29',-1,true,'2028-02-29'),'2027-12-31');
});

function annualStore(){
 const rows=[
  report('2024-02-29',{compliance:15000}),
  report('2025-01-28',{chase:20000,bofa:10000,bofaMonthly:30000}),
  report('2025-01-03',{bofa:90000}),
  report('2025-03-24',{compliance:5000,nextcard:10000}),
  report('2025-03-01',{nextcard:5000}),
  report('2026-02-01',{bofa:20000}),
 ];
 return {
  snapshots:new Map(rows.map(row=>[row.date,row])),
  targets:new Map([['2025-01',{targetCents:120000,version:1}]]),
  drafts:new Map([['2025-01-31',{values:{...M.empty(),bofa:6000000},version:1}]]),
 };
}

test('annual links, month drill-down and history restore at desktop and phone widths',async()=>{
 const browser=await launch();
 try{for(const width of [390,1440]){
  const revenueStore=annualStore(),url='http://localhost/?view=general&date=2025-03-24';
  const {page,errors,mutations}=await openStandups(browser,width,900,{url,revenueStore});
  const metrics=page.locator('#rf-annual .rf-total'),curve=page.locator('#revenueChart svg');
  const jan=page.locator('[data-month="2025-01"]');
  assert.ok(await curve.isVisible());
  const box=await curve.boundingBox();
  assert.ok(box.y<800 && box.width>width*.45, 'The monthly graph is in the first screen and spans the card');
  await page.locator('#rf-annual-tab').click();
  await jan.waitFor();
  assert.ok(await curve.isHidden());
  assert.deepEqual(await metrics.allTextContents(),['$750','$375','$600']);
  assert.equal(await page.locator('.rf-year-row').count(),2);
  assert.match(await jan.innerText(),/50.0% of target/);
  assert.equal(await page.locator('#rf-asof').textContent(),'2 of 12 months reported');
  const link=page.url();
  assert.equal(new URL(link).searchParams.get('revenue'),'annual');
  const copy=await openStandups(browser,width,900,{url:link,revenueStore});
  await copy.page.locator('[data-month="2025-03"]').waitFor();
  assert.deepEqual(await copy.page.locator('#rf-annual .rf-total').allTextContents(),['$750','$375','$600']);
  await copy.page.close();
  await page.reload();await jan.waitFor();
  await jan.click();
  await page.waitForFunction(()=>navigationReady&&!restoringNavigation&&revenueController.mode==='summary'&&els.date.value==='2025-01-28');
  assert.equal(await page.locator('#rf-total').textContent(),'$600');
  await page.goBack();await jan.waitFor();
  await page.goForward();await curve.waitFor();
  assert.equal(await page.locator('#standupDate').inputValue(),'2025-01-28');
  await page.goBack();await jan.waitFor();
  await page.locator('#rf-previous').click();
  await page.locator('[data-month="2024-02"]').waitFor();
  assert.equal(await metrics.first().textContent(),'$150');
  await page.locator('#rf-next').click();
  await jan.waitFor();
  await page.locator('#rf-monthly-tab').click();
  await page.locator('#revenueEmpty').waitFor();
  await page.locator('#rf-annual-tab').click();
  await jan.waitFor();
  await assertNoOverflow(page);
  assert.deepEqual(mutations,[]);
  assert.deepEqual(errors,[]);
  await page.close();
 }}finally{await browser.close();}
});

test('annual loading errors retry and publishing a new snapshot refreshes the annual report',async()=>{
 const browser=await launch();
 try{
  const {page,controls,errors}=await openStandups(browser,1440,900,{
   revenueStore:annualStore(),url:'http://localhost/?view=general&date=2025-03-24',
  });
  controls.failAnnual=true;
  await page.locator('#rf-annual-tab').click();
  const retry=page.locator('#rf-annual button');await retry.waitFor();
  controls.failAnnual=false;await retry.click();
  await page.locator('.rf-year-row').first().waitFor();
  await page.locator('#rf-monthly-tab').click();
  await page.locator('#rf-update').click();
  await page.locator('#rf-compliance').fill('100');
  await page.locator('#rf-save').click();
  await page.waitForFunction(()=>document.querySelector('#rf-status').textContent==='Update saved for the team.');
  await page.locator('#rf-annual-tab').click();
  await page.locator('.rf-year-row').first().waitFor();
  assert.equal(await page.locator('#rf-annual .rf-total').first().textContent(),'$800');
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('monthly links, dated points, empty days and missing years stay navigable',async()=>{
 const browser=await launch();
 try{
  const {page,errors,mutations}=await openStandups(browser,320,860,{
   revenueStore:annualStore(),url:'http://localhost/?view=general&date=2025-02-15',
  });
  await page.locator('#rf-next').click();
  await page.locator('#revenueChart svg').waitFor();
  assert.equal(await page.locator('#standupDate').inputValue(),'2025-03-31');
  await page.locator('.rf-point').first().focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>!restoringNavigation && els.date.value==='2025-03-01');
  assert.equal(await page.locator('#rf-total').textContent(),'$50');
  await page.goBack();await page.waitForFunction(()=>!restoringNavigation && els.date.value==='2025-03-31');
  await page.goForward();await page.waitForFunction(()=>!restoringNavigation && els.date.value==='2025-03-01');
  await page.goto('http://localhost/?view=general&date=2025-01-01');
  await page.locator('#revenueEmpty a').click();
  await page.waitForFunction(()=>!restoringNavigation && els.date.value==='2025-01-28');
  await page.goto('http://localhost/?view=general&date=2023-02-10&revenue=annual');
  await page.locator('#rf-annual .rf-empty').waitFor();
  assert.equal(await page.locator('.rf-year-row').count(),0);
  await assertNoOverflow(page);
  assert.deepEqual(errors,[]);assert.deepEqual(mutations,[]);
 }finally{await browser.close();}
});

test('month-end pace uses elapsed days, excludes new fixed fees and respects leap years',()=>{
 const first=report('2028-02-03',{compliance:50000,chase:30000});
 const last=report('2028-02-13',{compliance:60000,bofaMonthly:100000,chase:40004});
 const rows=[first,report('2028-02-05',{chase:35000}),last];
 assert.deepEqual(M.monthEndForecast(rows,last,300000),{
  date:'2028-02-29',start:first.date,projectedCents:216010,dailyCents:1000,neededCents:6250
 });
 assert.equal(M.monthEndForecast(rows,first,null),null);
 assert.equal(M.monthEndForecast(rows,report('2028-02-29',{chase:1000}),null),null);
 assert.equal(M.monthEndForecast(rows,report('2028-03-03',{chase:1000}),null),null);
 const dip=report('2028-02-04',{compliance:50000,chase:10000});
 assert.equal(M.monthEndForecast([first,dip],dip,null).projectedCents,50000);
 assert.equal(M.monthEndForecast(rows,last,100000).neededCents,null);
});

test('forecast is as of the latest saved report through the date, separate from actuals and Slack',async()=>{
 const browser=await launch();
 try {
  const rows=[report('2026-04-02',{chase:100000}),report('2026-04-12',{chase:300000,bofaMonthly:200000}),
   report('2026-04-25',{chase:9000000})];
  const store={snapshots:new Map(rows.map(row=>[row.date,row])),targets:new Map([['2026-04',{targetCents:800000,version:1}]]),drafts:new Map()};
  for(const width of [320,1440]){
   const url='http://localhost/?view=general&date=2026-04-15';
   const {page,errors}=await openStandups(browser,width,900,{url,revenueStore:store});
   const forecast=page.locator('#rf-forecast');
   await forecast.waitFor();
   assert.equal(await page.locator('#rf-total').textContent(),'$5k');
   assert.equal(await page.locator('#rf-forecast-total').textContent(),'$8.6k');
   assert.equal(await page.locator('#rf-forecast-gap').textContent(),'$600 above target');
   assert.equal(await page.locator('#revenueChart circle title').count(),2);
   assert.equal(await page.locator('.rf-projection').count(),1);
   assert.equal(await page.locator('#rf-summary').inputValue(),M.slack(rows[1].date,rows[1].values,800000));
   await assertNoOverflow(page);
   await page.locator('.rf-growth-day').last().click();
   await page.waitForFunction(()=>document.querySelector('#rf-forecast-total').textContent!=='$8.6k');
   await page.goBack();
   await page.waitForFunction(()=>document.querySelector('#rf-forecast-total').textContent==='$8.6k');
   await page.reload();await forecast.waitFor();
   assert.equal(await page.locator('#rf-forecast-total').textContent(),'$8.6k');
   assert.deepEqual(errors,[]);
   await page.close();
  }
 } finally {await browser.close();}
});

test('money rounds displayed thousands while retaining exact editable cents, BOFA is counted once, and subscriptions appear in Slack',()=>{
 assert.equal(M.parse('27,000.50'),2700050);assert.equal(M.parse('0'),0);assert.equal(M.parse(''),null);assert.throws(()=>M.parse('not a number'));assert.throws(()=>M.parse('-5'));assert.throws(()=>M.parse('1.5',true));
 for(const [cents,formatted] of [[500000,'$5k'],[2220000,'$22.2k'],[125050,'$1.2505k'],[100001,'$1.00001k'],[99999,'$999.99'],[100000,'$1k'],[2345000,'$23.45k'],[0,'$0']]){assert.equal(M.exactMoney(cents),formatted);assert.equal(M.parse(formatted),cents);}
 for(const [cents,display] of [[14662500,'$146.6k'],[14665000,'$146.7k'],[4817500,'$48.2k'],[7232500,'$72.3k'],[401000,'$4k'],[125050,'$1.3k'],[500000,'$5k']])assert.equal(M.money(cents),display);
 assert.equal(M.parse('5K'),500000);assert.equal(M.parse('0.00001k'),1);assert.equal(M.parse('10000000k'),1000000000000);assert.throws(()=>M.parse('10000001k'));assert.throws(()=>M.parse('1.000001k'));assert.throws(()=>M.parse('5k',true));assert.equal(M.parse('1,000',true),1000);
 assert.equal(M.bofa(values),8000);assert.equal(M.acquisitions(values),10000);assert.equal(M.total(values),24000);
 const copy=M.slack('2026-11-11',values,100000);assert.match(copy,/BOFA: \$80/);assert.match(copy,/Monthly payment: \$50/);assert.match(copy,/nextcard: 4 subscriptions/);
});

test('direct editor links, compact input, exact totals, draft reload and shared publishing work on phone and desktop',async()=>{
 const browser=await launch();try{for(const width of [320,390,1440]){
  const store=seeded('2026-11-11');const f=await openStandups(browser,width,1000,{url:'http://localhost/?view=general&date=2026-11-11&revenue=edit',revenueStore:store});const {page,errors}=f;await ready(page);
  assert.equal(await page.locator('#rf-form').isVisible(),true);assert.equal(await page.locator('#rf-target').inputValue(),'1k');
  const layout=await page.locator('#rf-form').evaluate(form=>({width:form.getBoundingClientRect().width,fields:[...form.querySelectorAll('input')].map(input=>{const r=input.getBoundingClientRect(),label=input.labels[0].getBoundingClientRect();return {id:input.id,x:r.x,y:r.y,width:r.width,height:r.height,labelX:label.x,labelY:label.y};})}));
  assert.ok(layout.width<=641,'The form must stay compact on wide screens.');
  for(const field of layout.fields){assert.ok(field.height>=44);assert.ok(field.width>=96);assert.ok(Math.abs(field.x-field.labelX)<1,`${field.id} must align with its label`);assert.ok(field.y>field.labelY,`${field.id} needs its label immediately above`);}
  const field=id=>layout.fields.find(f=>f.id===id);
  for(const partner of ['bofa','bilt','nextcard']){assert.ok(Math.abs(field('rf-chase-count').x-field('rf-'+partner+'-count').x)<1);assert.ok(Math.abs(field('rf-chase').x-field('rf-'+partner).x)<1);assert.ok(Math.abs(field('rf-'+partner+'-count').y-field('rf-'+partner).y)<1);}
  await page.locator('#rf-chase-count').focus();await page.keyboard.press('Tab');assert.equal(await page.locator('#rf-chase').evaluate(el=>el===document.activeElement),true);

  await page.locator('#rf-monthly').fill('1.2505k');await page.locator('#rf-bofa').focus();assert.equal(await page.locator('#rf-monthly').inputValue(),'1.2505k');
  assert.equal(await page.locator('#rf-bofa-draft-total').textContent(),'$1.3k');assert.equal(await page.locator('#rf-draft-total').textContent(),'$1.4k');
  await page.waitForFunction(()=>document.querySelector('#rf-status').textContent.startsWith('Draft saved'));
  assert.equal(store.drafts.get('2026-11-11').values.bofaMonthly,125050);
  await page.reload();await page.waitForFunction(()=>navigationReady);assert.equal(await page.locator('#rf-monthly').inputValue(),'1.2505k');
  await page.locator('#rf-save').click();await page.waitForFunction(()=>document.querySelector('#rf-status').textContent==='Update saved for the team.');
  assert.equal(store.snapshots.get('2026-11-11').totalCents,144050);assert.equal(store.drafts.size,0);assert.equal(await page.locator('#rf-bofa-total-out').textContent(),'$1.3k');
  assert.match(await page.locator('#rf-nextcard-count-out').textContent(),/4 subscriptions/);
  const copied=page.url();const second=await openStandups(browser,width,1000,{url:copied,revenueStore:store});assert.equal(await second.page.locator('#rf-total').textContent(),'$1.4k');
  await assertNoOverflow(page);await page.screenshot({path:`/tmp/standup-revenue-${width}.png`,fullPage:true});assert.deepEqual(errors,[]);assert.deepEqual(second.errors,[]);await second.page.close();await page.close();
 }}finally{await browser.close();}
});

test('Back, Forward, direct history dates and fresh copied editor links restore revenue views',async()=>{
 const browser=await launch();try{
  const store=seeded('2026-11-11');store.snapshots.set('2026-11-10',{date:'2026-11-10',values:{...values,compliance:5000},totalCents:19000,version:1,updatedAt:Date.now()});
  const f=await openStandups(browser,390,1000,{url:'http://localhost/?view=general&date=2026-11-11',revenueStore:store});const {page}=f;
  await page.locator('#rf-update').click();assert.equal(new URL(page.url()).searchParams.get('revenue'),'edit');const link=page.url();
  await page.goBack();await page.waitForFunction(()=>document.querySelector('#rf-form').hidden);await page.goForward();await page.waitForFunction(()=>!document.querySelector('#rf-form').hidden);
  const fresh=await openStandups(browser,390,1000,{url:link,revenueStore:store});assert.equal(await fresh.page.locator('#rf-form').isVisible(),true);await fresh.page.close();
  await page.locator('#rf-done').click();await page.locator('.rf-history summary').click();assert.equal(new URL(page.url()).searchParams.get('revenue'),'history');
  await page.locator('#rf-history-rows a').first().click();await page.waitForFunction(()=>document.querySelector('#standupDate').value==='2026-11-10'&&document.querySelector('#rf-total').textContent==='$190');
  await page.goBack();await page.waitForFunction(()=>document.querySelector('#standupDate').value==='2026-11-11'&&document.querySelector('#rf-total').textContent==='$240');
  assert.deepEqual(f.errors,[]);
 }finally{await browser.close();}
});

test('Slack copy includes rich headings and nested lists, with clear plain-text and manual fallbacks',async()=>{
 const browser=await launch();try{for(const width of [390,1440]){
  const date='2026-01-02',store=seeded(date),{page,errors}=await openStandups(browser,width,1000,{url:'http://localhost/?view=general&date='+date,revenueStore:store});
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
   write:async items=>{window.copiedRevenue={};for(const type of items[0].types)window.copiedRevenue[type]=await(await items[0].getType(type)).text();},
   writeText:async text=>{window.copiedRevenue={'text/plain':text};},
  }}));
  await page.locator('#rf-slack').click();await page.waitForFunction(()=>document.querySelector('#rf-status').textContent.startsWith('Copied with formatting'));
  const copied=await page.evaluate(()=>window.copiedRevenue);assert.equal(copied['text/plain'],M.slack(date,values,100000));
  assert.equal(copied['text/plain'].split(String.fromCharCode(10))[0],'01/02/2026:');
  assert.match(copied['text/plain'],/nextcard: 4 subscriptions/);
  assert.match(copied['text/html'],/<strong>01\/02\/2026:<\/strong>/);
  const structure=await page.evaluate(html=>{const doc=new DOMParser().parseFromString(html,'text/html');return {bold:doc.querySelectorAll('strong').length,topItems:doc.querySelectorAll('body>ul>li').length,partners:[...doc.querySelectorAll('body>ul>li>ul>li')].map(el=>el.firstChild.textContent),bofaDetails:[...doc.querySelectorAll('body>ul>li>ul>li>ul>li')].map(el=>el.textContent),text:doc.body.textContent};},copied['text/html']);
  assert.equal(structure.bold,2);assert.equal(structure.topItems,3);assert.equal(structure.partners.length,3);assert.match(structure.partners[1],/^BOFA: \$80/);assert.deepEqual(structure.bofaDetails,['Acquisitions: 3 ($30)','Monthly payment: $50']);assert.match(structure.text,/nextcard: 4 subscriptions/);
  await page.evaluate(()=>{navigator.clipboard.write=async()=>{throw Error('Rich clipboard blocked');};});
  await page.locator('#rf-slack').click();await page.waitForFunction(()=>document.querySelector('#rf-status').textContent.startsWith('Copied as plain text'));
  assert.deepEqual(await page.evaluate(()=>window.copiedRevenue),{'text/plain':M.slack(date,values,100000)});
  await page.evaluate(()=>{navigator.clipboard.writeText=async()=>{throw Error('Clipboard denied');};});
  await page.locator('#rf-slack').click();await page.waitForFunction(()=>!document.querySelector('#rf-summary').hidden);
  assert.equal(await page.locator('#rf-summary').inputValue(),M.slack(date,values,100000));assert.match(await page.locator('#rf-status').textContent(),/Select and copy/);
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});

test('failed saves retain recovery data, block navigation and allow retry; conflicting snapshots keep a draft',async()=>{
 const browser=await launch();try{
  const store=seeded('2026-11-11');const f=await openStandups(browser,390,1000,{url:'http://localhost/?view=general&date=2026-11-11&revenue=edit',revenueStore:store});const {page,controls}=f;
  controls.failRevenueDraft=true;await page.locator('#rf-compliance').fill('999');await page.locator('.mobile-bottom-nav [data-mobile-nav=updates]').click();
  await page.waitForFunction(()=>document.querySelector('#personName').value==='General' && document.querySelector('#rf-status').textContent.includes('could not save'));
  assert.equal(await page.locator('#personName').inputValue(),'General');assert.equal(await page.locator('#rf-compliance').inputValue(),'999');assert.match(await page.locator('#rf-status').textContent(),/could not save/);
  controls.failRevenueDraft=false;await page.locator('#revenueRetry').click();await page.waitForFunction(()=>document.querySelector('#rf-status').textContent.startsWith('Draft saved'));
  controls.failRevenuePublish=true;await page.locator('#rf-save').click();await page.locator('#revenueReload').waitFor();assert.equal(await page.locator('#rf-compliance').inputValue(),'999');assert.equal(store.snapshots.get('2026-11-11').totalCents,24000);
  controls.failRevenuePublish=false;await page.locator('#revenueReload').click();await page.locator('#rf-save').click();await page.waitForFunction(()=>document.querySelector('#rf-status').textContent==='Update saved for the team.');
  assert.equal(store.snapshots.get('2026-11-11').values.compliance,99900);
  await page.getByRole('button',{name:'Next day',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#rf-asof').textContent.includes('no update'));
  assert.equal(await page.locator('#rf-total').textContent(),'$1.1k');assert.deepEqual(f.errors,[]);
 }finally{await browser.close();}
});

test('daily growth compares exact consecutive snapshots, labels gaps and restores the selected day', async()=>{
 const browser=await launch();
 try {
  const dates=['2026-11-02','2026-11-03','2026-11-06','2026-11-07'];
  const totals=[1000000,1000015,950000,950000];
  const store=seeded(dates[0]);
  dates.forEach((date,i)=>store.snapshots.set(date,{date,values:{...M.empty(),compliance:totals[i]},totalCents:totals[i],version:1,updatedAt:Date.now()}));
  for(const width of [320,1440]){
   const url='http://localhost/?view=general&date='+dates[3];
   const {page,errors}=await openStandups(browser,width,900,{url,revenueStore:store});
   const chart=page.locator('#revenueChart');
   assert.ok(await chart.isVisible());
   assert.deepEqual(await chart.locator('circle title').allTextContents(),[
    '$10,000 through Nov 2','$10,000.15 through Nov 3','$9,500 through Nov 6','$9,500 through Nov 7',
   ]);
   assert.equal(await page.locator('#rf-cumulative-detail').textContent(),'$9,500 through Nov 7');
   const bars=page.locator('.rf-growth-day');
   assert.equal(await bars.count(),3);
   assert.match(await bars.first().getAttribute('aria-label'),/\+\$0\.15$/);
   assert.match(await bars.nth(1).getAttribute('aria-label'),/3 days.*−\$500\.15$/);
   assert.equal(await bars.nth(1).locator('.rf-multiday[data-direction=down]').count(),1);
   assert.equal(await bars.last().locator('[data-direction=flat]').count(),1);
   const copied=await bars.first().getAttribute('href');
   await bars.first().click();
   await page.waitForFunction(()=>document.querySelector('#standupDate').value==='2026-11-03');
   await page.reload();await page.locator('.rf-growth-day[aria-current=date]').waitFor();
   assert.match(await page.locator('#rf-growth-detail').textContent(),/\+\$0\.15$/);
   assert.equal(await page.locator('#rf-cumulative-detail').textContent(),'$10,000.15 through Nov 3');
   await page.goBack();await page.waitForFunction(()=>document.querySelector('#standupDate').value==='2026-11-07');
   await page.goForward();await page.waitForFunction(()=>document.querySelector('#standupDate').value==='2026-11-03');
   const fresh=await openStandups(browser,width,900,{url:new URL(copied,url).href,revenueStore:store});
   assert.match(await fresh.page.locator('#rf-growth-detail').textContent(),/\+\$0\.15$/);
   await assertNoOverflow(page);assert.deepEqual(errors,[]);
   await fresh.page.close();await page.close();
  }
 } finally {await browser.close();}
});
