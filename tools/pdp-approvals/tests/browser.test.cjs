const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'../../..');
const seed={key:'card-a',version:1,updatedAt:1793300000000,updatedBy:'owner@example.com',value:{name:'Customized Cash Rewards',issuer:'Bank of America',publisher:'Example publisher',liveUrl:'https://example.com/card',mockupUrl:'https://example.com/approved.pdf',emailUrl:'https://example.com/email',approvalDate:'2026-10-20',approvalVersion:'Desktop & mobile · v3',pdfPage:'2',notes:'Synthetic test record. Confirm approved desktop and mobile layouts.',exactMatch:true,archived:false}};
async function open(browser,{signedIn=true,denied=false,width=1440,height=1000,failSave=false,pending,initial=seed,url='https://www.john-ta.com/tools/pdp-approvals/',store,failDraft=false,missingCapture=false,fileDelay=0,failFirstFile=false,authFailure=false,authAlways=false,serviceError=false,nullTemplate=false,fileAuthFailure=false}={}){
 const page=await browser.newPage({viewport:{width,height}}),errors=[],calls=[],fileCalls=[],rows=store?.rows||[structuredClone(initial)],hist=store?.hist||[structuredClone(initial)],drafts=store?.drafts||{},fieldDrafts=store?.fieldDrafts||{};page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({signedIn,nullTemplate})=>{const token='test.'+btoa(JSON.stringify({aud:nullTemplate?'other':'convex'}))+'.test';window.tokenOptions=[];const session={id:'owner',getToken:async options=>{window.tokenOptions.push(options||{});return nullTemplate&&options?.template?null:token;}};window.__internal_ClerkUICtor={};window.Clerk={session:signedIn?session:null,load:async()=>{},addListener(fn){window.changeSession=fn;},mountSignIn(el,options){window.signInOptions=options;el.innerHTML='<label>Email<input type="email"></label>';},unmountSignIn(el){el.replaceChildren();},async signOut(){this.session=null;window.changeSession({session:null});}};},{signedIn,nullTemplate});
 await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.hostname==='clerk.john-ta.com')return route.fulfill({body:'',contentType:'text/javascript'});if(u.hostname==='rapid-shark-565.convex.cloud'){const body=route.request().postDataJSON();calls.push(body);if(authAlways||authFailure&&calls.length===1)return route.fulfill({status:401,json:{code:'Unauthenticated',message:'Token expired'}});if(serviceError)return route.fulfill({status:400,json:{code:'BadRequest',message:'The library request was rejected.'}});if(pending)await pending;if(denied||store?.denied)return route.fulfill({json:{status:'error',errorMessage:'This account is not authorized for PDP approvals.'}});const name=body.path.split(':')[1];if(['saveDraft','saveFieldDraft'].includes(name)&&failDraft)return route.fulfill({json:{status:'error',errorMessage:'Draft service unavailable.'}});if(name==='save'&&failSave)return route.fulfill({json:{status:'error',errorMessage:'This PDP changed since you opened it.'}});let value;if(name==='review')value=store?.byReference?.[body.args.reference]||store?.review?.[body.args.device]||{status:'no-source',fileKey:'',dailyFile:'',checkedAt:null};
else if(name==='saveBaseline'){if(store?.rejectTranscript)return route.fulfill({json:{status:'error',errorMessage:'PDF changed.'}});store.review[body.args.device]={...store.review[body.args.device],reviewed:true,status:'pending'};value=1;}
else if(name==='saveProposal'){if(store.rejectProposal)return route.fulfill({json:{status:'error',errorMessage:'Source unavailable.'}});value=body.args.requestId;store.review[body.args.device].latestProposal=value;}
else if(name==='readProposal')value=store.proposal;
else if(name==='overview')value={rows:store?.summary||[],done:true,cursor:''};
else if(name==='workspace')value={records:rows,fieldDrafts:Object.entries(fieldDrafts).map(([id,d])=>({key:id.split('|')[0],device:id.split('|')[1],field:id.split('|')[2]})),drafts:Object.entries(drafts).map(([id,d])=>({key:id.split('|')[0],device:id.split('|')[1],name:d.value.name,baseVersion:d.baseVersion}))};else if(name==='uploadUrl')value='https://uploads.example.test/upload';else if(name==='registerFile')value={key:body.args.key,name:body.args.name};else if(name==='fieldDraft')value=fieldDrafts[body.args.key+'|'+body.args.device+'|'+body.args.field]||null;else if(name==='saveFieldDraft'){const id=body.args.key+'|'+body.args.device+'|'+body.args.field;value={value:body.args.value,baseVersion:body.args.baseVersion,version:body.args.expectedVersion+1};fieldDrafts[id]=value;}else if(name==='saveField'){if(failSave)return route.fulfill({json:{status:'error',errorMessage:'This PDP changed since you opened it.'}});const r=rows.find(r=>r.key===body.args.key),v=r.value,f=body.args.field;if(['mockupUrl','emailUrl','approvalDate','approvalVersion','pdfPage','referenceNotes','fileKey'].includes(f)){v.references||={};v.references[body.args.device]||={mockupUrl:v.mockupUrl,emailUrl:v.emailUrl,approvalDate:v.approvalDate,approvalVersion:v.approvalVersion,pdfPage:v.pdfPage};v.references[body.args.device][f==='referenceNotes'?'notes':f]=body.args.value;}else v[f]=body.args.value;r.version++;value=structuredClone(r);hist.push(value);delete fieldDrafts[body.args.key+'|'+body.args.device+'|'+f];}else if(name==='capture')value=missingCapture?null:{key:'capture-'+body.args.device+(store?.captureSuffix||''),capturedAt:1793300000000,viewportWidth:body.args.device==='mobile'?402:1440,viewportHeight:900,imageHeight:1800};else if(name==='draft')value=drafts[body.args.key+'|'+body.args.device]||null;else if(name==='saveDraft'){const id=body.args.key+'|'+body.args.device;value={value:body.args.value,baseVersion:body.args.baseVersion,version:body.args.expectedVersion+1};drafts[id]=value;}else if(name==='history'){const matching=hist.toReversed().filter(r=>r.key===body.args.key&&r.version<(body.args.beforeVersion||Infinity));value={records:matching.slice(0,50),nextBeforeVersion:matching.length>50?matching[49].version:null};}else if(name==='save'){value={key:body.args.key,value:body.args.value,version:body.args.expectedVersion+1,updatedAt:Date.now(),updatedBy:'owner@example.com'};const i=rows.findIndex(r=>r.key===value.key);if(i>=0)rows[i]=value;else rows.push(value);hist.push(value);delete drafts[body.args.key+'|'+body.args.draftDevice];}return route.fulfill({json:{status:'success',value}});}if(u.hostname==='rapid-shark-565.convex.site'){fileCalls.push(u.searchParams.get('kind')+':'+u.searchParams.get('key'));if(fileAuthFailure&&fileCalls.length===1)return route.fulfill({status:401,body:'Expired token'});if(fileDelay)await new Promise(resolve=>setTimeout(resolve,fileDelay));if(failFirstFile&&fileCalls.length===1)return route.fulfill({status:503,body:'Temporary failure'});assert.match(route.request().headers().authorization,/^Bearer test/);if(u.searchParams.get('kind')==='capture')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1sAAAAASUVORK5CYII=','base64')});return route.fulfill({contentType:'application/pdf',body:Buffer.from('%PDF-1.4\n%%EOF')});}if(u.hostname==='uploads.example.test')return route.fulfill({json:{storageId:'uploaded-storage'}});if(u.hostname!=='www.john-ta.com')return route.fulfill({body:'<p>Synthetic preview</p>',contentType:'text/html'});const file=path.join(root,u.pathname,u.pathname.endsWith('/')?'index.html':'');try{return route.fulfill({body:await fs.readFile(file),contentType:file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});}catch{return route.abort();}});
 await page.goto(url);return{page,calls,fileCalls,errors,rows,store:{rows,hist,drafts,fieldDrafts}};
}
test('private gates reject signed-out and non-owner visitors',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const out=await open(browser,{signedIn:false});await out.page.locator('#sign-in input').waitFor();assert.equal(out.calls.length,0);assert.equal(await out.page.locator('#workspace').isVisible(),false);const denied=await open(browser,{denied:true});await denied.page.getByText('This account is not authorized for PDP approvals.').first().waitFor();assert.equal(await denied.page.locator('#workspace').isVisible(),false);assert.equal(await denied.page.locator('#list').textContent(),'');}finally{await browser.close();}});
test('desktop workflow pairs evidence, loads previews, saves history, searches and archives',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const{page,errors,rows}=await open(browser);await page.locator('.record').click();assert.equal(await page.getByRole('link',{name:'Open live page'}).getAttribute('href'),seed.value.liveUrl);assert.equal(await page.getByRole('link',{name:'Open approved mockup'}).getAttribute('href'),seed.value.mockupUrl+'#page=2');await page.locator('.production-image').waitFor();assert.equal(await page.locator('#live-preview iframe').count(),0);assert.equal(await page.locator('iframe').count(),1);await page.getByRole('button',{name:'Hide previews'}).click();assert.equal(await page.locator('iframe').count(),0);await page.getByRole('button',{name:'All fields'}).click();assert.equal(await page.locator('[name=exactMatch]').isDisabled(),true);await page.locator('[name=notes]').fill('Changed synthetic note');await page.getByRole('button',{name:'Save PDP',exact:true}).click();await page.getByText('Saved privately. Revision 2.').waitFor();await page.getByRole('button',{name:'View record history'}).click();await page.getByText(/Revision 1 ·/).waitFor();if(!await page.locator('#search').isVisible())await page.locator('#library-panel>summary').click();await page.locator('#search').fill('nothing matches');assert.equal(await page.locator('.record').count(),0);if(!await page.locator('#search').isVisible())await page.locator('#library-panel>summary').click();await page.locator('#search').fill('');await page.getByRole('button',{name:'All fields'}).click();await page.locator('[name=archived]').check();await page.getByRole('button',{name:'Save PDP',exact:true}).click();await page.getByText('Saved privately. Revision 3.').waitFor();assert.equal(rows[0].value.archived,true);assert.equal(await page.locator('#total').textContent(),'0');assert.deepEqual(errors,[]);}finally{await browser.close();}});
test('phone layout, missing evidence, and failed-save draft retention',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const{page,errors}=await open(browser,{width:390,failSave:true});await page.locator('.record').click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:'/private/tmp/pdp-approvals-mobile.png',fullPage:true});if(!await page.locator('#add').isVisible())await page.locator('#library-panel>summary').click();await page.locator('#add').click();for(const [field,value] of Object.entries({name:'New card',issuer:'Issuer',publisher:'Publisher',liveUrl:'https://example.com/new'}))await page.locator(`[name=${field}]`).fill(value);await page.locator('#save').click();await page.getByText(/Your draft is still here/).waitFor();assert.equal(await page.locator('[name=name]').inputValue(),'New card');assert.equal(await page.locator('#editor').isVisible(),true);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);}finally{await browser.close();}});
test('session changes clear all records and late responses cannot restore them',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});let release;const pending=new Promise(r=>release=r);try{const{page,calls}=await open(browser,{pending});await page.waitForFunction(()=>typeof window.changeSession==='function');await page.waitForTimeout(50);assert.equal(calls.length,1);await page.evaluate(()=>window.changeSession({session:null}));release();await page.waitForTimeout(150);assert.equal(await page.locator('#list').textContent(),'');assert.equal(await page.locator('#workspace').isVisible(),false);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);}finally{release();await browser.close();}});
test('desktop rendering and safe text',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const{page,errors}=await open(browser);await page.locator('.record').click();await page.screenshot({path:'/private/tmp/pdp-approvals-desktop.png',fullPage:true});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.locator('#edit').click();await page.locator('[name=name]').fill('<img src=x onerror=alert(1)>');await page.locator('#save').click();await page.getByText('Saved privately. Revision 2.').waitFor();assert.equal(await page.locator('#detail img:not(.production-image)').count(),0);assert.deepEqual(errors,[]);}finally{await browser.close();}});

test('desktop and mobile keep separate references and live viewport widths',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const initial=structuredClone(seed);const reference={mockupUrl:'https://example.com/desktop.pdf',emailUrl:'https://example.com/desktop-email',approvalDate:'2026-10-20',approvalVersion:'Desktop approved',pdfPage:'1'};initial.value.references={desktop:reference,mobile:{...reference,mockupUrl:'https://example.com/mobile.pdf',emailUrl:'https://example.com/mobile-email',approvalVersion:'Mobile approved'}};const{page,rows,errors}=await open(browser,{initial});await page.locator('.record').click();await page.locator('.production-image').waitFor();assert.equal(await page.locator('.production-image').getAttribute('data-viewport-width'),'1440');await page.getByRole('button',{name:'Mobile',exact:true}).click();await page.getByRole('heading',{name:'Mobile approval evidence'}).waitFor();await page.locator('.production-image[data-viewport-width="402"]').waitFor();assert.equal(await page.getByRole('link',{name:'Open approved mockup'}).getAttribute('href'),'https://example.com/mobile.pdf#page=1');await page.locator('#edit').click();await page.locator('[name=approvalVersion]').fill('Revised mobile only');await page.locator('#save').click();await page.getByText('Saved privately. Revision 2.').waitFor();assert.equal(rows[0].value.references.desktop.approvalVersion,'Desktop approved');assert.equal(rows[0].value.references.mobile.approvalVersion,'Revised mobile only');await page.reload();await page.getByRole('heading',{name:'Mobile approval evidence'}).waitFor();await page.screenshot({path:'/private/tmp/pdp-device-mobile-reference.png',fullPage:true});assert.deepEqual(errors,[]);}finally{await browser.close();}});
test('saved PDFs load privately and switching device clears their frames',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const initial=structuredClone(seed);initial.value.references={desktop:{mockupUrl:'https://example.com/source',emailUrl:'',approvalDate:'',approvalVersion:'Synthetic desktop.pdf',pdfPage:'',fileKey:'private-file'}};const{page,errors}=await open(browser,{initial});await page.locator('.record').click();await page.locator('#saved-pdf').click();await page.locator('#approved-preview iframe').waitFor();assert.match(await page.locator('#approved-preview iframe').getAttribute('src'),/^blob:/);await page.getByRole('button',{name:'Mobile',exact:true}).click();await page.getByText('No mobile mockup linked yet.').waitFor();assert.equal(await page.locator('#approved-preview iframe').count(),0);await page.evaluate(()=>window.changeSession({session:null}));assert.equal(await page.locator('iframe').count(),0);assert.deepEqual(errors,[]);}finally{await browser.close();}});

for(const width of [1440,390])test(`direct URLs, copied links, history and Back/Forward restore at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const url='https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=mobile&filter=strict&q=Customized&preview=1&history=1&revision=1';
  const {page,store,errors}=await open(browser,{width,url});
  const verify=async p=>{await p.getByRole('heading',{name:'Mobile approval evidence'}).waitFor();await p.locator('.history details[open]').waitFor();assert.equal(await p.locator('#search').inputValue(),'Customized');assert.equal(await p.locator('[data-filter=strict]').getAttribute('aria-pressed'),'true');await p.locator('.production-image[data-viewport-width="402"]').waitFor();assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);};
  await verify(page);await page.reload();await verify(page);
  const fresh=await open(browser,{width,url:page.url(),store});await verify(fresh.page);
  await page.getByRole('button',{name:'Desktop',exact:true}).click();await page.getByRole('heading',{name:'Desktop approval evidence'}).waitFor();
  await page.goBack();await verify(page);await page.goForward();await page.getByRole('heading',{name:'Desktop approval evidence'}).waitFor();
  await page.locator('#preview').click();assert.equal(new URL(page.url()).searchParams.get('preview'),'0');await page.reload();await page.locator('#preview').waitFor();assert.equal(await page.locator('#live-preview').isVisible(),false);
  if(!await page.locator('[data-filter=missing]').isVisible())await page.locator('#library-panel>summary').click();await page.locator('[data-filter=missing]').click();assert.equal(new URL(page.url()).searchParams.get('filter'),'missing');await page.goBack();await page.locator('[data-filter=strict][aria-pressed=true]').waitFor();await page.goForward();await page.locator('[data-filter=missing][aria-pressed=true]').waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(fresh.errors,[]);
 }finally{await browser.close();}
});
for(const width of [1440,390])test(`private draft survives refresh, copied editor and navigation at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const {page,store,errors}=await open(browser,{width,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=mobile&edit=1'});
  await page.locator('[name=notes]').fill('Private recoverable work');await page.getByText('Draft saved privately.',{exact:true}).waitFor();
  assert.equal(page.url().includes('Private'),false);const editorUrl=page.url();await page.reload();await page.getByText('Recovered your saved draft.',{exact:true}).waitFor();assert.equal(await page.locator('[name=notes]').inputValue(),'Private recoverable work');
  const copied=await open(browser,{width,url:editorUrl,store});await copied.page.getByText('Recovered your saved draft.',{exact:true}).waitFor();assert.equal(await copied.page.locator('[name=notes]').inputValue(),'Private recoverable work');
  await page.locator('#cancel').click();await page.locator('.draft-link').waitFor({state:'attached'});await page.goBack();await page.getByText('Recovered your saved draft.',{exact:true}).waitFor();await page.goForward();await page.locator('#workspace').waitFor();
  if(!await page.locator('.draft-link').isVisible())await page.locator('#library-panel>summary').click();await page.locator('.draft-link').click();await page.locator('#save').click();await page.getByText('Saved privately. Revision 2.').waitFor();assert.equal(Object.keys(store.drafts).length,0);assert.equal(store.rows[0].value.notes,'Private recoverable work');
  if(!await page.locator('#add').isVisible())await page.locator('#library-panel>summary').click();await page.locator('#add').click();await page.locator('[name=name]').fill('Unfinished new PDP');await page.getByText('Draft saved privately.',{exact:true}).waitFor();const newUrl=page.url();assert.equal(new URL(newUrl).searchParams.get('edit'),'new');await page.reload();await page.getByText('Recovered your saved draft.',{exact:true}).waitFor();assert.equal(await page.locator('[name=name]').inputValue(),'Unfinished new PDP');
  const fresh=await open(browser,{width,url:newUrl,store});await fresh.page.getByText('Recovered your saved draft.',{exact:true}).waitFor();assert.equal(await fresh.page.locator('[name=name]').inputValue(),'Unfinished new PDP');
  assert.deepEqual(errors,[]);assert.deepEqual(copied.errors,[]);assert.deepEqual(fresh.errors,[]);
 }finally{await browser.close();}
});
test('failed draft persistence blocks closing and authentication preserves editor destination',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const url='https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=mobile&edit=1';
  const signedOut=await open(browser,{signedIn:false,url});await signedOut.page.locator('#sign-in input').waitFor();assert.equal(await signedOut.page.evaluate(()=>window.signInOptions.forceRedirectUrl),url);
  const {page}=await open(browser,{url,failDraft:true});await page.locator('[name=notes]').fill('Keep this edit');await page.locator('#cancel').click();await page.getByText(/Draft not saved: Draft service unavailable/).waitFor();assert.equal(await page.locator('#editor').isVisible(),true);assert.equal(await page.locator('[name=notes]').inputValue(),'Keep this edit');assert.equal(new URL(page.url()).searchParams.get('edit'),'1');
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`history pagination restores from copied URL and Back at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const hist=Array.from({length:55},(_,i)=>({...structuredClone(seed),version:i+1}));const store={rows:[hist[54]],hist,drafts:{}};
  const {page}=await open(browser,{width,store,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop&history=1'});
  await page.getByRole('button',{name:'Older revisions',exact:true}).click();await page.getByText(/Revision 1 ·/).waitFor();assert.equal(new URL(page.url()).searchParams.get('before'),'6');
  await page.locator('details[data-revision="3"] summary').click();await page.waitForFunction(()=>new URL(location.href).searchParams.get('revision')==='3');
  const fresh=await open(browser,{width,store,url:page.url()});await fresh.page.locator('details[data-revision="3"][open]').waitFor();await page.reload();await page.locator('details[data-revision="3"][open]').waitFor();
  await page.getByRole('button',{name:'Latest revisions',exact:true}).click();await page.getByText(/Revision 55 ·/).waitFor();await page.goBack();await page.locator('details[data-revision="3"][open]').waitFor();
 }finally{await browser.close();}
});

test('PDF actions never misalign the approved and live preview areas',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const initial=structuredClone(seed);initial.value.references={desktop:{mockupUrl:'https://example.com/source',emailUrl:'',approvalDate:'',approvalVersion:'Saved approved desktop.pdf',pdfPage:'1',fileKey:'private-file'}};
  const {page,errors}=await open(browser,{initial,width:1440,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop&preview=1'});
  await page.locator('#approved-preview iframe').waitFor();
  for(const width of [1440,1100,900]){
   await page.setViewportSize({width,height:1000});
   const boxes=await page.evaluate(()=>Object.fromEntries(['approved-preview','live-preview'].map(id=>{const r=document.getElementById(id).getBoundingClientRect();return[id,{x:r.x,y:r.y,width:r.width}];})));
   assert.equal(boxes['approved-preview'].y,boxes['live-preview'].y);assert.ok(boxes['live-preview'].x>boxes['approved-preview'].x+boxes['approved-preview'].width);
  }
  await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'/private/tmp/pdp-aligned-previews.png',fullPage:true});
  await page.setViewportSize({width:390,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('production capture is labeled, private, and cleared on sign-out; missing capture stays explicit',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const {page,errors}=await open(browser,{url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});
  await page.locator('.production-image').waitFor();assert.match(await page.locator('.production-image').getAttribute('src'),/^blob:/);assert.match(await page.locator('#capture-meta').innerText(),/Captured.*1440 px wide.*not a live feed/);assert.match(await page.locator('#capture-full').getAttribute('href'),/^blob:/);assert.equal(await page.locator('#live-preview iframe').count(),0);
  await page.evaluate(()=>window.changeSession({session:null}));assert.equal(await page.locator('.production-image').count(),0);assert.equal(await page.locator('#capture-full').count(),0);
  const missing=await open(browser,{missingCapture:true,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=mobile'});await missing.page.getByText('No capture saved for this page and device.',{exact:true}).waitFor();assert.equal(await missing.page.locator('.production-image').count(),0);assert.equal(await missing.page.getByRole('link',{name:'Open live page'}).isVisible(),true);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('private files reuse in-flight and completed downloads and clear when the session changes',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const initial=structuredClone(seed);initial.value.references={desktop:{mockupUrl:'',emailUrl:'',approvalDate:'',approvalVersion:'Desktop.pdf',pdfPage:'1',fileKey:'private-file'}};
  const {page,fileCalls,errors}=await open(browser,{initial,fileDelay:250,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});
  await page.locator('#saved-pdf').click();await page.locator('#saved-pdf').click();await page.locator('.production-image').waitFor();await page.locator('#approved-preview iframe').waitFor();assert.equal(fileCalls.filter(k=>k==='pdf:private-file').length,1);assert.equal(fileCalls.filter(k=>k==='capture:capture-desktop').length,1);
  await page.getByRole('button',{name:'Mobile',exact:true}).click();await page.locator('.production-image[data-viewport-width="402"]').waitFor();await page.getByRole('button',{name:'Desktop',exact:true}).click();await page.locator('.production-image[data-viewport-width="1440"]').waitFor();assert.equal(fileCalls.filter(k=>k==='capture:capture-desktop').length,1);assert.equal(fileCalls.filter(k=>k==='pdf:private-file').length,1);
  await page.evaluate(()=>{const s=window.Clerk.session;window.changeSession({session:null});window.changeSession({session:{...s,id:'owner-new-session'}});});await page.locator('.production-image').waitFor();assert.equal(fileCalls.filter(k=>k==='capture:capture-desktop').length,2);assert.equal(fileCalls.filter(k=>k==='pdf:private-file').length,2);assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('a failed private download can retry rather than remaining cached as an error',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const {page,fileCalls}=await open(browser,{failFirstFile:true,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});
  await page.getByText('Capture unavailable. Open the live page above.',{exact:true}).waitFor();await page.locator('#preview').click();await page.locator('#preview').click();await page.locator('.production-image').waitFor();assert.equal(fileCalls.filter(k=>k==='capture:capture-desktop').length,2);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`edit a field in place, recover its draft, and restore navigation at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const initial=structuredClone(seed);initial.value.emailUrl='';
  const {page,store,rows,errors}=await open(browser,{initial,width,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=mobile'});
  await page.getByRole('button',{name:'Add approval email',exact:true}).click();const form=page.locator('[data-field=emailUrl] .field-form');await form.locator('input').fill('https://example.com/mobile-approval');await form.getByText('Unfinished edit saved privately.',{exact:true}).waitFor();assert.equal(await page.locator('#workspace').isVisible(),true);assert.equal(await page.locator('#editor').isVisible(),false);assert.equal(new URL(page.url()).searchParams.get('field'),'emailUrl');assert.equal(page.url().includes('mobile-approval'),false);
  const copied=await open(browser,{width,initial,store,url:page.url()});await copied.page.getByText('Recovered unfinished edit.',{exact:true}).waitFor();assert.equal(await copied.page.locator('[data-field=emailUrl] input').inputValue(),'https://example.com/mobile-approval');
  await page.reload();await page.getByText('Recovered unfinished edit.',{exact:true}).waitFor();await page.locator('[data-field=emailUrl] [data-close]').click();await page.goBack();await page.getByText('Recovered unfinished edit.',{exact:true}).waitFor();await page.goForward();assert.equal(await page.locator('.field-form').count(),0);
  await page.getByRole('button',{name:'Add approval email',exact:true}).click();await page.locator('[data-field=emailUrl] [data-save]').click();await page.getByText('Approval email saved.',{exact:true}).waitFor();assert.equal(rows[0].value.references.mobile.emailUrl,'https://example.com/mobile-approval');assert.equal(rows[0].value.emailUrl,'');assert.equal(Object.keys(store.fieldDrafts).length,0);
  await page.getByRole('button',{name:'Edit product name',exact:true}).click();await page.locator('[data-field=name] input').fill('Changed card title');await page.getByRole('button',{name:'Desktop',exact:true}).click();await page.getByRole('heading',{name:'Desktop approval evidence'}).waitFor();assert.equal(Object.keys(store.fieldDrafts).length,1);if(!await page.locator('.draft-link').isVisible())await page.locator('#library-panel>summary').click();await page.locator('.draft-link').click();await page.getByText('Recovered unfinished edit.',{exact:true}).waitFor();assert.equal(await page.locator('[data-field=name] input').inputValue(),'Changed card title');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:'/private/tmp/pdp-inline-'+width+'.png',fullPage:true});assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('failed inline saves retain the edit and its private draft',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const {page,store}=await open(browser,{failSave:true,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop&field=notes'});await page.locator('[data-field=notes] textarea').fill('Retain my note');await page.locator('[data-field=notes] [data-save]').click();await page.getByText(/This PDP changed since you opened it.*Your edit is still here/).waitFor();assert.equal(await page.locator('[data-field=notes] textarea').inputValue(),'Retain my note');assert.equal(store.fieldDrafts['card-a|desktop|notes'].value,'Retain my note');}finally{await browser.close();}});

test('inline PDF upload can save directly beside the approved reference',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const {page,rows}=await open(browser,{url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=mobile&field=fileKey'});await page.locator('[data-field=fileKey] [data-file]').setInputFiles({name:'Updated mockup.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 test')});await page.getByText('Unfinished edit saved privately.',{exact:true}).waitFor();await page.locator('[data-field=fileKey] [data-save]').click();await page.getByText('Saved PDF saved.',{exact:true}).waitFor();assert.ok(rows[0].value.references.mobile.fileKey);assert.equal(rows[0].value.references.desktop,undefined);}finally{await browser.close();}});
test('failed inline draft persistence blocks navigation and preserves the typed value',async()=>{const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{const {page}=await open(browser,{failDraft:true,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop&field=notes'});await page.locator('[data-field=notes] textarea').fill('Do not lose this');await page.getByRole('button',{name:'Mobile',exact:true}).click();await page.getByText(/Draft service unavailable.*Your edit is still here/).waitFor();assert.equal(new URL(page.url()).searchParams.get('device'),'desktop');assert.equal(await page.locator('[data-field=notes] textarea').inputValue(),'Do not lose this');}finally{await browser.close();}});

for(const width of [1440,390])test(`persistent production cache reuses bytes after reload and updates immutable versions at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const store={captureSuffix:''};const{page,fileCalls,calls,errors}=await open(browser,{width,store,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});
  await page.locator('.production-image').waitFor();assert.equal(fileCalls.length,1);
  await page.reload();await page.locator('.production-image').waitFor();assert.equal(fileCalls.length,1);assert.equal(calls.filter(c=>c.path==='pdpApprovals:capture').length,2);
  await page.getByRole('button',{name:'Mobile',exact:true}).click();await page.locator('.production-image[data-viewport-width="402"]').waitFor();assert.equal(fileCalls.length,2);
  await page.reload();await page.locator('.production-image[data-viewport-width="402"]').waitFor();assert.equal(fileCalls.length,2);
  store.captureSuffix='-new';await page.reload();await page.locator('.production-image').waitFor();assert.equal(fileCalls.at(-1),'capture:capture-mobile-new');assert.equal(fileCalls.length,3);
  store.denied=true;await page.reload();await page.getByText('This account is not authorized for PDP approvals.').first().waitFor();assert.equal(await page.locator('.production-image').count(),0);assert.equal(fileCalls.length,3);
  store.denied=false;await page.reload();await page.locator('.production-image').waitFor();assert.equal(fileCalls.length,3);
  await page.evaluate(()=>window.changeSession({session:null}));
  await page.waitForFunction(()=>new Promise(resolve=>{const r=indexedDB.open('pdp-production-cache');r.onsuccess=()=>{const db=r.result,tx=db.transaction('metadata'),count=tx.objectStore('metadata').count();count.onsuccess=()=>{resolve(count.result===0);db.close();};};}));
  await page.reload();await page.locator('.production-image').waitFor();assert.equal(fileCalls.length,4);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('expired or unavailable persistent storage falls back to authenticated image downloads',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const{page,fileCalls,errors}=await open(browser,{url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});await page.locator('.production-image').waitFor();
  await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('pdp-production-cache');r.onsuccess=()=>{const db=r.result,tx=db.transaction('metadata','readwrite'),s=tx.objectStore('metadata'),all=s.getAll();all.onsuccess=()=>all.result.forEach(item=>s.put({...item,expires:0}));tx.oncomplete=()=>{db.close();resolve();};tx.onerror=reject;};}));
  await page.reload();await page.locator('.production-image').waitFor();assert.equal(fileCalls.length,2);
  await page.addInitScript(()=>{indexedDB.open=()=>{throw Error('Storage disabled');};});await page.reload();await page.locator('.production-image').waitFor();assert.equal(fileCalls.length,3);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('a copied record link in a fresh tab reuses the authorized session capture cache',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})}),context=await browser.newContext();try{
  const first=await open(context,{url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});await first.page.locator('.production-image').waitFor();assert.equal(first.fileCalls.length,1);
  const second=await open(context,{url:first.page.url()});await second.page.locator('.production-image').waitFor();assert.equal(second.fileCalls.length,0);assert.equal(second.calls.filter(c=>c.path==='pdpApprovals:capture').length,1);
  await second.page.getByRole('button',{name:'Sign out',exact:true}).click();await second.page.waitForURL('https://www.john-ta.com/tools/pdp-approvals/');
  await first.page.reload();await first.page.locator('.production-image').waitFor();assert.equal(first.fileCalls.length,2);assert.deepEqual([...first.errors,...second.errors],[]);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`approved file variants restore direct links and keep marketplace separate at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
 const initial=structuredClone(seed),reference={mockupUrl:'',emailUrl:'',approvalDate:'2026-07-21',approvalVersion:'Alternate original.pdf',pdfPage:'3',fileKey:'alternate'};
 initial.value.supportingReferences=[{device:'desktop',surface:'pdp',label:'XX.XX PDP',reference},{device:'desktop',surface:'marketplace',label:'See Terms marketplace',reference:{...reference,fileKey:'marketplace',pdfPage:'4'}}];
 const{page,errors}=await open(browser,{width,initial,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});
 if(!await page.getByRole('link',{name:'XX.XX PDP',exact:true}).isVisible())await page.locator('#reference-files>summary').click();await page.getByRole('link',{name:'XX.XX PDP',exact:true}).click();await page.locator('#approved-preview iframe').waitFor();assert.match(page.url(),/reference=alternate/);assert.match(await page.locator('#approved-preview iframe').getAttribute('src'),/#page=3$/);await page.locator('.production-image').waitFor();assert.equal(await page.getByRole('button',{name:'Edit approval date',exact:true}).count(),0);
 await page.reload();await page.locator('#approved-preview iframe').waitFor();assert.match(await page.locator('#approved-preview iframe').getAttribute('src'),/#page=3$/);
 const copied=await open(browser,{width,initial,url:page.url()});await copied.page.locator('#approved-preview iframe').waitFor();assert.match(await copied.page.locator('#approved-preview iframe').getAttribute('src'),/#page=3$/);
 if(!await page.getByRole('link',{name:'See Terms marketplace',exact:true}).isVisible())await page.locator('#reference-files>summary').click();await page.getByRole('link',{name:'See Terms marketplace',exact:true}).click();await page.getByText(/Marketplace reference only/).waitFor();await page.locator('#approved-preview iframe').waitFor();assert.equal(await page.locator('.production-image').count(),0);assert.match(await page.locator('#approved-preview iframe').getAttribute('src'),/#page=4$/);
 await page.goBack();await page.locator('.production-image').waitFor();assert.match(page.url(),/reference=alternate/);await page.goForward();await page.getByText(/Marketplace reference only/).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:'/private/tmp/pdp-reference-files-'+width+'.png',fullPage:true});
 await page.getByRole('button',{name:'Mobile',exact:true}).click();assert.equal(new URL(page.url()).searchParams.has('reference'),false);await page.locator('.production-image[data-viewport-width="402"]').waitFor();assert.equal(await page.locator('[data-reference]').count(),0);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`complete desktop evidence clearly identifies a missing mobile mockup at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const initial=structuredClone(seed),ref={mockupUrl:'',emailUrl:'https://example.com/approval-email',approvalDate:'2026-10-01',approvalVersion:'Approved desktop.pdf',pdfPage:'2',fileKey:'approved-desktop'};
  initial.value.references={desktop:ref,mobile:{mockupUrl:'',emailUrl:ref.emailUrl,approvalDate:'',approvalVersion:'',pdfPage:''}};
  const{page,errors}=await open(browser,{width,initial,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});
  await page.locator('#approved-preview iframe').waitFor();assert.equal(await page.locator('.record .badge.warn').textContent(),'Mobile mockup missing');assert.equal(await page.locator('.badges .badge.warn').textContent(),'Mobile mockup missing');assert.match(await page.locator('#approved-preview iframe').getAttribute('src'),/#page=2$/);assert.equal(await page.getByRole('link',{name:'Open approval email chain'}).count(),1);
  await page.getByRole('button',{name:'Mobile',exact:true}).click();await page.getByText('No mobile mockup linked yet.').waitFor();assert.equal(await page.locator('#approved-preview iframe').count(),0);assert.equal(await page.locator('.record .badge.warn').textContent(),'Mobile mockup missing');
  await page.goBack();await page.locator('#approved-preview iframe').waitFor();assert.match(await page.locator('#approved-preview iframe').getAttribute('src'),/#page=2$/);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('expired browser authentication refreshes once and opens the library',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const{page,calls,errors}=await open(browser,{authFailure:true});await page.locator('.record').waitFor();assert.equal(calls.filter(c=>c.path==='pdpApprovals:workspace').length,2);assert.equal(await page.evaluate(()=>window.tokenOptions.filter(o=>o.skipCache).length),1);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});
test('persistent authentication and service errors explain the failure without exposing records',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const auth=await open(browser,{authAlways:true});await auth.page.getByText(/Your sign-in could not be renewed/).first().waitFor();assert.equal(auth.calls.length,2);assert.equal(await auth.page.locator('#workspace').isVisible(),false);
  const service=await open(browser,{serviceError:true});await service.page.getByText('The library request was rejected. (HTTP 400)',{exact:true}).first().waitFor();assert.equal(service.calls.length,1);assert.equal(await service.page.locator('#workspace').isVisible(),false);
 }finally{await browser.close();}
});
test('a missing named token falls back to the active session and file reads can renew authentication',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const{page,fileCalls,errors}=await open(browser,{nullTemplate:true,fileAuthFailure:true,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});await page.locator('.production-image').waitFor();assert.equal(fileCalls.length,2);assert.equal(await page.evaluate(()=>window.tokenOptions.some(o=>o.skipCache&&o.template==='convex')),true);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

for(const width of [1440,1280,390])test(`comparison is immediately visible and library navigation restores at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});try{
  const initial=structuredClone(seed),reference={mockupUrl:'',emailUrl:'https://example.com/approval',approvalDate:'2026-10-01',approvalVersion:'Approved original desktop mockup.pdf',pdfPage:'1',fileKey:'approved-desktop'};
  initial.value.references={desktop:reference,mobile:{...reference,fileKey:'approved-mobile'}};initial.value.supportingReferences=[{device:'desktop',surface:'pdp',label:'Alternate approved version',reference:{...reference,fileKey:'alternate'}},{device:'desktop',surface:'marketplace',label:'Marketplace approved version',reference:{...reference,fileKey:'marketplace'}}];
  const rows=Array.from({length:27},(_,i)=>({...structuredClone(initial),key:i?'other-'+i:'card-a',value:{...structuredClone(initial.value),name:i?'Other card '+i:initial.value.name}}));
  const{page,errors}=await open(browser,{width,height:800,initial,store:{rows},url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop'});
  await page.locator('.production-image').waitFor();await page.locator('#approved-preview iframe').waitFor();
  const positions=await page.evaluate(()=>({approved:document.querySelector('#approved-preview').getBoundingClientRect().top,live:document.querySelector('#live-preview').getBoundingClientRect().top,scroll:scrollY,overflow:document.documentElement.scrollWidth>innerWidth}));
  assert.equal(positions.scroll,0);assert.equal(positions.overflow,false);assert(positions.approved<=(width>760?280:340),JSON.stringify(positions));if(width>760){assert(Math.abs(positions.live-positions.approved)<2);assert(positions.live<280);}
  await page.screenshot({path:'/private/tmp/pdp-comparison-first-'+width+'.png',fullPage:false});
  if(width<761){assert.equal(await page.locator('#search').isVisible(),false);await page.locator('#library-panel>summary').click();assert.equal(new URL(page.url()).searchParams.get('library'),'1');await page.reload();await page.locator('.production-image').waitFor();assert.equal(await page.locator('#search').isVisible(),true);await page.locator('#library-panel>summary').click();await page.goBack();await page.locator('#search').waitFor();await page.goForward();await page.locator('#search').waitFor({state:'hidden'});}
  await page.locator('#reference-files>summary').click();await page.getByRole('link',{name:'Alternate approved version',exact:true}).click();await page.locator('#approved-preview iframe').waitFor();assert.equal(new URL(page.url()).searchParams.get('reference'),'alternate');assert.equal(await page.locator('#reference-files').getAttribute('open'),null);await page.reload();await page.locator('#approved-preview iframe').waitFor();assert.equal(new URL(page.url()).searchParams.get('reference'),'alternate');assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`opening the local HTML takes the intended private view to hosted sign-in at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try{
  const page=await browser.newPage({viewport:{width,height:900}}),authOrigins=[];
  page.on('request',r=>{if(new URL(r.url()).hostname==='clerk.john-ta.com')authOrigins.push(r.frame().url());});
  await page.route('https://www.john-ta.com/**',async r=>{
    const u=new URL(r.request().url());
    if(u.pathname==='/tools/pdp-approvals/')return r.fulfill({contentType:'text/html',body:'<label>Email address<input></label>'});
    return r.fulfill({contentType:'text/html',body:'<p>Previous page</p>'});
  });
  await page.goto('https://www.john-ta.com/previous');
  const source=require('node:url').pathToFileURL(path.join(root,'tools/pdp-approvals/index.html'));
  source.search='?pdp=card-a&device=mobile&reference=ref1&filter=copy&q=cash&check=1&edit=1&token=discarded';source.hash='private';
  const navigation=page.waitForURL('https://www.john-ta.com/tools/pdp-approvals/**');
  await page.goto(source.href,{waitUntil:'commit'});await navigation;await page.getByLabel('Email address').waitFor();
  const dest=new URL(page.url());assert.deepEqual(Object.fromEntries(dest.searchParams),{pdp:'card-a',reference:'ref1',device:'mobile',filter:'copy',q:'cash',check:'1',edit:'1'});
  assert.equal(dest.hash,'');assert.equal(authOrigins.length,0);
  await page.reload();await page.getByLabel('Email address').waitFor();await page.goBack();await page.getByText('Previous page').waitFor();
  await page.goForward();assert.equal(page.url(),dest.href);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`the current approved PDF and dated future offer have distinct private links at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try{
  const record=structuredClone(seed);
  const ref={mockupUrl:'',emailUrl:'',approvalDate:'',approvalVersion:'Future offer',pdfPage:'1',fileKey:'upcoming'};
  record.value.references={desktop:ref};record.value.supportingReferences=[{device:'desktop',surface:'pdp',label:'Current offer',reference:{...ref,fileKey:'current'}}];
  const current={status:'match',gateStatus:'match',fileKey:'current',dailyFile:'current',reviewed:true,scheduled:{fileKey:'upcoming',effectiveAt:Date.parse('2027-02-01T08:00:00Z')},campaign:{status:'match'}};
  const future={...current,status:'mismatch',gateStatus:'mismatch',fileKey:'upcoming'};
  const store={rows:[record],review:{desktop:current},byReference:{current,upcoming:future}};
  const {page}=await open(browser,{width,store,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop&check=1'});
  const daily=page.getByRole('link',{name:'View the upcoming PDF'});await daily.waitFor();
  assert.equal(new URL(page.url()).searchParams.has('reference'),false);assert.match(await page.locator('#check-toggle').textContent(),/Exact match/);
  await daily.click();await page.getByText('Upcoming PDF differs from today’s page').waitFor();
  assert.equal(new URL(page.url()).searchParams.get('reference'),'upcoming');assert.match(await page.locator('#check-toggle').textContent(),/effective February 1, 2027/);
  assert.equal(await page.locator('[data-watch]').count(),0);const link=page.url();
  await page.reload();await page.getByText('Upcoming PDF differs from today’s page').waitFor();
  const other=await open(browser,{width,store,url:link});await other.page.getByText('Upcoming PDF differs from today’s page').waitFor();
  await page.goBack();await daily.waitFor();await page.goForward();await page.getByText('Upcoming PDF differs from today’s page').waitFor();
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`the default preview follows the device's live APR and explicit PDF links stay pinned at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try{
  const device=width===390?'mobile':'desktop',record=structuredClone(seed);
  const store={rows:[record],review:{},byReference:{}};
  const report=(fileKey,display)=>({fileKey,dailyFile:fileKey,status:display==='numeric'?'rates':'match',gateStatus:'match',
    reviewed:true,apr:{fileKey,display,status:'selected'},campaign:{status:'match'}});
  record.value.references={};record.value.supportingReferences=[];
  for(const mode of ['desktop','mobile']){
    const primary={fileKey:'terms-'+mode,approvalVersion:'See Terms '+mode,pdfPage:'1'};
    const numeric={fileKey:'numeric-'+mode,approvalVersion:'XX.XX '+mode,pdfPage:'3'};
    record.value.references[mode]=primary;
    record.value.supportingReferences.push({device:mode,surface:'pdp',label:numeric.approvalVersion,reference:numeric});
    store.review[mode]=report(numeric.fileKey,'numeric');
    store.byReference[primary.fileKey]={...store.review[mode],fileKey:primary.fileKey,status:'mismatch',gateStatus:'mismatch'};
  }
  const url='https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device='+device;
  const {page,fileCalls,errors}=await open(browser,{width,store,url});
  const checkPreview=async(p,number,label)=>{
    await p.locator('#approved-preview iframe').waitFor();
    assert.match(await p.locator('#approved-preview iframe').getAttribute('src'),new RegExp('#page='+number+'$'));
    await p.locator('#apr-choice').filter({hasText:label}).waitFor();
  };
  await checkPreview(page,3,'Numeric APR displayed');
  assert.equal(await page.locator('#copy-check').isVisible(),false);
  assert.equal(new URL(page.url()).searchParams.has('reference'),false);
  assert.equal(fileCalls.includes('pdf:numeric-'+device),true);assert.equal(fileCalls.includes('pdf:terms-'+device),false);
  const copied=await open(browser,{width,store,url:page.url()});await checkPreview(copied.page,3,'Numeric APR displayed');
  await page.reload();await checkPreview(page,3,'Numeric APR displayed');
  await page.locator('#reference-files>summary').click();
  await page.getByRole('link',{name:'See Terms '+device,exact:true}).click();
  await checkPreview(page,1,'XX.XX mockup required');assert.equal(new URL(page.url()).searchParams.get('reference'),'terms-'+device);
  assert.match(await page.locator('#check-toggle').textContent(),/Alternate PDF/);
  await page.getByRole('link',{name:'Open current mockup'}).click();await checkPreview(page,3,'Numeric APR displayed');
  await page.goBack();await checkPreview(page,1,'XX.XX mockup required');
  await page.goForward();await checkPreview(page,3,'Numeric APR displayed');
  store.review[device]=report('terms-'+device,'no-numeric');await page.reload();
  await checkPreview(page,1,'No numeric APR displayed');assert.equal(new URL(page.url()).searchParams.has('reference'),false);
  const other=device==='desktop'?'Mobile':'Desktop';
  await page.getByRole('button',{name:other,exact:true}).click();await checkPreview(page,3,'Numeric APR displayed');
  await page.goBack();await checkPreview(page,1,'No numeric APR displayed');
  store.review[device]={fileKey:'',dailyFile:'',status:'apr-unknown',gateStatus:'apr-unknown',apr:{fileKey:'',status:'unknown',display:'unknown'}};
  const count=fileCalls.filter(c=>c.startsWith('pdf:')).length;await page.reload();
  await page.getByText('The live APR display and its approved mockup need review.').waitFor();
  assert.equal(await page.locator('#approved-preview iframe').count(),0);assert.equal(fileCalls.filter(c=>c.startsWith('pdf:')).length,count);
  assert.deepEqual(errors,[]);assert.deepEqual(copied.errors,[]);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`copy issue links restore the private reference and one-character difference at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try {
  const initial=structuredClone(seed);
  const ref={mockupUrl:'',emailUrl:'',approvalDate:'',approvalVersion:'Approved alternative',pdfPage:'1',fileKey:'pdf-alt'};
  initial.value.supportingReferences=[{device:'desktop',surface:'pdp',label:'Alternate PDF',reference:ref}];
  const store={rows:[initial],drafts:{},hist:[],summary:[{key:'card-a',device:'desktop',fileKey:'pdf-alt',status:'mismatch'}],
    review:{desktop:{status:'mismatch',fileKey:'pdf-alt',dailyFile:'pdf-alt',page:1,checkedAt:Date.now(),matched:0,total:1,
      rows:[{expectedNumber:1,liveNumber:1,kind:'changed',parts:[{side:'both',value:'Don'},{side:'approved',value:'’'},{side:'both',value:'t expire.'}]}]}}};
  const url='https://www.john-ta.com/tools/pdp-approvals/?filter=copy';
  const {page,errors}=await open(browser,{width,url,initial,store});
  await page.locator('#list .record').click();
  const verify=async p=>{
    await p.locator('#copy-check mark').waitFor();assert.equal(await p.locator('#copy-check mark').textContent(),'’');
    assert.equal(new URL(p.url()).searchParams.get('reference'),'pdf-alt');assert.equal(new URL(p.url()).searchParams.get('check'),'1');
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  };
  await verify(page);await page.reload();await verify(page);
  const copied=await open(browser,{width,url:page.url(),initial,store});await verify(copied.page);
  await page.locator('#check-toggle').click();assert.equal(await page.locator('#copy-check').isVisible(),false);
  await page.goBack();await verify(page);await page.goForward();await page.locator('#copy-check').waitFor({state:'hidden'});
  await page.goBack();await verify(page);await page.evaluate(()=>window.changeSession({session:null}));
  assert.equal(await page.locator('#copy-check').count(),0);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`published issuer terms verify the rates independently of the selected PDF at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try {
  const sourceUrl='https://app.affil.ai/products/synthetic?feedVersion=2';
  const current={status:'rates',gateStatus:'match',fileKey:'ref',dailyFile:'ref',page:2,matched:0,total:1,checkedAt:Date.now(),
   rows:[{expectedNumber:1,liveNumber:1,kind:'rate',parts:[{side:'both',value:'Members’ APR is '},
    {side:'approved',value:'XX.XX'},{side:'live',value:'12.34'},{side:'both',value:'%.'}]}],
   campaign:{status:'match',matched:1,total:1,version:2,sourceUrl,syncedAt:Date.now(),rows:[]}};
  const device=width===390?'mobile':'desktop',store={rows:[structuredClone(seed)],review:{[device]:current}};
  const {page,errors}=await open(browser,{width,store,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device='+device+'&check=1'});
  const campaign=page.locator('#copy-check .copy-source');
  await campaign.getByText('Affil published marketing bullets').waitFor();
  assert.match(await campaign.innerText(),/1 of 1 bullets matched exactly/);
  assert.equal(await campaign.getByRole('link',{name:'Open published version 2'}).getAttribute('href'),sourceUrl);
  assert.equal(await campaign.locator('mark').count(),0);
  assert.equal(await page.locator('#check-toggle').innerText(),'Copy check · Exact match');
  assert.equal(await page.locator('#check-toggle').getAttribute('data-issue'),'false');
  assert.match(await page.locator('#copy-check .copy-status').innerText(),/PDF contains rate placeholders/);
  assert.deepEqual(await page.locator('#copy-check mark').allTextContents(),['XX.XX','12.34']);
  assert.equal(page.url().includes('12.34'),false);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

for(const width of [1440,390])test(`a proposed-copy check survives a failed upload, refresh, a copied link and Back/Forward at ${width}px`,async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try {
  const device=width===390?'mobile':'desktop',rows=[{expectedNumber:1,liveNumber:1,kind:'changed',parts:[
    {side:'both',value:'It'},{side:'approved',value:'’'},{side:'both',value:'s approved.'}]}];
  const store={rows:[structuredClone(seed)],rejectProposal:true,review:{[device]:{status:'match',gateStatus:'match',
    fileKey:'ref',dailyFile:'ref',matched:1,total:1,campaign:{status:'match',matched:1,total:1,version:2}}},
    proposal:{status:'mismatch',gateStatus:'issuer-mismatch',matched:0,total:1,createdAt:Date.now(),rows,
     campaign:{status:'mismatch',matched:0,total:1,version:2,rows}}};
  const url='https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device='+device+'&check=1';
  const {page,calls,errors}=await open(browser,{width,store,url});
  const file={name:'unreleased-offer.txt',mimeType:'text/plain',buffer:Buffer.from('Its approved.\n')};
  await page.locator('[data-proposal-file]').setInputFiles(file);await page.getByText(/Choose your original file to retry/).waitFor();
  store.rejectProposal=false;await page.locator('[data-proposal-file]').setInputFiles(file);
  async function verify(p){
    const result=p.locator('[data-proposal-result]');await result.getByText('Proposed copy · Issuer copy differs').waitFor();
    assert.deepEqual(await result.locator('mark').allTextContents(),['’','’']);assert.equal(await result.getByText('Proposed',{exact:true}).count(),2);
    assert.equal(await p.locator('#check-toggle').textContent(),'Copy check · Exact match');assert.equal(new URL(p.url()).searchParams.get('reference'),'ref');
    assert.match(new URL(p.url()).searchParams.get('proposal'),/^[a-f0-9-]{36}$/);assert.doesNotMatch(p.url(),/approved|unreleased/);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await verify(page);
  const writes=calls.filter(c=>c.path==='pdpCopyChecks:saveProposal');
  assert.deepEqual(writes.at(-1).args.bullets,['Its approved.']);assert.equal(writes[0].args.requestId,writes[1].args.requestId);
  const copied=await open(browser,{width,store,url:page.url()});await verify(copied.page);
  await page.reload();await verify(page);
  await page.goBack();await page.getByRole('link',{name:'Open latest proposed copy check'}).waitFor();
  await page.goForward();await verify(page);assert.deepEqual(errors,[]);
 }finally{await browser.close();}
});

test('the APR scan reads visible labeled offer fields and distinguishes a complete no-rate layout from unreadable content',async()=>{
 const {visibleAprSummary}=await import('../../../scripts/pdp-approvals/scan.mjs');
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try{
  const page=await browser.newPage(),field=(label,value)=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>';
  const base=field('Rewards Rate','3% cash back')+field('Annual Fee','$0');
  const complete=base+field('Foreign Transaction Fee','3%')+field('Best Feature','Points');
  for(const [html,expected] of [
    ['<dl>'+base+field('Intro APR','0%')+'</dl>','numeric'],
    ['<dl>'+base+field('Regular APR','17.00% - 27.00%')+'</dl>','numeric'],
    ['<dl>'+base+field('Regular APR','See Terms')+'</dl>','no-numeric'],
    ['<dl>'+complete+'</dl><dl hidden>'+base+field('APR','20%')+'</dl>','no-numeric'],
    ['<dl>'+base+field('Regular APR','Pending')+'</dl>','unknown'],
    ['<dl>'+base+'</dl>','unknown'],['<dl>'+complete+'</dl><dl>'+complete+'</dl>','unknown'],
    ['<dl>'+base+'<dt>APR</dt></dl>','unknown'],['<div>20% APR</div>','unknown']
  ]){
    await page.setContent(html);assert.equal(await page.evaluate(visibleAprSummary),expected);
  }
 }finally{await browser.close();}
});

test('the scan reads rendered text, decodes entities and fails closed for ambiguous or missing lists',async()=>{
 const {visibleBullets}=await import('../../../scripts/pdp-approvals/scan.mjs');
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try {
  const p=await browser.newPage();
  await p.setContent('<h3>Card Highlights</h3><ul><li>Members&lsquo; terms &amp; rates.</li><li hidden>Hidden</li><li>Don<span>’</span>t expire.</li></ul>');
  assert.deepEqual(await p.evaluate(visibleBullets),['Members‘ terms & rates.','Don’t expire.']);
  await p.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<ul><li>Another marketing bullet</li></ul>'));
  assert.equal(await p.evaluate(visibleBullets),null);
  for(const html of ['<h3>Highlights</h3><ul></ul>','<h3>Highlights</h3><ul><li> </li></ul>',
    '<h3>Highlights</h3><ul><li>A</li></ul><h3>Card Highlights</h3><ul><li>B</li></ul>','<nav><ul><li>Other content</li></ul></nav>']){
    await p.setContent(html);assert.equal(await p.evaluate(visibleBullets),null);
  }
 } finally {await browser.close();}
});

test('a private verified text-file import preserves the PDF fingerprint, punctuation and a recoverable failed import',async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.PDP_TEST_CHROME?{executablePath:process.env.PDP_TEST_CHROME}:{})});
 try {
  const record=structuredClone(seed);record.value.references={desktop:{mockupUrl:'',emailUrl:'',approvalDate:'',approvalVersion:'Mockup.pdf',pdfPage:'2',fileKey:'ref-a'}};
  const store={rows:[record],review:{desktop:{status:'unverified',fileKey:'ref-a',dailyFile:'ref-a',page:2,reviewed:false}},rejectTranscript:true};
  const {page,calls}=await open(browser,{store,url:'https://www.john-ta.com/tools/pdp-approvals/?pdp=card-a&device=desktop&check=1'});
  const file={name:'proof.txt',mimeType:'text/plain',buffer:Buffer.from('Members’ rewards.\r\nKeep every mark!\r\n')};
  await page.locator('[data-transcript]').setInputFiles(file);
  await page.getByText(/Your original file is available to retry/).waitFor();
  store.rejectTranscript=false;await page.locator('[data-transcript]').setInputFiles(file);
  await page.locator('#copy-check .copy-status').getByText('Awaiting a fresh scan').waitFor();
  const write=calls.filter(c=>c.path==='pdpCopyChecks:saveBaseline').at(-1);
  assert.deepEqual(write.args.bullets,['Members’ rewards.','Keep every mark!']);
  assert.equal(write.args.fileKey,'ref-a');assert.equal(write.args.page,2);
  assert.equal(write.args.sha256,require('node:crypto').createHash('sha256').update('%PDF-1.4\n%%EOF').digest('base64'));
  assert.equal(page.url().includes('Members'),false);
 }finally{await browser.close();}
});
