import {byPerson, dates, dateLabel, difference, format, gapReason, latestWeek, memberById, metricKeys, metrics, weeklyAxis, weekdays} from './sample.mjs';

export const personViews = {inline:'Inline',sheet:'Detail sheet',profile:'Profile page'};
const week='Nov 19–25';
export const read=(key,value)=>format(key,Number.isFinite(value)?Math.round(value*10)/10:null);
export const rowsFor=(key,night,period=latestWeek)=>night?period.nightly[key][period.dates.indexOf(night)]:period.weekly[key];
export const valueFor=(key,row,night)=>row.rank?read(key,row.value):gapReason(row,key,!!night);
export function nav(c,patch,label,active=false,attrs=''){
  return '<a data-nav href="'+c.url(patch)+'"'+(active?' aria-current="true"':'')+' '+attrs+'>'+label+'</a>';
}
function layouts(c){
  return '<nav class="pr-variants" aria-label="Detail mockup">'+Object.entries(personViews).map(([id,label])=>nav(c,{personView:id},label,c.s.personView===id)).join('')+'</nav>';
}
export function filterOptions(c){
  const {night,metric,settings}=c.s;
  const {dates}=c.week??latestWeek;
  const period='<nav aria-label="Standings date">'+nav(c,{night:''},'Week',!night)+dates.map((d,i)=>nav(c,{night:d},weekdays[i]+' '+d.slice(-2),night===d)).join('')+'</nav>';
  const choices='<nav aria-label="Standings metric">'+metricKeys.map(k=>nav(c,{metric:k},metrics[k].label,metric===k)).join('')+'</nav>';
  return '<section id="standings-filters" class="pr-controls"'+(settings?'':' hidden')+'>'+choices+period+'</section>';
}
export function filters(c){
  const {night,metric,settings}=c.s;
  const {dates,dateLabel,label}=c.week??latestWeek;
  const control=nav(c,{settings:!settings},settings?'Done':'Change',false, 'class="pr-change" aria-expanded="'+settings+'"');
  return '<div class="pr-context"><span>'+metrics[metric].label+' · '+(night?dateLabel(dates.indexOf(night)):label)+'</span>'+control+'</div>'+(settings?filterOptions(c):'');
}
function trend(c, w) {
  const {metric: key, night} = c.s;
  const axis = weeklyAxis(key);
  const days = w.series.map((value, day) => {
    const recorded = Number.isFinite(value);
    const label = recorded ? read(key, value) : 'Missing';
    const mark = recorded
      ? '<i class="pr-dot" style="left:' + axis.percent(value) + '%"></i>'
      : '';
    const body = '<span class="pr-day">' + weekdays[day] + ' <small>' + dates[day].slice(-2) + '</small></span>'
      + '<span class="pr-track" aria-hidden="true">' + mark + '</span>'
      + '<strong class="pr-day-value">' + label + '</strong>';
    return nav(c, {night: dates[day]}, body, dates[day] === night,
      'class="pr-chart-row" aria-label="' + dateLabel(day) + ', ' + metrics[key].label + ', ' + label + '"');
  }).join('');
  const labels = [axis.min, axis.max].map(v =>
    '<span>' + read(key, v).replace('h 00m', 'h') + '</span>').join('');
  const stats = [['Low', w.low], ['High', w.high], ['Spread', w.span]].map(([name, value]) =>
    '<div><dt>' + name + '</dt><dd>' + (name === 'Spread' ? difference(key, value) : read(key, value)) + '</dd></div>').join('');
  return '<figure class="pr-trend" style="--own-mean:' + axis.percent(w.avg) + '%">'
    + '<figcaption class="pr-section"><strong>' + metrics[key].label + '</strong><small>' + week + ' · ' + w.count + '/7 days</small></figcaption>'
    + '<div class="pr-chart-axis"><div class="pr-mean-key"><span>Week avg <b>' + read(key, w.avg) + '</b></span></div></div>'
    + '<nav class="pr-days" aria-label="Daily ' + metrics[key].label.toLowerCase() + '">' + days + '</nav>'
    + '<div class="pr-chart-axis" aria-hidden="true"><div class="pr-ticks">' + labels + '</div></div>'
    + '<dl class="pr-stats">' + stats + '</dl></figure>';
}
export function measures(c,person){
  const {night,metric}=c.s;
  const {dates,dateLabel,byPerson,nightly}=c.week??latestWeek;
  const day=night||dates.at(-1),idx=dates.indexOf(day);
  return '<table class="pr-measures"><caption>All metrics</caption><thead><tr><th>Metric</th><th>'+dateLabel(idx)+'</th><th>Week¹</th></tr></thead><tbody>'+metricKeys.map(k=>{
    const w=byPerson[k][person],d=nightly[k][idx].find(r=>r.person.id===person);
    const cell=row=>'<td>'+read(k,row.value)+(row.rank?' <small>#'+row.rank+'</small>':'')+'</td>';
    return '<tr><th>'+nav(c,{metric:k},metrics[k].label,k===metric)+'</th>'+cell(d)+cell(w)+'</tr>';
  }).join('')+'</tbody></table><small class="pr-note">¹ Sleep and recovery metrics use averages. Workout time uses the weekly total.</small>';
}
function report(c){
  const {inspect:id,metric:key,night,personView}=c.s, person=memberById[id],w=byPerson[key][id];
  const r=rowsFor(key,night).find(r=>r.person.id===id);
  const close=nav(c,{inspect:''},personView==='profile'?'← Standings':'Close',false,'class="pr-close" data-dismiss');
  const title='<div class="pr-personhead"><div><small>'+ (person.private?'Sample member':person.provider+' · Sample member')+'</small><h2 id="pr-name" tabindex="-1">'+person.name+'</h2></div>'+close+'</div>';
  if(person.private)return '<section class="pr-report">'+title+'<p class="pr-private">This member keeps their readings private.</p></section>';
  const delta=w.count>1&&night&&r.value!==null?r.value-w.avg:null;
  const diff=delta!==null?Math.round(delta*(['sleep','workout'].includes(key)?1:10))/(['sleep','workout'].includes(key)?1:10):null;
  const comparison=diff===null?'':diff===0?'At own week average':difference(key,Math.abs(diff))+(diff>0?' above':' below')+' own week average';
  const headline='<div class="pr-reading"><span>'+metrics[key].label+' · '+(night?dateLabel(dates.indexOf(night)):metrics[key].average)+'</span><div><strong>'+valueFor(key,r,night)+'</strong>'+(r.rank?'<b>#'+r.rank+' in group</b>':'')+'</div>'+(comparison?'<small>'+comparison+'</small>':'')+'</div>';
  return '<section class="pr-report">'+title+headline+(w.count?trend(c,w):'')+measures(c,id)+'</section>';
}
export function personReview(c){
  const {personView:mode,night,metric,inspect}=c.s;
  const rows=rowsFor(metric,night);
  const panel=inspect?report(c):'';
  const list='<div class="pr-list"><div class="pr-listhead"><span>Rank / member</span><span>'+(!night?metrics[metric].average:metrics[metric].label)+'</span></div><ol>'+rows.map(r=>{
    const id=r.person.id,selected=id===inspect;
    const summary='<i>'+(r.rank??'—')+'</i><strong>'+r.person.name+'</strong><b>'+valueFor(metric,r,night)+'</b><span aria-hidden="true">'+(selected?'−':'›')+'</span>';
    return '<li>'+nav(c,{inspect:selected?'':id,settings:false},summary,false,'class="pr-row" data-person="'+id+'" aria-expanded="'+selected+'"')+(mode==='inline'&&selected?panel:'')+'</li>';
  }).join('')+'</ol></div>';
  const openLadder=nav(c,{personView:'',ladder:'trend'},'Ladder + range',false,'class="backlink"');
  const toolbar='<div class="pr-toolbar">'+openLadder+nav(c,{personView:'',inspect:'',settings:false},'All designs',false,'class="backlink"')+layouts(c)+'</div>';
  const board='<header class="pr-heading"><h1 tabindex="-1">'+(night?'Daily':'Weekly')+' standings</h1><small>10 fictional members</small></header>'+filters(c)+list;
  let body=board;
  if(mode==='profile'&&inspect)body=panel;
  if(mode==='sheet'&&inspect)body+='<dialog aria-labelledby="pr-name" class="pr-sheet">'+panel+'<footer class="pr-sheetfoot">'+layouts(c)+openLadder+'</footer></dialog>';
  return '<div class="pr-study pr-mode-'+mode+'">'+toolbar+body+'</div>';
}
