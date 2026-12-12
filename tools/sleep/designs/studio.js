import {layouts, layoutStudy, mountLayoutStudy} from './layout-study.mjs?v=layouts-5';
import {renderLadder} from './ladder-review.mjs?v=layouts-5';
import {ladderWeek, switchWeek} from './sample-history.mjs';
import {mountLadderPeriod} from './trend-weeks.mjs?v=layouts-5';
import {personReview, personViews} from './person-review.mjs';
import { finalists, finalistsReview } from './finalists.mjs?v=trend-2';
import { mobileReview, phoneLayouts } from './mobile.mjs';
import { dates, designById, directions, latestWeek, memberById, metricKeys } from './sample.mjs';
import { board, matchup, thumbnail } from './boards.mjs';

const page = document.getElementById('content');
const notice = document.getElementById('notice');
const copyButton = document.getElementById('copy');
const themeButton = document.getElementById('theme');
const fallback = document.getElementById('share-fallback');
const manual = document.getElementById('share-text');
const appearance = window.matchMedia('(prefers-color-scheme: dark)');
const base = new URL('./', location.href);
const narrowLadder=window.matchMedia('(max-width:780px)');
const defaults = {review:false,device:'phone',layout:'sheet',rankBy:'',ladder:'',personView:'',study:'',week:'',night:'',mobile:'',beside:'bands',inspect:'',settings:false,design:'', with:'', choose:'', metric:'sleep', second:'workout', who:'jordan', peer:'you', day:3, theme:'auto', duel:false, side:0, edit:false, rules:false};
const validDesign = id => Object.hasOwn(designById,id);
const validPerson = id => Object.hasOwn(memberById,id);

function read(url) {
  const p = url.searchParams, s = {...defaults};
  // Links previously shared from the four-way design study open the same person in Trend.
  if (p.get('review')==='layouts' || ['trend','range','calendar','log'].includes(p.get('ladder'))) {
    s.review=p.get('review')==='layouts';
    if (!s.review) s.ladder='trend';
    if (Object.hasOwn(layouts,p.get('layout'))) s.layout=p.get('layout');
    if (s.layout==='matrix' && metricKeys.includes(p.get('rank'))) s.rankBy=p.get('rank');
    if (p.get('device')==='desktop') s.device='desktop';
    const week=ladderWeek(p.get('week'),p.get('night'));
    s.week=week.start;
    if(week.dates.includes(p.get('night')))s.night=p.get('night');
  } else if(Object.hasOwn(personViews,p.get('detail'))) {
    s.personView=p.get('detail');
    if(dates.includes(p.get('night'))) s.night=p.get('night');
  } else if(Object.hasOwn(finalists,p.get('study'))) {
    s.study=p.get('study');
    if(dates.includes(p.get('night'))) s.night=p.get('night');
  }
  else if (Object.hasOwn(phoneLayouts,p.get('mobile'))) {
    s.mobile=p.get('mobile');
    if(Object.hasOwn(phoneLayouts,p.get('beside'))) s.beside=p.get('beside');
    if(s.beside===s.mobile)s.beside=s.mobile==='bands'?'ledger':'bands';
  } else if (validDesign(p.get('compare'))) s.choose=p.get('compare');
  else if (validDesign(p.get('design'))) {
    s.design=p.get('design');
    if (validDesign(p.get('with')) && p.get('with')!==s.design) s.with=p.get('with');
  }
  for (const k of ['metric','second']) if(metricKeys.includes(p.get(k))) s[k]=p.get(k);
  s.settings=p.get('controls')==='open';
  if(validPerson(p.get('inspect')))s.inspect=p.get('inspect');
  if (s.metric===s.second) s.second=metricKeys.find(k=>k!==s.metric);
  for (const k of ['who','peer']) if(validPerson(p.get(k))) s[k]=p.get(k);
  if(s.who===s.peer) s.peer=s.who==='you'?'jordan':'you';
  if(dates.includes(p.get('day'))) s.day=dates.indexOf(p.get('day'));
  if(['light','dark'].includes(p.get('theme'))) s.theme=p.get('theme');
  if(s.design) {s.duel=p.get('match')==='1';s.rules=p.get('rules')==='1'}
  s.edit=(s.design==='split'||s.with==='split')&&p.get('metrics')==='open';
  s.side=s.with && p.get('side')==='2'?1:0;
  return s;
}
let state=read(new URL(location.href));

function nextState(patch) {
  const s={...state,...patch};
  if(patch.mobile) {s.design='';s.choose='';s.with='';if(s.mobile===s.beside)s.beside=state.mobile||'ledger'}
  if(patch.beside && patch.beside===state.mobile)s.mobile=state.beside;
  if(patch.metric && patch.metric===state.second) s.second=state.metric;
  if(patch.second && patch.second===state.metric) s.metric=state.second;
  if(patch.who && patch.who===state.peer) s.peer=state.who;
  if(patch.peer && patch.peer===state.who) s.who=state.peer;
  if(!s.design) {s.with='';s.duel=false;s.rules=false}
  if(!s.with) s.side=0;
  if(![s.design,s.with].includes('split')) s.edit=false;
  return s;
}

function href(patch={}) {
  const s=nextState(patch), u=new URL(base.href), p=u.searchParams;
  if(s.settings)p.set('controls','open');
  if(s.inspect)p.set('inspect',s.inspect);
  if(s.review || s.ladder) {
    if (s.review) p.set('review','layouts');
    else {
      p.set('ladder',s.ladder);
      if (s.layout!=='sheet') p.set('layout',s.layout);
      if (s.layout==='matrix' && s.rankBy && s.rankBy!==s.metric) p.set('rank',s.rankBy);
    }
    if (s.device==='desktop') p.set('device','desktop');
    if(s.week&&s.week!==latestWeek.start)p.set('week',s.week);
    if(s.night)p.set('night',s.night);
  }
  else if(s.personView) {p.set('detail',s.personView);if(s.night)p.set('night',s.night)}
  else if(s.study) {p.set('study',s.study);if(s.night)p.set('night',s.night)}
  else if(s.mobile) {p.set('mobile',s.mobile);if(s.beside!==defaults.beside)p.set('beside',s.beside)}
  else if(s.choose) p.set('compare',s.choose);
  else if(s.design) {p.set('design',s.design);if(s.with)p.set('with',s.with)}
  else p.set('gallery','1');
  const keys=s.ladder || s.review ? ['metric','theme'] : ['metric','second','who','peer','theme'];
  for(const k of keys) if(s[k]!==defaults[k])p.set(k,s[k]);
  if(s.day!==defaults.day)p.set('day',dates[s.day]);
  if(s.duel)p.set('match','1');
  if(s.rules)p.set('rules','1');
  if(s.edit)p.set('metrics','open');
  if(s.side)p.set('side','2');
  return u.pathname+u.search;
}
const galleryPatch = {review:false,layout:'sheet',rankBy:'',device:'phone',ladder:'',personView:'',study:'',mobile:'',beside:'bands',inspect:'',settings:false,design:'',with:'',choose:'',duel:false,edit:false,side:0,rules:false};
const designPatch = id => ({...galleryPatch,design:id, with:'', choose:'', duel:false, edit:false, side:0,rules:false});
const choosePatch = id => ({...galleryPatch, choose:id});
const link = (url, label, classes='') => '<a data-nav href="'+url+'" class="'+classes+'">'+label+'</a>';

function previewCard(d, choosing) {
  const first=state.choose;
  const card='<div class="miniature">'+thumbnail(d.id)+'</div><div class="card-copy"><h2>'+d.name+'</h2><p>'+d.short+'</p></div>';
  if(choosing&&d.id===first)return '<article class="concept tone-'+d.id+' chosen"><div class="preview-face">'+card+'</div><div class="card-actions"><span>First design selected</span></div></article>';
  const target=choosing?{...designPatch(first),with:d.id}:designPatch(d.id);
  return '<article class="concept tone-'+d.id+'"><a data-nav class="preview-face" href="'+href(target)+'" aria-label="'+(choosing?'Compare '+designById[first].name+' with ':'Open ')+d.name+'">'+card+'</a><div class="card-actions">'+
    link(href(target),choosing?'Compare these two':'Open design','open-design')+
    (choosing?'':link(href(choosePatch(d.id)),'Compare','pair-link'))+'</div></article>';
}
function gallery() {
  const choosing=!!state.choose;
  const title=choosing?'Compare with '+designById[state.choose].name:'Earlier designs';
  const crumb=choosing?link(href(galleryPatch),'All designs','backlink'):'';
  const ladderEntry=link(href({ladder:'trend',night:dates[3]}),'Group standings <span>Open Trend ↗</span>','phone-entry');
  return '<section class="intro">'+crumb+'<h1 tabindex="-1">'+title+'</h1><p>'+(choosing?'Choose a second layout to see both with the same group.':'Explore past layouts with the same ten fictional members.')+'</p></section>'+
    (choosing?'':'<a class="phone-entry" href="?view=scorecard">Scorecard <span>Open current preview ↗</span></a><a class="phone-entry" href="?view=ladder&amp;night=2026-11-20">Ladder <span>Weekly ranges and trends ↗</span></a>'+link(href({review:true,night:dates[1],metric:'score'}),'Standings layouts <span>Compare three mockups ↗</span>','phone-entry')+ladderEntry+link(href({personView:'sheet',night:dates[3]}),'Member details <span>Compare three ways to open a person ↗</span>','phone-entry')+link(href({study:'ladder'}),'Rank ladder &amp; range bars <span>Compare three mockups ↗</span>','phone-entry')+link(href({mobile:'ledger'}),'Mobile moodboards <span>Split scoreboard and Highs &amp; lows ↗</span>','phone-entry'))+'<div class="gallery">'+directions.map(d=>previewCard(d,choosing)).join('')+'</div>';
}
function pairSummary(c) {
  return '<nav class="pair-summary" aria-label="Design to inspect on your phone">'+[state.design,state.with].map((id,i)=>{
    const d=designById[id];return '<a data-nav class="tone-'+id+'" href="'+href({side:i})+'" aria-label="Inspect '+d.name+'" aria-current="'+(state.side===i)+'"><div class="pair-mini" aria-hidden="true">'+thumbnail(id)+'</div><strong>'+d.name+'</strong></a>';
  }).join('')+'</nav>';
}
function rules() {
  return '<div class="ranking-rules"><a data-nav href="'+href({rules:!state.rules})+'" aria-expanded="'+state.rules+'" aria-controls="rank-rules">How the sample is ranked</a><p id="rank-rules" '+(state.rules?'':'hidden')+'>Sleep, sleep score, and recovery use the average of at least four recorded days. Workout time sums seven tracked days, including confirmed rest days. Equal displayed values share a place. A missing or private reading has no rank.</p></div>';
}
function detail() {
  const c={s:state,url:href}, pair=!!state.with;
  const select=link(href(choosePatch(state.design)),pair?'Change comparison':'Compare with another design','action');
  const top='<div class="detail-actions">'+link(href(galleryPatch),'All designs','backlink')+select+'</div>';
  const body=pair?'<div class="pair-intro"><h1 tabindex="-1">Side by side</h1><p>Selections apply to both designs.</p></div>'+pairSummary(c)+
    '<div class="pair">'+[state.design,state.with].map((id,i)=>'<div class="pair-column" data-visible="'+(state.side===i)+'">'+board(c,id,true)+'</div>').join('')+'</div>':board(c,state.design);
  const extras=state.duel?matchup(c):link(href({duel:true})+'#matchup','Compare two people','match-link');
  return top+body+'<div class="extras">'+extras+rules()+'</div>';
}
let unmountLadderPeriod;
function render() {
  unmountLadderPeriod?.();
  unmountLadderPeriod=undefined;
  const dark=state.theme==='dark'||(state.theme==='auto'&&appearance.matches);
  document.documentElement.dataset.scheme=dark?'dark':'light';
  themeButton.innerHTML='<span class="theme-dot" aria-hidden="true"></span>'+({auto:'System',light:'Light',dark:'Dark'}[state.theme]);
  themeButton.setAttribute('aria-label','Appearance is '+(state.theme==='auto'?'system':state.theme)+'. Change appearance');
  themeButton.title='Change appearance';
  document.querySelector('[data-studio-home]').href=href(galleryPatch);
  const sheetScroll=page.querySelector('.pr-sheet')?.scrollTop||0;
  const week=state.ladder||state.review?ladderWeek(state.week):latestWeek;
  const context={s:state,url:href,week,standings:standingsPatch()};
  const layoutLink=document.querySelector('[data-layout-home]');
  layoutLink.hidden=!state.ladder;
  layoutLink.href=href({review:true,ladder:'',settings:false});
  document.querySelector('.mast-label').hidden=Boolean(state.ladder);
  const toolsHost=narrowLadder.matches && state.ladder ? document.querySelector('.lr-footer-tools') : document.querySelector('.topbar-inner');
  const utilities=document.querySelector('.mast-actions');
  if (utilities.parentElement!==toolsHost) toolsHost.append(utilities);
  if (state.review) {
    page.innerHTML=layoutStudy(context);
    const fresh=document.createElement('a');
    fresh.className='phone-entry';
    fresh.href='?view=scorecard&night=2026-11-20';
    fresh.textContent='Open the current Scorecard ↗';
    page.querySelector('.ls-board header').after(fresh);
    unmountLadderPeriod=mountLayoutStudy(page);
  } else if (state.ladder) renderLadder(page,context);
  else page.innerHTML=state.personView?personReview({s:state,url:href}):state.study?finalistsReview({s:state,url:href}):state.mobile?mobileReview({s:state,url:href}):state.design?detail():gallery();
  document.getElementById('sample-period').textContent='Fictional readings · '+week.label+', '+week.start.slice(0,4);
  if(state.ladder){
    unmountLadderPeriod=mountLadderPeriod(page,context,(target,keyboard)=>{
      navigate(href(switchWeek(week,target,state.night)),true);
      if(keyboard)page.querySelector('.lr-trend-pages')?.focus({preventScroll:true});
    });
  }
  const sheet=page.querySelector('.pr-sheet');
  if(sheet){sheet.showModal();sheet.scrollTop=sheetScroll}
  const title=state.review?'Standings layouts':state.ladder?(state.inspect?memberById[state.inspect].name+' · Trend':'Group standings'):state.personView?(state.inspect?memberById[state.inspect].name+' · ':'')+personViews[state.personView]:state.study?finalists[state.study].name+' · Standings study':state.mobile?phoneLayouts[state.mobile].name+' · Mobile moodboards':state.with?designById[state.design].name+' + '+designById[state.with].name:state.design?designById[state.design].name:state.choose?'Compare designs':'Group standings design review';
  document.title=title+' · Sleepington';
}

function routeID(s) {return [s.design,s.with,s.choose,Boolean(s.mobile),Boolean(s.study),Boolean(s.personView),Boolean(s.ladder),s.ladder?s.layout:'',s.review].join('/')}
function memberRow(id) {
  return id && page.querySelector('.lr-row[data-person="'+id+'"]');
}
function returnRow(id,anchor) {
  if (anchor?.id===id && anchor.cell) {
    const cell=page.querySelector('.lr-matrix [data-person="'+id+'"][data-cell="'+anchor.cell+'"]');
    if (cell) return cell;
  }
  return memberRow(id);
}
function canonicalizeLadder(url) {
  if (state.ladder && (url.searchParams.get('ladder') !== 'trend' || url.searchParams.has('overview'))) {
    history.replaceState(history.state,'',href());
  }
}
function returnToMemberRow(id, anchor) {
  const row = returnRow(id,anchor);
  if (!row) return;
  row.focus({preventScroll:true});
  if (anchor?.id === id) {
    const pinnedHeight = page.querySelector('.lr-period-bar').offsetHeight;
    const target = Math.min(innerHeight - row.offsetHeight, Math.max(pinnedHeight, anchor.top));
    window.scrollBy(0, row.getBoundingClientRect().top - target);
  } else {
    row.scrollIntoView({block:'nearest'});
  }
}
function showLadderView(before, anchor) {
  if (state.inspect) {
    if (narrowLadder.matches) window.scrollTo(0,0);
    page.querySelector(narrowLadder.matches ? '#lr-mobile-heading' : '#lr-person')?.focus({preventScroll:true});
  } else {
    returnToMemberRow(before.inspect, anchor);
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const surface = state.inspect ? page.querySelector('.lr-panel') : narrowLadder.matches && page.querySelector('.lr-roster');
    if (surface) surface.animate([{opacity:.75},{opacity:1}], {duration:140, easing:'ease-out'});
  }
}
function standingsPatch() {
  const patch={inspect:'',settings:false};
  if (state.layout==='matrix') {
    patch.metric=state.rankBy||state.metric;
    patch.rankBy='';
  }
  return patch;
}
function closeTrend(destination) {
  if (history.state?.lrOrigin === destination) history.back();
  else navigate(destination,true);
}
function navigate(dest,push,source) {
  const before=state, old=routeID(before), oldY=window.scrollY;
  const chartTop=page.querySelector('.pr-mode-inline .pr-trend')?.getBoundingClientRect().top;
  const next=new URL(dest,location.href);
  if(push && next.href===location.href)return;
  const after=read(next);
  let anchor=history.state?.lrAnchor;
  if (push) {
    let entry=null;
    if (before.ladder && after.ladder) {
      const opening=after.inspect && after.inspect!==before.inspect;
      const row=opening && (source?.closest('[data-person]') || memberRow(after.inspect));
      if (row && row.getClientRects().length) {
        anchor={id:after.inspect,top:row.getBoundingClientRect().top,cell:row.dataset.cell};
      }
      entry={lrAnchor:anchor};
      if (!before.inspect && opening) {
        // The browser Back button and the on-screen return link can share the original list entry.
        const origin=href();
        history.replaceState({...history.state,lrAnchor:anchor},'',origin);
        entry.lrOrigin=origin;
      }
    }
    history.pushState(entry,'',next.href);
  }
  state=after;
  canonicalizeLadder(next);
  history.scrollRestoration=state.ladder?'manual':'auto';
  fallback.hidden=true;notice.textContent='';
  render();
  if(state.ladder && before.ladder && before.inspect!==state.inspect){
    showLadderView(before,anchor);
  } else if(state.personView && before.inspect && !state.inspect) {
    const row=page.querySelector('.pr-row[data-person="'+before.inspect+'"]');
    row?.focus({preventScroll:true});
    row?.scrollIntoView({block:'nearest'});
  } else if(state.personView && state.inspect && (before.inspect!==state.inspect || before.personView!==state.personView)) {
    const heading=page.querySelector('#pr-name');
    heading?.focus({preventScroll:true});
    if(state.personView==='profile')window.scrollTo(0,0);
    else if(state.personView==='inline')heading?.scrollIntoView({block:'nearest'});
  } else if(next.hash==='#matchup'&&state.duel) {
    document.getElementById('matchup')?.scrollIntoView({block:'start'});
    if(push)document.querySelector('#matchup h2')?.focus({preventScroll:true});
  } else if(old!==routeID(state)) {
    window.scrollTo(0,0);
    const title=state.ladder && state.inspect ? page.querySelector(narrowLadder.matches?'#lr-mobile-heading':'#lr-person')
      : [...page.querySelectorAll('h1')].find(heading=>heading.getClientRects().length);
    if(push&&title){title.setAttribute('tabindex','-1');title.focus({preventScroll:true})}
  } else if(push) {
    if(before.duel && !state.duel) {page.querySelector('.match-link')?.focus();return}
    // A different day's ranking can move the expanded person several rows.
    const chart=page.querySelector('.pr-mode-inline .pr-trend');
    if(chart && chartTop!==undefined && before.night!==state.night)
      window.scrollBy(0,chart.getBoundingClientRect().top-chartTop);
    else window.scrollTo(0,oldY);
  }
}
function controlFocus(a) {
  const scope=a.closest('nav[aria-label],tr,li,[data-board]');
  return {scope:scope?.getAttribute('aria-label')||'',board:a.closest('[data-board]')?.dataset.board||'',text:a.textContent.trim(),label:a.getAttribute('aria-label')};
}
function returnFocus(f) {
  let scope=f.board?page.querySelector('[data-board="'+f.board+'"]'):page;
  if(!scope)return;
  if(f.scope)scope=[...scope.querySelectorAll('nav[aria-label]')].find(n=>n.getAttribute('aria-label')===f.scope)||scope;
  const a=[...scope.querySelectorAll('a[data-nav]')].find(n=>f.label?n.getAttribute('aria-label')===f.label:n.textContent.trim()===f.text);
  if(a)a.focus({preventScroll:true});
  else if(f.scope==='Browse weeks')scope.querySelector('.lr-change')?.focus({preventScroll:true});
}
document.addEventListener('click', e=>{
  const a=e.target.closest('a[data-nav],a[data-studio-home]');
  if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  if (!a) {
    if (state.ladder && state.settings && !e.target.closest('.lr-date-control,button,input')) navigate(href({settings:false}),true);
    return;
  }
  e.preventDefault();
  const f=controlFocus(a),old=state;
  if (a.hasAttribute('data-return-standings')) {
    closeTrend(a.pathname+a.search);
    return;
  }
  navigate(a.href,true,a);
  if (old.ladder && a.hasAttribute('data-metric-trend')) {
    const heading = page.querySelector(narrowLadder.matches ? '.lr-member-chart' : '#lr-person');
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    return;
  }
  if (old.ladder && a.closest('.lr-calendar') && a.matches('.lr-week-arrow') && state.settings) {
    const arrow=page.querySelector('.lr-calendar a[aria-label="'+a.getAttribute('aria-label')+'"]');
    (arrow || page.querySelector('.lr-calendar [aria-current]'))?.focus({preventScroll:true});
    return;
  }
  if (old.ladder && a.matches('.lr-change') && state.settings && e.detail === 0) {
    page.querySelector('.lr-calendar [aria-current]')?.focus({preventScroll:true});
    return;
  }
  if (old.ladder && old.settings && a.matches('.lr-date-choice')) {
    page.querySelector('.lr-change')?.focus({preventScroll:true});
    return;
  }
  if(e.detail===0 && (!(state.personView||state.ladder)||old.inspect===state.inspect) && routeID(old)===routeID(state) && old.duel===state.duel) returnFocus(f);
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape'||!state.ladder)return;
  if (state.settings) {
    e.preventDefault();
    navigate(href({settings:false}),true);
    page.querySelector('.lr-change')?.focus({preventScroll:true});
  } else if (state.inspect && fallback.hidden) {
    e.preventDefault();
    closeTrend(href(standingsPatch()));
  }
});
function dismissSheet(){navigate(href({inspect:''}),true)}
page.addEventListener('cancel',e=>{
  if(e.target.matches('.pr-sheet')){e.preventDefault();dismissSheet()}
},true);
function onBackdrop(e){
  if(!e.target.matches('.pr-sheet'))return false;
  const r=e.target.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom;
}
let backdropPointer=null;
page.addEventListener('pointerdown',e=>{backdropPointer=onBackdrop(e)?e.pointerId:null});
page.addEventListener('pointerup',e=>{
  const close=backdropPointer===e.pointerId&&onBackdrop(e);
  backdropPointer=null;
  if(close){e.preventDefault();dismissSheet()}
});
page.addEventListener('pointercancel',()=>{backdropPointer=null});
window.addEventListener('popstate',()=>navigate(location.href,false));
narrowLadder.addEventListener('change',()=>{if(state.ladder)render()});
appearance.addEventListener('change',()=>{if(state.theme==='auto')render()});
themeButton.addEventListener('click',()=>{
  const active=document.documentElement.dataset.scheme;
  const theme=state.theme==='auto'?(active==='dark'?'light':'dark'):(state.theme==='dark'&&appearance.matches||state.theme==='light'&&!appearance.matches)?'auto':(state.theme==='dark'?'light':'dark');
  navigate(href({theme}),true);
});

let timeout;
function tell(message) {
  clearTimeout(timeout);notice.textContent=message;
  timeout=setTimeout(()=>{notice.textContent=''},3400);
}
async function copy(text,message,trigger) {
  try {await navigator.clipboard.writeText(text);tell(message)}
  catch {
    manual.value=text;fallback.hidden=false;
    fallback.querySelector('label').textContent=text.startsWith('http')?'Copy this link':'Copy this message to your group chat';
    fallback._trigger=trigger;manual.focus();manual.select();
  }
}
copyButton.addEventListener('click',()=>copy(new URL(href(),location.origin).href,'Link copied',copyButton));
document.getElementById('close-share').addEventListener('click',()=>{fallback.hidden=true;fallback._trigger?.focus()});
page.addEventListener('click',async e=>{
  const button=e.target.closest('[data-pick],[data-phone-pick]');if(!button)return;
  const phone=button.dataset.phonePick, id=button.dataset.pick, d=phone?phoneLayouts[phone]:designById[id];
  const url=new URL(href(phone?{mobile:phone}:designPatch(id)),location.origin).href;
  const message='My Sleepington pick is '+d.name+'.';
  if(navigator.share) {
    try{await navigator.share({title:'Sleepington · '+d.name,text:message,url});return}
    catch(error){if(error.name==='AbortError')return}
  }
  await copy(message+' '+url,'Pick copied. Paste it into your group chat.',button);
});
canonicalizeLadder(new URL(location.href));
if (state.ladder) history.scrollRestoration='manual';
render();
