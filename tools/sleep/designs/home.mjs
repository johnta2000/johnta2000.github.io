import {icon,navigation,sectionUrl} from './navigation.mjs?v=focus-2';
import {days,records,fields,devices,sources,stats,display,diff,sleepStages,phases,period,tick,fullDay,dateText} from './home-data.mjs?v=focus-2';

const main=document.querySelector('#content');
const dark=matchMedia('(prefers-color-scheme: dark)');
const dayLabel=day=>dateText(day,{weekday:'long',month:'short',day:'numeric'});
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
    panel:pick(['','readings','stages','trends'],q.get('panel')),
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
const pretty=(key,value)=>display(key,value).replace(/(ms|bpm|h|m|%)/g,'<small>$1</small>');
function magnitude(key,n) {
  if(!Number.isFinite(n))return '—';
  if(key==='recovery'||key==='score')return Math.round(n)+(Math.round(n)===1?' pt':' pts');
  return display(key,n);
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
// Use the slope on both sides of each point. Flatten local extrema and keep gaps.
function path(points){
  function tangent(i) {
    const a=points[i-1],b=points[i],c=points[i+1];
    if(!a)return c?c[1]-b[1]:0;
    if(!c)return b[1]-a[1];
    const left=b[1]-a[1],right=c[1]-b[1];
    return left*right<=0?0:2*left*right/(left+right);
  }
  return points.map((p,i)=>{
    if(!p)return '';
    const [x,y]=p,prev=points[i-1];
    if(!prev)return `M${x} ${y}`;
    const dx=(x-prev[0])/3;
    return `C${prev[0]+dx} ${prev[1]+tangent(i-1)/3} ${x-dx} ${y-tangent(i)/3} ${x} ${y}`;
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
    const dots=ids.map(id=>{
      if(!Number.isFinite(r[id][key]))return '';
      const isolated=![series[i-1],series[i+1]].some(neighbor=>Number.isFinite(neighbor?.[id][key]));
      return `<i data-src="${id}" ${isolated?'data-isolated':''} style="top:${axis.at(r[id][key])}%"></i>`;
    }).join('');
    const desc=ids.map(id=>sources[id]+' '+display(key,r[id][key])).join(', ');
    const day=len===7?tick(r.day):labels.has(i)?dateText(r.day):'';
    const date=day?`<span>${day}</span>`:'';
    return link({night:r.day},dots+date,`data-night="${r.day}" tabindex="${r.day===state.night?0:-1}" aria-label="${fullDay(r.day)}, ${desc}" style="left:${x(i)}%"`,r.day===state.night);
  }).join('');
  return `<div class="h-chart ${len>7?'h-dense':''}" style="--step:${94/(len-1)}%" role="group" aria-label="${fields[key][0]} by day">
    ${guides}<svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>
    <div class="h-plot-zone">${zones}</div></div>`;
}
function dateRange(series) {
  const a=series[0].day,b=series.at(-1).day;
  return dateText(a)+' – '+(a.slice(0,7)===b.slice(0,7)?Number(b.slice(-2)):dateText(b));
}
function rangeLabel(series) {
  const shortDate=day=>dateText(day,{month:'numeric',day:'numeric'});
  const compact=shortDate(series[0].day)+'–'+shortDate(series.at(-1).day);
  return `<b><span>${dateRange(series)}</span><span>${compact}</span></b>`;
}
function fieldTitle(key){
  return fields[key][key==='hrv'||key==='pulse'?1:0];
}
function dashboard(){
  const {metric,duration,night}=state;
  const series=period(index(),duration);
  const periods=durations.map(d=>link({duration:d},d==='all'?'All':d+'D',`data-duration="${d}" aria-label="${d==='all'?'All available':d+' days'}"`,d===duration)).join('');
  const step=duration==='all'?days.length:Number(duration);
  const canReverse=series[0]!==records[0];
  const week=duration==='7';
  const earlier=canReverse?-Math.min(index(),step):-step;
  const summary=state.panel==='trends';
  const toggle=link({panel:summary?'':'trends'},icon(summary?'trend':'readings')+(summary?'Chart':'Stats'),
    `class="h-open" data-panel="trends" aria-label="${summary?'Show chart':'Show trend summary'}"`);
  return `<div class="h-dashboard">
    <nav class="s-week h-date" aria-label="Choose day">
      <h1 tabindex="-1" data-chosen-date>${dayLabel(night)}</h1>
      ${move(-1,'Previous day')}${move(1,'Next day')}
    </nav>
    <div class="h-controls">
      <nav class="s-week h-span" aria-label="Browse periods">${duration==='all'?'':move(earlier,week?'Previous week':'Previous period')}${rangeLabel(series)}${duration==='all'?'':move(step,week?'Next week':'Next period')}</nav>
      <nav class="h-ranges" aria-label="Chart range">${periods}</nav>
    </div>
    <section class="h-card h-trend" aria-label="Compare sources">
      <div class="h-title"><h2>${fieldTitle(metric)}</h2>${toggle}</div>
      ${summary?trends():`<div class="h-legend">${readouts(night)}</div>${plot(series)}`}
    </section>
    ${matrix()}
    ${stages(night)}
  </div>`;
}
function trends() {
  const series=period(index(),state.duration),key=state.metric;
  const rows=devices[key].map(id=>{
    const {mean,low,high,swing,count}=stats(series,key,id);
    return `<tr><th scope="row">${sourceLabel(id)}<small>${count} of ${series.length} days</small></th>
      <td>${display(key,mean)}</td><td>${display(key,low)}</td><td>${display(key,high)}</td><td>${magnitude(key,swing)}</td></tr>`;
  }).join('');
  return `<section class="h-summary">
    <table><caption>${dateRange(series)}</caption>
      <thead><tr><th scope="col">Source</th><th scope="col">Avg</th><th scope="col">Low</th><th scope="col">High</th><th scope="col">Swing</th></tr></thead>
      <tbody>${rows}</tbody>
    </table><p>Swing is the average size of the change between consecutive tracked days.</p></section>`;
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
    return link({metric:key,hide:[],panel:''},metricLabel(key)+(state.baseline?usual:row),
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
    <div class="h-title">
      <h2>Daily readings</h2>
      ${link({baseline:!mode},icon('compare')+(mode?'Sources':'Vs. usual'),'data-baseline')}
    </div>
    ${mode?`<div class="h-sub" data-table-note>${baselineLabel(state.night)}</div>`:''}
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
function stageRing(totals,total){
  let offset=0;
  const parts=totals.map((n,i)=>{
    const pct=n/total*100;
    const mark=`<circle data-phase="${i}" cx="60" cy="60" r="53" pathLength="100"
      stroke-dasharray="${Math.max(0,pct-.65)} 100" stroke-dashoffset="${-offset}" />`;
    offset+=pct;
    return mark;
  });
  return `<div class="h-ring" aria-hidden="true">
    <svg viewBox="0 0 120 120">${parts.join('')}</svg>
    <b>${display('sleep',total)}</b><small>In bed</small>
  </div>`;
}
function stages(night){
  const {stage}=state;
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
    return connector+`<span data-block="${i}" data-phase="${stage}" aria-label="${label}" style="width:${100*length/total}%;left:${100*offset/total}%;--level:${25*stage}%"><i></i></span>`;
  }).join('');
  const times=[0,1/3,2/3,1].map(f=>`<span>${clock(start+Math.round(total*f))}</span>`).join('');
  return `<section class="h-card h-sleep">${header}
    <div class="h-sub"><span class="h-stage-caption">${clock(start)} – ${clock(wake)}<span class="h-bedtime"> · ${display('sleep',total)} in bed</span></span></div>
    <div class="h-night">
      ${stageRing(totals,total)}
      <div class="h-timeline">
        <div class="h-hypno"><div class="h-phase-list">${rows}</div>
          <div class="h-blocks" tabindex="0" role="group" aria-label="Sleep stages. Use the arrow keys to inspect intervals.">${pieces}</div>
        </div><div class="h-times">${times}</div>
      </div>
    </div></section>`;
}
function journal(){
  const day=records[index()];
  const rows=period(index(),'7').slice().reverse().map(row=>link({view:'home',night:row.day,panel:''},
    `<span>${fullDay(row.day)}</span>${['sleep','score','recovery','workout'].map(key=>`<b>${display(key,row.whoop[key])}</b>`).join('')}${icon('right')}`,
    `data-entry="${row.day}"`,row===day)).join('');
  return `<section class="h-card h-journal"><div class="h-title"><h2>Week in review</h2>${link({view:'home'},'View day '+icon('right'),'class="h-open"')}</div>
    <div class="h-sub">Daily WHOOP readings</div><div class="h-jr-grid"><div><span>Date</span><span>Sleep</span><span>Score</span><span>Recovery</span><span>Workouts</span></div>${rows}</div></section>`;
}
function connections(){
  return `<section class="h-card h-links"><h2>Your sources</h2><div class="h-sub">Fictional readings for this preview</div>${sourceIds.map(id=>{
    const labels=metrics.filter(key=>devices[key].includes(id)).map(key=>fields[key][1]);
    const count=records.filter(r=>Number.isFinite(r[id].sleep)).length;
    return link({view:'home',metric:'sleep',stage:id,panel:'',hide:sourceIds.filter(v=>v!==id)},
      `<div>${sourceLabel(id)}<p>${labels.join(' · ')}</p></div><small>${count} nights</small>${icon('right')}`,`data-device="${id}"`);
  }).join('')}</section>`;
}
const titles={home:'My day',journal:'Journal',connections:'Connections'};
function render(){
  const {view,theme}=state;
  document.documentElement.dataset.scheme=theme==='auto'?(dark.matches?'dark':'light'):theme;
  document.body.classList.add('s-study','with-nav','personal');
  const home=view==='home';
  document.body.classList.toggle('day-home',home);
  document.title=(home?fieldTitle(state.metric):titles[view])+' · Sleepington';
  main.innerHTML=header()+`<section class="s-space h-page">${home?dashboard():heading(titles[view])+(view==='journal'?journal():connections())}
    <footer><span>Fictional readings · ${dateText(days[0])} – ${dateText(days.at(-1))}, 2026</span>
    <a href="?gallery=1">Earlier designs ${icon('right')}</a></footer></section>`;
  document.querySelector('#share-fallback').hidden=true;
  if(view==='home'){mountChart();mountStages();}
}
function mountStages() {
  const zone=main.querySelector('.h-blocks');
  if(!zone)return;
  const caption=main.querySelector('.h-stage-caption'),initial=caption.innerHTML;
  const night=main.querySelector('.h-night'),ring=night.querySelector('.h-ring');
  const total=ring.querySelector('b').textContent;
  const lengths=[...night.querySelectorAll('.h-phase-list b')].map(el=>el.textContent);
  const blocks=[...zone.querySelectorAll('[data-block]')];
  let current;
  function inspect(block,phase=block?.dataset.phase){
    current?.removeAttribute('data-active');
    current=block;
    current?.setAttribute('data-active','');
    if(current)caption.textContent=current.getAttribute('aria-label');
    else caption.innerHTML=initial;
    ring.querySelector('b').textContent=lengths[phase]||total;
    ring.querySelector('small').textContent=phases[phase]||'In bed';
    for(const el of night.querySelectorAll('[data-phase]')){
      el.toggleAttribute('data-muted',phase!==undefined && el.dataset.phase!==phase);
    }
  }
  ring.addEventListener('pointerover',e=>inspect(null,e.target.dataset.phase));
  ring.addEventListener('pointerleave',()=>inspect(null));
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
  if(!zone)return;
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
    main.querySelector('[data-chosen-date]').textContent=dayLabel(day);
    if(state.baseline)main.querySelector('[data-table-note]').textContent=baselineLabel(day);
    main.querySelector('.h-table-body').innerHTML=matrixRows(day);
    main.querySelector('.h-sleep').outerHTML=stages(day);
    mountStages();
    for(const label of main.querySelectorAll('[data-legend]')) {
      const reading=record[label.dataset.legend][state.metric];
      label.querySelector('strong').innerHTML=pretty(state.metric,reading);
      if(label.title)label.setAttribute('aria-label',label.title+', '+display(state.metric,reading));
    }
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
// Older shared links opened one detail at a time. Keep their target in view.
function revealSection(){
  const selector={readings:'.h-matrix',stages:'.h-sleep'}[state.panel];
  if(selector && state.view==='home')main.querySelector(selector)?.scrollIntoView({block:'nearest'});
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
  if(anchor?.hasAttribute('data-stat')){
    window.scrollTo(0,0);
    if(keyboard)main.querySelector('h1').focus({preventScroll:true});
    return;
  }
  if(anchor?.hasAttribute('data-panel'))main.querySelector('.h-trend').scrollIntoView({block:'nearest'});
  if(keyboard && anchor){
    const key=Object.keys(anchor.dataset).find(k=>!['local','key'].includes(k));
    const match=[...main.querySelectorAll('a[data-local]')].find(a=>key&&a.dataset[key]===anchor.dataset[key]&&a.getClientRects().length);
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
if(state.panel && !history.state?.scroll)revealSection();
