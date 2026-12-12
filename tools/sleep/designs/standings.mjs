import {members, metricKeys, metrics, weekdays, latestWeek, difference} from './sample.mjs';
import {ladderAxes, ladderWeek, ladderWeeks, switchWeek} from './sample-history.mjs';
import {rangeMark} from './finalists.mjs?v=trend-2';
import {read, rowsFor} from './person-review.mjs';
import {medianReading} from './trend-weeks.mjs?v=layouts-5';

const content = document.querySelector('#content');
const systemDark = matchMedia('(prefers-color-scheme: dark)');
const phone = matchMedia('(max-width: 880px)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const names = {sleep:'Sleep',score:'Score',recovery:'Recovery',workout:'Workouts'};
const symbols = {
  moon:'<path fill="currentColor" stroke="none" d="M20.8 14.1A9.6 9.6 0 0 1 10 2.4a9.85 9.85 0 1 0 10.8 11.7Z"/><path fill="currentColor" stroke="none" d="M17 1c.65 3.8 1.5 4.6 5.3 5.4-3.8.8-4.65 1.6-5.3 5.4-.8-3.8-1.6-4.6-5.4-5.4C15.4 5.6 16.2 4.8 17 1Z"/>',
  sleep:'<path d="M21 14a9.5 9.5 0 0 1-11-11A9.5 9.5 0 1 0 21 14Z"/><path d="M17.5 3v5m-2.5-2.5h5"/>',
  score:'<path d="M3.5 17.5a10 10 0 1 1 17 0M12 13l5-5"/><circle cx="12" cy="13" r="1.4"/><path d="M8 20h8"/>',
  recovery:'<path d="M3.5 11.5C-.5 5.8 6.4.3 12 6c5.6-5.7 12.5-.2 8.5 5.5M5.6 15.7 12 21l6.4-5.3"/><path d="M2 13h5l2-4 3 7 2-4 1 1h7"/>',
  workout:'<path d="m13 2-10 12h8l-1 8 11-13h-9z"/>',
  ladder:'<path d="M8 6h13M8 12h9M8 18h5M3 6h.5M3 12h.5M3 18h.5"/>',
  scorecard:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16m6-16v16"/>',
  users:'<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 6 0 0 1 6-5h2a6 6 0 0 1 6 5v1M16 4.7a3.5 3.5 0 0 1 0 6.6m2 3.1q4 1.1 4 5.6"/>',
  share:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  auto:'<circle cx="12" cy="12" r="8.7"/><path d="M12 3.3a8.7 8.7 0 0 0 0 17.4Z" stroke="none" fill="currentColor"/>',
  light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  left:'<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>',right:'<path d="m9.5 5.5 6.5 6.5-6.5 6.5"/>',
  down:'<path d="M12 4v16m-6-6 6 6 6-6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>'
};
function icon(name) {
  return `<svg class="s-icon" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">${symbols[name]}</svg>`;
}

function readState() {
  const params = new URLSearchParams(location.search);
  const week = ladderWeek(params.get('week'),params.get('night'));
  const sort = metricKeys.includes(params.get('sort')) ? params.get('sort') : 'sleep';
  return {
    view:params.get('view') === 'scorecard' ? 'scorecard' : 'ladder',
    sort,
    metric:metricKeys.includes(params.get('metric')) ? params.get('metric') : sort,
    member:members.find(person => person.id === params.get('member'))?.id || '',
    week,
    night:week.dates.includes(params.get('night')) ? params.get('night') : '',
    theme:['light','dark'].includes(params.get('theme')) ? params.get('theme') : 'auto'
  };
}
let state = readState();
function url(patch = {}) {
  const next = {...state,...patch};
  const params = new URLSearchParams({view:next.view});
  const start = next.week.start || next.week;
  if (start !== latestWeek.start) params.set('week',start);
  if (next.night) params.set('night',next.night);
  if (next.sort !== 'sleep') params.set('sort',next.sort);
  if (next.member) params.set('member',next.member);
  if (next.metric !== next.sort) params.set('metric',next.metric);
  if (next.theme !== 'auto') params.set('theme',next.theme);
  return '?' + params;
}
function link(patch, body, attrs = '', active = false) {
  return `<a data-link href="${url(patch)}" ${attrs}${active ? ' aria-current="true"' : ''}>${body}</a>`;
}
function portrait(person) {
  if (person.private) return `<span class="s-avatar s-private">${icon('lock')}</span>`;
  const index = members.findIndex(item => item.id === person.id);
  return `<span aria-hidden="true" class="s-avatar" style="background-position:${index%3*50}% ${Math.floor(index/3)*50}%"></span>`;
}
function topbar() {
  const views = ['ladder','scorecard'].map(view => link({view},icon(view) + (view==='ladder'?'Ladder':'Scorecard'),
    `data-view="${view}"`,state.view===view)).join('');
  const theme = state.theme==='auto' ? 'System' : state.theme==='dark' ? 'Dark' : 'Light';
  return `<header class="s-top"><div>
    <a class="s-logo" aria-label="Sleepington design gallery" href="./">${icon('moon')}<span>sleepington</span></a>
    <nav aria-label="Standings layout">${views}</nav>
    <div class="s-actions">
      <button data-appearance title="${theme} appearance · Change theme" aria-label="${theme} appearance · Change theme">${icon(state.theme==='dark'?'moon':state.theme)}</button>
      <button data-copy aria-label="Copy link">${icon('share')}<span>Copy link</span></button>
    </div>
  </div></header>`;
}
function period() {
  const {week,night} = state;
  const index = ladderWeeks.indexOf(week);
  function arrow(step) {
    const target = ladderWeeks[index+step];
    const label = step < 0 ? 'Previous week' : 'Next week';
    const mark = icon(step < 0 ? 'left':'right');
    return target ? link(switchWeek(week,target,night),mark,`data-${step < 0?'prev':'next'}-week aria-label="${label}" title="${target.label}"`)
      : `<button disabled aria-label="${label}">${mark}</button>`;
  }
  const dates = week.dates.map((date,i) => link({night:date},
    `<span>${weekdays[i].slice(0,1)}</span><b>${Number(date.slice(-2))}</b>`,
    `data-day="${date}" aria-label="${week.dateLabel(i)}"`,night===date)).join('');
  const back = link({member:'',metric:state.sort},icon('left'),'data-back aria-label="Back to standings"');
  return `<div class="s-period">
    <div class="s-group">${state.member ? back : ''}<h1>Friendos</h1><small>${icon('users')} 10 members</small></div>
    <nav class="s-week" aria-label="Browse weeks">${arrow(-1)}<b>${week.label}</b>${arrow(1)}</nav>
    <nav class="s-days" aria-label="Rank by date">${link({night:''},'Week','data-weekly',!night)}${dates}</nav>
  </div>`;
}

function rank(row) {
  return row.rank ? '#' + row.rank : '—';
}
function reason(row,key,night) {
  if (row.person.private) return 'Private';
  if (!row.count) return 'No readings';
  if (night) return 'Missing';
  return `${row.count} of ${metrics[key].minimum} days`;
}
function reading(key,row,night) {
  return row.rank ? read(key,row.value) : reason(row,key,night);
}
function shortDate(week,day) {
  return weekdays[day] + ' ' + Number(week.dates[day].slice(-2));
}
function metricLabel(key) {
  return `${icon(key)}<span class="s-long">${metrics[key].label}</span><span class="s-short">${names[key]}</span>`;
}
function sortLink(key) {
  const active = key === state.sort;
  return link({sort:key,metric:key},metricLabel(key) + (active ? icon('down') : ''),
    `data-sort="${key}" data-key="${key}" aria-label="Rank by ${metrics[key].label}"`,active);
}
function personLabel(person) {
  return `${portrait(person)}<span class="s-name">${person.name}</span>`;
}
// End the stroke and its fill at missing readings so the gaps agree.
function plotPath(points,fill=false) {
  let path = '', previous, start;
  for (const point of [...points,null]) {
    if (!point) {
      if (fill && previous) path += ` L${previous[0]} 100 H${start} Z`;
      previous = null;
      continue;
    }
    const [x,y] = point;
    if (!previous) {
      start = x;
      path += `M${x} ${y}`;
    } else {
      const [px,py] = previous;
      const bend = (x-px) * .32;
      path += ` C${px+bend} ${py} ${x-bend} ${y} ${x} ${y}`;
    }
    previous = point;
  }
  return path;
}
function spark(row,key,day) {
  if (!row.count) return '<span></span>';
  const points = row.series.map((v,i) => Number.isFinite(v) ? [i*20+5,32-ladderAxes[key].percent(v)*.29] : null);
  const dots = points.map((pt,i) => pt ? `<i style="left:${pt[0]/1.3}%;top:${pt[1]/.35}%" class="${i===day?'chosen':''}"></i>` : '').join('');
  return `<span class="s-spark" aria-hidden="true"><span class="s-peek"></span><svg viewBox="0 0 130 35" preserveAspectRatio="none"><path d="${plotPath(points)}"/></svg>${dots}</span>`;
}
function weeklyRange(row,key) {
  if (!row.count) return '<span></span>';
  const low = read(key,row.low);
  const high = read(key,row.high);
  return `<span class="s-range"><span>${low} – ${high}</span>${rangeMark(row,ladderAxes[key],row.avg)}</span>`;
}
function ladder(rows) {
  const {sort,week,night,member} = state;
  const day = week.dates.indexOf(night);
  const weeklyLabel = sort==='workout' ? 'Week total' : 'Week avg';
  const primary = night ? shortDate(week,day) : weeklyLabel;
  const columns = `<div class="s-columns"><span>Rank</span><span>Member</span><span>${night?'Trend':'Low – high'}</span><span>${primary}</span><span>${night?weeklyLabel:'Days'}</span></div>`;
  const links = rows.map(row => {
    const {person} = row;
    const weekly = week.byPerson[sort][person.id];
    const secondary = night ? read(sort,weekly.value) : row.count + '/7';
    const value = reading(sort,row,night);
    const coverage = !night && !person.private ? `<small class="s-days-count">${row.count}/7 days</small>` : '';
    const summary = person.private ? `<span class="s-hidden-value">Private</span>`
      : `${night?spark(row,sort,day):weeklyRange(row,sort)}<strong class="${row.rank?'':'s-unranked'}">${value}</strong><small>${secondary}</small>`;
    return link({member:person.id,metric:sort},
      `<span class="s-place">${row.rank ?? '–'}</span><span class="s-person">${portrait(person)}<span class="s-name">${person.name}${coverage}</span></span>${summary}`,
      `class="s-entry" data-person="${person.id}" data-row="${person.id}" aria-label="${person.name}, ${row.rank?'rank '+row.rank+', ':''}${value}${person.private?'':', '+(night?weeklyLabel:'Days tracked')+' '+secondary}${!night && row.count?', low '+read(sort,row.low)+', high '+read(sort,row.high):''}"`,
      (member || 'you') === person.id);
  }).join('');
  return `<nav class="s-filters" aria-label="Ranking metric">${metricKeys.map(sortLink).join('')}</nav>${columns}<div class="s-list">${links}</div>`;
}

function scorecard(rows) {
  const {night,sort,week,member} = state;
  const byMetric = Object.fromEntries(metricKeys.map(key => [key,new Map(rowsFor(key,night,week).map(row=>[row.person.id,row]))]));
  const header = `<div class="s-matrix-head"><span>Member</span>${metricKeys.map(sortLink).join('')}</div>`;
  const lines = rows.map(({person}) => {
    const name = link({member:person.id,metric:sort},personLabel(person),`class="s-person" data-person="${person.id}" aria-label="View ${person.name}"`);
    const cells = person.private ? '<span class="s-hidden-value">Private</span>' : metricKeys.map(key => {
      const row = byMetric[key].get(person.id);
      const value = reading(key,row,night);
      const cell = row.rank ? `<b>${value}</b><small>${rank(row)}</small>` : `<span class="s-gap" title="${value}">—</span>`;
      return link({member:person.id,metric:key},cell,
        `data-key="${key}" data-person="${person.id}" data-cell="${key}" aria-label="${person.name}, ${metrics[key].label}, ${value}${row.rank?', rank '+row.rank:''}"`,
        (member || 'you')===person.id && key===state.metric);
    }).join('');
    return `<div class="s-entry" data-row="${person.id}" ${(member||'you')===person.id?'data-selected':''}>${name}${cells}</div>`;
  }).join('');
  return header + '<div class="s-list">' + lines + '</div>';
}

function chartScale(key,values) {
  const low = Math.min(...values), high = Math.max(...values);
  const interval = key === 'sleep' ? 15 : key === 'workout' ? 10 : 5;
  const start = Math.max(0,Math.floor((low - interval * .3) / interval) * interval);
  const step = Math.max(interval, Math.ceil((high + interval * .3 - start) / (interval * 3)) * interval);
  const end = key==='sleep' || key==='workout' ? start + step * 3 : Math.min(100,start + step * 3);
  return {
    labels:Array.from({length:4},(_,i) => read(key,end-step*i).replace('h 00m','h')),
    y:value => 100 * (end-value) / (step*3)
  };
}
function trend(person,weekly) {
  const {metric,week,night} = state;
  const values = weekly.series;
  if (!weekly.count) return `<div class="s-blank">${icon(metric)}<strong>No ${metrics[metric].label.toLowerCase()} readings</strong><span>${person.name} has no shared readings for ${week.label}.</span></div>`;
  const medians = week.nightly[metric].map(medianReading);
  const scale = chartScale(metric,[...values,...medians].filter(Number.isFinite));
  const points = data => data.map((v,i) => v===null ? null : [50 + i*100,scale.y(v)]);
  const readings = points(values);
  const cells = week.dates.map((date,i) => {
    const value = values[i], median = medians[i];
    const point = value===null ? '' : `<i style="top:${scale.y(value)}%"></i>`;
    const marker = median===null ? '' : `<em style="top:${scale.y(median)}%"></em>`;
    const desc = `${week.dateLabel(i)}, ${value===null?'no reading':read(metric,value)}, group median ${read(metric,median)}`;
    return link({night:date},`${marker}${point}<span>${weekdays[i]}</span>`,`data-point="${i}" aria-label="${desc}"`,night===date);
  }).join('');
  return `<div class="s-graph" aria-label="Weekly trend">
    <div class="s-plot">
      ${scale.labels.map((label,i)=>`<div class="s-guide" style="top:${i*100/3}%"><span>${label}</span></div>`).join('')}
      <svg aria-hidden="true" viewBox="0 0 700 100" preserveAspectRatio="none">
        <defs><linearGradient id="s-fill" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".18"/><stop offset="1" stop-color="currentColor" stop-opacity=".01"/></linearGradient></defs>
        <path d="${plotPath(readings,true)}" fill="url(#s-fill)"/>
        <path class="s-median" d="${plotPath(points(medians))}"/>
        <path class="s-trace" d="${plotPath(readings)}"/>
      </svg>
      <nav aria-label="Inspect day">${cells}</nav>
    </div>
  </div>`;
}

function headline(person,night) {
  const {metric,week} = state;
  const rows = rowsFor(metric,night,week);
  const chosen = rows.find(item=>item.person.id===person.id);
  const value = chosen.value;
  const median = medianReading(rows);
  const period = night ? week.dateLabel(week.dates.indexOf(night)) : metric==='workout' ? 'Week total' : 'Week average';
  const comparable = chosen.rank && median!==null;
  const round = v => metric==='sleep'||metric==='workout' ? Math.round(v) : Number(v.toFixed(1));
  const delta = comparable ? round(value) - round(median) : null;
  let comparison = '';
  if (delta !== null) {
    comparison = delta === 0 ? 'At median' : difference(metric,Math.abs(delta)) + (delta>0?' above median':' below median');
  } else if (!night && chosen.count) {
    comparison = metrics[metric].minimum + ' days needed to rank';
  }
  const range = chosen.count ? read(metric,chosen.low)+' – '+read(metric,chosen.high) : '';
  const place = chosen.rank ? `<small>#${chosen.rank} of ${chosen.eligible}</small>` : '';
  const main = chosen.rank ? read(metric,value) : night ? 'No reading' : chosen.count ? 'Unranked' : '—';
  return `<div class="s-primary">
     <div><span>${metrics[metric].label} · ${period}</span><div class="s-hero"><strong class="s-value ${chosen.rank?'':'s-no-rank'}">${main}</strong>${place}</div></div>
     <div class="s-vs"><span>Group median</span><div><b>${read(metric,median)}</b></div></div>
    </div><div class="s-context"><span>${comparison}</span><span>${range ? 'Low–high · '+range : ''}</span></div>`;
}
function details(person) {
  const {metric,night,week} = state;
  const index = week.dates.indexOf(night);
  const heading = night ? shortDate(week,index) : 'Tracked';
  const rows = metricKeys.map(key => {
    const summary = week.byPerson[key][person.id];
    const day = night ? week.nightly[key][index].find(r=>r.person.id===person.id) : null;
    const number = row => row.rank ? `<b>${read(key,row.value)}</b><small>${rank(row)}</small>` : `<span class="s-gap" title="${reason(row,key,row===day)}">—</span>`;
    const today = day ? number(day) : summary.count+'/7';
    const agg = key==='workout' ? 'total' : 'average';
    const desc = (day ? week.dateLabel(index) + ' ' + reading(key,day,true) + ', ' : '') + 'week ' + agg + ' ' + reading(key,summary,false);
    return link({member:person.id,metric:key},`<span>${metricLabel(key)}</span><span>${today}</span><span>${number(summary)}</span>`,
      `data-key="${key}" data-detail="${key}" aria-label="${metrics[key].label}, ${desc}"`,key===metric);
  }).join('');
  return `<div class="s-breakdown"><div class="s-labels"><span>Metric</span><span>${heading}</span><span>Week</span></div>${rows}</div>`;
}
function panel(rows) {
  const {week,member,metric,night} = state;
  const index = rows.findIndex(row=>row.person.id===(member||'you'));
  const {person} = rows[index];
  const weekly = week.byPerson[metric][person.id];
  const browse = step => {
    const target = rows[(index + rows.length + step) % rows.length].person;
    const label = (step<0?'Previous':'Next') + ' member, ' + target.name;
    return link({member:target.id},icon(step<0?'left':'right'),`data-browse="${step}" aria-label="${label}" title="${label}"`);
  };
  const source = person.private ? 'Private member' : `${person.provider} · ${weekly.count}/7 days`;
  const header = `<div class="s-profile">${portrait(person)}<div><h2 tabindex="-1">${person.name}</h2><small>${source}</small></div>
    <nav aria-label="Browse members">${browse(-1)}${browse(1)}</nav></div>`;
  if (person.private) return header + `<div class="s-blank">${icon('lock')}<strong>Private readings</strong><span>${person.name} keeps their readings private.</span></div>`;
  return header + `<div class="s-headline">${headline(person,night)}</div>` + trend(person,weekly) + details(person);
}

function render() {
  const {view,sort,metric,night,week,member,theme} = state;
  const rows = rowsFor(sort,night,week);
  const dark = theme === 'dark' || (theme === 'auto' && systemDark.matches);
  document.documentElement.dataset.scheme = dark ? 'dark':'light';
  document.body.classList.add('s-study');
  document.title = [member && members.find(p=>p.id===member).name, view==='ladder'?'Ladder':'Scorecard','Sleepington'].filter(Boolean).join(' · ');
  content.innerHTML = `${topbar()}<section class="s-space" data-mode="${view}" ${member?'data-open':''} ${night?'':'data-whole'}>
    ${period()}
    <div class="s-stage">
      <section class="s-roster" data-key="${sort}" aria-label="Group standings">${view==='ladder'?ladder(rows):scorecard(rows)}</section>
      <section class="s-panel" data-key="${metric}" aria-label="Member trend">${panel(rows)}</section>
    </div>
    <footer><span>Fictional group · ${week.label}, 2026</span>
      <span>Weekly averages · Workouts use totals</span>
      <a href="?review=layouts">Earlier designs ${icon('right')}</a>
    </footer>
  </section>`;
  if (member && phone.matches) {
    const bar = content.querySelector('.s-top');
    const footer = content.querySelector('footer');
    footer.append(bar.querySelector('.s-actions'));
    bar.remove();
  }
  const chart = content.querySelector('.s-plot');
  if (chart) mountPlot(chart,rows.find(row=>row.person.id===(member||'you')).person);
  for (const spark of content.querySelectorAll('.s-spark')) {
    const row = week.byPerson[sort][spark.closest('[data-person]').dataset.person];
    const peek = spark.querySelector('.s-peek');
    spark.addEventListener('pointermove',event => {
      if (event.pointerType!=='mouse') return;
      const box = spark.getBoundingClientRect();
      const day = Math.min(6,Math.max(0,Math.round(((event.clientX-box.left)/box.width*130-5)/20)));
      const value = row.series[day];
      peek.textContent = weekdays[day] + ' · ' + (Number.isFinite(value) ? read(sort,value) : 'Missing');
      peek.style.left=(day*20+5)/1.3+'%';
    });
    spark.addEventListener('pointerleave',()=>{peek.textContent=''});
  }
  document.querySelector('#share-fallback').hidden = true;
}

function mountPlot(chart,person) {
  const area = chart.querySelector('nav');
  const summary = content.querySelector('.s-headline');
  let active;
  function show(point) {
    if (active===point) return;
    active?.classList.remove('is-peek');
    active = point;
    active?.classList.add('is-peek');
    area.classList.toggle('is-looking',!!point);
    summary.innerHTML = headline(person,point ? state.week.dates[Number(point.dataset.point)] : state.night);
  }
  area.addEventListener('pointerover',e=>{
    if (e.pointerType==='mouse') show(e.target.closest('[data-point]'));
  });
  area.addEventListener('pointerleave',()=>show(null));
  area.addEventListener('focusin',e=>show(e.target.closest('[data-point]')));
  area.addEventListener('focusout',()=>show(null));
}
function animateRanks(oldPositions) {
  for (const node of content.querySelectorAll('[data-row]')) {
    const previous = oldPositions.get(node.dataset.row);
    if (previous===undefined) continue;
    const distance = previous - node.getBoundingClientRect().top;
    if (distance) node.animate([{transform:'translateY('+distance+'px)'},{transform:'translateY(0)'}],
      {duration:270,easing:'cubic-bezier(.22,.7,.24,1)'});
  }
}
function navigate(target,source) {
  const before = state;
  const oldScroll = scrollY;
  const previous = new Map([...content.querySelectorAll('[data-row]')].map(row=>[row.dataset.row,row.getBoundingClientRect().top]));
  if (target) {
    if (target===location.search) return;
    history.replaceState({...history.state,scroll:oldScroll},'');
    const origin = before.member ? history.state?.origin : oldScroll;
    history.pushState({origin},'',target);
  }
  state = readState();
  const opening = phone.matches && !before.member && state.member;
  const returning = phone.matches && before.member && !state.member;
  render();
  if (opening) window.scrollTo(0,0);
  else if (returning) window.scrollTo(0,history.state?.scroll ?? history.state?.origin ?? 0);
  else window.scrollTo(0,target ? oldScroll : history.state?.scroll ?? oldScroll);
  if (opening || (phone.matches && before.member!==state.member && state.member)) {
    content.querySelector('.s-profile h2').focus({preventScroll:true});
  } else if (returning) {
    const row = content.querySelector(`[data-person="${before.member}"][data-cell="${before.metric}"]`)
      || content.querySelector(`[data-person="${before.member}"]`);
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:'nearest'});
  } else if (source) {
    const marker = Object.keys(source.dataset).find(key=>!['key','link','row'].includes(key));
    const candidate = marker && [...content.querySelectorAll('a,button')].find(node=>node.dataset[marker]===source.dataset[marker] && node.dataset.cell===source.dataset.cell);
    candidate?.focus({preventScroll:true});
  }
  if (reducedMotion.matches) return;
  if (before.view===state.view && !opening && !returning && (before.sort!==state.sort || before.night!==state.night || before.week!==state.week)) {
    animateRanks(previous);
  }
  if (before.week!==state.week || before.member!==state.member || before.metric!==state.metric) {
    const surface = returning?content.querySelector('.s-roster'):content.querySelector('.s-panel');
    const offset = before.week===state.week ? 0 : before.week.start>state.week.start ? -24 : 24;
    surface.animate([{transform:`translateX(${offset}px)`,opacity:.6},{transform:'none',opacity:1}],{duration:190,easing:'ease-out'});
  }
}
function changeWeek(step) {
  const target = ladderWeeks[ladderWeeks.indexOf(state.week)+step];
  if (target) navigate(url(switchWeek(state.week,target,state.night)));
}

// Preview the adjacent dates while dragging. Commit only one history entry on release.
let firstTouch, previewWeek=null;
function previewSwipe(target) {
  if (previewWeek===target) return;
  previewWeek=target;
  // Keep the element under the finger mounted until it receives touchend.
  const week=target || state.week;
  content.querySelector('.s-week b').textContent=week.label;
  content.querySelectorAll('.s-days [data-day] b').forEach((label,i)=>{
    label.textContent=Number(week.dates[i].slice(-2));
  });
}
function stopSwipe() {
  firstTouch=null;
  previewSwipe(null);
}

content.addEventListener('touchstart',event=>{
  if (event.touches.length>1) {stopSwipe();return;}
  firstTouch = event.touches.length===1 && event.target.closest('.s-stage,.s-days') ? event.touches[0] : null;
},{passive:true});
content.addEventListener('touchcancel',stopSwipe);
function swipeStep(touch) {
  const dx=touch.clientX-firstTouch.clientX;
  const dy=touch.clientY-firstTouch.clientY;
  if (Math.abs(dx)<55 || Math.abs(dx)<Math.abs(dy)*1.6) return 0;
  return dx<0 ? 1 : -1;
}
content.addEventListener('touchmove',event=>{
  if (!firstTouch) return;
  const step=swipeStep(event.touches[0]);
  const target=step && ladderWeeks[ladderWeeks.indexOf(state.week)+step];
  previewSwipe(target || null);
},{passive:true});
content.addEventListener('touchend',event=>{
  if (!firstTouch) return;
  const step=swipeStep(event.changedTouches[0]);
  stopSwipe();
  if (step) changeWeek(step);
},{passive:true});
let noticeTimer;
async function copyLink() {
  const address = new URL(url(),location.href).href;
  try {
    await navigator.clipboard.writeText(address);
    const status = document.querySelector('#notice');
    status.textContent = 'Link copied';
    clearTimeout(noticeTimer);
    noticeTimer=setTimeout(()=>status.textContent='',2200);
  } catch {
    const fallback = document.querySelector('#share-fallback');
    fallback.hidden=false;
    fallback.querySelector('label').textContent='Copy this link';
    const input = fallback.querySelector('input');
    input.value=address;
    input.focus();
    input.select();
  }
}
document.querySelector('#close-share').addEventListener('click',()=>{
  document.querySelector('#share-fallback').hidden=true;
  content.querySelector('[data-copy]').focus();
});
content.addEventListener('click',event=>{
  if (event.defaultPrevented || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('[data-link]');
  if (link) {
    event.preventDefault();
    navigate(link.search,event.detail===0?link:null);
  } else if (event.target.closest('[data-copy]')) copyLink();
  else if (event.target.closest('[data-appearance]')) {
    const dark=document.documentElement.dataset.scheme==='dark';
    const theme=state.theme!=='auto' && dark!==systemDark.matches ? 'auto' : (dark?'light':'dark');
    navigate(url({theme}));
    content.querySelector('[data-appearance]').focus({preventScroll:true});
  }
});
document.addEventListener('keydown',event=>{
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.target.matches('input')) return;
  if (event.key==='Escape' && state.member) navigate(url({member:'',metric:state.sort}));
  if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
  const point = event.target.closest('[data-point]');
  const step = event.key==='ArrowLeft' ? -1:1;
  if (point) {
    const date = state.week.dates[Number(point.dataset.point)+step];
    if (date) content.querySelector(`[data-point="${Number(point.dataset.point)+step}"]`).focus();
    else changeWeek(step);
  } else changeWeek(step);
  event.preventDefault();
});
history.scrollRestoration='manual';
window.addEventListener('popstate',()=>navigate());
phone.addEventListener('change',render);
systemDark.addEventListener('change',()=>{if(state.theme==='auto')render()});
render();
