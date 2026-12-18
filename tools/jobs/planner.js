'use strict';
function JobsPlanner(render,save) {
  const $=id=>document.getElementById(id);
  const definitions={
    status:['Status',['ACTIVE','PAUSED']],
    hours:['Interval',[2,4,6,8,12,24]],
    model:['Chat model',['gpt-6.3-astra','gpt-6.2-sol','gpt-6.1-terra']],
    effort:['Chat effort',['low','medium','high','xhigh','max','ultra']]
  };
  const rates={'gpt-6.3-astra':200,'gpt-6.2-sol':50,'gpt-6.1-terra':25};
  const params=()=>new URLSearchParams(location.hash.slice(1));
  const keys=['edit','budget',...Object.keys(definitions)];
  const ref=j=>j.ref||j.thread;
  const eligible=j=>j.thread&&!j.historical;
  const fmt=n=>Math.round(n).toLocaleString('en-US');
  const label=v=>typeof v==='number'?v+'h':({ACTIVE:'Active',PAUSED:'Pause','gpt-6.3-astra':'6.3 Astra',
    'gpt-6.2-sol':'6.2 Sol','gpt-6.1-terra':'6.1 Terra',xhigh:'Extra high'})[v]||v[0].toUpperCase()+v.slice(1);
  let snap,selected=[],visible=[],patch={},busy=false,total=0,original=0,proposed=0,epoch=0;
  function change(values,replace=false){
    const url=new URL(location.href),p=params();
    for(const [k,v] of Object.entries(values)) v?p.set(k,v):p.delete(k);
    url.hash=p.toString();
    history[replace?'replaceState':'pushState'](null,'',url);
    $('result').textContent='';
    render();
  }
  function select(list){
    change({edit:list.map(ref).join(','),status:null,hours:null,model:null,effort:null});
  }
  function interval(j){
    const m=/^Every (\d+) hours/.exec(j.schedule);
    return m?Number(m[1]):null;
  }
  function weekly(j,changes,elapsed){
    if ((changes.status||j.status)!=='ACTIVE') return 0;
    const h=changes.hours||interval(j);
    const fixed=j.schedule.split(' · ').find(x=>x.endsWith(' PT'));
    const times=fixed?fixed.split(',').length:1;
    let runs=h?168/h:j.runCount/elapsed;
    if (!h && j.schedule.startsWith('Every day')) runs=7*times;
    if (!h && j.schedule.startsWith('Weekdays')) runs=5*times;
    const cost=changes.model && j.fresh!=null?
      (j.fresh+j.cached/20+5*j.output)*rates[changes.model]/1e6:j.creditCents/100;
    return runs*cost/j.runCount;
  }
  function describe(r){
    return Object.keys(definitions).filter(k=>r[k]).map(k=>label(r[k])).join(' · ');
  }
  function difference(){
    const delta=original-proposed,budget=Number($('budget').value);
    $('difference').textContent='Estimated weekly credits  '+fmt(original)+' → '+fmt(proposed)+
      '   ·   '+fmt(Math.abs(delta))+(delta>=0?' saved':' more')+
      (budget>0?'   ·   '+fmt(Math.abs(budget-proposed))+(budget>=proposed?' under target':' over target'):'');
  }
  function draw(snapshot,jobs,matches){
    snap=snapshot;
    const p=params(),ids=new Set((p.get('edit')||'').split(','));
    selected=jobs.filter(j=>eligible(j)&&ids.has(ref(j)));
    visible=matches.filter(eligible);
    total=snap.usage?JobsUsage.totals(snap.usage).credits:0;
    $('editor').hidden=!selected.length;
    $('clear-plan').hidden=!selected.length;
    $('all-visible').disabled=!visible.length||busy;
    $('hint').textContent=selected.length?'Review all selected jobs, including any hidden by filters.':'Select jobs to compare settings and manage them together.';
    $('chosen').textContent=selected.map(j=>j.name).join('  ·  ')+(selected.some(j=>j.localRun)?' — Mac runs use no routine credits. Earlier Codex usage stays in this cycle.':'');
    $('choices').replaceChildren();
    const canSchedule=selected.every(j=>j.adjustable);
    const local=selected.some(j=>j.localRun);
    const shared=local||selected.some(j=>jobs.some(other=>other!==j && j.thread===other.thread));
    patch={};
    for (const [key,[title,options]] of Object.entries(definitions)){
      const disabled=key==='hours'?!canSchedule:key==='model'||key==='effort'?shared:false;
      const field=document.createElement('fieldset'),legend=document.createElement('legend');
      legend.textContent=title+(disabled?(key==='hours'?' · Use Manage for fixed or custom schedules':local?' · Mac scripts use no model':' · Shared chat, use Open chat'):'');
      field.append(legend);
      if (!disabled && selected.length){
        const value=options.find(x=>String(x)===p.get(key));
        if (value) patch[key]=value;
        for(const v of [null,...options]){
          const b=document.createElement('button');
          b.textContent=v?label(v):'Keep';
          b.disabled=busy;
          b.setAttribute('aria-pressed',String((patch[key]??null)===v));
          b.onclick=()=>{change({[key]:v});$( 'choices').querySelectorAll('fieldset')[Object.keys(definitions).indexOf(key)].querySelector('[aria-pressed=true]')?.focus({preventScroll:true});};
          field.append(b);
        }
      }
      $('choices').append(field);
    }
    const u=snap.usage;
    const elapsed=u?Math.min(1,Math.max(0,(u.checkedAt-u.startsAt)/604800000)):0;
    const measured=jobs.filter(j=>!j.localRun&&!j.historical&&j.runCount&&!j.incomplete&&elapsed);
    original=measured.reduce((s,j)=>s+weekly(j,{},elapsed),0);
    proposed=measured.reduce((s,j)=>s+weekly(j,selected.includes(j)?patch:{},elapsed),0);
    const excluded=jobs.filter(j=>!j.localRun && !j.historical && (selected.includes(j)?patch.status||j.status:j.status)==='ACTIVE'&&!measured.includes(j)).length;
    $('projection').textContent=(measured.length?'~'+fmt(original)+' credits / week':'Waiting for usage')+
      (excluded?' · '+excluded+' active excluded':'')+(u?.endsAt<Date.now()?' · last cycle':'');
    $('budget').value=p.get('budget')||'';
    difference();
    const pending=selected.some(j=>snap.requests?.some(r=>r.jobId===j.id&&r.state==='pending'&&Date.now()-r.requestedAt<1800000));
    $('review').textContent=pending?'Waiting for your Mac. Refresh to check progress.':
      (describe(patch)||'Choose a change above.')+
      (patch.model||patch.effort?' Model and effort affect manual messages in the same chat too.':'')+
      (patch.hours?' This replaces any fixed daily times with a repeating interval.':'')+
      (selected.every(j=>j.localRun)?' Mac changes take effect at the next sync.':patch.hours||patch.status?' Schedule changes may use a Codex turn. Existing deadlines stay in place.':'');
    $('apply-plan').textContent='Apply to '+selected.length+(selected.length===1?' job':' jobs');
    $('apply-plan').disabled=busy||pending||!selected.length||!Object.keys(patch).length;
  }
  $('budget').oninput=()=>{
    const p=params(),u=new URL(location.href);
    if ($('budget').value) p.set('budget',$('budget').value);else p.delete('budget');
    u.hash=p.toString();history.replaceState(null,'',u);difference();
  };
  $('all-visible').onclick=()=>select(visible);
  $('clear-plan').onclick=()=>select([]);
  $('apply-plan').onclick=async()=>{
    if (busy||!snap) return;
    const changed=selected.filter(j=>(patch.model && j.model!==patch.model) ||
      (patch.status && j.status!==patch.status) || (patch.effort && j.reasoningEffort!==patch.effort) ||
      (patch.hours && interval(j)!==patch.hours));
    if (!changed.length) {
      $('result').textContent='These jobs already have the selected settings.';
      return;
    }
    const args={ids:changed.map(j=>j.id),checkedAt:snap.checkedAt,...patch};
    const start=epoch;
    busy=true;render();$('result').textContent='Saving…';
    try{
      const count=await save(args);
      if (epoch!==start) return;
      snap.requests=(snap.requests||[]).filter(r=>!args.ids.includes(r.jobId));
      for (const id of args.ids) snap.requests.push({jobId:id,state:'pending',requestedAt:Date.now(),...patch});
      $('result').textContent='Saved '+count+' change'+(count===1?'':'s')+'. Your Mac checks every five minutes. Refresh to confirm.';
    }catch(error){
      if(epoch===start) $('result').textContent='Save not confirmed. '+error.message+' Your selections are preserved.';
    }finally{busy=false;render();}
  };
  return {render:draw,reset(){epoch++;snap=null;selected=[];visible=[];$('result').textContent='';$('chosen').textContent='';},
    carry(url){
      const p=new URLSearchParams(url.hash.slice(1)),current=params();
      for(const k of keys) if(current.has(k)) p.set(k,current.get(k));
      url.hash=p.toString();
    },
    cells(job,status){
      const make=cls=>{const td=document.createElement('td');td.className=cls;return td;};
      const pick=make('pick'),cost=make('cost'),alert=make('alert');
      if(eligible(job)){
        const box=document.createElement('input');
        box.type='checkbox';box.checked=selected.some(x=>x.id===job.id);box.disabled=busy;
        box.setAttribute('aria-label','Select '+job.name);
        box.onchange=()=>select(box.checked?[...selected,job]:selected.filter(x=>x.id!==job.id));
        pick.append(box);
      }
      const r=snap.requests?.find(x=>x.jobId===job.id);
      if(r){
        const note=document.createElement('small');
        const state=r.state==='pending'&&Date.now()-r.requestedAt>=1800000?'expired':r.state;
        note.textContent=({pending:'Pending',confirmed:'Last applied',expired:'Unconfirmed · retry',conflict:'Changed · review'})[state]+' · '+describe(r);
        status.append(note);
      }
      const entry=snap.usage?.rows.find(x=>x.id===job.id);
      if (entry?.fresh!=null) {
        const detail=document.createElement('details'),summary=document.createElement('summary');
        summary.textContent='Tokens';
        detail.append(summary);
        for(const [title,count] of [['Uncached',entry.fresh],['Cached',entry.cached],['Output',entry.output]]){
          const line=document.createElement('small');
          line.textContent=title+' '+fmt(count);
          detail.append(line);
        }
        cost.append(detail);
      }
      cost.prepend(entry?.incomplete?'Missing rate':job.runCount?JobsUsage.credits(job.creditCents/job.runCount)+' · '+(total?(100*job.creditCents/total).toFixed(1)+'%':'—'):'—');
      const latest=Math.max(entry?.lastAlert||0,job.localRun?.alert||0);
      alert.prepend(latest?new Date(latest).toLocaleString('en-US',{timeZone:'America/Los_Angeles',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'—');
      return {pick,cost,alert};
    }};
}
