import { DOGS, FLOOR, LETTERS, ROOMS, SLOTS, change, inspect, occupied, pack, pieceHeight, stock, unpack } from './fort.mjs?v=2';
import { stepFor } from './coach.mjs';
import { address, checkpoint, hasSnapshot, home, newFort, parse, pendingFort, recentFort, retrySaves, saveFort, undoFor } from './blueprint.mjs?v=2';
import { createStage, paintCover, paintIcons } from './stage.mjs?v=2';

const $ = id => document.getElementById(id);
const stage=createStage($('stage'));
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let current, undo=[], report=null, frame=0, started=0, progress=null, toastTimer=0, lastMove='', drop=null;
let suggestion=null;
const nameOf = k => k==='b'?'Books':'Pillow';
const icon = name => '<svg class="ic" aria-hidden="true"><use href="#ic-'+name+'"></use></svg>';
const pageFor = view => ['build','test','result'].includes(view)?'workshop':view;

// The building spots are real buttons, including when the scene is viewed on a keyboard.
for (const [i,x] of SLOTS.entries()) {
  const btn=document.createElement('button'); btn.type='button'; btn.className='spot';
  btn.dataset.slot=i; btn.style.setProperty('--pos',x/820*100+'%');
  const letter=document.createElement('span'); letter.textContent=LETTERS[i]; btn.append(letter);
  const hint=document.createElement('b'); hint.className='spot-tag'; btn.append(hint);
  btn.addEventListener('click',e=>{
    const keyboard=current?.assisted && e.detail===0;
    useSpot(i);
    if(keyboard && current?.view==='build') (document.querySelector('.spot.hint')||$('coach-act')).focus({preventScroll:true});
  }); $('spots').append(btn);
}
for (const [i,room] of ROOMS.entries()) {
  const a=document.createElement('a'); a.className='room-card'; a.href=address(home(i)); a.dataset.nav='';
  a.innerHTML='<span class="swatch" aria-hidden="true"></span><span><b></b><small></small></span>'+icon('check');
  a.style.setProperty('--cloth',room.colors[0]);
  a.querySelector('b').textContent=room.name; a.querySelector('small').textContent=room.fabric;
  $('rooms').append(a);
}
for (const d of DOGS) {
  const label=document.createElement('span'); label.className='mat-label';
  const name=document.createElement('b'); name.textContent=d.name; label.append(name,document.createElement('small')); $('mat-labels').append(label);
  const row=document.createElement('li'); row.innerHTML='<canvas width="80" height="80" aria-hidden="true"></canvas><span></span><small></small>';
  row.firstElementChild.dataset.dog=d.id; row.querySelector('span').textContent=d.name; $('dog-results').append(row);
}
paintIcons();

function visibility(id, yes) { $(id).hidden=!yes; }
function warning() { visibility('save-warning',Boolean(pendingFort())); }
function showToast(message) {
  clearTimeout(toastTimer); $('copy-status').textContent=message; visibility('copy-status',true);
  toastTimer=setTimeout(()=>visibility('copy-status',false),2300);
}
function stopAnimation() { cancelAnimationFrame(frame); frame=0; drop=null; }
function draw() {
  if (!current) return;
  if (current.view==='home') paintCover($('poster'));
  if (pageFor(current.view)==='workshop') stage.draw(current.fort,current.room,progress,report,current.at,drop);
}
function animateEdit(duration, motion) {
  stopAnimation();
  if(reduced.matches) {draw();return;}
  const start=performance.now();
  function settle(now) {
    const t=Math.min(1,(now-start)/duration);
    drop=t<1?motion(t):null; draw();
    if(t<1)frame=requestAnimationFrame(settle);
  }
  settle(start);
}
function settlePiece(slot,liftsRoof) {
  const layer=current.fort.stacks[slot].length-1;
  animateEdit(liftsRoof?540:220,t=>({
    slot,layer,rise:liftsRoof?t*t*(3-2*t):1,
    offset:liftsRoof?0:t<.60?24*(1-(t/.60)**2):5*Math.sin(Math.PI*(t-.60)/.40),
  }));
}
function recordHistory(method='replaceState') {
  const data=current.fort?checkpoint(current,undo):null;
  history[method](data,'',address(current));
}
function save() { if (current.fort) saveFort(current,undo); warning(); }
function go(next,{replace=false,saveIt=false,resetUndo=false}={}) {
  stopAnimation(); lastMove='';
  if (resetUndo || next.id!==current?.id) undo=next.fort?undoFor(next):[];
  current=next; recordHistory(replace?'replaceState':'pushState');
  if(saveIt) save();
  render(true);
}
function readLocation(focus=false) {
  stopAnimation(); lastMove=''; current=parse(location.search); undo=undoFor(current);
  if(current.fort) {
    const q=new URLSearchParams(location.search);
    if(!q.has('fort') || !q.has('plan')) recordHistory();
    if(current.view!=='guide' && !hasSnapshot(current)) save();
  }
  render(focus);
}
function editSelection(tool,at=null) {
  current={...current,tool,at}; lastMove=''; recordHistory(); save(); renderBuilder(); draw();
}
function finishTest() {
  if(current.view==='test') go({...current,view:'result'},{replace:true,saveIt:true});
}
function startAnimation() {
  const short=reduced.matches, duration=short?750:3700;
  started=performance.now(); progress=short?1:0; draw();
  function animate(now) {
    if (current.view!=='test') return;
    const p=Math.min(1,(now-started)/duration);
    progress=short?1:p;
    if(p>.48 && $('test-line').dataset.stage!=='settle') {
      $('test-line').textContent=report.slips.length?'A book bundle is sliding. Watch the roof settle.':'The pillows are settling under the blanket.';
      $('test-line').dataset.stage='settle';
    }
    draw();
    if(p>=1) finishTest(); else frame=requestAnimationFrame(animate);
  }
  frame=requestAnimationFrame(animate);
}
function renderHome() {
  for (const [i,a] of [...$('rooms').children].entries()) {
    if(i===current.room) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    a.querySelector('svg').style.visibility=i===current.room?'visible':'hidden';
  }
  for(const mode of ['duo','solo']) $('start-'+mode).href='?view=build&room='+ROOMS[current.room].id+'&mode='+mode+(current.room===0?'&help=on':'');
  const saved=recentFort(); visibility('resume',Boolean(saved));
  if(saved) {
    $('resume').href=address(saved);
    $('resume').textContent=(saved.view==='result'?'See your fort':'Continue your fort')+' · '+ROOMS[saved.room].name;
  }
}
function instruction() {
  const {tool,at,fort}=current;
  if(tool==='blanket') return at!==null?'Clipped at '+LETTERS[at]+'. Tap another stack for the other end.':
    fort.clips?'The blanket is up. Roll in the corgis, or tap a stack to reclip it.':'Tap the first stack to clip one end of the blanket.';
  if(tool==='move') return at===null?'Tap the stack whose top piece you want to move.':'Holding the top piece from '+LETTERS[at]+'. Tap a new spot or return it to the kit.';
  if(!stock(fort,ROOMS[current.room])[tool]) return 'Choose another material from the kit.';
  if(!occupied(fort).length) return (tool==='b'?'Books selected.':'Pillow selected.')+' Tap A or E to start a stack at the edge of the rug.';
  if(!fort.clips && occupied(fort).length>=2) return 'Tap a stack to add '+(tool==='b'?'books':'a pillow')+', or choose Blanket to stretch it between two stacks.';
  return tool==='b'?'Tap a spot on the rug to place the books.':'Tap a spot on the rug to place a pillow.';
}
function showBeds(result, rolling=false) {
  const words={cozy:'Fits',low:'Too low',outside:'Outside',bare:'No roof'};
  const description=DOGS.map((dog,i)=>{
    const item=$('mat-labels').children[i], state=result?.dogs[i].status||'bare';
    item.dataset.state=rolling?'rolling':state;
    item.lastElementChild.textContent=words[state]; item.lastElementChild.hidden=rolling;
    return dog.name+' — '+words[state];
  });
  $('bed-count').textContent=rolling?'Rolling in…':(result?.count||0)+' / 3 fit';
  $('stage').setAttribute('aria-label',rolling?'All three corgis are rolling toward their beds.':description.join('. ')+'.');
}
function renderBuilder() {
  const {fort,at,tool}=current, room=ROOMS[current.room], left=stock(fort,room), bases=occupied(fort);
  report=inspect(fort,room);
  suggestion=current.assisted?stepFor(fort,room,report):null;
  showBeds(report);
  $('guide-link').href=address({...current,view:'guide',from:'build'});
  $('help-link').href=address({...current,assisted:true,at:null});
  $('free-link').href=address({...current,assisted:false,at:null,tool:left.b?'b':left.p?'p':fort.clips?'move':'blanket'});
  $('turn-badge').textContent=current.mode==='duo'?'Builder '+(fort.turn+1)+'’s turn':'Solo build';
  $('books-left').textContent=left.b+' left'; $('pillows-left').textContent=left.p+' left';
  $('cloth-state').textContent=fort.clips?'Clipped':bases.length>=2?'Ready':'2 stacks needed';
  for (const b of document.querySelectorAll('[data-tool]')) {
    const k=b.dataset.tool;
    b.setAttribute('aria-pressed',String(k===tool));
    b.disabled=k==='blanket'?bases.length<2:k==='move'?!bases.length:left[k]===0;
  }
  $('undo').disabled=!undo.length; $('test-fort').disabled=!fort.clips;
  if(suggestion) {
    $('coach-title').textContent=suggestion.title; $('coach-text').textContent=suggestion.text;
    $('coach-act').textContent=suggestion.label;
    visibility('coach-undo',undo.length>0);
  }
  visibility('return-piece',tool==='move' && at!==null);
  $('instruction').textContent=instruction();
  $('board-caption').textContent=lastMove || (current.assisted?'Each corgi has a bed on the rug.':fort.clips?'Blanket clipped from '+LETTERS[fort.clips[0]]+' to '+LETTERS[fort.clips[1]]+'.':'The names mark their beds.');
  $('spots').classList.toggle('guided',current.assisted);
  for(const [i,b] of [...$('spots').children].entries()) {
    const s=fort.stacks[i], desc=s?[...s].map(k=>nameOf(k).toLowerCase()).join(', then '):'empty';
    const target=suggestion?.target===i;
    b.disabled=Boolean(current.assisted&&!target);
    b.classList.toggle('hint',target);
    b.setAttribute('aria-label',target?suggestion.label:'Spot '+LETTERS[i]+', '+desc); b.setAttribute('aria-pressed',String(i===at));
    b.lastElementChild.textContent=target?suggestion.tag:'';
    if(target) {
      const height=[...s].reduce((sum,k)=>sum+pieceHeight(k),0);
      b.style.setProperty('--stack-top',(FLOOR-height)/420*100+'%');
    }
  }
}
function renderResults() {
  $('turn-badge').textContent='Fort tested';
  $('tucked-count').textContent=report.count+' of 3 tucked in'; $('verdict').textContent=report.verdict; $('advice').textContent=report.note;
  showBeds(report);
  $('board-caption').textContent=report.slips.length?'Slipped supports · '+report.slips.map(i=>LETTERS[i]).join(', '):'The blanket has settled.';
  for (const [i,d] of report.dogs.entries()) {
    const li=$('dog-results').children[i], status=li.querySelector('small');
    status.className=d.status; status.textContent=({cozy:'Tucked in',low:'Roof too low',outside:'Beyond blanket'})[d.status];
    li.querySelector('canvas').dataset.happy=String(d.status==='cozy');
  }
  paintIcons($('dog-results'));
  const needsHelp=report.count<DOGS.length;
  $('revise').textContent=needsHelp?'Help me fix this fort':'Edit this fort';
  $('revise').href=address({...current,view:'build',assisted:needsHelp,tool:'move',at:null});
  $('revise').className='button '+(needsHelp?'primary':'light');
  $('next-room').className='button '+(needsHelp?'light':'primary');
  $('replay').href=address({...current,view:'test'});
  const next=current.room+1;
  $('next-room').textContent=next<ROOMS.length?'Next room':'Choose a room';
  $('next-room').href=next<ROOMS.length?'?view=build&room='+ROOMS[next].id+'&mode='+current.mode:address(home(0));
}
function render(focus=false) {
  const view=current.view,page=pageFor(view);
  for (const id of ['home','workshop','guide','missing']) visibility(id,id===page);
  visibility('guide-link',view!=='guide');
  const guide={...current,view:'guide',from:current.fort?view:'home'}; $('guide-link').href=address(guide);
  visibility('copy-fallback',false); visibility('copy-status',false); warning();
  progress=null; report=null;
  if(view==='home') renderHome();
  if(view==='guide') {
    $('guide-back').href=address(current.from==='home'?home(current.room):{...current,view:current.from,from:undefined});
    $('guide-back').textContent=current.fort?'Back to the fort':'Back to the game';
    $('empty-start').href='?view=build&room='+ROOMS[current.room].id+'&mode='+(current.mode||'duo');
    $('practice').href='?view=build&room=reading&mode='+(current.mode||'duo')+'&help=on';
  }
  if(page==='workshop') {
    const room=ROOMS[current.room];
    $('room-meta').textContent='Room '+(current.room+1)+' of 3 · '+room.fabric;
    $('room-name').textContent=room.name;
    [...$('mat-labels').children].forEach((label,i)=>label.style.left=room.mats[i]/820*100+'%');
    visibility('kit',view==='build'&&!current.assisted); visibility('coach',view==='build'&&current.assisted);
    visibility('spots',view==='build'); visibility('testing',view==='test'); visibility('result',view==='result');
    if(view==='build') renderBuilder();
    else {
      report=inspect(current.fort,room);
      if(view==='test') {
        showBeds(report,true);
        $('turn-badge').textContent='Corgis incoming'; $('board-caption').textContent='Testing the fort…';
        $('test-line').textContent='Pepsi, Pepper, and Pee are rolling toward their mats.'; $('test-line').dataset.stage='';
        startAnimation();
      } else { progress=1; renderResults(); }
    }
  }
  draw();
  if(focus) {
    (view==='result'?$('verdict'):$(page).querySelector('h1'))?.focus({preventScroll:true});
    window.scrollTo({top:0,behavior:'instant'});
  }
}
function reject(message) { $('instruction').textContent=message; }
function applyMove(kind,a,b) {
  const before=current.fort, previous=report, room=ROOMS[current.room], result=change(before,room,kind,a,b);
  if(result.error) { reject(result.error); return; }
  stopAnimation();
  const fort=result.fort, left=stock(fort,room);
  undo=[...undo.slice(-31),pack(before)];
  let tool=current.tool;
  if((tool==='b' || tool==='p') && !left[tool]) tool=left.b?'b':left.p?'p':'blanket';
  if(tool==='blanket' && occupied(fort).length<2) tool=left.b?'b':left.p?'p':'move';
  if(tool==='move' && !occupied(fort).length) tool='b';
  current={...current,fort,tool,at:null};
  if(kind==='blanket' && fort.clips[0]===0 && fort.clips[1]===4) lastMove='The blanket now reaches every bed.';
  else if(kind==='blanket') lastMove='Blanket clipped from '+LETTERS[fort.clips[0]]+' to '+LETTERS[fort.clips[1]]+'.';
  else if(before.clips && !fort.clips) lastMove='The end came loose. Clip the blanket again.';
  else if(kind==='move') lastMove='Moved the top piece from '+LETTERS[a]+' to '+LETTERS[b]+'.';
  else if(kind==='lift') lastMove='Top piece returned to the kit.';
  else lastMove=nameOf(kind)+' placed at '+LETTERS[a]+'.';
  recordHistory(); save(); renderBuilder(); draw();
  if(kind!=='blanket' && current.assisted && report && previous) {
    const helped=report.dogs.filter((d,i)=>d.status==='cozy'&&previous.dogs[i].status!=='cozy');
    if(helped.length) {
      const who=helped.length===3?'All three corgis':helped.map(d=>d.name).join(' and ');
      lastMove=who+(helped.length===1?' fits':' fit')+' under the blanket now.';
      $('board-caption').textContent=lastMove;
    }
  }
  if(kind==='blanket' && before.clips) animateEdit(680,t=>({fromClips:before.clips,pull:t*t*(3-2*t)}));
  else if(kind==='b'||kind==='p'||kind==='move') settlePiece(kind==='move'?b:a,fort.clips && kind!=='move');
}
function useSpot(i) {
  if(current.view!=='build') return;
  if(current.assisted) { if(suggestion?.target===i) followSuggestion(); return; }
  const {tool,at,fort}=current;
  if(tool==='b' || tool==='p') { applyMove(tool,i); return; }
  if(at===null) {
    if(!fort.stacks[i]) { reject('That spot is empty. Choose a stack.'); return; }
    editSelection(tool,i); return;
  }
  if(at===i) { editSelection(tool); return; }
  applyMove(tool,at,i);
}
let drag=null, draggedButton=null;
const ghost=document.createElement('canvas'); ghost.width=120; ghost.height=80;
ghost.className='piece-ghost';ghost.hidden=true;ghost.setAttribute('aria-hidden','true');document.body.append(ghost);
function dragTarget(e) {
  return document.elementFromPoint(e.clientX,e.clientY)?.closest('.spot') || null;
}
function endDrag(e,cancelled=false) {
  if(!drag || e.pointerId!==drag.id) return;
  const {button,active}=drag, target=cancelled?null:dragTarget(e);
  drag=null; ghost.hidden=true;
  document.querySelector('.drop-target')?.classList.remove('drop-target');
  if(!active) return;
  draggedButton=button;
  if(current.view!=='build' || cancelled) return;
  editSelection(button.dataset.tool);
  if(target) useSpot(Number(target.dataset.slot));
  else reject('Drop over a spot from A to E, or tap the spot to build.');
}
for(const b of document.querySelectorAll('[data-tool]')) {
  b.addEventListener('click',e=>{
    if(draggedButton===b && e.detail>0) { draggedButton=null; return; }
    editSelection(b.dataset.tool);
  });
  if(!b.classList.contains('material')) continue;
  b.addEventListener('pointerdown',e=>{
    if(!e.isPrimary || e.button!==0 || b.disabled) return;
    draggedButton=null;drag={id:e.pointerId,x:e.clientX,y:e.clientY,button:b,active:false};
    b.setPointerCapture(e.pointerId);
  });
  b.addEventListener('pointermove',e=>{
    if(!drag || drag.id!==e.pointerId) return;
    if(!drag.active && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<9) return;
    if(!drag.active) {
      drag.active=true; const c=ghost.getContext('2d'); c.clearRect(0,0,120,80); c.drawImage(b.querySelector('canvas'),0,0);
      ghost.hidden=false;
    }
    ghost.style.left=e.clientX+'px';ghost.style.top=e.clientY+'px';
    const hit=dragTarget(e); document.querySelector('.drop-target')?.classList.remove('drop-target'); hit?.classList.add('drop-target');
  });
  b.addEventListener('pointerup',e=>endDrag(e)); b.addEventListener('pointercancel',e=>endDrag(e,true));
}
$('return-piece').addEventListener('click',()=>{if(current.at!==null) applyMove('lift',current.at);});
function undoMove() {
  if(!undo.length) return;
  const fort=unpack(undo.at(-1),ROOMS[current.room]); if(!fort) return;
  stopAnimation();
  undo=undo.slice(0,-1); const left=stock(fort,ROOMS[current.room]);
  current={...current,fort,tool:left.b?'b':left.p?'p':fort.clips?'move':'blanket',at:null};
  lastMove='Last move undone.'; recordHistory(); save(); renderBuilder(); draw();
}
function rollIn() {
  if(current.view==='build' && current.fort.clips) go({...current,view:'test',at:null},{saveIt:true});
}
function followSuggestion() {
  if(current.view!=='build'||!current.assisted||!suggestion) return;
  if(suggestion.kind==='test') rollIn(); else applyMove(suggestion.kind,suggestion.a,suggestion.b);
}
$('undo').addEventListener('click',undoMove);
$('coach-undo').addEventListener('click',undoMove);
$('coach-act').addEventListener('click',followSuggestion);
$('test-fort').addEventListener('click',rollIn);
$('skip').addEventListener('click',finishTest);
$('retry-save').addEventListener('click',()=>{retrySaves();warning();});
async function copyFort(button) {
  const s=button.closest('#save-warning')?pendingFort():current;
  if(!s?.fort) return;
  const text=new URL(address(s),location.href).href;
  try { await navigator.clipboard.writeText(text); showToast('Fort link copied'); }
  catch { visibility('copy-fallback',true); $('copy-value').value=text; $('copy-value').focus(); $('copy-value').select(); }
}
for(const b of document.querySelectorAll('[data-copy]')) b.addEventListener('click',()=>copyFort(b));
$('copy-done').addEventListener('click',()=>{visibility('copy-fallback',false); document.querySelector('[data-copy]:not([hidden] *)')?.focus();});

document.addEventListener('click',e=>{
  if(e.defaultPrevented || e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a=e.target.closest('a[data-nav],a[data-start]'); if(!a) return;
  e.preventDefault();
  if(a.dataset.start) {
    const start=a.dataset.start;
    const room=start==='lesson'?0:current.room+(start==='next'?1:0);
    if(room>=ROOMS.length) { go(home()); return; }
    const mode=['duo','solo'].includes(start)?start:current.mode||'duo';
    const assisted=start==='lesson'||(room===0&&['duo','solo'].includes(start));
    go(newFort(room,mode,assisted),{saveIt:true,resetUndo:true}); return;
  }
  const dest=parse(new URL(a.href,location.href).search);
  if(address(dest)===address(current)) return;
  const replay=current.view==='result' && dest.view==='test';
  go(dest,{replace:replay,saveIt:dest.view==='build' && (current.view==='result'||current.assisted!==dest.assisted)});
});
window.addEventListener('popstate',()=>readLocation(true));
window.addEventListener('storage',()=>{if(current.view==='home') renderHome();});
window.addEventListener('pageshow',e=>{if(e.persisted) readLocation();});
window.addEventListener('beforeunload',e=>{if(pendingFort()){e.preventDefault();e.returnValue='';}});
const fit=new ResizeObserver(draw); fit.observe($('arena')); fit.observe($('poster'));
readLocation(); document.fonts?.ready.then(draw);
