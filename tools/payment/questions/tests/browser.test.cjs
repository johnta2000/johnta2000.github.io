const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs/promises');const path=require('node:path');const os=require('node:os');const {chromium,webkit}=require('playwright');const engine=process.env.QUESTIONS_BROWSER==='webkit'?webkit:chromium;
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAoAAAAFoCAIAAABIUN0GAAAFk0lEQVR4nO3VMREAIBDAsPevkZEZDbigA7mLgG6dfRYA8NjkBQDwIQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQMGAACBgwAAQMGgIABA0DAgAEgYMAAEDBgAAgYMAAEDBgAAgYMAAEDBoCAAQNAwIABIGDAABAwYAAIGDAABAwYAAIGDAABAwaAgAEDQMCAASBgwAAQMGAACBgwAAQu1sNFVTYmJaIAAAAASUVORK5CYII=','base64');
function store(){return {items:[],events:[],files:[],shares:[],failUpload:false,failSave:false};}
async function open(browser,width=1280,db=store(),mode='signed-in',url='http://localhost/tools/payment/questions/'){
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<800,isMobile:width<800});page.setDefaultTimeout(6000);const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(mode=>{
  window.mockSession=(email='owner@example.com',id='test')=>({id,getToken:async options=>{
   if(options?.skipCache)window.refreshAttempts=(window.refreshAttempts||0)+1;
   return 'test.'+btoa(JSON.stringify({aud:'convex',email}))+'.test';
  }});
  window.__internal_ClerkUICtor={};
  window.Clerk={
   session:mode==='signed-out'?null:window.mockSession(),load:async()=>{},
   mountSignIn(n,options){n.textContent='Sign in form';window.returnUrl=options.forceRedirectUrl;},
   unmountSignIn:n=>n.textContent='',
   addListener(fn){window.changeSession=s=>{this.session=s;fn({session:s});};},
   signOut:async()=>window.changeSession(null),
  };
 },mode);
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.protocol==='blob:')return route.continue();if(url.hostname==='localhost'){let filename=url.pathname.endsWith('/')?'tools/payment/questions/index.html':url.pathname.replace(/^\//,'');let body=await fs.readFile(path.join(__dirname,'../../../..',filename));if(filename.endsWith('index.html'))body=Buffer.from(body.toString().replace(/<script\b[^>]*src="https:[\s\S]*?<\/script>/g,''));return route.fulfill({body,contentType:filename.endsWith('.js')?'text/javascript':filename.endsWith('.css')?'text/css':'text/html'});}
  if(url.hostname.endsWith('.convex.site')){if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'}});if(route.request().method()==='POST'){if(db.delayUpload)await db.delayUpload();if(db.failUpload)return route.fulfill({status:500,body:'Failed',headers:{'Access-Control-Allow-Origin':'*'}});const key=route.request().headers()['x-request-key'];if(!db.files.some(f=>f.requestKey===key))db.files.push({_id:'file'+db.files.length,ticketId:url.searchParams.get('id'),name:'charge.png',requestKey:key});return route.fulfill({json:{},headers:{'Access-Control-Allow-Origin':'*'}});}return route.fulfill({body:png,contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'}});}
  if(!url.hostname.endsWith('.convex.cloud'))return route.abort();const {path:endpoint,args}=route.request().postDataJSON();const name=endpoint.split(':')[1];
  if(name==='saveNote' && db.rejectAuth){if(Number.isFinite(db.rejectAuth))db.rejectAuth--;return route.fulfill({status:401,body:'Expired'});}
  if(mode==='denied')return route.fulfill({json:{status:'error',errorMessage:'This account is not authorized for payment questions.'}});
  if(endpoint.startsWith('paymentQuestionSharing:')){
   if(db.failShare)return route.abort();let value=null;
   if(name==='list')value=db.shares.filter(s=>s.ticketId===args.id&&!s.revokedAt&&s.expiresAt>Date.now());
   if(name==='create'){let link=db.shares.find(s=>s.token===args.token);if(!link){link={_id:'share'+db.shares.length,ticketId:args.id,token:args.token,createdAt:Date.now(),expiresAt:Date.now()+7*86400000};db.shares.push(link);}value={id:link._id,expiresAt:link.expiresAt};}
   if(name==='revoke')db.shares.find(s=>s._id===args.id).revokedAt=Date.now();
   return route.fulfill({json:{status:'success',value}});
  }
  let value=null;const t=db.items.find(x=>x._id===args.id);if(name==='verify')value={email:JSON.parse(Buffer.from(route.request().headers().authorization.split('.')[1],'base64')).email};if(name==='list')value=db.items.filter(t=>args.includeDeleted||t.deletedAt===undefined);
  if(name==='saveNote'){
   if(db.delaySave)await db.delaySave();if(db.failSave)return route.abort();
   const plain=nodes=>nodes.map(n=>n.type==='text'?n.text:n.type==='br'?'\n':plain(n.children||[])+(['p','li'].includes(n.type)?'\n':'')).join('');
   const body=plain(args.richText).trim();let item=args.id?db.items.find(t=>t._id===args.id):db.items.find(t=>t.requestKey===args.requestKey);
   if(item&&args.id){const saved=db.events.find(event=>event.requestKey===args.requestKey);if(saved)return route.fulfill({json:{status:'success',value:{id:item._id,version:saved.savedVersion}}});}
   if(item&&!args.id)return route.fulfill({json:{status:'success',value:{id:item._id,version:1}}});
   if(args.id&&item.version!==args.expectedVersion)return route.fulfill({json:{status:'error',errorMessage:'This question changed on another device. Refresh before saving.'}});
   if(!item){item={_id:'question'+db.items.length,status:'open',version:0,createdAt:Date.now(),createdBy:'owner@example.com',requestKey:args.requestKey};db.items.push(item);}
   Object.assign(item,{title:args.title||body.split('\n')[0].slice(0,100)||'Untitled note',context:body,richText:args.richText,updatedAt:Date.now(),version:item.version+1});value={id:item._id,version:item.version};if(args.id)db.events.push({ticketId:item._id,kind:'note-edit',text:'Earlier text',createdAt:Date.now(),requestKey:args.requestKey,savedVersion:item.version});
  }
  if(name==='moveToTrash'||name==='restore'){if(db.failTrash)return route.abort();if(t.version!==args.expectedVersion)return route.fulfill({json:{status:'error',errorMessage:'This question changed on another device. Refresh before saving.'}});if(name==='moveToTrash')t.deletedAt=Date.now();else delete t.deletedAt;t.version++;t.updatedAt=Date.now();value={version:t.version};}
  if(name==='move'){if(t.version!==args.expectedVersion)return route.fulfill({json:{status:'error',errorMessage:'This question changed on another device. Refresh before saving.'}});t.status=args.status;t.version++;t.updatedAt=Date.now();db.events.push({ticketId:t._id,kind:args.status,text:'',createdAt:Date.now()});value={version:t.version};}
  if(name==='create'){if(db.failSave)return route.abort();let item=db.items.find(t=>t.requestKey===args.requestKey);if(!item){item={...args,_id:'question'+db.items.length,status:'open',receivedCents:0,version:1,createdAt:Date.now(),updatedAt:Date.now(),createdBy:'owner@example.com'};db.items.push(item);}value=item._id;}
  if(name==='detail'){if(db.delayDetail)await db.delayDetail();value={item:t,events:db.events.filter(e=>e.ticketId===args.id),files:db.files.filter(f=>f.ticketId===args.id)};}
  if(name==='edit'||name==='update'){if(db.failSave)return route.abort();if(t.version!==args.expectedVersion)return route.fulfill({json:{status:'error',errorMessage:'This question changed on another device. Refresh before saving.'}});if(name==='edit')Object.assign(t,args);else{t.status=args.status||t.status;t.receivedCents+=args.amountCents||0;db.events.push({...args,ticketId:t._id,kind:args.amountCents?'payment':args.status||'note',author:'owner@example.com',createdAt:Date.now()});}t.version++;t.updatedAt=Date.now();}
  return route.fulfill({json:{status:'success',value}});
 });
 await page.goto(url);if(mode==='signed-in')await page.locator('#app').waitFor();if(mode==='signed-out')await page.getByText('Sign in form',{exact:true}).waitFor();return {page,db,errors};
}
async function writeNote(page,text='Ask Mom about the Chase trip.'){await page.locator('#new').click();await page.getByRole('textbox',{name:'Note',exact:true}).fill(text);await page.locator('#save').click();await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();}
test('rich note autosaves, reopens with formatting, and moves through the queue without a form',async()=>{const browser=await engine.launch();try{for(const width of [390,1280]){const {page,db,errors}=await open(browser,width);await writeNote(page);const editor=page.getByRole('textbox',{name:'Note',exact:true});await editor.press('ControlOrMeta+A');await page.getByRole('button',{name:/^Bold/}).click();await page.locator('#save').click();await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();assert.match(JSON.stringify(db.items[0].richText),/strong/);assert.equal(db.items[0].amountCents,undefined);await page.locator('[data-move="waiting"]').click();await page.locator('#note-stage').filter({hasText:'Waiting'}).waitFor();assert.equal(db.items[0].status,'waiting');await page.locator('[data-move="resolved"]').click();await page.locator('#note-stage').filter({hasText:'Done'}).waitFor();assert.equal(db.items[0].status,'resolved');assert.equal(await page.locator('dialog[open]').count(),0);await page.locator('#files').setInputFiles({name:'charge.png',mimeType:'image/png',buffer:png});await page.locator('.screenshot-status').filter({hasText:'Saved · click to enlarge'}).waitFor();assert.ok(await page.locator('.screenshot img').evaluate(n=>n.complete&&n.naturalWidth>0));await page.locator('[data-move="open"]').click();await page.locator('#note-stage').filter({hasText:'Inbox'}).waitFor();await page.screenshot({path:path.join(os.tmpdir(),`payment-notes-${engine.name()}-${width}.png`),fullPage:true});const size=await page.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);assert.ok(size[0]<=size[1]);await page.locator('#new').click();if(width<800)await page.locator('#back').click();await page.locator('.ticket').first().click();await page.locator('.rich-note-input strong').waitFor();assert.equal(await page.locator('.rich-note-input strong').textContent(),'Ask Mom about the Chase trip.');assert.deepEqual(errors,[]);await page.close();}}finally{await browser.close();}});
test('typing during a slow save keeps the latest text; failed saves retain and retry the draft',async()=>{const browser=await engine.launch();try{const {page,db,errors}=await open(browser);await page.locator('#new').click();const editor=page.getByRole('textbox',{name:'Note',exact:true});let release;db.delaySave=()=>new Promise(r=>release=r);await editor.fill('First draft');await page.locator('#save').click();await page.waitForTimeout(100);await editor.fill('First draft, with more context while saving.');db.delaySave=null;release();await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();assert.equal(db.items.length,1);assert.equal(db.items[0].context,'First draft, with more context while saving.');db.failSave=true;await editor.fill('Keep this during an outage');await page.locator('#save').click();await page.locator('#save-state.error').waitFor();assert.equal(await editor.textContent(),'Keep this during an outage');db.failSave=false;await page.locator('#save').click();await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();assert.equal(db.items[0].context,'Keep this during an outage');assert.deepEqual(errors,[]);}finally{await browser.close();}});
test('screenshot-only notes and failed uploads retry without duplicating notes',async()=>{const browser=await engine.launch();try{const {page,db,errors}=await open(browser,320);await page.locator('#new').click();await page.locator('#note').waitFor();db.failUpload=true;await page.locator('#files').setInputFiles({name:'charge.png',mimeType:'image/png',buffer:png});await page.getByRole('button',{name:/Retry upload/}).waitFor();assert.equal(db.items.length,1);assert.equal(db.items[0].title,'Untitled note');db.failUpload=false;await page.getByRole('button',{name:/Retry upload/}).click();await page.locator('.screenshot-status').filter({hasText:'Saved · click to enlarge'}).waitFor();assert.equal(db.files.length,1);assert.equal(db.items.length,1);assert.deepEqual(errors,[]);}finally{await browser.close();}});
test('paste keeps safe formatting and strips executable HTML; sign-out clears even a pending save',async()=>{const browser=await engine.launch();try{const {page,db,errors}=await open(browser);await page.locator('#new').click();await page.locator('.rich-note-input').evaluate(el=>{const clipboardData=new DataTransfer();clipboardData.setData('text/html','<p><b>Keep this</b><img src=x onerror="window.bad=true"><a href="javascript:alert(1)">link text</a><script>window.bad=true</script></p>');el.dispatchEvent(new ClipboardEvent('paste',{clipboardData,bubbles:true,cancelable:true}));});await page.locator('#save').click();await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();assert.equal(await page.evaluate(()=>window.bad),undefined);assert.doesNotMatch(JSON.stringify(db.items[0].richText),/javascript:|script|onerror/);let release;db.delaySave=()=>new Promise(r=>release=r);await page.locator('.rich-note-input').fill('Pending secret note');await page.locator('#save').click();await page.waitForTimeout(100);await page.locator('#sign-out').click();release();await page.getByText('Sign in form',{exact:true}).waitFor();await page.waitForTimeout(100);assert.equal(await page.locator('#app').isVisible(),false);assert.equal(await page.locator('#note-title').inputValue(),'');assert.equal(await page.locator('.rich-note-input').count(),0);assert.deepEqual(errors,[]);}finally{await browser.close();}});
test('unapproved and signed-out sessions never show the editor',async()=>{const browser=await engine.launch();try{for(const mode of ['denied','signed-out']){const {page}=await open(browser,390,store(),mode);await page.getByText(mode==='signed-out'?'Sign in form':'This account doesn’t have access. Use your approved email.',{exact:true}).waitFor();assert.equal(await page.locator('#app').isVisible(),false);await page.close();}}finally{await browser.close();}});
test('notes save automatically and a queue move flushes the latest unsaved text',async()=>{const browser=await engine.launch();try{const {page,db,errors}=await open(browser);await page.locator('#new').click();await page.locator('.rich-note-input').fill('This should save by itself.');await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();assert.equal(db.items[0].context,'This should save by itself.');await page.locator('.rich-note-input').fill('Updated right before moving.');await page.locator('[data-move="waiting"]').click();await page.locator('#note-stage').filter({hasText:'Waiting'}).waitFor();assert.equal(db.items[0].context,'Updated right before moving.');assert.equal(db.items[0].status,'waiting');assert.deepEqual(errors,[]);}finally{await browser.close();}});

test('pending and saved screenshots are full-width above the editor, with an enlarge action',async()=>{const browser=await engine.launch();try{for(const width of [390,1280]){const {page,db,errors}=await open(browser,width);await page.locator('#new').click();await page.locator('#note').waitFor();let release;db.delayUpload=()=>new Promise(r=>release=r);await page.locator('#files').setInputFiles({name:'charge.png',mimeType:'image/png',buffer:png});await page.locator('.screenshot-status').filter({hasText:'Uploading…'}).waitFor();const preview=await page.locator('.screenshot img').boundingBox(),editor=await page.locator('.rich-note-editor').boundingBox();assert.ok(preview.y+preview.height<=editor.y,'Image should appear above notes');assert.ok(preview.width>=(width<800?width-80:600),'Image should use the full note width');await page.waitForTimeout(100);release();await page.locator('.screenshot-status').filter({hasText:'Saved · click to enlarge'}).waitFor();await page.getByRole('button',{name:'Enlarge charge.png',exact:true}).click();await page.locator('#image-dialog').waitFor();assert.ok(await page.locator('#full-image').evaluate(n=>n.complete&&n.naturalWidth===640));await page.locator('#close-image').click();await page.screenshot({path:path.join(os.tmpdir(),`payment-screenshot-${engine.name()}-${width}.png`),fullPage:true});assert.deepEqual(errors,[]);await page.close();}}finally{await browser.close();}});

test('delete confirms, saves pending edits, moves to Trash and restores the note with its screenshots',async()=>{
 const browser=await engine.launch();try{for(const width of [1280,390]){
  const {page,db,errors}=await open(browser,width);await writeNote(page,'Old question to remove');
  await page.locator('#files').setInputFiles({name:'receipt.png',mimeType:'image/png',buffer:png});await page.locator('.screenshot-status').filter({hasText:'Saved · click to enlarge'}).waitFor();
  await page.locator('#delete-note').click();await page.locator('#delete-cancel').click();assert.equal(db.items[0].deletedAt,undefined);
  await page.locator('.rich-note-input').fill('Latest context before deleting');await page.locator('#delete-note').click();await page.locator('#delete-confirm').click();
  await page.locator('#notice').filter({hasText:'Note moved to Trash'}).waitFor();assert.ok(db.items[0].deletedAt);assert.equal(db.items[0].context,'Latest context before deleting');assert.equal(db.items[0].status,'open');assert.equal(db.files.length,1);
  assert.equal(await page.locator('.ticket').count(),0);await page.locator('#trash-view').click();await page.locator('.ticket').click();
  await page.locator('#restore-note').waitFor();assert.equal(await page.locator('.rich-note-input').getAttribute('contenteditable'),'false');assert.equal(await page.locator('#attach').isDisabled(),true);
  await page.locator('.screenshot img').waitFor();await page.screenshot({path:path.join(os.tmpdir(),`payment-trash-${engine.name()}-${width}.png`),fullPage:true});
  await page.locator('#restore-note').click();await page.locator('#notice').filter({hasText:'Note restored'}).waitFor();assert.equal(db.items[0].deletedAt,undefined);assert.equal(await page.locator('.rich-note-input').getAttribute('contenteditable'),'true');assert.equal(db.files.length,1);assert.equal(await page.locator('#attach').isDisabled(),false);
  assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});

test('failed deletion keeps the selected note and displays an error',async()=>{
 const browser=await engine.launch();try{const {page,db,errors}=await open(browser);await writeNote(page);db.failTrash=true;
 await page.locator('#delete-note').click();await page.locator('#delete-confirm').click();await page.locator('#delete-error').filter({hasText:'Couldn’t save'}).waitFor();assert.equal(db.items[0].deletedAt,undefined);assert.ok(await page.locator('#delete-dialog').isVisible());assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('share saves current context, creates distinct seven-day links, copies, revokes and clears on sign-out',async()=>{
 const browser=await engine.launch();try{for(const width of [1280,390]){
  const {page,db,errors}=await open(browser,width);await writeNote(page,'Context for the recipient');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copiedLink=text;}}}));
  await page.locator('.rich-note-input').fill('Latest context to share');await page.locator('#share-note').click();await page.locator('#share-dialog').waitFor();assert.equal(db.items[0].context,'Latest context to share');
  await page.locator('#share-create').click();await page.locator('.share-link').waitFor();assert.equal(db.shares.length,1);assert.match(db.shares[0].token,/^[A-Za-z0-9_-]{43}$/);assert.equal(db.shares[0].expiresAt-db.shares[0].createdAt,7*86400000);
  await page.getByRole('button',{name:'Copy link',exact:true}).click();assert.ok((await page.evaluate(()=>window.copiedLink)).endsWith('/shared/#'+db.shares[0].token));
  await page.locator('#share-create').click();await page.waitForFunction(()=>document.querySelectorAll('.share-link').length===2);assert.notEqual(db.shares[0].token,db.shares[1].token);
  await page.getByRole('button',{name:'Disable link',exact:true}).first().click();await page.waitForFunction(()=>document.querySelectorAll('.share-link').length===1);
  await page.screenshot({path:path.join(os.tmpdir(),`payment-share-dialog-${engine.name()}-${width}.png`),fullPage:true});
  await page.evaluate(()=>window.changeSession(null));await page.getByText('Sign in form',{exact:true}).waitFor();assert.equal(await page.locator('#share-dialog').isVisible(),false);assert.equal(await page.locator('#share-links').textContent(),'');assert.deepEqual(errors,[]);await page.close();
 }}finally{await browser.close();}
});

async function leaveRecoveryTab(page) {
 // Unload the editor in WebKit, where closing a tab in a multi-tab test can hang the runner.
 if(engine===webkit)await page.goto('about:blank');
 else await page.close();
}

test('the same account recovers its note and screenshot after sign-out and tab close', async () => {
 const browser = await engine.launch();
 try {
  for (const width of [390, 1280]) {
   const context = await browser.newContext({ viewport:{ width,height:900 }, hasTouch:width<800,isMobile:width<800 });
   const db = store();
   db.failSave = true;
   const { page } = await open(context, width, db);
   await page.locator('#new').click();
   await page.locator('.rich-note-input').fill('Unsynced text to recover');
   await page.locator('#files').setInputFiles({name:'charge.png',mimeType:'image/png',buffer:png});
   await page.locator('#recovery-state').getByText('Draft kept on this device.',{exact:true}).waitFor();
   const draftUrl = page.url();
   assert.ok(new URL(draftUrl).searchParams.get('draft'));
   assert.equal(draftUrl.includes('Unsynced'),false);
   const {page:parallelTab} = await open(context,width,db,'signed-in',draftUrl);
   await parallelTab.getByText('This draft is open in another tab. Close that tab to continue here.').waitFor();
   assert.equal(await parallelTab.locator('.rich-note-input').count(),0);
   await leaveRecoveryTab(parallelTab);
   await page.evaluate(() => window.changeSession(null));
   await page.locator('#gate-message').getByText('Draft kept on this device. Sign in again to sync.').waitFor();
   assert.equal(await page.locator('.rich-note-input').count(),0);
   assert.equal(await page.evaluate(() => window.returnUrl),draftUrl);
   assert.equal(db.items.length,0);
   await leaveRecoveryTab(page);

   const { page:wrongAccount } = await open(context,width,db,'signed-out',draftUrl);
   await wrongAccount.evaluate(() => window.changeSession(window.mockSession('other@example.com','other')));
   await wrongAccount.locator('#app').waitFor();
   await wrongAccount.getByText('This draft is unavailable for this account on this device.').waitFor();
   assert.equal(await wrongAccount.locator('.rich-note-input').count(),0);
   assert.equal(await wrongAccount.locator('.screenshot').count(),0);
   await leaveRecoveryTab(wrongAccount);

   db.failSave = false;
   const { page:reopened,errors } = await open(context,width,db,'signed-out');
   await reopened.evaluate(() => window.changeSession(window.mockSession('owner@example.com','new-session')));
   await reopened.getByRole('link',{name:'Unsynced text to recover'}).click();
   await reopened.locator('.screenshot-status').getByText('Saved · click to enlarge').waitFor();
   assert.equal(await reopened.locator('.rich-note-input').textContent(),'Unsynced text to recover');
   assert.equal(db.items.length,1);
   assert.equal(db.files.length,1);
   assert.equal(new URL(reopened.url()).searchParams.get('note'),db.items[0]._id);
   assert.equal(new URL(reopened.url()).searchParams.has('draft'),false);
   assert.deepEqual(errors,[]);
   await context.close();
  }
 } finally { await browser.close(); }
});

test('a recovered version conflict preserves both copies until the owner chooses', async () => {
 const browser=await engine.launch();
 try {
  const {page,db,errors}=await open(browser);
  await writeNote(page,'Original version');
  await page.locator('.rich-note-input').fill('My unsynced edit');
  await page.evaluate(()=>window.changeSession(null));
  await page.locator('#gate-message').getByText('Draft kept on this device. Sign in again to sync.').waitFor();
  Object.assign(db.items[0],{version:2,context:'Edit from another device',richText:[{type:'text',text:'Edit from another device'}]});
  await page.evaluate(()=>window.changeSession(window.mockSession('owner@example.com','second')));
  await page.locator('#draft-conflict').waitFor();
  assert.equal(await page.locator('.rich-note-input').textContent(),'My unsynced edit');
  assert.equal(db.items[0].context,'Edit from another device');
  await page.getByRole('button',{name:'View saved note'}).click();
  await page.locator('.rich-note-input').getByText('Edit from another device',{exact:true}).waitFor();
  await page.locator('#recoveries a').click();
  await page.getByRole('button',{name:'Use my draft'}).click();
  await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();
  assert.equal(db.items[0].context,'My unsynced edit');
  assert.equal(db.items[0].version,3);
  assert.deepEqual(errors,[]);
 } finally { await browser.close(); }
});

test('a rejected save refreshes its sign-in once and gives a clear recovery path if still rejected', async () => {
 const browser=await engine.launch();
 try {
  const {page,db,errors}=await open(browser);
  db.rejectAuth=1;
  await writeNote(page,'Recovered by token refresh');
  assert.equal(await page.evaluate(()=>window.refreshAttempts),1);
  db.rejectAuth=Infinity;
  await page.locator('.rich-note-input').fill('Keep this while I sign in again');
  await page.locator('#save').click();
  await page.getByRole('button',{name:'Sign in again'}).waitFor();
  await page.locator('#gate-message').getByText('Draft kept on this device. Sign in again to sync.').waitFor();
  assert.equal(await page.locator('.rich-note-input').count(),0);
  await page.getByRole('button',{name:'Sign in again'}).click();
  await page.getByText('Sign in form',{exact:true}).waitFor();
  db.rejectAuth=false;
  await page.evaluate(()=>window.changeSession(window.mockSession('owner@example.com','renewed')));
  await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();
  assert.equal(db.items[0].context,'Keep this while I sign in again');
  assert.deepEqual(errors,[]);
 } finally { await browser.close(); }
});

test('note and queue links restore in fresh tabs, after refresh, and with Back and Forward', async () => {
 const browser=await engine.launch();
 try {
  for (const width of [390,1280]) {
   const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<800,isMobile:width<800});
   const {page,db}=await open(context,width);
   await writeNote(page,'Linked note');
   await page.locator('[data-move="waiting"]').click();
   await page.locator('#note-stage').getByText('Waiting',{exact:true}).waitFor();
   const link=page.url();
   const params=new URL(link).searchParams;
   assert.equal(params.get('queue'),'waiting');
   assert.equal(params.get('note'),db.items[0]._id);
   const {page:fresh}=await open(context,width,db,'signed-in',link);
   await fresh.locator('.rich-note-input').getByText('Linked note',{exact:true}).waitFor();
   await fresh.reload();
   await fresh.locator('.rich-note-input').getByText('Linked note',{exact:true}).waitFor();
   if(width<800)await page.locator('#back').click();
   else await page.locator('[data-queue="waiting"]').click();
   await page.locator('#note').waitFor({state:'hidden'});
   await page.goBack();
   await page.locator('.rich-note-input').getByText('Linked note',{exact:true}).waitFor();
   await page.goForward();
   await page.locator('#note').waitFor({state:'hidden'});
   assert.equal(await page.locator('[data-queue="waiting"]').getAttribute('aria-current'),'page');
   await context.close();
  }
 } finally { await browser.close(); }
});

test('device storage failures are visible and sign-in in the same tab can still recover the text', async () => {
 const browser=await engine.launch();
 try {
  const {page,db,errors}=await open(browser);
  await page.evaluate(()=>{window.PaymentQuestionDrafts.put=async()=>{throw Error('Device storage unavailable');};});
  db.failSave=true;
  await page.locator('#new').click();
  await page.locator('.rich-note-input').fill('Keep the only copy in this tab');
  await page.locator('#recovery-state').getByText(/couldn’t keep a recovery copy/).waitFor();
  await page.evaluate(()=>window.changeSession(null));
  await page.locator('#gate-message').getByText(/Keep this tab open and sign in again/).waitFor();
  assert.equal(await page.locator('.rich-note-input').count(),0);
  db.failSave=false;
  await page.evaluate(()=>window.changeSession(window.mockSession('owner@example.com','same-tab')));
  await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();
  assert.equal(db.items[0].context,'Keep the only copy in this tab');
  assert.deepEqual(errors,[]);
 } finally { await browser.close(); }
});

function sampleQueue() {
  const db=store();
  const examples=[
    ['Hotel deposit refund','Check whether the $125 deposit has been released. The hotel said it would take five business days after checkout.\n\nIf it still appears on the card, ask the front desk for a copy of the final receipt.'],
    ['Dinner split from Friday','Check the dinner receipt and confirm who picked up the tip.'],
    ['Duplicate train ticket','Two charges appeared for the same trip. Check the booking confirmation.'],
    ['Annual membership credit','Look for the statement credit before the next renewal.'],
    ['Parking reimbursement','Send the receipt for the office visit.'],
    ['Rental car tolls','Compare the toll charges with the invoice.'],
    ['Returned headphones','Waiting for the store to send the credit.'],
    ['Internet bill adjustment','Support said the adjustment will be on the next bill.'],
    ['Flight change','The airline credited the fare difference.'],
    ['Pharmacy receipt','Receipt found.'],
    ['Archived charge','Deleted.'],
  ];
  db.items=examples.map(([title,context],i)=>({
    _id:'sample'+i,version:1,title,context,status:i<6?'open':i<8?'waiting':'resolved',
    createdAt:Date.now()-10*86400000,updatedAt:Date.now()-i*86400000,
    ...(i===10?{deletedAt:Date.now()}:{}),
  }));
  return db;
}

test('the queue restores private search, sorting, note, history, and Back/Forward',async()=>{
  const browser=await engine.launch();
  try{
    for(const width of [390,1280]){
      const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<800,isMobile:width<800});
      const {page,db,errors}=await open(context,width,sampleQueue());
      if(width>800)await page.locator('.ticket.selected').waitFor();
      const shot=name=>page.screenshot({path:path.join(os.tmpdir(),'pq-'+name+'-'+engine.name()+'-'+width+'.png')});
      await shot('inbox');
      await page.locator('#search').fill('receipt');
      await page.locator('#sort').click();
      const sorted=page.url();
      assert.equal(sorted.includes('receipt'),false);
      assert.equal(new URL(sorted).searchParams.get('sort'),'oldest');
      assert.equal(await page.locator('.ticket').first().getAttribute('data-id'),'sample4');
      await page.goBack();
      await page.waitForSelector('.ticket[data-id=sample0]:first-child');
      await page.goForward();
      await page.waitForSelector('.ticket[data-id=sample4]:first-child');
      await page.locator('.ticket[data-id=sample1]').click();
      await page.locator('#history summary').click();
      const historyLink=page.url();
      assert.equal(new URL(historyLink).searchParams.get('panel'),'history');
      const {page:fresh}=await open(context,width,db,'signed-in',historyLink);
      for(const reload of [false,true]){
        if(reload)await fresh.reload();
        await fresh.locator('#history[open]').waitFor();
        assert.match(await fresh.locator('.rich-note-input').textContent(),/dinner receipt/);
        assert.equal(await fresh.locator('#search').inputValue(),'receipt');
        assert.equal(await fresh.locator('.ticket').first().getAttribute('data-id'),'sample4');
        assert.equal(await fresh.locator('.ticket').count(),3);
      }
      await page.goBack();
      await page.locator('#history:not([open])').waitFor();
      await page.goForward();
      await page.locator('#history[open]').waitFor();
      await shot('history');
      assert.deepEqual(errors,[]);
      await context.close();
    }
  }finally{await browser.close();}
});

test('slow detail reads never delay typing, replace edits, or reopen a previous note',async()=>{
  const browser=await engine.launch();
  try{
    for(const width of [390,1280]){
      const db=sampleQueue();
      const {page,errors}=await open(browser,width,db);
      const pending=[];
      db.delayDetail=()=>new Promise(resolve=>pending.push(resolve));
      await page.locator('[data-id=sample1]').click();
      const body=page.locator('.rich-note-input');
      await body.getByText(/dinner receipt/).waitFor();
      if(width<800)await page.locator('#back').click();
      await page.locator('[data-id=sample2]').click();
      await body.getByText(/Two charges/).waitFor();
      await body.fill('Check for refund on Monday');
      await page.locator('#save').click();
      await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();
      assert.equal(pending.length,2);
      pending.reverse().forEach(release=>release());
      await page.locator('#history summary').click();
      await page.locator('#events').getByText('Previous note').waitFor();
      assert.equal(await body.innerText(),'Check for refund on Monday');
      assert.equal(db.items[2].context,'Check for refund on Monday');
      assert.equal(new URL(page.url()).searchParams.get('note'),'sample2');
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close();}
});

test('dialogs keep their target, restore focus, and accept only genuine backdrop clicks',async()=>{
  const browser=await engine.launch();
  try{
    for(const width of [390,1280]){
      const context=await browser.newContext({viewport:{width,height:900},hasTouch:width<800,isMobile:width<800});
      const {page,db,errors}=await open(context,width,sampleQueue());
      if(width<800)await page.locator('[data-id=sample0]').click();
      await page.locator('#note').waitFor();
      await page.locator('#files').setInputFiles({name:'mock.png',mimeType:'image/png',buffer:png});
      await page.locator('.screenshot-status').filter({hasText:/Saved/}).waitFor();
      for(const [control,id,inside] of [
        ['#delete-note','#delete-dialog','#delete-title'],
        ['#share-note','#share-dialog','#share-title'],
        ['.screenshot-preview','#image-dialog','#full-image'],
      ]){
        const dialog=page.locator(id),trigger=page.locator(control);
        await trigger.focus();await trigger.click();await dialog.waitFor();
        await page.locator(inside).click();
        assert.ok(await dialog.isVisible());
        const box=await page.locator(inside).boundingBox();
        await page.mouse.move(box.x+5,box.y+5);await page.mouse.down();await page.mouse.move(3,3);await page.mouse.up();
        assert.ok(await dialog.isVisible());
        if(id!=='#delete-dialog'){
          const url=page.url();
          assert.ok(new URL(url).searchParams.has('panel'));
          const {page:copy}=await open(context,width,db,'signed-in',url);
          await copy.locator(id).waitFor();
          await copy.reload();await copy.locator(id).waitFor();
          await leaveRecoveryTab(copy);
        }
        await page.bringToFront();
        if(width<800)await page.touchscreen.tap(3,3);else await page.mouse.click(3,3);
        await dialog.waitFor({state:'hidden'});
        assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
        await trigger.click();await dialog.waitFor();
        await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        assert.equal(new URL(page.url()).searchParams.has('panel'),false);
      }
      assert.deepEqual(errors,[]);
      assert.equal(db.shares.length,0);assert.equal(db.items[0].deletedAt,undefined);
      await context.close();
    }
  }finally{await browser.close();}
});

test('all queue links restore after reload, on a second device and via history, including Trash and legacy details',async()=>{
  const browser=await engine.launch();
  try{
    for(const width of [390,1280]){
      const db=sampleQueue();db.items[10].amountCents=1200;
      const {page,errors}=await open(browser,width,db);
      for(const [queue,id] of [['waiting','sample6'],['resolved','sample8'],['open','sample0'],['trash','sample10']]){
        const tab=page.locator('[data-queue='+queue+']');
        await tab.click();
        const row=page.locator('[data-id='+id+']');
        await row.waitFor();
        const link=await row.getAttribute('href');
        const {page:other}=await open(browser,width,db,'signed-in',link);
        await other.locator('#note').waitFor();
        assert.equal(await other.locator('[data-queue='+queue+']').getAttribute('aria-current'),'page');
        assert.equal(await other.locator('#note-title').inputValue(),db.items.find(t=>t._id===id).title);
        if(queue==='trash'){
          await other.locator('#earlier summary').click();
          assert.equal(new URL(other.url()).searchParams.get('panel'),'earlier');
        }
        await other.reload();
        await other.locator('#note').waitFor();
        if(queue==='trash'){
          await other.locator('#legacy-details').getByText('Charge: $12.00').waitFor();
          assert.equal(await other.locator('.rich-note-input').getAttribute('contenteditable'),'false');
        }
        await other.close();
        await page.goBack();
        await page.locator('[data-queue='+queue+'][aria-current=false]').waitFor({state:'attached'});
        await page.goForward();
        await row.waitFor();
        assert.equal(await tab.getAttribute('aria-current'),'page');
      }
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close();}
});

test('saving and appending images keep the active row and previous image mounted',async()=>{
  const browser=await engine.launch();
  try{
    const {page,db,errors}=await open(browser,1280,sampleQueue());
    await page.locator('[data-id=sample3]').click();
    await page.locator('.rich-note-input').getByText(/statement credit/).waitFor();
    const image={name:'demo.png',mimeType:'image/png',buffer:png};
    await page.locator('#files').setInputFiles(image);
    await page.locator('.screenshot-status').filter({hasText:/Saved/}).waitFor();
    const first=await page.locator('.screenshot img').elementHandle();
    const row=await page.locator('.ticket.selected').elementHandle();
    await page.locator('#note-title').fill('Updated membership credit');
    await page.locator('#note-title').press('ControlOrMeta+s');
    await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();
    await page.locator('#files').setInputFiles(image);
    await page.locator('.screenshot-status').filter({hasText:/Saved/}).nth(1).waitFor();
    assert.equal(db.files.length,2);
    assert.ok(await first.evaluate(el=>el.isConnected&&el.src===document.querySelector('.screenshot img').src));
    assert.ok(await row.evaluate(el=>el===document.querySelector('.ticket.selected')));
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});

test('a failed save can be parked and recovered from the queue without losing the note',async()=>{
  const browser=await engine.launch();
  try{
    for(const width of [390,1280]){
      const {page,db,errors}=await open(browser,width,sampleQueue());
      db.failSave=true;
      await page.locator('#new').click();
      await page.locator('.rich-note-input').fill('Ask for missing receipt');
      await page.locator('#save').click();
      await page.locator('#leave-draft').click();
      await page.locator('#recoveries a').waitFor();
      await page.reload();
      await page.locator('#recoveries a').waitFor();
      db.failSave=false;
      await page.locator('#recoveries a').click();
      await page.locator('#save-state').filter({hasText:/^Saved$/}).waitFor();
      assert.equal(db.items.filter(x=>x.context==='Ask for missing receipt').length,1);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  }finally{await browser.close();}
});
