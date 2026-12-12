const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const {chromium,webkit}=require(process.env.STATEMENT_PLAYWRIGHT_PATH||'playwright');
for(const type of [chromium,webkit]){const executablePath=process.env[type.name()==='chromium'?'STATEMENT_CHROMIUM_EXECUTABLE':'STATEMENT_WEBKIT_EXECUTABLE'];if(executablePath){const launch=type.launch.bind(type);type.launch=options=>launch({...options,executablePath});}}
const token='a'.repeat(43),root=path.join(__dirname,'..');
function fixture(){return {title:'Bilt · September 2026',period:'Aug 18 – Sep 17, 2026',dueDate:'2026-10-12',balanceCents:14321,view:{filter:'all',search:''},viewVersion:0,rows:[{_id:'1',date:'2026-09-01',description:'EXAMPLE GROCER 123 MARKET STREET',amountCents:14321,kind:'purchase',page:2,version:0,note:''},{_id:'2',date:'2026-09-02',description:'EXAMPLE RENT',amountCents:100000,kind:'purchase',page:3,version:0,note:''},{_id:'3',date:'2026-09-02',description:'EXAMPLE RENT ADJUSTMENT',amountCents:-100000,kind:'credit',page:2,version:0,note:''}]};}
async function setup(browser,width=1280,height=900,sharedData){const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600});page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',e=>errors.push(e.message));const db=sharedData||fixture();db.fail=false;db.conflict=false;db.pdfRequests=0;db.delay=null;db.requests=[];
await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());if(url.hostname==='localhost'){const file=url.pathname.endsWith('/')?'index.html':path.basename(url.pathname);if(file.endsWith('.svg'))return route.fulfill({body:'<svg xmlns="http://www.w3.org/2000/svg"/>',contentType:'image/svg+xml'});return route.fulfill({body:await fs.readFile((url.pathname.includes('/assets/')?path.join(root,'../../../',url.pathname.slice(url.pathname.indexOf('/assets/')+1)):url.pathname.includes('/vendor/')?path.join(root,url.pathname.slice(url.pathname.indexOf('/vendor/')+1)):path.join(root,file))),contentType:(file.endsWith('.js')||file.endsWith('.mjs'))?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});}
if(url.hostname.endsWith('.convex.site')){db.pdfRequests++;assert.equal(req.headers()['x-statement-token'],token);assert.equal(url.search,'');if(db.sourceType==='csv')return route.fulfill({body:'Date,Description,Amount\n2026-09-01,Example,143.21',contentType:'text/csv'});return route.fulfill({body:await fs.readFile(path.join(root,'tests/fixtures/statement.pdf')),contentType:'application/pdf'});}
if(url.hostname.endsWith('.convex.cloud')){const {path:endpoint,args}=req.postDataJSON();assert.equal(args.token,token);if(db.revoked)return route.fulfill({json:{status:'error',errorMessage:'This statement link is unavailable.'}});if(endpoint.endsWith(':saveView')){db.viewRequests=(db.viewRequests||[]).concat([args]);if(db.beforeViewSave)await db.beforeViewSave(args);if(db.failView)return route.abort('failed');db.view={...args.view};db.viewVersion=(db.viewVersion||0)+1;return route.fulfill({json:{status:'success',value:{view:db.view,viewVersion:db.viewVersion}}});}if(endpoint.endsWith(':view'))return route.fulfill({json:{status:'success',value:{view:db.view||{filter:'unassigned',search:''},viewVersion:db.viewVersion||0}}});if(endpoint.endsWith(':review'))return route.fulfill({json:{status:'success',value:db}});db.requests.push(args);if(db.beforeSave)await db.beforeSave(args);if(db.delay)await db.delay;if(db.fail)return route.abort('failed');const row=db.rows.find(r=>r._id===args.id);if(db.conflict||row.version!==args.expectedVersion)return route.fulfill({json:{status:'error',errorMessage:'This charge changed on another device. Refresh and review it before saving again.'}});Object.assign(row,{allocation:args.allocation,ignored:args.ignored??row.ignored,note:args.note,version:row.version+1});return route.fulfill({json:{status:'success',value:{version:row.version}}});}return route.abort();});
await page.goto('http://localhost/tools/payments/statements/#'+token);await page.locator('.row').first().waitFor();return {page,db,errors};}
async function choose(page,id,label){await page.locator('#'+id+'-trigger').click();await page.locator('#'+id+'-panel input').fill(label);await page.locator('#'+id+'-panel').getByRole('option',{name:label,exact:true}).click();}
async function assignFilter(page,person){await page.locator('#open-filters').click();await choose(page,'filter-assignment',person[0].toUpperCase()+person.slice(1));await page.locator('#apply-filters').click();}
for(const browserType of [chromium,webkit])test(`${browserType.name()}: labels, exact splits, PDF, CSV, filter and phone layout`,async()=>{const browser=await browserType.launch();try{for(const width of [1280,390]){const {page,db,errors}=await setup(browser,width);assert.equal(await page.locator('#unassigned-total').textContent(),'$143.21');await page.locator('[data-id="1"] [data-label="parents"]').click();await page.waitForFunction(()=>document.getElementById('parents-total').textContent==='$143.21');await page.getByRole('button',{name:'Unassigned',exact:true}).click();assert.equal(await page.locator('.row').count(),2);await page.getByRole('button',{name:'All items',exact:true}).click();await page.locator('[data-id="1"] summary').click();await page.locator('[data-id="1"]').getByRole('button',{name:'Split / note'}).click();await page.locator('#split-parents').fill('100.00');await page.locator('#split-john').fill('43.20');await page.locator('#edit-save').click();assert.match(await page.locator('#edit-error').textContent(),/add up/);await page.locator('#split-john').fill('43.21');await page.locator('#edit-note').fill('Shared groceries');await page.locator('#edit-save').click();await page.locator('#edit-dialog').waitFor({state:'hidden'});assert.equal(await page.locator('#parents-total').textContent(),'$100.00');assert.equal(await page.locator('#john-total').textContent(),'$43.21');await page.locator('[data-id="3"] [data-label="john"]').click();await page.waitForFunction(()=>document.getElementById('john-total').textContent==='-$956.79');await page.locator('#show-pdf').click();await page.locator('#pdf-open').waitFor();assert.equal(db.pdfRequests,1);await page.waitForFunction(()=>document.getElementById('pdf-canvas').width>0);assert.ok((await page.locator('#pdf-open').getAttribute('href')).startsWith('blob:'));await page.getByRole('button',{name:'Next PDF page'}).click();await page.waitForFunction(()=>document.getElementById('pdf-counter').textContent.startsWith('2 / 3'));await page.getByRole('button',{name:'Zoom in',exact:true}).click();await page.waitForFunction(()=>document.getElementById('pdf-counter').textContent.includes('150%'));await page.getByRole('button',{name:'Zoom out',exact:true}).click();await page.waitForFunction(()=>{const c=document.getElementById('pdf-canvas');if(!c.width)return false;const pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<pixels.length;i+=4)if(pixels[i]<100&&pixels[i+3]>0)return true;return false;},{},{timeout:10000});await page.screenshot({path:`/private/tmp/statement-${browserType.name()}-${width}-pdf.png`,fullPage:true});await page.locator('#close-pdf').click();await page.screenshot({path:`/private/tmp/statement-${browserType.name()}-${width}.png`,fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.locator('.reconciliation summary').click();const download=page.waitForEvent('download');await page.locator('#export').click();assert.equal((await download).suggestedFilename(),'statement-split.csv');assert.deepEqual(errors,[]);await page.close();}}finally{await browser.close();}});
test('failed and conflicting saves preserve confirmed totals, block duplicate writes, and show actionable error',async()=>{const browser=await chromium.launch();try{const {page,db}=await setup(browser);db.fail=true;await page.locator('[data-id="1"] [data-label="parents"]').click();await page.waitForFunction(()=>document.getElementById('save-status').classList.contains('error'));assert.equal(await page.locator('#parents-total').textContent(),'$0.00');db.fail=false;db.conflict=true;await page.locator('[data-id="1"] [data-label="john"]').click();await page.waitForFunction(()=>document.getElementById('save-status').textContent.includes('changed on another'));assert.equal(await page.locator('#john-total').textContent(),'$0.00');db.conflict=false;let finish;db.delay=new Promise(r=>finish=r);await page.locator('[data-id="1"] [data-label="john"]').click();assert.equal(await page.locator('[data-id="1"] [data-label="parents"]').isDisabled(),false);assert.equal(await page.locator('#john-total').textContent(),'$143.21');finish();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');db.revoked=true;await page.reload();await page.waitForFunction(()=>document.getElementById('status').textContent.includes('unavailable'));assert.equal(await page.locator('#review').isVisible(),false);}finally{await browser.close();}});
test('owner library signs in separately and can disable a shared link',async()=>{const browser=await chromium.launch();try{const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));let revoked=false;await page.addInitScript(()=>{const session={id:'owner',getToken:async()=> 'mock-owner-token'};window.Clerk={session,load:async()=>{},addListener(fn){fn({session:this.session});},unmountSignIn(){},mountSignIn(node){node.textContent='Sign in';}};});await page.route('**/*',async route=>{const url=new URL(route.request().url());if(url.hostname==='localhost'){const file=url.pathname.endsWith('/')?'index.html':path.basename(url.pathname);if(file.endsWith('.svg'))return route.abort();return route.fulfill({body:await fs.readFile((url.pathname.includes('/assets/')?path.join(root,'../../../',url.pathname.slice(url.pathname.indexOf('/assets/')+1)):url.pathname.includes('/vendor/')?path.join(root,url.pathname.slice(url.pathname.indexOf('/vendor/')+1)):path.join(root,file))),contentType:(file.endsWith('.js')||file.endsWith('.mjs'))?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});}if(url.hostname.startsWith('clerk.'))return route.fulfill({body:'',contentType:'text/javascript'});if(url.hostname.endsWith('.convex.cloud')){assert.equal(route.request().headers().authorization,'Bearer mock-owner-token');const body=route.request().postDataJSON();if(body.path.endsWith(':revoke'))revoked=true;return route.fulfill({json:{status:'success',value:body.path.endsWith(':list')?[{_id:'s1',title:'Sample statement',period:'Example period',token,enabled:!revoked}]:null}});}return route.abort();});await page.goto('http://localhost/');await page.getByRole('link',{name:'Open review'}).waitFor();page.on('dialog',d=>d.accept());await page.getByRole('button',{name:'Disable link'}).click();await page.getByText('Link disabled').waitFor();assert.equal(revoked,true);assert.deepEqual(errors,[]);}finally{await browser.close();}});

for(const browserType of [chromium,webkit])test(`${browserType.name()}: mobile details, touch targets, sticky progress and full-screen PDF`,async()=>{
 const browser=await browserType.launch();try{for(const width of [320,390,430]){const height=width===320?667:844;const {page,errors}=await setup(browser,width,height);
 assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex,nofollow,noarchive');
 assert.equal(await page.locator('[data-id="1"] .merchant').textContent(),'EXAMPLE GROCER');
 assert.equal(await page.locator('[data-id="1"] .full-description').isVisible(),false);
 const buttons=await page.locator('[data-id="1"] .label-button').evaluateAll(nodes=>nodes.map(n=>({width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height})));
 assert.ok(buttons.every(b=>b.height>=48));assert.ok(Math.max(...buttons.map(b=>b.width))-Math.min(...buttons.map(b=>b.width))<1);
 await page.locator('[data-id="1"] summary').click();assert.equal(await page.locator('[data-id="1"] .full-description').textContent(),'EXAMPLE GROCER 123 MARKET STREET');
 await page.locator('[data-id="1"] [data-label="parents"]').click();await page.waitForFunction(()=>document.getElementById('parents-total').textContent==='$143.21');
 assert.equal(await page.locator('[data-id="1"] details').getAttribute('open'),'');
 await page.locator('[data-id="1"] .source').click();await page.locator('#pdf-controls').waitFor();
 assert.equal(await page.locator('#pdf-dialog').evaluate(n=>n.open),true);
 const box=await page.locator('#pdf-dialog').boundingBox();assert.ok(box.x===0&&box.y===0&&Math.abs(box.width-width)<1&&Math.abs(box.height-height)<1);
 await page.getByRole('button',{name:'Next PDF page'}).click();await page.waitForFunction(()=>document.getElementById('pdf-counter').textContent.startsWith('3 / 3'));
 await page.screenshot({path:`/private/tmp/statement-mobile-${browserType.name()}-${width}-viewer.png`});await page.getByRole('button',{name:'Back to charges',exact:true}).click();assert.equal(await page.locator('#pdf-dialog').evaluate(n=>n.open),false);
 assert.equal(await page.locator('#parents-total').textContent(),'$143.21');
 await page.locator('#show-pdf').click();await page.locator('#pdf-controls').waitFor();await page.keyboard.press('Escape');assert.equal(await page.locator('#pdf-dialog').evaluate(n=>n.open),false);
 await page.locator('footer').scrollIntoViewIfNeeded();const bar=await page.locator('.review-progress').boundingBox();assert.ok(bar.y>=-1&&bar.y<3);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.close();}
 }finally{await browser.close();}
});

for(const browserType of [chromium,webkit])test(`${browserType.name()}: slow saves are instant, keep DOM stable and serialize latest intent per charge`,async()=>{
 const browser=await browserType.launch();try{const {page,db,errors}=await setup(browser,390);let release;const gate=new Promise(r=>release=r);db.beforeSave=args=>args.id==='1'&&args.expectedVersion===0?gate:Promise.resolve();
 await page.locator('[data-id="1"] summary').click();
 await page.evaluate(()=>{window.originalCard=document.querySelector('[data-id="1"]');window.originalButton=window.originalCard.querySelector('[data-label="parents"]');});
 await page.locator('[data-id="1"] [data-label="parents"]').click();
 assert.equal(await page.locator('#parents-total').textContent(),'$143.21');assert.match(await page.locator('#save-status').textContent(),/Saving/);
 assert.equal(db.rows[0].allocation,undefined);
 assert.ok(await page.evaluate(()=>window.originalCard===document.querySelector('[data-id="1"]')&&window.originalButton===document.querySelector('[data-id="1"] [data-label="parents"]')));
 await page.locator('[data-id="1"] [data-label="john"]').click();
 await page.locator('[data-id="1"] [data-label="other"]').click();
 await page.locator('[data-id="1"] .clear-row').click();
 assert.equal(await page.locator('#unassigned-total').textContent(),'$143.21');
 await page.locator('[data-id="2"] [data-label="parents"]').click();
 await page.waitForFunction(()=>document.querySelector('[data-id="2"] .edit-row').disabled===false);
 assert.equal(db.rows[1].allocation.parents,100000);assert.equal(db.requests.filter(r=>r.id==='1').length,1);
 release();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');
 assert.equal(db.rows[0].allocation,null);assert.deepEqual(db.requests.filter(r=>r.id==='1').map(r=>r.expectedVersion),[0,1]);
 assert.ok(await page.evaluate(()=>window.originalCard===document.querySelector('[data-id="1"]')));assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('a later failed queued save restores the last acknowledged label and keeps a warning',async()=>{
 const browser=await chromium.launch();try{const {page,db}=await setup(browser);let release;const gate=new Promise(r=>release=r);db.beforeSave=async args=>{if(args.expectedVersion===0)await gate;else db.fail=true;};
 await page.locator('[data-id="1"] [data-label="parents"]').click();await page.locator('[data-id="1"] [data-label="john"]').click();
 assert.equal(await page.locator('#john-total').textContent(),'$143.21');release();
 await page.waitForFunction(()=>document.getElementById('save-status').classList.contains('error')&&!document.getElementById('save-status').textContent.includes('Saving'));
 assert.equal(await page.locator('#parents-total').textContent(),'$143.21');assert.equal(await page.locator('#john-total').textContent(),'$0.00');assert.equal(db.rows[0].version,1);
 assert.match(await page.locator('#save-status').textContent(),/Could not confirm/);
 }finally{await browser.close();}
});

for(const browserType of [chromium,webkit])test(`${browserType.name()}: Jevin, legacy splits, mobile editor, filters and CSV stay consistent`,async()=>{
 const browser=await browserType.launch();try{for(const width of [320,390,430,768,1280]){
  const {page,db,errors}=await setup(browser,width,844);
  db.rows[0].allocation={parents:14321,john:0,other:0};
  await page.reload();await page.locator('.row').first().waitFor();
  assert.equal(await page.locator('#parents-total').textContent(),'$143.21');
  assert.equal(await page.locator('#jevin-total').textContent(),'$0.00');
  const fills=await page.locator('.summary-card').evaluateAll(cards=>cards.map(card=>getComputedStyle(card).backgroundColor));
  assert.deepEqual(fills,['rgb(238, 232, 248)','rgb(227, 235, 255)','rgb(228, 242, 242)','rgb(238, 240, 244)','rgb(248, 241, 223)']);
  assert.equal(await page.locator('[data-id="1"] [data-label="parents"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-id="1"] [data-label="parents"]').evaluate(button=>getComputedStyle(button).backgroundColor),fills[0]);
  const buttons=await page.locator('[data-id="1"] .label-button').evaluateAll(nodes=>nodes.map(n=>({text:n.textContent,width:n.getBoundingClientRect().width,height:n.getBoundingClientRect().height,y:n.getBoundingClientRect().y})));
  assert.deepEqual(buttons.map(b=>b.text),['Parents','John','Jevin','Other']);
  assert.ok(buttons.every(b=>b.height>=46&&b.width>=44));
  assert.ok(buttons.every(b=>Math.abs(b.width-buttons[0].width)<=1&&b.y===buttons[0].y));
  const filters=await page.locator('.scope-tabs button').evaluateAll(nodes=>nodes.map(n=>({x:n.getBoundingClientRect().x,right:n.getBoundingClientRect().right,height:n.getBoundingClientRect().height})));
  assert.equal(filters.length,3);assert.ok(filters.every(b=>b.x>=0&&b.right<=width&&b.height>=44));
  await page.locator('[data-id="1"] summary').click();await page.locator('[data-id="1"] .edit-row').click();
  assert.equal(await page.locator('#split-jevin').inputValue(),'0.00');
  assert.ok(await page.locator('#edit-dialog').evaluate(n=>n.scrollWidth<=n.clientWidth));
  await page.locator('#split-parents').fill('100.00');await page.locator('#split-jevin').fill('43.21');await page.locator('#edit-note').fill('=confirm shared groceries');
  await page.screenshot({path:`/private/tmp/statement-jevin-${browserType.name()}-${width}-editor.png`});
  await page.locator('#edit-save').click();await page.locator('#edit-dialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('#jevin-total').textContent(),'$43.21');
  assert.equal(await page.locator('#john-total').textContent(),'$0.00');
  await assignFilter(page,'jevin');assert.equal(await page.locator('.row').count(),1);
  assert.deepEqual(await page.locator('[data-id="1"] .split-text dt').allTextContents(),['Parents','Jevin']);
  assert.deepEqual(await page.locator('[data-id="1"] .split-text dd').allTextContents(),['$100.00','$43.21']);
  assert.equal(await page.locator('[data-id="1"] .row-actions').isVisible(),false);
  await page.locator('[data-id="1"]').getByRole('button',{name:'Edit split',exact:true}).click();
  await page.locator('#split-parents').fill('0.00');
  await page.locator('#split-jevin').fill('143.21');
  await page.locator('#edit-save').click();
  await page.locator('#edit-dialog').waitFor({state:'hidden'});
  assert.equal(db.rows[0].allocation.jevin,14321);assert.equal(db.rows[0].allocation.parents,0);
  await page.locator('[data-filter="all"]').click();
  await page.locator('[data-id="3"] [data-label="jevin"]').click();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');
  assert.equal(await page.locator('#jevin-total').textContent(),'-$856.79');
  await page.locator('.reconciliation summary').click();const downloading=page.waitForEvent('download');await page.locator('#export').click();
  const csv=await fs.readFile(await (await downloading).path(),'utf8');
  assert.ok(csv.includes('"Parents","John","Jevin","Other","Unassigned","Note"'));
  assert.ok(csv.includes('"0.00","0.00","143.21","0.00","","\'=confirm shared groceries"'));
  for(const line of csv.trim().split('\r\n'))assert.equal(line.split(',').length,12);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  await page.locator('.reconciliation summary').click();await page.evaluate(()=>scrollTo(0,0));
  await page.screenshot({path:`/private/tmp/statement-jevin-${browserType.name()}-${width}.png`});await page.close();
 }}finally{await browser.close();}
});

for(const browserType of [chromium,webkit])test(`${browserType.name()}: unassigned opens automatically, clears only confirmed rows, and remains selected when finished`,async()=>{
 const browser=await browserType.launch();try{for(const width of [320,390,1280]){
  const {page,db,errors}=await setup(browser,width,844);delete db.view;
  db.rows[0].allocation={parents:14321,john:0,other:0};await page.reload();await page.locator('.row').first().waitFor();
  assert.equal(await page.locator('[data-filter="unassigned"]').getAttribute('aria-pressed'),'true');assert.equal(await page.locator('.row').count(),2);
  let release;db.delay=new Promise(r=>release=r);
  await page.locator('[data-id="2"] [data-label="parents"]').click();
  assert.equal(await page.locator('[data-id="2"]').count(),1);assert.match(await page.locator('#save-status').textContent(),/Saving/);
  release();db.delay=null;await page.waitForFunction(()=>document.querySelectorAll('.row').length===1);
  assert.equal(await page.locator('[data-id="2"]').count(),0);
  await page.locator('[data-id="3"] [data-label="parents"]').click();await page.waitForFunction(()=>document.querySelectorAll('.row').length===0);
  assert.equal(await page.locator('[data-filter="unassigned"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('#progress').textContent(),'All items assigned');
  await page.locator('[data-filter="all"]').click();await page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');await page.locator('[data-id="1"] summary').click();await page.locator('[data-id="1"] .clear-row').click();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');await page.locator('[data-filter="unassigned"]').click();await page.waitForFunction(()=>document.querySelectorAll('.row').length===1);assert.equal(await page.locator('[data-filter="unassigned"]').getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-id="1"]').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:`/private/tmp/statement-shared-${browserType.name()}-${width}.png`});await page.close();
 }}finally{await browser.close();}
});

for(const browserType of [chromium,webkit])test(`${browserType.name()}: filter and search autosave across visitors and new pages do not overwrite them`,async()=>{
 const browser=await browserType.launch();try{
  const {page,db,errors}=await setup(browser,390,844);db.rows[0].allocation={parents:14321,john:0,other:0};
  await page.reload();await page.locator('.row').first().waitFor();
  const first=await setup(browser,390,844,db);
  assert.equal(await page.locator('#save-view').count(),0);assert.equal(db.viewRequests?.length||0,0);
  await assignFilter(page,'parents');await page.locator('#search').fill('GROCER');
  await page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');
  assert.equal(db.view.filter,'parents');assert.equal(db.view.search,'GROCER');assert.equal(db.requests.length,0);
  // Already-open visitors receive the view automatically from the lightweight poll.
  await first.page.waitForFunction(()=>!!document.querySelector('[aria-label="Remove Parents filter"]'));
  assert.equal(await first.page.locator('#search').inputValue(),'GROCER');assert.equal(await first.page.locator('.row').count(),1);
  const writes=db.viewRequests.length,next=await setup(browser,320,844,db);
  assert.equal(await next.page.getByRole('button',{name:'Remove Parents filter',exact:true}).count(),1);assert.equal(await next.page.locator('#search').inputValue(),'GROCER');
  assert.equal(db.viewRequests.length,writes);
  await first.page.locator('[data-filter="unassigned"]').click();await first.page.locator('#search').fill('');
  await first.page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');
  assert.equal(db.view.filter,'unassigned');assert.equal(db.view.search,'');
  await next.page.reload();await next.page.locator('.row').first().waitFor();assert.equal(await next.page.locator('.row').count(),2);
  await next.page.locator('[data-id="2"] [data-label="parents"]').click();await next.page.waitForFunction(()=>document.querySelectorAll('.row').length===1);
  await next.page.locator('[data-id="3"] [data-label="parents"]').click();await next.page.waitForFunction(()=>document.querySelectorAll('.row').length===0);
  assert.equal(await next.page.locator('[data-filter="unassigned"]').getAttribute('aria-pressed'),'true');assert.equal(db.view.filter,'unassigned');
  await next.page.getByText('All items are assigned. Choose All items to review them.',{exact:true}).waitFor();
  await next.page.locator('[data-filter="all"]').click();await next.page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');
  await page.waitForFunction(()=>document.querySelectorAll('.row').length===3);assert.equal(await page.locator('[data-filter="all"]').getAttribute('aria-pressed'),'true');
  assert.ok(await next.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);assert.deepEqual(first.errors,[]);assert.deepEqual(next.errors,[]);
  await next.page.evaluate(()=>scrollTo(0,0));await next.page.screenshot({path:`/private/tmp/statement-autosaved-${browserType.name()}-320.png`});
  await page.close();await first.page.close();await next.page.close();
 }finally{await browser.close();}
});

test('rapid view changes serialize the latest intent and failed autosaves retry without losing it',async()=>{
 const browser=await chromium.launch();try{
  const {page,db,errors}=await setup(browser,390);let release;
  const gate=new Promise(r=>release=r);db.beforeViewSave=async()=>{if(db.viewRequests.length===1)await gate;};
  await assignFilter(page,'parents');await assignFilter(page,'jevin');await page.locator('#search').fill('rent');
  assert.equal(db.viewRequests.length,1);assert.equal(await page.getByRole('button',{name:'Remove Jevin filter',exact:true}).count(),1);
  release();await page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');
  assert.equal(db.view.filter,'jevin');assert.equal(db.view.search,'rent');assert.equal(db.viewRequests.length,2);
  db.failView=true;await page.locator('[data-filter="all"]').click();await page.locator('#search').fill('groceries');
  await page.getByText('View could not sync. Retrying automatically…',{exact:true}).waitFor();
  assert.equal(await page.locator('#search').inputValue(),'groceries');assert.equal(await page.locator('[data-filter="all"]').getAttribute('aria-pressed'),'true');
  assert.equal(db.view.filter,'jevin');db.failView=false;
  await page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');assert.equal(db.view.filter,'all');assert.equal(db.view.search,'groceries');
  assert.equal(db.requests.length,0);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

for(const browserType of [chromium,webkit])test(`${browserType.name()}: CSV sessions use the existing person labels and show net activity`,async()=>{
 const browser=await browserType.launch();try{
 for(const width of [1280,390]){
  const source={...fixture(),sourceType:'csv',sourceName:'activity.csv',dueDate:''};const {page,db,errors}=await setup(browser,width,900,source);
  assert.equal(await page.locator('#balance-label').textContent(),'Net imported activity');assert.equal(await page.locator('#due-date').textContent(),'Due date not provided');
  assert.ok((await page.locator('#reconciliation-help').textContent()).includes('no opening balance'));
  await page.locator('[data-id="1"] [data-label="jevin"]').click();await page.waitForFunction(()=>document.getElementById('jevin-total').textContent==='$143.21');
  assert.equal(db.rows[0].allocation.jevin,14321);
  const downloadEvent=page.waitForEvent('download');await page.locator('#show-pdf').click();const download=await downloadEvent;assert.equal(download.suggestedFilename(),'activity.csv');
  assert.equal(await page.locator('#pdf-panel').isVisible(),false);assert.deepEqual(errors,[]);
  await page.screenshot({path:`/private/tmp/csv-statement-${browserType.name()}-${width}.png`,fullPage:true});await page.close();
 }
 }finally{await browser.close();}
});

for(const browserType of [chromium,webkit])test(`${browserType.name()}: clicking the selected person clears charges and credits while preserving notes`,async()=>{
 const browser=await browserType.launch();try{
  const source=fixture();source.rows[0].note='Keep this context';const {page,db,errors}=await setup(browser,390,844,source);
  const selected=page.locator('[data-id="1"] [data-label="john"]');
  await selected.click();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');
  assert.equal(await selected.getAttribute('aria-pressed'),'true');
  await selected.click();assert.equal(await selected.getAttribute('aria-pressed'),'false');
  await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');
  assert.equal(db.rows[0].allocation,null);assert.equal(db.rows[0].note,'Keep this context');assert.equal(await page.locator('#john-total').textContent(),'$0.00');
  const credit=page.locator('[data-id="3"] [data-label="parents"]');await credit.click();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');
  await credit.click();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');assert.equal(db.rows[2].allocation,null);
  let release;db.delay=new Promise(r=>release=r);await selected.click();await selected.click();assert.equal(await selected.getAttribute('aria-pressed'),'false');
  release();db.delay=null;await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');assert.equal(db.rows[0].allocation,null);
  await page.reload();await page.locator('.row').first().waitFor();assert.equal(await page.locator('[data-id="1"] [data-label="john"]').getAttribute('aria-pressed'),'false');assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
for(const browserType of [chromium,webkit])test(`${browserType.name()}: ignored rows persist, exclude amounts, restore labels and support direct filters and history`,async()=>{
 const browser=await browserType.launch();try{for(const width of [390,1280]){
 const {page,db,errors}=await setup(browser,width,844);
 await page.locator('#charges-view').click();
 await page.locator('[data-id="1"] [data-label="parents"]').click();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');
 await page.locator('[data-id="1"] details').evaluate(n=>n.open=true);await page.locator('[data-id="1"] .ignore-row').click();await page.waitForFunction(()=>document.getElementById('save-status').textContent==='All changes saved');
 assert.equal(db.rows[0].ignored,true);assert.equal(db.rows[0].allocation.parents,14321);assert.equal(await page.locator('#parents-total').textContent(),'$0.00');assert.equal(await page.locator('#unassigned-total').textContent(),'$0.00');assert.match(await page.locator('#progress').textContent(),/2 items left/);assert.match(await page.locator('#ignored-summary').textContent(),/1 ignored item · \$143.21/);
 await page.locator('[data-filter="unassigned"]').click();assert.equal(await page.locator('.row').count(),2);
 await page.locator('[data-filter="ignored"]').click();await page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');assert.equal(await page.locator('.row').count(),1);assert.ok(page.url().includes('view=ignored'));
 await page.reload();await page.locator('.ignore-row').waitFor({state:'attached'});assert.equal(await page.locator('.row').count(),1);assert.equal(await page.locator('[data-id="1"] [data-label="parents"]').isDisabled(),true);
 await page.screenshot({path:`/private/tmp/statement-ignore-${browserType.name()}-${width}.png`,fullPage:true});
 const copiedUrl=page.url(),fresh=await setup(browser,width,844,db);await fresh.page.goto(copiedUrl);await fresh.page.locator('.ignore-row').waitFor({state:'attached'});assert.equal(await fresh.page.locator('[data-filter="ignored"]').getAttribute('aria-pressed'),'true');assert.equal(await fresh.page.locator('.row').count(),1);await fresh.page.close();
 await page.locator('.reconciliation summary').click();const exporting=page.waitForEvent('download');await page.locator('#export').click();const csv=await fs.readFile(await (await exporting).path(),'utf8');assert.ok(csv.includes('"Ignored amount"'));assert.ok(csv.includes('"143.21","","","","","","","2","143.21"'));await page.locator('.reconciliation summary').click();

 await page.locator('[data-id="1"] details').evaluate(n=>n.open=true);await page.locator('[data-id="1"] .ignore-row').click();await page.waitForFunction(()=>document.querySelectorAll('.row').length===0);assert.equal(await page.locator('#parents-total').textContent(),'$143.21');assert.equal(db.rows[0].ignored,false);
 await page.locator('[data-filter="all"]').click();await page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');await page.goBack();await page.waitForFunction(()=>document.querySelector('[data-filter="ignored"]').getAttribute('aria-pressed')==='true');await page.waitForFunction(()=>document.getElementById('view-status').textContent==='View saved');await page.goForward();await page.locator('.row').first().waitFor();assert.equal(await page.locator('.row').count(),3);
 db.fail=true;await page.locator('[data-id="1"] details').evaluate(n=>n.open=true);await page.locator('[data-id="1"] .ignore-row').click();await page.waitForFunction(()=>document.getElementById('save-status').classList.contains('error'));assert.equal(await page.locator('#parents-total').textContent(),'$143.21');assert.equal(db.rows[0].ignored,false);
 assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.close();
 }}finally{await browser.close();}
});

test('statement reconciliation separates charges from carried balances and payments; totals views survive links and navigation',async()=>{
 const browser=await chromium.launch();
 try{for(const width of [1280,390,320]){
  const db=fixture();db.balanceCents=13321;
  db.rows[0].allocation={parents:14321,john:0,other:0};
  db.rows[1].allocation={parents:0,john:100000,other:0};
  db.rows[2].allocation={parents:0,john:-100000,other:0};
  db.rows.push({_id:'opening',date:'2026-08-18',kind:'opening',description:'Previous balance',amountCents:5000,allocation:{parents:2000,john:3000,other:0},note:'Prior statement split already reviewed. No new spending.',version:0,page:1});
  db.rows.push({_id:'payment',date:'2026-09-10',kind:'payment',description:'Card payment',amountCents:-6000,allocation:{parents:-2000,john:-4000,other:0},note:'',version:0,page:2});
  const before=JSON.stringify(db.rows);
  const {page,errors}=await setup(browser,width,900,db);
  await page.locator('#charges-view').click();
  assert.equal(await page.locator('#totals-title').textContent(),'Purchase history');
  assert.equal(await page.locator('#parents-total').textContent(),'$143.21');
  assert.equal(await page.locator('#john-total').textContent(),'$0.00');
  assert.match(await page.locator('#statement-equation').textContent(),/\$143.21.*\$50.00.*-\$60.00.*\$133.21/);
  assert.match(await page.locator('#prior-context').textContent(),/already reviewed/);
  assert.match(await page.locator('#statement-math-status').textContent(),/arithmetic matches/);
  await page.locator('#balances-view').click();
  assert.ok(!page.url().includes('totals=charges'));
  assert.equal(await page.locator('#john-total').textContent(),'-$10.00');
  assert.match(await page.locator('#allocation-check').textContent(),/Ready to collect/);
  const copied=page.url();await page.reload();await page.locator('.row').first().waitFor();
  assert.equal(await page.locator('#john-total').textContent(),'-$10.00');
  const fresh=await setup(browser,width,900,db);await fresh.page.goto(copied);await fresh.page.locator('.row').first().waitFor();
  assert.equal(await fresh.page.locator('#john-total').textContent(),'-$10.00');await fresh.page.close();
  await page.locator('#charges-view').click();assert.equal(await page.locator('#john-total').textContent(),'$0.00');
  await page.goBack();assert.equal(await page.locator('#john-total').textContent(),'-$10.00');
  await page.goForward();assert.equal(await page.locator('#john-total').textContent(),'$0.00');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:`/private/tmp/statement-reconciliation-${width}.png`,fullPage:true});
  assert.equal(db.requests.length,0);assert.equal(JSON.stringify(db.rows),before);assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});

test('ignored payments and cancelling unassigned items cannot claim fully allocated balance',async()=>{
 const browser=await chromium.launch();
 try{
  const db=fixture();db.balanceCents-=1000;
  db.rows.push({_id:'payment',date:'2026-09-10',kind:'payment',description:'Payment',amountCents:-1000,ignored:true,note:'',version:0,page:2});
  const {page}=await setup(browser,390,900,db);
  await page.locator('#balances-view').click();
  assert.match(await page.locator('#allocation-check').textContent(),/4 items to assign · \$133\.21 net unassigned/);
  assert.ok(!(await page.locator('#allocation-check').textContent()).includes('Ready to collect'));
  assert.match(await page.locator('#statement-math-status').textContent(),/arithmetic matches/);
  await page.close();
 }finally{await browser.close();}
});


test('To collect is the default, carries prior shares, deducts payments and keeps unassigned credits provisional',async()=>{
 const browser=await chromium.launch();
 try {for(const width of [1280,390,320]){
  const db=fixture();db.balanceCents=69950;
  db.rows=[
   {_id:'prior',kind:'opening',date:'2026-08-18',description:'Prior balance',amountCents:9950,collectionAllocation:{parents:5000,john:5000,other:0},collectionNote:'Prior split with an unassigned credit.',ignored:true,note:'Prior context',version:0,page:1},
   {_id:'old-payment',kind:'payment',date:'2026-09-02',description:'Prior balance paid',amountCents:-10000,allocation:{parents:-5000,john:-5000,other:0},note:'',version:0,page:2},
   {_id:'purchase',kind:'purchase',date:'2026-09-03',description:'Reimbursed purchase',amountCents:100000,allocation:{john:100000,parents:0,other:0},note:'Reimbursed; remains John purchase',version:0,page:2},
   {_id:'paid',kind:'payment',date:'2026-09-04',description:'Already covered',amountCents:-30000,allocation:{john:-30000,parents:0,other:0},note:'',version:0,page:2},
  ];
  const before=JSON.stringify(db.rows);const {page,errors}=await setup(browser,width,900,db);
  assert.equal(await page.locator('#totals-title').textContent(),'To collect · provisional');
  assert.equal(await page.locator('#john-total').textContent(),'$700.00');
  assert.equal(await page.locator('#parents-total').textContent(),'$0.00');
  assert.equal(await page.locator('#unassigned-total').textContent(),'-$0.50');
  await page.locator('[data-filter="unassigned"]').click();assert.equal(await page.locator('.row').count(),1);assert.equal(await page.locator('.row').getAttribute('data-id'),'prior');
  await page.locator('[data-filter="all"]').click();
  assert.match(await page.locator('#allocation-check').textContent(),/1 item to assign · -\$0\.50 net unassigned/);
  const attentionFill=await page.locator('#allocation-check').evaluate(note=>getComputedStyle(note).backgroundColor);
  assert.equal(attentionFill,'rgb(248, 241, 223)');
  await page.locator('#charges-view').click();assert.equal(await page.locator('#john-total').textContent(),'$1,000.00');
  assert.match(page.url(),/totals=charges/);const copied=page.url();await page.reload();await page.locator('.row').first().waitFor();
  assert.equal(await page.locator('#john-total').textContent(),'$1,000.00');
  const fresh=await setup(browser,width,900,db);await fresh.page.goto(copied);await fresh.page.locator('.row').first().waitFor();assert.equal(await fresh.page.locator('#john-total').textContent(),'$1,000.00');await fresh.page.close();
  await page.locator('#balances-view').click();assert.equal(await page.locator('#john-total').textContent(),'$700.00');
  await page.goBack();assert.equal(await page.locator('#john-total').textContent(),'$1,000.00');
  await page.goForward();assert.equal(await page.locator('#john-total').textContent(),'$700.00');
  assert.equal(JSON.stringify(db.rows),before);assert.equal(db.requests.length,0);assert.deepEqual(errors,[]);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:`/private/tmp/statement-collect-${width}.png`,fullPage:true});await page.close();
 }}finally{await browser.close();}
});

test('older activity links open the full review after sign-in and preserve the selected view',async()=>{
 const browser=await chromium.launch();
 try{
  const oldToken='c'.repeat(43), url='http://localhost/tools/payments/statements/';
  for(const width of [1280,390]){
   const page=await browser.newPage({viewport:{width,height:900},isMobile:width<600,hasTouch:width<600});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
    const session={id:'owner',getToken:async()=> 'mock-owner-token'};
    window.Clerk={
     session:sessionStorage.getItem('signed-in')?session:null,
     load:async()=>{},addListener(listener){this.listener=listener;},unmountSignIn(){},
     mountSignIn(node,options){
      const signIn=document.createElement('button');
      signIn.textContent='Test sign-in';
      signIn.onclick=()=>{
       if(options.forceRedirectUrl!==location.href) throw Error('Sign-in lost its destination');
       sessionStorage.setItem('signed-in','yes');
       this.session=session;this.listener({session});
      };
      node.replaceChildren(signIn);
     },
    };
   });
   await page.route('**/*',async route=>{
    const req=route.request(), requestUrl=new URL(req.url());
    if(requestUrl.hostname==='localhost'){
     const file=requestUrl.pathname.endsWith('/')?'index.html':path.basename(requestUrl.pathname);
     if(file.endsWith('.svg'))return route.abort();
     const relative=requestUrl.pathname.includes('/assets/')?path.join(root,'../../../',requestUrl.pathname.slice(requestUrl.pathname.indexOf('/assets/')+1)):path.join(root,file);
     return route.fulfill({body:await fs.readFile(relative),contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});
    }
    if(requestUrl.hostname.startsWith('clerk.'))return route.fulfill({
     body:requestUrl.pathname.endsWith('/ui.browser.js')?'window.__internal_ClerkUICtor = {};':'',
     contentType:'text/javascript',
    });
    if(requestUrl.hostname.endsWith('.convex.cloud')){
     const {path:endpoint,args}=req.postDataJSON();
     let value;
     if(endpoint.endsWith(':replacement')){
      assert.equal(req.headers().authorization,'Bearer mock-owner-token');
      assert.equal(args.token,oldToken);
      value={token};
     }else value=args.token===oldToken?{replaced:true}:fixture();
     return route.fulfill({json:{status:'success',value}});
    }
    return route.abort();
   });
   const params='&view=all&sort=oldest&totals=charges';
   await page.goto(url+'#'+oldToken+params);
   await page.getByRole('button',{name:'Test sign-in'}).waitFor();
   assert.equal(await page.locator('.row').count(),0);
   await page.getByRole('button',{name:'Test sign-in'}).click();
   await page.waitForURL(url+'#'+token+params);
   await page.locator('.row').first().waitFor();
   assert.equal(await page.locator('#totals-title').textContent(),'Purchase history');
   await page.reload();
   assert.equal(await page.locator('.row').first().getAttribute('data-id'),'1');
   await page.locator('#balances-view').click();
   await page.goBack();
   assert.equal(await page.locator('#totals-title').textContent(),'Purchase history');
   await page.goForward();
   assert.match(await page.locator('#totals-title').textContent(),/To collect/);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
});

test('a later payment counts in reviewed activity and has no original CSV row',async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [1280,390]){
   const original=fixture();
   const payment={_id:'later',date:'2026-11-20',description:'Automatic payment',amountCents:-7500,kind:'payment',page:0,note:'',version:0};
   const source={...original,sourceType:'csv',sourceName:'activity.csv',dueDate:'',balanceCents:6821,rows:[...original.rows,payment]};
   const {page,errors}=await setup(browser,width,900,source);
   assert.equal(await page.locator('#balance-label').textContent(),'Net reviewed activity');
   assert.equal(await page.locator('#balance-amount').textContent(),'$68.21');
   const row=page.locator('[data-id="later"]');
   await row.locator('summary').click();
   await row.getByText('Added after CSV export').waitFor();
   assert.equal(await row.locator('.source').count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close();}
});
