import {icon,navigation,sectionUrl} from './navigation.mjs?v=personal-1';
import {days,records,fields,devices,sources,stats,display,diff,group,sleepStages,phases,period,tick,fullDay,dateText} from './home-data.mjs?v=personal-1';

const main=document.querySelector('#content');
const dark=matchMedia('(prefers-color-scheme: dark)');
const narrow=matchMedia('(max-width: 880px)');
const sourceIds=Object.keys(sources);
const metrics=Object.keys(fields);
const durations=['7','28','90','all'];
const views=['home','journal','connections'];
const pick=(options,value)=>options.includes(value)?value:options[0];
function parse(){
  const q=new URLSearchParams(location.search);
  const metric=pick(metrics,q.get('metric'));
  const hide=devices[metric].filter(id=>q.get('hide')?.split(',').includes(id));
  return {
    view:pick(views,q.get('view')),metric,
    night:days.includes(q.get('night'))?q.get('night'):days.at(-1),
    stage:pick(sourceIds,q.get('stage')),duration:pick(durations,q.get('duration')),
    hide:hide.length<devices[metric].length?hide:[],baseline:q.get('baseline')==='1',
    theme:pick(['auto','dark','light'],q.get('theme'))
  };
}
let state=parse();
const index=()=>days.indexOf(state.night);
const urls=(change={})=>{
  const s={...state,...change};
  return sectionUrl(s.view,s);
};
function link(change,body,attrs='',active=false){
  return `<a href="${urls(change)}" data-local ${attrs}${active?' aria-current="true"':''}>${body}</a>`;
}
const dayTitle=day=>dateText(day,{weekday:'long',month:'short',day:'numeric'});
function header(){
  return `<header class="s-top"><div>
    <a href="${sectionUrl('home',state)}" class="s-logo" aria-label="Sleepington home">${icon('moon')}<span>sleepington</span><small>Sample</small></a>
    ${navigation(state)}
    <div class="s-actions">
      <button data-appearance aria-label="Change appearance" title="Change appearance">${icon(state.theme==='dark'?'moon':state.theme)}</button>
      <button data-copy aria-label="Copy link" title="Copy link">${icon('share')}<span>Copy link</span></button>
    </div>
  </div></header>`;
}
function move(by,label) {
  const day=days[index()+by],mark=icon(by<0?'left':'right');
  return day?link({night:day},mark,`aria-label="${label}" data-shift="${by}"`):`<button disabled aria-label="${label}">${mark}</button>`;
}
function heading(title){
  const start=index()-index()%7;
  const dateRow=days.slice(start,start+7).map(day=>link({night:day},
    `<span>${tick(day)[0]}</span><b>${+day.slice(-2)}</b>`,`data-pick-day="${day}" aria-label="${fullDay(day)}"`,day===state.night)).join('');
  const showDates=state.view!=='connections';
  return `<div class="s-period h-head">
    <div class="s-group"><h1 tabindex="-1">${title}</h1><small>Sample data</small></div>
    ${showDates?`<nav class="s-week h-desktop" aria-label="Choose week">${move(-7,'Previous week')}<b>${dateText(days[start])} – ${days[start].slice(5,7)===days[start+6].slice(5,7)?+days[start+6].slice(-2):dateText(days[start+6])}</b>${move(7,'Next week')}</nav>
      <nav class="s-days h-desktop" aria-label="Choose day">${dateRow}</nav>
      <nav class="s-week h-mobile" aria-label="Choose day">${move(-1,'Previous day')}<b data-chosen-date>${fullDay(state.night)}</b>${move(1,'Next day')}</nav>`:''}
  </div>`;
}
function metricLabel(key) {
  const [name,short]=fields[key];
  return `<span class="h-key">${icon(key)}<span>${key==='hrv'?'HRV':key==='pulse'?'Resting HR':name}</span><span>${short}</span></span>`;
}
const sourceLabel=id=>`<span data-src="${id}" class="h-source"><i></i>${sources[id]}</span>`;
const pretty=(key,value)=>display(key,value).replace(/ (ms|bpm)$/,' <small>$1</small>');
function magnitude(key,n) {
  if(!Number.isFinite(n))return '—';
  if(key==='recovery'||key==='score')return Math.round(n)+(Math.round(n)===1?' pt':' pts');
  return display(key,n);
}
function spread(record){
  const key=state.metric;
  const values=devices[key].filter(id=>!state.hide.includes(id)).map(id=>record[id][key]).filter(Number.isFinite);
  if(!values.length)return 'No readings';
  if(values.length===1)return '1 reading';
  const gap=Math.max(...values)-Math.min(...values);
  return gap?magnitude(key,gap)+' between trackers':'Trackers agree';
}
function readouts(day){
  const row=records[days.indexOf(day)],key=state.metric;
  const shown=devices[key].filter(id=>!state.hide.includes(id));
  return devices[key].map(id=>{
    const hidden=state.hide.includes(id);
    const hide=hidden?state.hide.filter(d=>d!==id):[...state.hide,id];
    const value=pretty(key,row[id][key]);
    const body=sourceLabel(id)+`<strong>${value}</strong>`;
    const label=`${hidden?'Show':'Hide'} ${sources[id]} on the chart`;
    return shown.length===1&&!hidden?`<div data-legend="${id}">${body}</div>`:
      link({hide},body,`data-legend="${id}" aria-label="${label}, ${display(key,row[id][key])}" title="${label}" ${hidden?'data-off':''}`);
  }).join('');
}
function scale(key,all){
  const lo=Math.min(...all),hi=Math.max(...all);
  const isTime=key==='sleep'||key==='workout';
  const unit=isTime?60:hi-lo>30?10:5;
  const step=unit*Math.max(1,Math.ceil((hi-lo)/(unit*4)));
  const min=Math.max(0,Math.floor(lo/step)*step);
  const minHeight=step*(isTime?2:3);
  let top=Math.max(min+minHeight,Math.ceil(hi/step)*step);
  if(['recovery','score'].includes(key))top=Math.min(100,top);
  const bottom=Math.max(0,Math.min(min,top-minHeight));
  const marks=[];
  for(let n=top;n>=bottom;n-=step)marks.push({value:n,label:isTime?n/60+'h':n+(key==='recovery'?'%':'')});
  return {marks,at:n=>6+88*(top-n)/(top-bottom)};
}
function path(points){
  let prev;
  return points.map(p=>{
    let part='';
    if(p){
      const [x,y]=p;
      const bend=prev?(x-prev[0])*.34:0;
      part=prev?`C${prev[0]+bend} ${prev[1]} ${x-bend} ${y} ${x} ${y}`:`M${x} ${y}`;
    }
    prev=p;
    return part;
  }).join(' ');
}
function plot(series) {
  const key=state.metric,len=series.length;
  const ids=devices[key].filter(id=>!state.hide.includes(id));
  const axis=scale(key,ids.flatMap(id=>series.map(r=>r[id][key])).filter(Number.isFinite));
  const x=i=>3+i/(len-1)*94;
  const guides=axis.marks.map(({value,label})=>`<div class="h-guide" style="top:${axis.at(value)}%"><span>${label}</span></div>`).join('');
  const lines=ids.slice().reverse().map(id=>{
    const points=series.map((r,i)=>Number.isFinite(r[id][key])?[x(i)*10,axis.at(r[id][key])]:null);
    return `<path data-src="${id}" d="${path(points)}"/>`;
  }).join('');
  const labels=new Set(Array.from({length:5},(_,n)=>Math.round(n*(len-1)/4)));
  const zones=series.map((r,i)=>{
    const dots=ids.map(id=>Number.isFinite(r[id][key])?`<i data-src="${id}" style="top:${axis.at(r[id][key])}%"></i>`:'').join('');
    const desc=ids.map(id=>sources[id]+' '+display(key,r[id][key])).join(', ');
    const day=len===7?tick(r.day):labels.has(i)?dateText(r.day):'';
    const date=day?`<span>${day}</span>`:'';
    return link({night:r.day},dots+date,`data-night="${r.day}" tabindex="${r.day===state.night?0:-1}" aria-label="${fullDay(r.day)}, ${desc}" style="left:${x(i)}%"`,r.day===state.night);
  }).join('');
  return `<div class="h-chart ${len>7?'h-dense':''}" style="--step:${94/(len-1)}%" role="group" aria-label="${fields[key][0]} by day">
    ${guides}<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
    <div class="h-plot-zone">${zones}</div></div>`;
}
function chart(){
  const {metric,duration,night}=state;
  const series=period(index(),duration);
  const source=devices[metric].find(id=>!state.hide.includes(id));
  const values=stats(series,metric,source);
  const periods=durations.map(d=>link({duration:d},d==='all'?'All':d+'D',`data-duration="${d}" aria-label="${d==='all'?'All available':d+' days'}"`,d===duration)).join('');
  const info=[['Average',display(metric,values.mean)],['Low – high',display(metric,values.low)+' – '+display(metric,values.high)],['Daily swing',magnitude(metric,values.swing)]];
  return `<section class="h-card h-trend">
    <div class="h-title"><h2>${fields[metric][metric==='hrv'||metric==='pulse'?1:0]}</h2><nav class="h-ranges" aria-label="Chart range">${periods}</nav></div>
    <div class="h-sub"><span data-inspect>${spread(records[index()])}</span><span>${dateText(series[0].day)} – ${dateText(series.at(-1).day)}</span></div>
    <div class="h-legend">${readouts(night)}</div>
    ${plot(series)}
    <div class="h-stats" data-src="${source}" role="group" aria-label="${sources[source]} statistics over ${values.count} days" title="${sources[source]} · ${values.count} days tracked. Daily swing is the average absolute change between consecutive days.">
      ${info.map(([title,num],i)=>`<div><span>${i?'':sources[source]+' '}${title.toLowerCase()}</span><b>${num}</b></div>`).join('')}
    </div>
  </section>`;
}
function matrixRows(day) {
  const i=days.indexOf(day),record=records[i];
  return metrics.map(key=>{
    const row=sourceIds.map(id=>`<span class="${Number.isFinite(record[id][key])?'':'s-gap'}">${display(key,record[id][key])}</span>`).join('');
    const mean=stats(records.slice(Math.max(0,i-28),i),key,'whoop').mean;
    const usual=`<span>${display(key,record.whoop[key])}</span><span>${display(key,mean)}</span><span>${diff(key,record.whoop[key],mean)}</span>`;
    const description=state.baseline
      ? ['Day '+display(key,record.whoop[key]),'Usual '+display(key,mean),'Change '+diff(key,record.whoop[key],mean)]
      : sourceIds.map(id=>sources[id]+' '+display(key,record[id][key]));
    return link({metric:key,hide:[]},metricLabel(key)+(state.baseline?usual:row),
      `data-stat="${key}" data-key="${key}" aria-label="Chart ${fields[key][0]}, ${description.join(', ')}"`,key===state.metric);
  }).join('');
}
function baselineLabel(day){
  const n=Math.min(28,days.indexOf(day));
  return (n?'Prior '+n+(n===1?' day':' days'):'No history')+' · WHOOP';
}
function matrix(){
  const mode=state.baseline;
  return `<section class="h-card h-matrix">
    <div class="h-title"><h2>Daily readings</h2>${link({baseline:!mode},icon('compare')+(mode?'Sources':'Vs. usual'),'data-baseline')}</div>
    <div class="h-sub"><span data-table-day>${dayTitle(state.night)}</span><span data-table-note>${mode?baselineLabel(state.night):'Select a row to chart it'}</span></div>
    <div class="h-table">
      <div class="h-table-top"><span>Metric</span>${mode?'<span>Day</span><span>Usual</span><span>Change</span>':sourceIds.map(sourceLabel).join('')}</div>
      <div class="h-table-body">${matrixRows(state.night)}</div>
    </div>
  </section>`;
}

function clock(minutes) {
  const n=(minutes+1440)%1440;
  return (Math.floor(n/60)%12 || 12)+':'+String(n%60).padStart(2,'0')+(n<720?' am':' pm');
}
function stages(){
  const {night,stage}=state;
  const sleep=sleepStages(night,stage);
  const switches=sourceIds.map(id=>link({stage:id},sources[id],`data-stage="${id}"`,stage===id)).join('');
  const header=`<div class="h-title"><h2>Sleep stages</h2><nav class="h-stages" aria-label="Stage source">${switches}</nav></div>`;
  if(!sleep)return `<section class="h-card h-sleep">${header}<p class="h-none">No ${sources[stage]} stages for ${fullDay(night)}.</p></section>`;
  const {blocks,total,totals,start,wake}=sleep;
  const rows=phases.map((phase,i)=>`<div data-phase="${i}"><span>${phase}</span><i></i><b>${display('sleep',totals[i])}</b></div>`).join('');
  const pieces=blocks.map(({stage,offset,length},i)=>{
    const prev=blocks[i-1]?.stage;
    const connector=i?`<i class="h-bridge" style="left:${offset/total*100}%;top:${12.5+25*Math.min(stage,prev)}%;height:${Math.abs(stage-prev)*25}%"></i>`:'';
    const label=`${phases[stage]} · ${clock(start+offset)} – ${clock(start+offset+length)} · ${display('sleep',length)}`;
    return connector+`<span data-block="${i}" data-phase="${stage}" aria-label="${label}" style="width:${100*length/total}%;left:${100*offset/total}%;top:${25*stage}%"><i></i></span>`;
  }).join('');
  const times=[0,.33,.67,1].map(f=>`<span>${clock(start+Math.round(total*f))}</span>`).join('');
  return `<section class="h-card h-sleep">${header}
    <div class="h-sub"><span class="h-stage-caption">${clock(start)} – ${clock(wake)} · ${display('sleep',total)} in bed</span></div>
    <div class="h-hypno"><div class="h-phase-list">${rows}</div>
      <div class="h-blocks" tabindex="0" role="group" aria-label="Sleep stages. Use the arrow keys to inspect intervals.">${pieces}</div>
    </div><div class="h-times">${times}</div></section>`;
}
function friendos(){
  const rows=group(state.night);
  const title=`<div class="h-title"><h2>Friendos</h2><a class="h-open" href="${sectionUrl('scorecard',state)}">${rows?'Scorecard':'Recent standings'} ${icon('right')}</a></div>`;
  if(!rows)return `<section class="h-card h-friends">${title}<div class="h-none">Group readings start Oct 29 in this preview.</div></section>`;
  const items=rows.map(({key,rank,eligible,value,median})=>{
    const url=sectionUrl('scorecard',{...state,metric:key});
    return `<a href="${url}&member=you" data-key="${key}" data-place="${key}">${metricLabel(key)}
      <b>${display(key,value)}</b><span>${display(key,median)}</span><span><b>#${rank}</b> of ${eligible}</span>${icon('right')}</a>`;
  }).join('');
  return `<section class="h-card h-friends">${title}<div class="h-sub">${fullDay(state.night)} · WHOOP</div>
    <div class="h-ranks"><div><span>Metric</span><span>You</span><span>Median</span><span>Rank</span></div>${items}</div>
  </section>`;
}
function journal(){
  const day=records[index()];
  const rows=period(index(),'7').slice().reverse().map(row=>link({view:'home',night:row.day},
    `<span>${fullDay(row.day)}</span>${['sleep','score','recovery','workout'].map(key=>`<b>${display(key,row.whoop[key])}</b>`).join('')}${icon('right')}`,
    `data-entry="${row.day}"`,row===day)).join('');
  return `<section class="h-card h-journal"><div class="h-title"><h2>Week in review</h2>${link({view:'home'},'View day '+icon('right'),'class="h-open"')}</div>
    <div class="h-sub">Daily WHOOP readings</div><div class="h-jr-grid"><div><span>Date</span><span>Sleep</span><span>Score</span><span>Recovery</span><span>Workouts</span></div>${rows}</div></section>`;
}
function connections(){
  return `<section class="h-card h-links"><h2>Your sources</h2><div class="h-sub">Fictional readings for this preview</div>${sourceIds.map(id=>{
    const labels=metrics.filter(key=>devices[key].includes(id)).map(key=>fields[key][1]);
    const count=records.filter(r=>Number.isFinite(r[id].sleep)).length;
    return link({view:'home',metric:'sleep',stage:id,hide:sourceIds.filter(v=>v!==id)},
      `<div>${sourceLabel(id)}<p>${labels.join(' · ')}</p></div><small>${count} nights</small>${icon('right')}`,`data-device="${id}"`);
  }).join('')}</section>`;
}
const titles={home:'My day',journal:'Journal',connections:'Connections'};
function render(){
  const {view,theme}=state;
  document.documentElement.dataset.scheme=theme==='auto'?(dark.matches?'dark':'light'):theme;
  document.body.classList.add('s-study','with-nav','personal');
  document.title=titles[view]+' · Sleepington';
  main.innerHTML=header()+`<section class="s-space h-page">${heading(titles[view])}
    ${view==='journal'?journal():view==='connections'?connections():
      `<div class="h-grid">${chart()}${matrix()}${stages()}${friendos()}</div>`}
    <footer><span>Fictional readings · ${dateText(days[0])} – ${dateText(days.at(-1))}, 2026</span>
    <a href="?gallery=1">Earlier designs ${icon('right')}</a></footer></section>`;
  document.querySelector('#share-fallback').hidden=true;
  if(view==='home'){mountChart();mountStages();}
}
function mountStages() {
  const zone=main.querySelector('.h-blocks');
  if(!zone)return;
  const caption=main.querySelector('.h-stage-caption'),initial=caption.textContent;
  const blocks=[...zone.querySelectorAll('[data-block]')];
  let current;
  function inspect(block){
    current?.removeAttribute('data-active');
    current=block;
    current?.setAttribute('data-active','');
    caption.textContent=current?.getAttribute('aria-label') || initial;
  }
  zone.addEventListener('pointerover',e=>inspect(e.target.closest('[data-block]')));
  zone.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')inspect(null);});
  zone.addEventListener('click',e=>inspect(e.target.closest('[data-block]')));
  zone.addEventListener('blur',()=>inspect(null));
  zone.addEventListener('keydown',e=>{
    if(e.key==='Escape')inspect(null);
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    inspect(blocks[Math.max(0,Math.min(blocks.length-1,blocks.indexOf(current)+(e.key==='ArrowLeft'?-1:1)))]);
  });
}

function mountChart(){
  const zone=main.querySelector('.h-plot-zone');
  const targets=[...zone.querySelectorAll('[data-night]')];
  const original=zone.querySelector('[aria-current]');
  let selected=original,drag;
  function point(event) {
    const b=zone.getBoundingClientRect();
    const t=((event.clientX-b.left)/b.width-.03)/.94;
    return targets[Math.max(0,Math.min(targets.length-1,Math.round(t*(targets.length-1))))];
  }
  function inspect(target){
    if(!target || target===selected)return;
    selected?.removeAttribute('aria-current');
    target.setAttribute('aria-current','true');
    selected=target;
    const day=target.dataset.night,record=records[days.indexOf(day)];
    main.querySelector('[data-inspect]').textContent=spread(record);
    main.querySelector('[data-chosen-date]').textContent=fullDay(day);
    if(state.baseline)main.querySelector('[data-table-note]').textContent=baselineLabel(day);
    main.querySelector('[data-table-day]').textContent=dayTitle(day);
    for(const label of main.querySelectorAll('[data-legend]')) {
      const reading=record[label.dataset.legend][state.metric];
      label.querySelector('strong').innerHTML=pretty(state.metric,reading);
      if(label.title)label.setAttribute('aria-label',label.title+', '+display(state.metric,reading));
    }
    main.querySelector('.h-table-body').innerHTML=matrixRows(day);
  }
  zone.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse')return;
    drag={x:e.clientX,y:e.clientY,id:e.pointerId,moved:false};
  });
  zone.addEventListener('pointermove',e=>{
    if(e.pointerType==='mouse')inspect(point(e));
    if(!drag || drag.id!==e.pointerId)return;
    const dx=Math.abs(e.clientX-drag.x),dy=Math.abs(e.clientY-drag.y);
    if(!drag.moved && dx>6 && dx>dy){drag.moved=true;zone.setPointerCapture(e.pointerId);}
    if(drag.moved)inspect(point(e));
  });
  zone.addEventListener('pointerup',e=>{
    if(drag?.moved && e.pointerId===drag.id)visit(point(e).search);
    drag=null;
  });
  zone.addEventListener('pointercancel',()=>{drag=null;inspect(original);});
  zone.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')inspect(original);});
  zone.addEventListener('focusin',e=>inspect(e.target.closest('[data-night]')));
  zone.addEventListener('focusout',e=>{if(!zone.contains(e.relatedTarget))inspect(original);});
  zone.addEventListener('keydown',e=>{
    if(e.key==='Escape'){original.focus();return;}
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();
    targets[targets.indexOf(e.target)+(e.key==='ArrowLeft'?-1:1)]?.focus({preventScroll:true});
  });
}
function visit(target,anchor,keyboard=false){
  const last=state,scroll=scrollY;
  if(target && target!==location.search){
    history.replaceState({...history.state,scroll},'');
    history.pushState({},'',target);
  }
  state=parse();
  render();
  window.scrollTo(0,target?(last.view===state.view?scroll:0):history.state?.scroll??0);
  if(state.view!==last.view)main.querySelector('h1').focus({preventScroll:true});
  if(anchor?.hasAttribute('data-stat') && narrow.matches){
    const panel=main.querySelector('.h-trend');
    if(panel.getBoundingClientRect().top<main.querySelector('.h-head').offsetHeight)panel.scrollIntoView({block:'start'});
  }
  if(keyboard && anchor){
    const key=Object.keys(anchor.dataset).find(k=>!['local','key'].includes(k));
    const match=[...main.querySelectorAll('a[data-local]')].find(a=>key&&a.dataset[key]===anchor.dataset[key]);
    (match||main.querySelector('.h-legend a'))?.focus({preventScroll:true});
  }
}
let timer;
async function copy(){
  try {
    await navigator.clipboard.writeText(location.href);
    const status=document.querySelector('#notice');
    status.textContent='Link copied';
    clearTimeout(timer);
    timer=setTimeout(()=>status.textContent='',1800);
  }catch {
    const box=document.querySelector('#share-fallback');
    box.hidden=false;
    const field=box.querySelector('input');field.value=location.href;
    field.focus();field.select();
  }
}
document.querySelector('#close-share').addEventListener('click',()=>{
  document.querySelector('#share-fallback').hidden=true;
  main.querySelector('[data-copy]').focus();
});
main.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
  const a=e.target.closest('a[data-local]');
  if(a){e.preventDefault();visit(a.search,a,e.detail===0);}
  else if(e.target.closest('[data-copy]'))copy();
  else if(e.target.closest('[data-appearance]')){
    const theme=document.documentElement.dataset.scheme==='light'?'dark':'light';
    visit(urls({theme:theme===(dark.matches?'dark':'light')?'auto':theme}));
    main.querySelector('[data-appearance]').focus({preventScroll:true});
  }
});
dark.addEventListener('change',()=>{if(state.theme==='auto')render();});
history.scrollRestoration='manual';
window.addEventListener('popstate',()=>visit());
render();
