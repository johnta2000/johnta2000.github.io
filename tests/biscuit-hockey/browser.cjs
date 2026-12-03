// Run against the local preview or set HOCKEY_URL to a deployed copy.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium, webkit, devices } = require('playwright');
const base = process.env.HOCKEY_URL || 'http://127.0.0.1:8921/games/biscuit-hockey/';
const out = fs.mkdtempSync(path.join(os.tmpdir(),'biscuit-hockey-qa-'));
const tablet = { ...devices['iPad (gen 7) landscape'], viewport:{width:1100,height:720}, deviceScaleFactor:1 };
const desktop = { viewport:{width:1280,height:820}, deviceScaleFactor:1 };
const view = page => new URL(page.url()).searchParams.get('view') || 'home';
const id = page => new URL(page.url()).searchParams.get('match');
const shown = (p, selector) => p.locator(selector).waitFor({state:'visible'});
const tap = (p, selector) => p.locator(selector).tap();
let pack, unpack, newMatch;

async function screenFits(page) {
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const size=await page.evaluate(()=>[innerWidth,innerHeight,document.documentElement.scrollWidth,document.documentElement.scrollHeight]);
  assert.ok(size[2]<=size[0]+1 && size[3]<=size[1]+1,'viewport and page bounds '+size.join(', '));
  const board = await page.locator('#table').boundingBox();
  assert.ok(board.width>170 && board.height>150);
  return board;
}
async function direct(browser,url,opts,selector) {
  const ctx=await browser.newContext(opts);
  try {
    const p=await ctx.newPage();await p.goto(url);await shown(p,selector);await p.reload();await shown(p,selector);
    if (view(p)!=='play') assert.equal(p.url(),url);
  } finally {await ctx.close();}
}
function at(board,x,y,number,portrait=false) {
  const u=portrait?1-y/500:x/1000, v=portrait?x/1000:y/500;
  return {x:board.x+u*board.width,y:board.y+v*board.height,id:number,radiusX:4,radiusY:4};
}
async function touchGame(browser) {
  const ctx=await browser.newContext(tablet);
  const p=await ctx.newPage(), failures=[];
  p.on('pageerror',e=>failures.push(e.message));
  p.on('response',r=>{if(r.url().startsWith(base)&&r.status()>=400)failures.push(r.status()+' '+r.url());});
  const c=await ctx.newCDPSession(p);
  const touch=(type,points)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const snap=()=>unpack(new URL(p.url()).hash.slice(1));
  try {
    await p.goto(base); await shown(p,'#start'); await p.evaluate(()=>document.fonts.ready);
    await screenFits(p); await p.screenshot({path:path.join(out,'ipad-rink.png')});
    await tap(p,'#rules-link'); await shown(p,'#rules'); await direct(browser,p.url(),tablet,'#rules');
    await tap(p,'#rules-back'); await shown(p,'#start');
    const board=await screenFits(p);
    // Both fingers land on the ready table in one hardware input event.
    await touch('touchStart',[at(board,175,250,1),at(board,825,250,2)]);
    await touch('touchMove',[at(board,420,251,1),at(board,825,82,2)]);
    await shown(p,'#table[data-phase="live"]');
    await touch('touchMove',[at(board,460,251,1),at(board,825,82,2)]);
    await p.waitForFunction(()=>document.getElementById('score-0').textContent==='1',null,{timeout:4500});
    await touch('touchEnd',[]); await tap(p,'#pause');
    assert.deepEqual(snap().scores,[1,0]);
    const paused=p.url(), match=id(p); await direct(browser,paused,tablet,'#ticket-primary');
    await p.reload();assert.equal(p.url(),paused);await tap(p,'#rules-link');await shown(p,'#rules');
    await direct(browser,p.url(),tablet,'#rules');
    await p.goBack();await shown(p,'#ticket-primary');assert.equal(p.url(),paused);
    await p.goForward();await shown(p,'#rules');await tap(p,'#rules-back');assert.equal(p.url(),paused);
    await ctx.grantPermissions(['clipboard-read','clipboard-write']);
    await tap(p,'#copy-match');assert.equal(await p.evaluate(()=>navigator.clipboard.readText()),paused);
    await tap(p,'#home-link'); await shown(p,'#recent'); await tap(p,'#recent'); assert.equal(id(p),match);
    await tap(p,'#home-link'); await tap(p,'#start');
    const next=id(p); assert.notEqual(next,match);
    // Fingers cross the center, then the left player lifts while Pepper keeps moving.
    await touch('touchStart',[at(board,175,250,1),at(board,825,250,2)]);
    const left=at(board,900,105,1), right=at(board,80,385,2);
    await touch('touchMove',[left,right]); await p.waitForTimeout(320);
    await touch('touchEnd',[left]);
    await touch('touchMove',[at(board,735,308,2)]);await p.waitForTimeout(300);
    await touch('touchEnd',[]);await tap(p,'#pause');
    const pads=snap().paddles;
    assert.ok(Math.abs(pads[0].x-460)<2 && Math.abs(pads[0].y-105)<3);
    assert.ok(Math.abs(pads[1].x-735)<3 && Math.abs(pads[1].y-308)<3);
    await tap(p,'#ticket-primary');
    await touch('touchStart',[at(board,280,180,1),at(board,735,308,2)]);
    await touch('touchCancel',[]);
    await touch('touchStart',[at(board,220,300,3)]);await p.waitForTimeout(300);
    await touch('touchEnd',[]);await tap(p,'#pause');assert.ok(Math.abs(snap().paddles[0].x-220)<3);
    await p.setViewportSize({width:390,height:844});await tap(p,'#home-link');
    await p.locator('#table.portrait').waitFor();const tall=await screenFits(p);
    await p.screenshot({path:path.join(out,'phone-rink.png')});
    await touch('touchStart',[at(tall,175,250,1,true),at(tall,825,250,2,true)]);
    const playing=await screenFits(p);assert.ok(Math.abs(playing.height-tall.height)<2,'the rink stays put under both fingers');
    await touch('touchMove',[at(tall,270,340,1,true),at(tall,690,125,2,true)]);await p.waitForTimeout(300);
    await touch('touchEnd',[]);await tap(p,'#pause');
    assert.ok(Math.abs(snap().paddles[0].y-340)<3 && Math.abs(snap().paddles[1].x-690)<3);
    assert.deepEqual(failures,[]);
  } finally {await c.detach();await ctx.close();}
}

function matchURL(match, key, route='play') {
  const url=new URL(base);url.searchParams.set('view',route);url.searchParams.set('match',key);url.hash=pack(match);return url.href;
}
async function lifecycle(browser, opts, engineName) {
  const ctx=await browser.newContext(opts), p=await ctx.newPage(), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  try {
    await p.goto(base);await shown(p,'#start');await screenFits(p);
    await p.locator('#sound').click();assert.equal(await p.locator('#sound').getAttribute('aria-pressed'),'true');
    await p.locator('#sound').click();await p.locator('#start').click();await shown(p,'#pause');
    await p.keyboard.down('KeyD');await p.keyboard.down('ArrowUp');await p.waitForTimeout(180);
    await p.keyboard.up('KeyD');await p.keyboard.up('ArrowUp');await p.keyboard.press('Escape');await shown(p,'#ticket-primary');
    const snapshot=unpack(new URL(p.url()).hash.slice(1));
    assert.ok(snapshot.paddles[0].x>210 && snapshot.paddles[1].y<210);

    const s=newMatch();s.phase='live';s.time=0;s.pee.time=.14;s.puck.vx=63;
    await p.goto(matchURL(s,'guest-rally'));await shown(p,'#table[data-guest="approach"]');
    await shown(p,'#table[data-guest="puck"]');
    await p.screenshot({path:path.join(out,engineName+'-pee.png')});
    await p.locator('#pause').click();const carried=p.url();
    assert.equal(unpack(new URL(carried).hash.slice(1)).pee.mode,'puck');
    await direct(browser,carried,opts,'#ticket-primary');await p.locator('#ticket-primary').click();
    await shown(p,'#table[data-guest="exit"]');await shown(p,'#table[data-guest="away"]');
    const end=newMatch();end.phase='live';end.time=0;end.scorer=0;end.scores=[4,4];
    Object.assign(end.pee,{mode:'puck',time:4,visits:1,x:92,y:250});
    Object.assign(end.puck,{x:92,y:250,vx:-260,vy:0});end.paddles[0].y=80;
    await p.goto(matchURL(end,'winning-puck'));await shown(p,'#ticket-primary');
    assert.equal(view(p),'result');assert.equal(await p.locator('#ticket-title').innerText(),'Pepper wins!');
    assert.equal(await p.locator('#score-1').innerText(),'5');assert.equal(unpack(new URL(p.url()).hash.slice(1)).lastDogGoal,true);
    await direct(browser,p.url(),opts,'#ticket-primary');
    await p.locator('#home-link').click();await p.locator('#recent').click();assert.equal(view(p),'result');
    await p.goto(base+'?view=result&match=winning-puck');await shown(p,'#ticket-primary');
    assert.equal(await p.locator('#ticket-title').innerText(),'Pepper wins!');
    await p.locator('#ticket-primary').click();assert.equal(view(p),'play');assert.notEqual(id(p),'winning-puck');
    assert.equal(await p.locator('#score-1').innerText(),'0');
    await p.goto(base+'?view=play&match=missing-fort#wrong');await shown(p,'#missing');
    await p.locator('#missing a').click();await shown(p,'#start');
    for(const [width,height] of [[320,568],[844,390],[768,1024],[1180,720]]) {
      await p.setViewportSize({width,height});await screenFits(p);
    }
    assert.deepEqual(errors,[]);
  } finally {await ctx.close();}
}
async function recovery(browser) {
  const ctx=await browser.newContext(desktop);
  await ctx.addInitScript(()=>{
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v) {
      if(k.startsWith('biscuit-hockey:1:')&&!window.allowGameSave) throw new DOMException('Full','QuotaExceededError');
      return set.call(this,k,v);
    };
  });
  try {
    const p=await ctx.newPage();await p.goto(base);await p.locator('#start').click();await shown(p,'#save-issue');
    await p.keyboard.press('Escape');await direct(browser,p.url(),desktop,'#ticket-primary');
    await p.evaluate(()=>{window.allowGameSave=true;});await p.locator('#retry').click();
    assert.ok(await p.locator('#save-issue').isHidden());
    const url=p.url();await p.locator('#home-link').click();await p.locator('#recent').click();assert.equal(p.url(),url);
  } finally {await ctx.close();}
}
(async()=>{
  ({pack,unpack}=await import('../../games/biscuit-hockey/matches.mjs'));
  ({newMatch}=await import('../../games/biscuit-hockey/hockey.mjs'));
  const chrome=await chromium.launch({channel:'chrome',headless:true});
  try {
    await touchGame(chrome);console.log('Two-finger iPad goal, crossing, independent release, cancellation and portrait play passed.');
    await lifecycle(chrome,desktop,'chrome');await recovery(chrome);
    console.log('Keyboard, five-second steal, winning dog goal, match links, history, resume and save recovery passed.');
  } finally {await chrome.close();}
  if(process.env.HOCKEY_WEBKIT || fs.existsSync(webkit.executablePath())) {
    const safari=await webkit.launch({headless:true,executablePath:process.env.HOCKEY_WEBKIT || webkit.executablePath()});
    try {await lifecycle(safari,tablet,'webkit');console.log('iPad WebKit game, steal, score, links and rematch passed.');}
    finally {await safari.close();}
  }
  console.log('Screenshots '+out);
})().catch(e=>{console.error(e);process.exitCode=1;});
