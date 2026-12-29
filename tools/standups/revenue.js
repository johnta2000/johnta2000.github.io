/* Shared revenue snapshots; private drafts are saved to Convex before navigation. */
window.StandupRevenue={create(root,api){
 const M=window.StandupRevenueModel,$=id=>root.querySelector('#'+id),rf=id=>$('rf-'+id);
 const fieldIds={compliance:'compliance',chase:'chase',bofa:'bofa',bofaMonthly:'monthly',bilt:'bilt',nextcard:'nextcard',chaseCount:'chase-count',bofaCount:'bofa-count',biltCount:'bilt-count',nextcardSubscriptions:'nextcard-count'};
 const state={date:null,data:null,values:M.empty(),target:null,baseVersion:null,baseTargetVersion:null,draftVersion:null,mode:'summary',dirty:false,invalid:false,revision:0,loading:false};
 let timer,pending=Promise.resolve(true),loadVersion=0,saving=false,publicationWork=Promise.resolve(true);
 const tabId=(()=>{try{let id=sessionStorage.getItem('standups:revenue-tab');if(!id){id=crypto.randomUUID();sessionStorage.setItem('standups:revenue-tab',id);}return id;}catch{return crypto.randomUUID();}})();
 const key=date=>'standups:revenue-recovery:'+api.owner()+':'+tabId+':'+date;
 function localRecover(){try{return JSON.parse(localStorage.getItem(key(state.date)));}catch{return null;}}
 function cache(){try{localStorage.setItem(key(state.date),JSON.stringify({values:state.values,target:state.target,baseVersion:state.baseVersion,baseTargetVersion:state.baseTargetVersion,draftVersion:state.draftVersion,raw:Object.fromEntries([...root.querySelectorAll('[data-number]')].map(el=>[el.id,el.value])),revision:state.revision}));}catch{/* The backend draft remains the primary recovery store. */}}
 function clearCache(){try{localStorage.removeItem(key(state.date));}catch{}}
 function status(message,error=false){rf('status').textContent=message;rf('status').style.color=error?'var(--rf-danger)':'';}
 function draftTotals(){rf('draft-total').textContent=M.money(M.total(state.values));rf('bofa-draft-total').textContent=M.money(M.bofa(state.values));}
 function fields(){rf('date').value=state.date||'';rf('date').readOnly=true;rf('date').setAttribute('aria-label','Revenue date; change it using standup date navigation');for(const [key,id]of Object.entries(fieldIds)){if(document.activeElement!==rf(id))rf(id).value=state.values[key]===null?'':(M.counts.includes(key)?M.comma(state.values[key]):M.exactMoney(state.values[key]).slice(1));}if(document.activeElement!==rf('target'))rf('target').value=state.target===null?'':M.exactMoney(state.target).slice(1);draftTotals();}
 const charts = window.StandupRevenueCharts;
 let yearRequest = null;
 function setMode(mode,{route=true}={}){
  state.mode=['summary','edit','history','annual'].includes(mode)?mode:'summary';
  render();
  if(route)api.modeChanged(state.mode);
 }
 for (const [id,mode] of [['monthly-tab','summary'],['annual-tab','annual']]) {
  rf(id).addEventListener('click',event=>{
   if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   event.preventDefault();
   setMode(mode);
  });
 }
 for (const id of ['previous','next']) {
  rf(id).addEventListener('click',event=>{
   if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   event.preventDefault();
   if(rf(id).hasAttribute('href'))api.navigateDate(rf(id).dataset.date,state.mode==='annual'?'annual':'summary');
  });
 }
 function periodControls(annual,editing){
  root.querySelector('.rf-views').hidden=editing;
  root.querySelector('.rf-heading-actions').hidden=annual||editing;
  root.querySelector('.rf-period-nav').hidden=editing;
  root.querySelector('.rf-history').hidden=annual||editing;
  rf('saved').hidden=annual;
  rf('status').hidden=annual;
  rf('annual').hidden=!annual;
  if(!state.date)return;
  const today=toDateInputValue(new Date()),year=state.date.slice(0,4);
  rf('period-label').textContent=annual?year:charts.monthName(state.date)+' '+year;
  for(const [id,selected,mode] of [['monthly-tab',!annual,'summary'],['annual-tab',annual,'annual']]){
   rf(id).href=api.dateUrl(state.date,mode);
   if(selected)rf(id).setAttribute('aria-current','page');
   else rf(id).removeAttribute('aria-current');
  }
  for(const [id,step,label] of [['previous',-1,'Previous'],['next',1,'Next']]){
   const link=rf(id),date=M.periodDate(state.date,step,annual,today);
   link.dataset.date=date;
   link.setAttribute('aria-label',label+(annual?' revenue year':' revenue month'));
   if(step>0&&date.slice(0,annual?4:7)>today.slice(0,annual?4:7)){
    link.removeAttribute('href');
    link.setAttribute('aria-disabled','true');
   }else{
    link.removeAttribute('aria-disabled');
    link.href=api.dateUrl(date,annual?'annual':'summary');
   }
  }
 }
 async function loadAnnual(){
  const year=state.date.slice(0,4),container=rf('annual');
  if(yearRequest?.year===year)return;
  const request=yearRequest={year};
  container.setAttribute('aria-busy','true');
  container.textContent='Loading annual revenue…';
  try{
   const rows=await api.loadYear(year);
   if(request!==yearRequest)return;
   charts.annual(container,year,rows,api);
   rf('asof').textContent=rows.length+' of 12 months reported';
  }catch{
   if(request!==yearRequest)return;
   const retry=document.createElement('button');
   retry.type='button';
   retry.textContent='Try again';
   retry.onclick=()=>{yearRequest=null;loadAnnual();};
   container.replaceChildren('Annual revenue could not load. ',retry);
  }finally{
   if(request===yearRequest)container.setAttribute('aria-busy','false');
  }
 }
 function render(){
  const data=state.data,record=data?.selected||data?.previous,v=record?.values||M.empty(),total=record?M.total(v):0,target=data?.target?.targetCents??null,ratio=target?total/target*100:0;
  const annual=state.mode==='annual',editing=state.mode==='edit';
  root.setAttribute('aria-busy',String(state.loading));
  periodControls(annual,editing);
  rf('update').disabled=state.loading||!data;
  rf('update').hidden=editing;
  rf('update').setAttribute('aria-expanded',String(editing));
  rf('form').hidden=!editing;
  rf('overview').hidden=annual||editing||!record;
  const empty=$('revenueEmpty');
  empty.hidden=annual||editing||Boolean(record)||!data;
  if(annual){
   if(yearRequest?.year!==state.date?.slice(0,4))rf('asof').textContent='';
   if(state.date)loadAnnual();
   return;
  }
  yearRequest=null;
  if(!empty.hidden){
   const latest=data.history.at(-1);
   empty.textContent=latest?'No revenue reported through '+M.dateLabel(state.date)+'. ':'No revenue reported this month yet.';
   if(latest){
    const link=document.createElement('a');
    link.textContent='View '+M.dateLabel(latest.date)+' report';
    charts.linkToReport(link,latest.date,api);
    empty.append(link);
   }
  }
  rf('asof').textContent=state.loading?'Loading revenue…':record?(data.selected?'As of ':'Latest update: ')+M.dateLabel(record.date)+(data.selected?'':` · no update for ${M.dateLabel(state.date)}`):state.date?`As of ${M.dateLabel(state.date)}`:'';
  rf('total').textContent=M.money(total);
  rf('target-copy').textContent=target!==null?M.money(target):'—';
  rf('percent').textContent=target?ratio.toFixed(1)+'% of target':'No target set';
  rf('remaining').textContent=target?(total>target?M.money(total-target)+' above':M.money(target-total)+' to go'):'';
  const progress=root.querySelector('.rf-progress');
  progress.hidden=!target;
  progress.firstElementChild.style.width=Math.min(100,ratio)+'%';
  progress.setAttribute('aria-valuenow',String(Math.min(100,ratio)));
  for(const [key,id]of Object.entries(fieldIds)){const out=rf(id+'-out');if(!out)continue;if(M.counts.includes(key)){const n=v[key];out.textContent=n===null?'Count not entered':M.comma(n)+' '+(key==='nextcardSubscriptions'?'subscription':'acquisition')+(n===1?'':'s');}else out.textContent=M.money(v[key]);}
  rf('bofa-total-out').textContent=M.money(M.bofa(v));rf('acquisitions-out').textContent=M.money(M.acquisitions(v));rf('saved').textContent=record?'Saved '+new Date(record.updatedAt).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'';
  rf('slack').disabled=!record;rf('summary').value=record?M.slack(record.date,v,target):'';
  fields();history();
  if (!rf('overview').hidden) {
   cumulativeRevenue(data.history, record);
   dailyGrowth(data.history, record.date);
  }
 }
 function dailyGrowth(rows, selectedDate) {
  const chart = rf('growth-chart'), detail = rf('growth-detail');
  chart.replaceChildren();
  if (rows.length < 2) {
   detail.textContent = 'The next dated update will show the first change.';
   return;
  }
  const changes = rows.slice(1).map((record, index) => {
   const prior = rows[index];
   const cents = record.totalCents - prior.totalCents;
   const days = (Date.parse(record.date) - Date.parse(prior.date)) / 86400000;
   const amount = new Intl.NumberFormat('en-US', {style:'currency',currency:'USD',
    minimumFractionDigits:cents % 100 ? 2 : 0,maximumFractionDigits:2}).format(Math.abs(cents)/100);
   const label = days === 1 ? M.dateLabel(record.date) + ' vs. previous day'
    : M.dateLabel(prior.date) + ' to ' + M.dateLabel(record.date) + ' (' + days + ' days)';
   return {date:record.date,cents,days,description:label + ' · ' + (cents > 0 ? '+' : cents < 0 ? '−' : '') + amount};
  });
  const selected = changes.find(change => change.date === selectedDate);
  const defaultText = selected?.description || M.dateLabel(selectedDate) + ' · first update this month';
  detail.textContent = defaultText;
  const gain = Math.max(0, ...changes.map(change => change.cents));
  const loss = Math.max(0, ...changes.map(change => -change.cents));
  const range = gain + loss || 1;
  const top = 10, height = 80, zero = top + height * gain / range;
  const dayCount = M.daysInMonth(selectedDate);
  const plot = document.createElement('div');
  plot.className = 'rf-growth-plot';
  plot.style.setProperty('--days', dayCount);
  plot.style.setProperty('--zero', zero + 'px');
  chart.append(plot);
  const ticks = [{value:0, y:zero}];
  if (gain && zero-top > 16) ticks.push({value:gain, y:top});
  if (loss && top+height-zero > 16) ticks.push({value:-loss, y:top+height});
  for (const tick of ticks) {
   const label = document.createElement('span');
   label.className = 'rf-growth-tick';
   label.style.top = tick.y + 'px';
   label.textContent = M.money(tick.value);
   plot.append(label);
  }
  for (const change of changes) {
   const day = Number(change.date.slice(-2));
   const link = document.createElement('a');
   link.className = 'rf-growth-day';
   link.href = api.dateUrl(change.date, 'summary');
   link.style.gridColumn = String(day);
   link.setAttribute('aria-label', change.description);
   if (change.date === selectedDate) link.setAttribute('aria-current','date');
   link.title = change.description;
   const bar = document.createElement('span');
   bar.className = 'rf-growth-bar';
   bar.dataset.direction = change.cents < 0 ? 'down' : change.cents > 0 ? 'up' : 'flat';
   if (change.days > 1) bar.classList.add('rf-multiday');
   const size = Math.max(3, Math.abs(change.cents) / range * height);
   bar.style.height = size + 'px';
   bar.style.top = (change.cents > 0 ? zero - size : change.cents < 0 ? zero : zero - 1) + 'px';
   link.append(bar);
   link.onfocus = link.onpointerenter = () => {detail.textContent = change.description;};
   link.onblur = link.onpointerleave = () => {detail.textContent = defaultText;};
   link.addEventListener('click',event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    detail.textContent = change.description;
    if (change.date !== state.date) api.navigateDate(change.date,'summary');
   });
   plot.append(link);
  }
  const axis = document.createElement('div');
  axis.className = 'rf-growth-axis';
  for (const day of [1, 15, dayCount]) {
   const label = document.createElement('span');
   label.textContent = M.dateLabel(selectedDate.slice(0,8) + String(day).padStart(2,'0'));
   axis.append(label);
  }
  chart.append(axis);
  if (changes.some(change => change.days > 1)) {
   const legend = document.createElement('small');
   legend.textContent = 'Striped bars span multiple days between updates.';
   chart.append(legend);
  }
 }
 function history(){const rows=state.data?.history||[];rf('history-count').textContent=rows.length+' update'+(rows.length===1?'':'s');const container=root.querySelector('.rf-history');container.open=state.mode==='history';rf('history-rows').replaceChildren(...rows.map((record,i)=>{const row=document.createElement('div');row.className='rf-history-row';const link=document.createElement('a');link.href=api.dateUrl(record.date);link.textContent=M.dateLabel(record.date);if(record.date===state.date)link.setAttribute('aria-current','date');link.addEventListener('click',event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();api.navigateDate(record.date);});row.append(link);const prior=rows[i-1],change=prior?record.totalCents-prior.totalCents:null;for(const text of [M.money(record.totalCents),change===null?'First update':(change>=0?'+':'−')+M.money(Math.abs(change))]){const span=document.createElement('span');span.textContent=text;row.append(span);}return row;}));
 }
 function showForecast(forecast,target) {
  const pace=rf('pace');
  rf('forecast').hidden=pace.hidden=!forecast;
  pace.replaceChildren();
  if(!forecast)return;
  const {date,start,projectedCents,dailyCents,neededCents}=forecast;
  rf('forecast-date').textContent='Projected '+M.dateLabel(date);
  rf('forecast-total').textContent=M.money(projectedCents);
  rf('forecast-total').title='$'+M.comma(projectedCents/100);
  const gap=projectedCents-target;
  rf('forecast-gap').textContent=!target?'':gap===0?'On target':
    M.money(Math.abs(gap))+(gap>0?' above target':' below target');
  function rate(cents,label){
   const part=document.createElement('span'),amount=document.createElement('strong');
   amount.textContent=M.money(cents)+'/day';
   part.append(amount,' '+label);
   pace.append(part);
  }
  rate(dailyCents,'since '+M.dateLabel(start)+', excluding fixed payments');
  if(neededCents!==null)rate(neededCents,'needed to hit target');
 }
 function cumulativeRevenue(history, record) {
  const rows=history.filter(row=>row.date<=record.date);
  const target=state.data.target?.targetCents;
  const forecast=M.monthEndForecast(rows,record,target);
  showForecast(forecast,target);
  charts.monthly($('revenueChart'),rf('cumulative-detail'),rows,record,target,forecast,api);
 }
 async function load(date,{force=false,preserve=false}={}){
  if(date===state.date&&state.data&&!force)return;
  const version=++loadVersion;state.loading=true;state.date=date;state.data=null;render();status('Loading revenue…');
  try{const data=await api.load(date);if(version!==loadVersion)return;state.data=data;const source=data.draft||data.selected||data.previous;state.values={...(source?.values||M.empty())};state.target=data.draft?data.draft.targetCents:data.target?.targetCents??null;state.baseVersion=data.draft?data.draft.baseVersion:data.selected?.version??null;state.baseTargetVersion=data.draft?data.draft.baseTargetVersion:data.target?.version??null;state.draftVersion=data.draft?.version??null;state.dirty=false;state.invalid=false;
   const recovery=localRecover();if(recovery){state.values={...state.values,...recovery.values};state.target=recovery.target;state.baseVersion=recovery.baseVersion;state.baseTargetVersion=recovery.baseTargetVersion;if('draftVersion' in recovery)state.draftVersion=recovery.draftVersion;state.dirty=true;state.revision++;}
   state.loading=false;render();if(recovery?.raw){for(const [id,value]of Object.entries(recovery.raw)){const input=$(id);if(input)input.value=value;}readInputs();}
   status(recovery?'Recovered your unsaved draft.':data.draft?'Draft restored. Save update to share it with the team.':data.selected?'Saved for the team.':data.previous?'Starting from the latest snapshot this month.':'Enter the first revenue update for this month.');
   if(state.dirty&&!state.invalid)schedule();
  }catch(error){if(version!==loadVersion)return;state.loading=false;render();status('Revenue could not load. '+error.message,true);$('revenueRetry').hidden=false;}
 }
 function readInputs(){try{for(const [key,id]of Object.entries(fieldIds))state.values[key]=M.parse(rf(id).value,M.counts.includes(key));state.target=M.parse(rf('target').value);state.invalid=false;rf('error').textContent='';}catch(error){state.invalid=true;rf('error').textContent=error.message;}draftTotals();}
 function schedule(){clearTimeout(timer);timer=setTimeout(flush,450);}
 function flush({forPublish=false}={}){if(saving&&!forPublish)return publicationWork;clearTimeout(timer);pending=pending.then(async()=>{if(state.invalid){status('Check the number fields. Your draft is kept on this device until it can save.',true);return false;}if(!state.dirty||!state.data)return !state.dirty;const revision=state.revision,date=state.date;const args={date,values:{...state.values},targetCents:state.target,baseVersion:state.baseVersion,baseTargetVersion:state.baseTargetVersion,expectedDraftVersion:state.draftVersion};status('Saving draft…');try{const saved=await api.saveDraft(args);if(date!==state.date)return true;state.draftVersion=saved.version;if(revision===state.revision){state.dirty=false;clearCache();}status('Draft saved. Save update to share it with the team.');$('revenueRetry').hidden=true;return true;}catch(error){cache();status('Draft could not save. '+error.message,true);$('revenueRetry').hidden=false;if(/another tab|draft changed/i.test(error.message))$('revenueReload').hidden=false;return false;}});return pending.then(ok=>ok&&state.dirty?flush({forPublish}):ok);}
 rf('update').addEventListener('click',()=>{setMode('edit');});
 rf('done').addEventListener('click',async()=>{if(!await flush())return;setMode('summary');rf('update').focus({preventScroll:true});});
 root.addEventListener('input',event=>{if(!event.target.matches('[data-number]'))return;state.revision++;state.dirty=true;readInputs();cache();if(!state.invalid)schedule();});
 root.addEventListener('focusout',event=>{const input=event.target;if(!input.matches('[data-number]'))return;try{const key=Object.keys(fieldIds).find(key=>fieldIds[key]===input.id.slice(3)),isCount=M.counts.includes(key),n=M.parse(input.value,isCount);input.value=n===null?'':(isCount?M.comma(n):M.exactMoney(n).slice(1));}catch{}});
 rf('save').addEventListener('click',()=>{
  if(!state.data||saving)return;readInputs();if(state.invalid)return;
  saving=true;rf('save').disabled=true;root.querySelectorAll('input').forEach(input=>input.disabled=true);
  publicationWork=(async()=>{
   try{if(!await flush({forPublish:true}))return false;await api.publish({date:state.date,values:{...state.values},targetCents:state.target,baseVersion:state.baseVersion,baseTargetVersion:state.baseTargetVersion,expectedDraftVersion:state.draftVersion});clearCache();state.dirty=false;await load(state.date,{force:true});setMode('summary');status('Update saved for the team.');return true;}
   catch(error){rf('error').textContent=error.message;$('revenueReload').hidden=false;cache();status('Your draft is kept. Review the latest totals before trying again.',true);return false;}
   finally{saving=false;rf('save').disabled=false;root.querySelectorAll('input').forEach(input=>input.disabled=false);}
  })();
 });
 $('revenueReload').addEventListener('click',async()=>{const values={...state.values},target=state.target;await load(state.date,{force:true});if(!state.data)return;state.values=values;state.target=target;state.baseVersion=state.data.selected?.version??null;state.baseTargetVersion=state.data.target?.version??null;state.draftVersion=state.data.draft?.version??null;state.dirty=true;state.revision++;render();cache();$('revenueReload').hidden=true;rf('error').textContent='Latest team total: '+M.money(state.data.selected?.totalCents??0)+'. Your draft is kept; review before saving again.';});
 $('revenueRetry').addEventListener('click',()=>state.data?flush():load(state.date,{force:true}));
 root.querySelector('.rf-history summary').addEventListener('click',event=>{event.preventDefault();setMode(state.mode==='history'?'summary':'history');});
 rf('slack').addEventListener('click',async()=>{
  const record=state.data?.selected||state.data?.previous;if(!record)return;
  const text=rf('summary').value,html=M.slackHtml(record.date,record.values,state.data.target?.targetCents??null);
  if(navigator.clipboard?.write&&window.ClipboardItem){
   try{
    await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})]);
    rf('summary').hidden=true;status('Copied with formatting. Paste into Slack with ⌘V or Ctrl+V.');return;
   }catch{/* A plain-text copy can still work when rich clipboard writes are blocked. */}
  }
  try{await navigator.clipboard.writeText(text);rf('summary').hidden=true;status('Copied as plain text; formatted copying is unavailable in this browser.');}
  catch{rf('summary').hidden=false;rf('summary').focus();rf('summary').select();status('Select and copy the Slack summary.');}
 });
 // Sidebars change the available width without firing a window resize.
 let chartWidth=0;
 new ResizeObserver(([entry])=>{
  const width=Math.round(entry.contentRect.width);
  if(chartWidth===width)return;
  chartWidth=width;
  const record=state.data?.selected||state.data?.previous;
  if(width&&record&&!rf('overview').hidden)cumulativeRevenue(state.data.history,record);
 }).observe($('revenueChart'));
 window.addEventListener('beforeunload',event=>{if(state.dirty||state.invalid||saving){cache();event.preventDefault();event.returnValue='';}});
 return {load,flush,setMode,get mode(){return state.mode;},get date(){return state.date;},get dirty(){return state.dirty;}};
}};
