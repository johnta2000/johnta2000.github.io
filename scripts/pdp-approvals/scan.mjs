import {pathToFileURL} from 'node:url';
import {chromium, devices} from 'playwright';
import {publicPdpUrl} from '../../convex/lib/pdpUrl.mjs';

// Run inside the page, after hydration, against the customer-visible Highlights section only.
export function visibleBullets() {
  const visible=el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) && el.getClientRects().length>0;
  const headings=[...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')]
    .filter(el=>visible(el) && /^(?:Card )?Highlights$/.test(el.innerText.trim()));
  if (headings.length!==1) return null;
  const list=headings[0].nextElementSibling;
  if (!list?.matches('ul,ol,[role=list]') || !visible(list)) return null;
  for(let el=list.nextElementSibling;el;el=el.nextElementSibling) {
    if(!visible(el))continue;
    if(el.matches('h1,h2,h3,h4,h5,h6,[role=heading]'))break;
    if(el.matches('ul,ol,[role=list]') || [...el.querySelectorAll('ul,ol,[role=list]')].some(visible))return null;
  }
  const children=[...list.children].filter(visible);
  if (!children.length || children.length>80 || children.some(el=>!el.matches('li,[role=listitem]') ||
      el.querySelector('ul,ol,[role=list]'))) return null;
  const bullets=children.map(el=>el.innerText.replace(/[ \t\r\n\f\u00a0]+/g,' ').replace(/^ | $/g,''));
  return bullets.every(s=>s.length>0 && s.length<=4000) && bullets.join('').length<=32000 ? bullets : null;
}

// Sample the product's visible rate fields separately from its marketing copy.
export function visibleAprSummary() {
  const visible=el=>el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) && el.getClientRects().length>0;
  const label=el=>el.innerText.trim().replace(/\s+/g,' ').toLowerCase();
  const summaries=[...document.querySelectorAll('dl')].filter(visible).map(dl=>
    [...dl.querySelectorAll('dt')].filter(dt=>dt.closest('dl')===dl && visible(dt)));
  const relevant=summaries.filter(terms=>terms.some(t=>label(t)==='annual fee') && terms.some(t=>label(t)==='rewards rate'));
  if(relevant.length!==1)return 'unknown';
  const fields=new Map();
  for(const term of relevant[0]){
    const key=label(term),value=term.nextElementSibling;
    if(fields.has(key) || !value?.matches('dd') || !visible(value) || !label(value))return 'unknown';
    fields.set(key,label(value));
  }
  const rates=[...fields].filter(([name])=>/\bapr\b|annual percentage rate/i.test(name)).map(([,value])=>value);
  if(rates.some(value=>/\b\d{1,3}(?:\.\d+)?\s*%/.test(value)))return 'numeric';
  if(rates.length)return rates.every(value=>/^(?:see (?:rates (?:and|&) )?terms|n\/a|none|not applicable)[.]?$/.test(value))?'no-numeric':'unknown';
  return fields.has('foreign transaction fee') && fields.has('best feature')?'no-numeric':'unknown';
}

export async function observe(browser,record,device) {
  const base={recordKey:record.key,version:record.version,liveUrl:record.liveUrl,device};
  const finish=outcome=>({...base,checkedAt:Date.now(),outcome});
  if (!publicPdpUrl(record.liveUrl)) return finish({error:'unsupported'});
  const mobile=device==='mobile';
  const context=await browser.newContext({...mobile && devices['Pixel 7'],viewport:mobile?{width:402,height:874}:{width:1440,height:900},
    locale:'en-US',serviceWorkers:'block'});
  try {
    const page=await context.newPage(),expected=new URL(record.liveUrl);
    const correct=value=>publicPdpUrl(value) && new URL(value).pathname.replace(/\/$/,'')===expected.pathname.replace(/\/$/,'');
    // Only top-level navigation to the registered public product is allowed, including redirects.
    await page.route('**/*',route=>route.request().isNavigationRequest() && route.request().frame()===page.mainFrame() &&
      !correct(route.request().url()) ? route.abort() : route.continue());
    const res=await page.goto(record.liveUrl,{waitUntil:'load',timeout:30000});
    if (res?.status()===404) return finish({error:'not-found'});
    if (!res || res.status()!==200 || !await page.locator('h1:visible').count()) return finish({error:'unavailable'});
    if (!correct(page.url())) return finish({error:'redirect'});
    const heading=page.getByRole('heading',{name:/^(?:Card )?Highlights$/});
    try { await heading.scrollIntoViewIfNeeded({timeout:5000}); }
    catch { return finish({error:'section'}); }
    const sample=async()=>{
      const [bullets,aprSummary]=await Promise.all([page.evaluate(visibleBullets),page.evaluate(visibleAprSummary)]);
      return bullets?{bullets,aprSummary}:null;
    };
    let prior=await sample();
    for (let attempt=0;attempt<3;attempt++) {
      await page.waitForTimeout(600);
      const current=await sample();
      if (!correct(page.url())) return finish({error:'redirect'});
      if (current && JSON.stringify(current)===JSON.stringify(prior)) return finish(current);
      prior=current;
    }
    return finish({error:prior?'unstable':'section'});
  } catch { return finish({error:'unavailable'}); }
  finally { await context.close(); }
}

const service='https://rapid-shark-565.convex.cloud/api/action';
async function makeRequest(name,args) {
  const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
  url.searchParams.set('audience','https://www.john-ta.com/tools/pdp-approvals/scan');
  const oidc=await fetch(url,{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(20000)});
  if (!oidc.ok) throw Error('Could not authenticate this scan job.');
  const {value:token}=await oidc.json();
  const res=await fetch(service,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({path:'pdpCopyChecks:'+name,args:{...args,token},format:'json'}),signal:AbortSignal.timeout(45000)});
  const body=await res.json();
  if (!res.ok || body.status!=='success') throw Error('The tracker could not complete the scan request ('+name+').');
  return body.value;
}
async function workerCall(name,args) {
  for (let attempt=0;;attempt++) {
    try { return await makeRequest(name,args); }
    catch(error) {
      if(attempt===2)throw error;
      await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));
    }
  }
}

export function dailyScanStart(now=new Date()) {
  return Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate(),15,17);
}

export function latestScheduledScanStart(now=new Date()) {
  const today=dailyScanStart(now);
  // A delayed GitHub run can start after midnight UTC, before the next window.
  return now.getTime() < today ? today - 24*60*60*1000 : today;
}

export async function hasFreshCoverage(call, checkedSince=latestScheduledScanStart()) {
  let cursor=null, inspected=0;
  do {
    const batch=await call('scanPage',{cursor,checkedSince});
    if (batch.records.some(record=>record.fresh!==true)) return false;
    inspected+=batch.records.length;
    if (batch.done) return inspected>0;
    if (!batch.cursor || cursor===batch.cursor) throw Error('The inventory stopped advancing.');
    cursor=batch.cursor;
  } while (cursor);
}

export async function runScan(browser,call) {
  const totals={},sum=values=>Object.values(values).reduce((a,b)=>a+b,0);
  let cursor=null, expected=0;
  do {
    const batch=await call('scanPage',{cursor});
    for (let i=0;i<batch.records.length;i+=2) {
      const tasks=batch.records.slice(i,i+2).flatMap(r=>['desktop','mobile'].map(async d=>{
        let result=await observe(browser,r,d);
        if (result.outcome.error && result.outcome.error!=='unsupported') result=await observe(browser,r,d);
        return result;
      }));
      const items=await Promise.all(tasks),counts=await call('submit',{items});
      if (sum(counts)!==items.length) throw Error('The tracker returned incomplete scan coverage.');
      expected+=items.length;
      for(const [key,value] of Object.entries(counts)) totals[key]=(totals[key]||0)+value;
    }
    if (!batch.done && (!batch.cursor || cursor===batch.cursor)) throw Error('The inventory stopped advancing.');
    cursor=batch.done?null:batch.cursor;
  } while(cursor);
  if (!expected || sum(totals)!==expected) throw Error('The scan did not cover the active inventory.');
  return totals;
}

export async function scanInChrome(call) {
  const browser=await chromium.launch({headless:true,channel:'chrome'});
  try { return await runScan(browser,call); }
  finally { await browser.close(); }
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const scheduled=process.env.GITHUB_EVENT_NAME==='schedule';
  if (scheduled && await hasFreshCoverage(workerCall).catch(()=>{
    console.warn('Could not verify earlier coverage. Running the scan.');
    return false;
  })) {
    console.log('The tracker already has today’s desktop and mobile observations.');
  } else {
    const totals=await scanInChrome(workerCall);
    console.log('Completed the daily desktop and mobile scan. Details are available in the private PDP approvals tracker.');
    if (Object.keys(totals).some(k=>k!=='match')) {
      console.error('Review required. Open the private tracker for copy differences, missing evidence or unavailable pages.');
      process.exitCode=1;
    }
  }
}
