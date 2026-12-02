// With the site served locally, run this with its installed Playwright.
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {chromium,devices}=require('playwright');
const base=process.env.FORT_GAME_URL||'http://127.0.0.1:8804/games/blanket-fort-architects/';
const out=fs.mkdtempSync(path.join(os.tmpdir(),'blanket-fort-qa-'));
const q=page=>new URL(page.url()).searchParams;
const visible=(page,id)=>page.locator('#'+id).waitFor({state:'visible'});
const view=page=>q(page).get('view')||'home';
const click=(page,selector,touch=false)=>touch?page.locator(selector).tap():page.locator(selector).click();
const spot=(page,i,touch)=>click(page,'[data-slot="'+i+'"]',touch);
const tool=(page,k,touch)=>click(page,'[data-tool="'+k+'"]',touch);
const place=async(page,k,i,touch)=>{await tool(page,k,touch);await spot(page,i,touch);};
const cover=async(page,a,b,touch)=>{await tool(page,'blanket',touch);await spot(page,a,touch);await spot(page,b,touch);};
async function dragPiece(page,kind,slot,touch) {
  const source=await page.locator('[data-tool="'+kind+'"]').boundingBox();
  const target=await page.locator('[data-slot="'+slot+'"]').boundingBox();
  const a={x:source.x+source.width/2,y:source.y+source.height/2};
  const b={x:target.x+target.width/2,y:target.y+target.height*.8};
  if(!touch) {
    await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();return;
  }
  const c=await page.context().newCDPSession(page);
  try {
    await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
    await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[b]});
    await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  } finally {await c.detach();}
}
async function layout(page) {
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page fits the viewport');
}
async function direct(browser,page,selector,options) {
  const url=page.url(); const fresh=await browser.newContext(options); const tab=await fresh.newPage();
  await tab.goto(url); await visible(tab,selector);
  await tab.reload(); await visible(tab,selector);
  assert.equal(tab.url(),url); await fresh.close();
}
async function exercise(browser,touch) {
  const device=touch?'phone':'desktop';
  const opts=touch?{...devices['iPhone 13'],deviceScaleFactor:1}:{viewport:{width:1280,height:850}};
  const context=await browser.newContext(opts);
  const page=await context.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{ if(r.url().startsWith(base) && r.status()>=400) errors.push(r.status()+' '+r.url()); });
  try {
    await page.goto(base); await visible(page,'home'); await page.evaluate(()=>document.fonts.ready); await layout(page);
    await page.screenshot({path:path.join(out,device+'-home.png'),fullPage:true});
    await page.locator('#rooms a').nth(1).click(); assert.equal(q(page).get('room'),'rain');
    await direct(browser,page,'home',opts);
    await page.goBack(); assert.equal(q(page).has('room'),false);
    await page.goForward(); assert.equal(q(page).get('room'),'rain');
    await page.locator('#rooms a').first().click();
    await click(page,'#guide-link',touch); await visible(page,'guide'); await direct(browser,page,'guide',opts);
    await click(page,'#guide-back',touch); await click(page,'#start-duo',touch); await visible(page,'coach');
    assert.equal(await page.locator('#bed-count').innerText(),'1 / 3 fit');
    assert.equal(await page.locator('#coach-title').innerText(),'Pepper and Pee are outside');
    assert.ok(await page.locator('#kit').isHidden());
    assert.equal(await page.locator('#spots button:enabled').count(),1);
    await page.screenshot({path:path.join(out,device+'-first-fort.png'),fullPage:true});
    // Tap the callout on the actual stack, then use the equivalent panel action.
    await click(page,'.spot.hint .spot-tag',touch);
    assert.equal(await page.locator('#turn-badge').innerText(),'Builder 2’s turn');
    assert.equal(await page.locator('#bed-count').innerText(),'2 / 3 fit');
    assert.match(await page.locator('#coach-title').innerText(),/too low for Pepper/);
    assert.equal(await page.locator('#mat-labels [data-state=low] b').innerText(),'Pepper');
    await direct(browser,page,'coach',opts);
    await click(page,'#coach-undo',touch); assert.equal(await page.locator('#bed-count').innerText(),'1 / 3 fit');
    await click(page,'#coach-act',touch); await click(page,'#coach-act',touch);
    assert.equal(await page.locator('#bed-count').innerText(),'3 / 3 fit');
    assert.equal(await page.locator('#coach-act').innerText(),'Roll in the corgis');
    await click(page,'#coach-act',touch); await visible(page,'testing'); await click(page,'#skip',touch); await visible(page,'result');
    assert.equal(await page.locator('#verdict').innerText(),'Room for three!');
    await click(page,'#guide-link',touch); await click(page,'#empty-start',touch); await visible(page,'kit');
    const id=q(page).get('fort'); assert.equal(q(page).get('mode'),'duo');
    assert.equal(await page.locator('#turn-badge').innerText(),'Builder 1’s turn');
    assert.ok(await page.locator('#test-fort').isDisabled()); await layout(page);
    await dragPiece(page,'p',0,touch); assert.equal(await page.locator('#turn-badge').innerText(),'Builder 2’s turn');
    await place(page,'b',0,touch); await place(page,'p',2,touch); await place(page,'p',2,touch);
    await place(page,'b',4,touch); await place(page,'b',4,touch);
    await tool(page,'blanket',touch); await spot(page,0,touch);
    const half=page.url(); await direct(browser,page,'kit',opts);
    await click(page,'#guide-link',touch); await direct(browser,page,'guide',opts);
    await page.goBack(); assert.equal(page.url(),half); await page.goForward(); await visible(page,'guide');
    await click(page,'#guide-back',touch); await page.reload(); await visible(page,'kit');
    assert.equal(q(page).get('at'),'0'); await spot(page,4,touch);
    const blueprint=q(page).get('plan'); assert.equal(blueprint,'pb..pp..bb.04.1');
    await click(page,'#undo',touch); assert.ok(await page.locator('#test-fort').isDisabled());
    await cover(page,0,4,touch);
    await page.screenshot({path:path.join(out,device+'-build.png'),fullPage:true});
    await click(page,'#test-fort',touch); await visible(page,'testing');
    const testUrl=page.url(); await page.reload(); await visible(page,'testing');
    await visible(page,'result'); assert.equal(view(page),'result');
    assert.equal(await page.locator('#tucked-count').innerText(),'2 of 3 tucked in');
    assert.match(await page.locator('#advice').innerText(),/A slipped/);
    await direct(browser,page,'result',opts);
    const other=await browser.newContext(opts); const movie=await other.newPage(); await movie.goto(testUrl); await visible(movie,'testing'); await click(movie,'#skip',touch); await visible(movie,'result'); await other.close();
    const resultURL=page.url(); await page.goBack(); await visible(page,'kit');
    assert.equal(q(page).get('plan'),blueprint); await page.goForward(); await visible(page,'result'); assert.equal(page.url(),resultURL);
    await click(page,'#replay',touch); await visible(page,'testing'); await click(page,'#skip',touch); await visible(page,'result');
    await click(page,'#revise',touch); await visible(page,'coach'); assert.equal(q(page).get('fort'),id);
    await click(page,'#free-link',touch); await visible(page,'kit'); assert.equal(q(page).get('plan'),blueprint);
    // Rebuild just the A support with its books on the floor.
    for (const [a,b] of [[0,1],[0,3],[1,0],[3,0]]) {
      await tool(page,'move',touch); await spot(page,a,touch); await spot(page,b,touch);
    }
    assert.ok(await page.locator('#test-fort').isDisabled()); await cover(page,0,4,touch);
    await click(page,'#test-fort',touch); await click(page,'#skip',touch); await visible(page,'result');
    assert.equal(await page.locator('#verdict').innerText(),'Room for three!');
    await page.screenshot({path:path.join(out,device+'-fort.png'),fullPage:true});
    await click(page,'#next-room',touch); assert.equal(q(page).get('room'),'rain'); assert.notEqual(q(page).get('fort'),id);
    await page.goBack(); await visible(page,'result'); assert.equal(q(page).get('fort'),id);
    await page.locator('.brand').click(); await visible(page,'home'); await click(page,'#resume',touch); await visible(page,'kit');
    assert.equal(q(page).get('room'),'rain'); assert.deepEqual(errors,[]);
  } finally { await context.close(); }
}
async function soloAndRecovery(browser) {
  const context=await browser.newContext({viewport:{width:320,height:568},reducedMotion:'reduce'});
  const page=await context.newPage(); await page.goto(base);
  await click(page,'#start-solo'); await visible(page,'coach'); await layout(page);
  assert.equal(await page.locator('#turn-badge').innerText(),'Solo build');
  await page.locator('#coach-act').focus(); await page.keyboard.press('Enter');
  assert.equal(await page.locator('#bed-count').innerText(),'2 / 3 fit');
  await page.goto(base);
  await page.locator('#rooms a').last().click(); await click(page,'#start-solo'); await visible(page,'kit');
  assert.equal(q(page).get('room'),'sleepover'); assert.equal(await page.locator('#turn-badge').innerText(),'Solo build');
  for(const [w,h] of [[320,568],[568,320],[375,667],[768,1024],[1024,768]]) {
    await page.setViewportSize({width:w,height:h}); await layout(page);
    assert.ok((await page.locator('[data-slot="0"]').boundingBox()).width>=44);
  }
  await tool(page,'b'); await page.locator('[data-slot="1"]').focus(); await page.keyboard.press('Enter');
  const started=page.url(); await page.reload(); await visible(page,'kit'); assert.equal(page.url(),started);
  await tool(page,'move'); await spot(page,1); await click(page,'#return-piece'); assert.equal(await page.locator('#books-left').innerText(),'4 left');
  for(const [k,i] of [['b',0],['p',0],['p',0],['b',2],['b',2],['p',2],['b',4],['p',4]]) await place(page,k,i);
  assert.ok(await page.locator('[data-tool="b"]').isDisabled()); await cover(page,0,4);
  await click(page,'#test-fort'); await visible(page,'result'); assert.equal(await page.locator('#tucked-count').innerText(),'3 of 3 tucked in');
  const share=page.url();
  await context.grantPermissions(['clipboard-read','clipboard-write']); await click(page,'.under-board [data-copy]');
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),share);
  await page.goto(base+'?view=result&fort='+q(page).get('fort')); await visible(page,'result');
  assert.equal(q(page).get('room'),'sleepover'); assert.equal(await page.locator('#tucked-count').innerText(),'3 of 3 tucked in');
  await page.goto(base+'?room=rain'); await click(page,'#start-duo'); await visible(page,'kit');
  for(const [k,i] of [['b',0],['p',0],['b',2],['b',2],['p',2],['b',4],['p',4]]) await place(page,k,i);
  await cover(page,4,0); await click(page,'#test-fort'); await visible(page,'result');
  assert.equal(await page.locator('#verdict').innerText(),'Room for three!');
  await page.setViewportSize({width:1240,height:840});
  await page.goto(base+'?view=test&room=reading&mode=duo&fort=pepper-window&plan=b..bpp..pb.04.1');
  await visible(page,'result'); assert.equal(await page.locator('#verdict').innerText(),'Pepper got the window seat!');
  await page.locator('#arena').screenshot({path:path.join(out,'window-seat.png')});
  await page.goto(base+'?view=result&room=reading&plan=invalid'); await visible(page,'missing');
  await page.goto(base+'?view=result&room=reading&mode=duo&fort=left-side-fort&plan=bbb.ppp.p...01.0&tool=blanket');
  assert.match(await page.locator('#advice').innerText(),/Pepper and Pee rolled past the right edge.*Only Pepsi/);
  await click(page,'#revise'); await visible(page,'coach'); assert.equal(q(page).get('fort'),'left-side-fort');
  assert.equal(await page.locator('#coach-act').innerText(),'Move the books to the far right');
  await click(page,'#coach-act'); assert.equal(q(page).get('plan'),'bb.ppp.p..b.01.1');
  await click(page,'#free-link'); await visible(page,'kit');
  const manual=page.url(); await click(page,'#help-link'); await visible(page,'coach');
  await page.goBack(); assert.equal(page.url(),manual); await page.goForward(); await visible(page,'coach');
  for(let i=0;i<16 && view(page)==='build';i++) await click(page,'#coach-act');
  await visible(page,'result'); assert.equal(await page.locator('#tucked-count').innerText(),'3 of 3 tucked in');
  assert.equal(q(page).get('fort'),'left-side-fort');
  await context.close();

  const blocked=await browser.newContext();
  await blocked.addInitScript(()=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k.startsWith('blanket-fort-architects:')&&!window.okToSave) throw new DOMException('Full','QuotaExceededError');
      return set.call(this,k,v);
    };
  });
  const p=await blocked.newPage(); await p.goto(base); await click(p,'#start-solo'); await visible(p,'save-warning');
  await click(p,'#coach-act'); const url=p.url();
  await direct(browser,p,'coach',{}); await p.evaluate(()=>{window.okToSave=true;}); await click(p,'#retry-save');
  assert.ok(await p.locator('#save-warning').isHidden()); await p.goto(base); await click(p,'#resume'); assert.equal(p.url(),url);
  await blocked.close();
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    await exercise(browser,false); console.log('Desktop build, test, repair, shareable views and history passed.');
    await exercise(browser,true); console.log('Phone touch build, test, repair, shareable views and history passed.');
    await soloAndRecovery(browser); console.log('Solo, keyboard, small screens, clipboard, invalid links and save recovery passed.');
    console.log('Screenshots '+out);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
