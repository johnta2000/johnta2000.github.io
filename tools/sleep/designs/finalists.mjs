import {weekly, nightly, dates, metrics, metricKeys, format, difference, gapReason, weekdays, dateLabel} from './sample.mjs';

export const finalists = {
  ladder: {name:'Rank ladder', short:'Ladder', caption:'Who leads this week?'},
  range: {name:'Range bars', short:'Ranges', caption:'Who had the widest swings?'},
  combined: {name:'Ladder + range', short:'Combined', caption:'Who leads, and how steady were they?'}
};

function reading(key, n) {
  return format(key, Number.isFinite(n) ? Math.round(n*10)/10 : null);
}
function axisFor(rows, key) {
  const values=rows.flatMap(r=>r.series.filter(Number.isFinite));
  const step=key==='sleep'?30:key==='workout'?15:5;
  const min=Math.floor(Math.min(...values)/step)*step;
  const max=Math.max(min+step,Math.ceil(Math.max(...values)/step)*step);
  return {min,max,percent:v=>100*(v-min)/(max-min)};
}
function mark(r,axis,dot) {
  if(!r.count)return '<span></span>';
  return '<span aria-hidden="true" class="fin-rail"><i style="left:'+axis.percent(r.low)+'%;width:'+(axis.percent(r.high)-axis.percent(r.low))+'%"></i>'+(Number.isFinite(dot)?'<b style="left:'+axis.percent(dot)+'%"></b>':'')+'</span>';
}
function dayDifference(row,key) {
  if(row.value===null || row.count<2)return '';
  const precision=['score','recovery'].includes(key)?10:1;
  const delta=Math.round((row.value-row.avg)*precision)/precision;
  if(delta===0)return 'At avg';
  return (delta>0?'+':'−')+difference(key,Math.abs(delta));
}
function details(c,r,key,id) {
  if(!r.count)return '<div class="fin-details">'+(r.person.private?'This week is private.':'No shared readings for this metric this week.')+'</div>';
  const days=r.series.map((v,i)=>'<a data-nav href="'+c.url({study:id,night:dates[i]})+'" aria-label="Compare everyone on '+dateLabel(i)+', '+r.person.name+' '+reading(key,v)+'"'+(dates[i]===c.s.night?' aria-current="date"':'')+'><small>'+weekdays[i]+'</small><strong>'+reading(key,v)+'</strong></a>').join('');
  return '<div class="fin-details"><div class="fin-source">'+r.person.provider+' · '+r.count+'/7 days tracked</div><dl>'+[['Low',r.low],['Daily average',r.avg],['High',r.high]].map(([label,v])=>'<div><dt>'+label+'</dt><dd>'+reading(key,v)+'</dd></div>').join('')+'</dl><div class="fin-days">'+days+'</div></div>';
}
function board(c,id,rows,axis) {
  const {metric:key,inspect,night}=c.s;
  const meta=finalists[id],isRange=id==='range',isLadder=id==='ladder';
  const placeLabel=isRange?'Member':'Rank / member';
  const valueLabel=night?weekdays[dates.indexOf(night)]+' reading':isRange?'Spread':key==='workout'?'Week total':'Average';
  const axisLabels='<span class="fin-axis"><span>'+reading(key,axis.min)+'</span><span>'+reading(key,axis.max)+'</span></span>';
  const list=rows.map(r=>{
    const name=r.person.name, open=r.person.id===inspect;
    const rankedValue=r.rank?reading(key,r.value):gapReason(r,key,Boolean(night));
    const val=!night&&isRange&&r.count?difference(key,r.span):rankedValue;
    const delta=night?dayDifference(r,key):'';
    const rank=r.rank===null?'–':r.rank;
    const rangeLabel=r.count?', low '+reading(key,r.low)+', high '+reading(key,r.high):'';
    const aria=name+', '+(r.rank?'rank '+rank+', ':'')+valueLabel+' '+val+(delta?', '+delta+' compared with own week average':'')+(isLadder?'':rangeLabel);
    const person='<span class="fin-person">'+(isRange?'':'<i>'+rank+'</i>')+'<strong>'+name+'</strong></span>';
    return '<li><a data-nav data-person="'+r.person.id+'" class="fin-row" aria-expanded="'+open+'" aria-label="'+aria+'" href="'+c.url({study:id,inspect:open?'':r.person.id})+'">'+person+(isLadder?'':mark(r,axis,night?r.value:r.avg))+'<b class="fin-value'+(r.rank===null?' muted':'')+'">'+val+(delta?'<small>'+delta+'</small>':'')+'</b></a>'+(open?details(c,r,key,id):'')+'</li>';
  }).join('');
  const dailyCaption={ladder:'Who led on this day?',range:'Where did the day fall within each range?',combined:'Daily rank and each person’s weekly range.'};
  return '<article class="fin-board fin-'+id+'" data-board="study-'+id+'" data-chosen="'+(c.s.study===id)+'"><header><h2>'+meta.name+'</h2><p>'+(night?dailyCaption[id]:meta.caption)+'</p></header><div class="fin-head"><span>'+placeLabel+'</span>'+(isLadder?'':axisLabels)+'<span>'+valueLabel+(night?'<small class="fin-delta-label">vs own week avg</small>':'')+'</span></div><ol>'+list+'</ol></article>';
}
export function finalistsReview(c) {
  const {metric:key,night}=c.s, day=dates.indexOf(night);
  const rows=night?nightly[key][day]:weekly[key];
  const axis=axisFor(rows,key);
  const nav=(patch,label,selected)=>'<a data-nav href="'+c.url(patch)+'"'+(selected?' aria-current="true"':'')+'>'+label+'</a>';
  const period='<nav class="fin-period" aria-label="Ranking period">'+nav({night:''},'Week',!night)+nav({night:night||dates.at(-1)},'Day',Boolean(night))+'</nav>';
  const dateNav=night?'<nav class="fin-calendar" aria-label="Day to compare">'+dates.map((date,i)=>nav({night:date},weekdays[i]+' <strong>'+date.slice(-2)+'</strong>',date===night)).join('')+'</nav>':'';
  const title=night?'Daily standings':'The weekly standings';
  const subtitle=night?dateLabel(day)+' · '+rows.filter(r=>r.rank!==null).length+' of 10 sample members with readings':'Nov 19–25 · Ten fictional members';
  const legend=night?'Bars show the week’s low to high. Dots show the selected day.':'Same rank order in every view. Bars show low to high. Dots show the daily average.';
  return '<section class="fin-study"><a class="backlink" data-nav href="'+c.url({study:'',inspect:''})+'">All designs</a><div class="fin-title"><div><h1 tabindex="-1">'+title+'</h1><p>'+subtitle+'</p></div><nav aria-label="Standings metric">'+metricKeys.map(k=>nav({metric:k},metrics[k].short,k===key)).join('')+'</nav></div><div class="fin-time">'+period+dateNav+'</div><nav class="fin-switch" aria-label="Mockup">'+Object.entries(finalists).map(([id,d])=>nav({study:id},d.short,id===c.s.study)).join('')+'</nav><p class="fin-key"><i aria-hidden="true"></i>'+legend+'</p><div class="fin-boards">'+Object.keys(finalists).map(id=>board(c,id,rows,axis)).join('')+'</div><a data-nav class="mobile-review-link" href="'+c.url({study:'',personView:'sheet'})+'">Compare member detail layouts ↗</a></section>';
}
