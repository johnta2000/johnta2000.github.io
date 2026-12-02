import {byPerson, dates, dateLabel, difference, metrics, nightly, weekdays, weeklyAxis} from './sample.mjs';
import {filters, measures, nav, read, rowsFor, valueFor} from './person-review.mjs';
import {rangeMark} from './finalists.mjs';

export const ladderViews={range:'Range',trend:'Trend',calendar:'Rank calendar',log:'Daily log'};
const week='Nov 19–25';
const dateNav=(c,i,label,extra='')=>nav(c,{night:dates[i]},label,c.s.night===dates[i], 'data-night="'+dates[i]+'" '+extra);

function deltaLabel(key,value,average){
  if(value===null)return '—';
  const precision=['sleep','workout'].includes(key)?1:10;
  const delta=Math.round((value-average)*precision)/precision;
  if(delta===0)return 'At average';
  return (delta>0?'+':'−')+difference(key,Math.abs(delta));
}
function dayPicker(c,row){
  return '<nav class="lr-week" aria-label="Select a day">'+dates.map((date,i)=>
    dateNav(c,i,'<small>'+weekdays[i]+'</small><strong>'+date.slice(-2)+'</strong>',
      'aria-label="'+dateLabel(i)+', '+read(c.s.metric,row.series[i])+'"')
  ).join('')+'</nav>';
}
function rangeDetail(c,row){
  const {metric:key,night}=c.s;
  // The group scale stays fixed when switching people or days.
  const axis=weeklyAxis(key),value=night?row.series[dates.indexOf(night)]:row.avg;
  return '<figure class="lr-interval"><figcaption>Weekly range <b>'+difference(key,row.span)+'</b></figcaption>'
    +'<div class="lr-range-track"><i class="lr-range-stroke" style="left:'+axis.percent(row.low)+'%;width:'+(axis.percent(row.high)-axis.percent(row.low))+'%"></i>'
    +'<i class="lr-average-mark" style="left:'+axis.percent(row.avg)+'%"></i>'
    +(!night||value===null?'':'<b class="lr-value-mark" style="left:'+axis.percent(value)+'%"></b>')+'</div>'
    +'<div class="lr-axis-label"><span>'+read(key,axis.min)+'</span><span>'+read(key,axis.max)+'</span></div>'
    +'<div class="lr-legend"><span>┃ Week average</span>'+(night&&value!==null?'<span>● '+dateLabel(dates.indexOf(night))+'</span>':'')+'</div></figure>'+dayPicker(c,row);
}
function lineGraphic(row,axis,points=false,selected=-1){
  let path='',connected=false;
  row.series.forEach((v,i)=>{
    if(v===null){connected=false;return}
    path+=(connected?' L':' M')+(i+.5)*100+' '+(100-axis.percent(v));
    connected=true;
  });
  const marks=points?row.series.map((v,i)=>v===null?'':'<ellipse cx="'+(i+.5)*100+'" cy="'+(100-axis.percent(v))+'" rx="'+(i===selected?12:7)+'" ry="'+(i===selected?6:3)+'"/>').join(''):'';
  return '<svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true"><path d="'+path+'"/>'+marks+'</svg>';
}
function trendDetail(c,row){
  const key=c.s.metric,axis=weeklyAxis(key);
  const days=row.series.map((v,i)=>dateNav(c,i,
    (v===null?'':'<i style="top:'+(100-axis.percent(v))+'%"></i>')+'<small>'+weekdays[i]+'</small><span class="lr-tip">'+read(key,v)+'</span>',
    'aria-label="'+dateLabel(i)+', '+(v===null?'Missing':read(key,v))+'"')).join('');
  return '<figure class="lr-line"><figcaption>'+metrics[key].label+' <small>'+week+'</small></figcaption><div class="lr-line-body"><div class="lr-y">'
    +[axis.max,(axis.min+axis.max)/2,axis.min].map(v=>'<span>'+read(key,v)+'</span>').join('')+'</div><div class="lr-plot">'+lineGraphic(row,axis)+'<nav aria-label="Inspect trend by day">'+days+'</nav></div></div></figure>';
}
function calendarDetail(c,row){
  const key=c.s.metric;
  return '<section class="lr-calendar"><h3>Daily group rank</h3><div>'+row.series.map((v,i)=>{
    const r=nightly[key][i].find(item=>item.person.id===row.person.id);
    return dateNav(c,i,'<small>'+weekdays[i]+' '+dates[i].slice(-2)+'</small><strong>'+(r.rank?'#'+r.rank:'—')+'</strong><span>'+(v===null?'Missing':read(key,v))+'</span>',
      'aria-label="'+dateLabel(i)+', '+(r.rank?'rank '+r.rank+', '+read(key,v):'Missing')+'"');
  }).join('')+'</div></section>';
}
function logDetail(c,row){
  const key=c.s.metric;
  return '<div class="lr-log"><div class="lr-loghead"><span>Day</span><span>Reading</span><span>vs own average</span></div>'
    +row.series.map((v,i)=>dateNav(c,i,'<span>'+dateLabel(i)+'</span><strong>'+(v===null?'Missing':read(key,v))+'</strong><small>'+deltaLabel(key,v,row.avg)+'</small>')).join('')+'</div>';
}
const detailViews={range:rangeDetail,trend:trendDetail,calendar:calendarDetail,log:logDetail};

function panel(c,rows){
  const {ladder,metric:key,inspect,night}=c.s;
  const row=byPerson[key][inspect], ranked=rows.find(r=>r.person.id===inspect);
  const title='<div class="lr-panelhead"><div><small>'+ (row.person.private?'Sample member':row.person.provider+' · '+row.count+'/7 days tracked')+'</small><h2 tabindex="-1" id="lr-person">'+row.person.name+'</h2></div>'+nav(c,{inspect:''},'Close',false,'class="pr-close"')+'</div>';
  const tabs='<nav class="lr-tabs" aria-label="Member view">'+Object.entries(ladderViews).map(([id,name])=>nav(c,{ladder:id},name,ladder===id)).join('')+'</nav>';
  let content='<p class="lr-empty">This member keeps their readings private.</p>';
  if(!row.person.private){
    const period=night?dateLabel(dates.indexOf(night)):week;
    const weekRank=night&&row.rank?' · #'+row.rank+' for the week':'';
    const reading='<div class="lr-reading"><small>'+metrics[key].label+' · '+period+'</small><div><strong>'+valueFor(key,ranked,night)+'</strong>'
      +(ranked.rank?'<b>#'+ranked.rank+' in group'+weekRank+'</b>':'')+'</div></div>';
    const facts='<dl class="lr-facts">'+[['Low',row.low],['Week avg',row.avg],['High',row.high]].map(([name,value])=>'<div><dt>'+name+'</dt><dd>'+read(key,value)+'</dd></div>').join('')+'</dl>';
    content=reading+(row.count?detailViews[ladder](c,row)+facts:'')+measures(c,inspect);
  }
  return '<section class="lr-panel lr-'+ladder+'" aria-labelledby="lr-person">'+title+tabs+content+'</section>';
}
function comparison(c) {
  const {inspect,metric:key,night}=c.s;
  const w=byPerson[key][inspect], ranks=nightly[key].map(day=>day.find(r=>r.person.id===inspect));
  const idx=dates.indexOf(night), current=idx<0?w:ranks[idx];
  const axis=weeklyAxis(key);
  const dayLabel=idx<0?week:dateLabel(idx);
  const descriptions={range:'Where does this reading sit between low and high?',trend:'When did the reading rise or fall?',calendar:'How did their group rank change?',log:'How far was each day from their average?'};
  function thumbnail(id){
    if(!w.count)return '<small>'+valueFor(key,current,night)+'</small>';
    if(id==='range')return '<div class="lr-mini-range">'+rangeMark(w,axis,night?current.value:w.avg)+'<div><small>Low<br><b>'+read(key,w.low)+'</b></small><small>High<br><b>'+read(key,w.high)+'</b></small></div></div>';
    if(id==='calendar')return '<div class="lr-mini-ranks">'+ranks.map((r,i)=>'<span '+(i===idx?'class="lit"':'')+'><small>'+weekdays[i][0]+'</small><b>'+(r.rank?'#'+r.rank:'—')+'</b></span>').join('')+'</div>';
    if(id==='log'){
      const start=Math.max(0,Math.min(idx-1,4));
      return '<div class="lr-mini-log">'+[start,start+1,start+2].map(i=>'<div><span>'+weekdays[i]+'</span><b>'+read(key,w.series[i])+'</b><small>'+deltaLabel(key,w.series[i],w.avg)+'</small></div>').join('')+'</div>';
    }
    return '<div class="lr-mini-line">'+lineGraphic(w,axis,true,idx)+'</div>';
  }
  const cards=Object.entries(ladderViews).map(([id,name])=>nav(c,{ladder:id,overview:false},'<div class="lr-mini" aria-hidden="true">'+thumbnail(id)+'</div><h2>'+name+'</h2><p>'+descriptions[id]+'</p>',false,'class="lr-option lr-'+id+'" aria-label="Open '+name+'"')).join('');
  return '<section class="lr-review lr-overview">'+nav(c,{overview:false},'← Ladder + range',false,'class="backlink"')+'<header><h1>Four member views</h1></header><p>'+w.person.name+' · '+metrics[key].label+' · '+dayLabel+' · '+valueFor(key,current,night)+'</p><div class="lr-options">'+cards+'</div></section>';
}
export function ladderReview(c){
  const {metric:key,night,inspect}=c.s,axis=weeklyAxis(key),rows=rowsFor(key,night);
  if(c.s.overview&&inspect)return comparison(c);
  const rowLinks=rows.map(r=>{
    const id=r.person.id,selected=id===inspect;
    const label='<em>'+ (r.rank??'—')+'</em><strong>'+r.person.name+'</strong>'+rangeMark(r,axis,night?r.value:r.avg)+'<b>'+valueFor(key,r,night)+'</b>';
    const range=r.count?' · Low '+read(key,r.low)+' to high '+read(key,r.high):'';
    return '<li>'+nav(c,{inspect:selected?'':id,settings:false},label,false,'class="lr-row" data-person="'+id+'" aria-expanded="'+selected+'" aria-label="'+r.person.name+', '+valueFor(key,r,night)+range+'"')+'</li>';
  }).join('');
  const roster='<section class="lr-roster"><div class="lr-colheads"><span>Rank / member</span><span>'+read(key,axis.min)+' – '+read(key,axis.max)+'</span><span>'+(night?weekdays[dates.indexOf(night)]:key==='workout'?'Total':'Average')+'</span></div><ol>'+rowLinks+'</ol></section>';
  return '<section class="lr-review"><div class="lr-toplinks">'+nav(c,{ladder:'',night:'',inspect:'',settings:false},'All designs',false,'class="backlink"')+nav(c,{overview:true,inspect:inspect||rows[0].person.id},'Compare all four',false,'class="backlink"')+'</div>'
    +'<header><h1 tabindex="-1">Ladder + range</h1><small>Nov 19–25 · 10 fictional members</small></header>'+filters(c)
    +'<p class="lr-note"><i aria-hidden="true"></i>Weekly low–high · Dot marks '+(night?dateLabel(dates.indexOf(night)):'the daily average')+'</p><div class="lr-stage">'+roster+'<div class="lr-side">'+(inspect?panel(c,rows):'<p class="lr-empty">Select a member to compare four views of their week.</p>')+'</div></div>'
    +'</section>';
}

// Keep a single set of links and controls as the inspector moves under its row on phones.
export function positionLadderPanel(page,narrow){
  const panel=page.querySelector('.lr-panel');
  if(panel)(narrow?page.querySelector('.lr-row[aria-expanded="true"]').parentElement:page.querySelector('.lr-side')).append(panel);
}
