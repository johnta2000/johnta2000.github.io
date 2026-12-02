window.PdpCopyReview=(()=>{
  const labels={mismatch:'Approved PDF differs',rates:'Rate values need approval',match:'Exact match',
    pending:'Awaiting a fresh scan',error:'Scan failed','no-source':'Approved PDF needed',
    unverified:'Transcription needed',stale:'Scan overdue','issuer-mismatch':'Issuer copy differs',
    'issuer-only':'Issuer bullets match · PDF needed','source-review':'Affil terms need review',
    'apr-unknown':'APR display needs review','apr-reference':'APR mockup needs review'};
  const feedLabels={match:'Exact match',mismatch:'Wording differs',rates:'Published values need review',pending:'Awaiting a current page read',
    unmapped:'Product mapping needed','mapping-changed':'Confirm the product mapping','feed-overdue':'Source refresh overdue',
    ambiguous:'Multiple active campaigns','no-terms':'No current published bullets'};
  const reasons={unsupported:'This production URL is outside the supported NextCard PDPs.',redirect:'The page redirected.','not-found':'The saved production URL returned HTTP 404 (page not found).',
    unavailable:'The production page could not be read.',section:'The complete Highlights list could not be identified.',
    unstable:'The Highlights list kept changing during the scan.'};
  const rank=['issuer-mismatch','mismatch','error','stale','apr-unknown','apr-reference','source-review','rates','pending','unverified','no-source','issuer-only'];
  let cached;
  const reset=()=>{cached=null;};
  const stamp=ts=>new Date(ts).toLocaleString(undefined,{timeZoneName:'short'});
  function href(key,device,reference,term='') {
    const u=new URL(location.pathname,location.origin);
    u.searchParams.set('filter','copy');u.searchParams.set('pdp',key);u.searchParams.set('device',device);
    if(reference)u.searchParams.set('reference',reference);
    if(term && term.length<=100 && !/https?:|@|[?=]/i.test(term))u.searchParams.set('q',term);
    u.searchParams.set('check','1');return u.pathname+u.search;
  }
  async function dailyRows(api) {
    let cursor=null;const rows=[];
    do {
      const page=await api('overview',{cursor},false,'pdpCopyChecks');
      rows.push(...page.rows);cursor=page.done?null:page.cursor;
    } while(cursor);
    return rows;
  }
  async function queue({holder,records,term,counts,navigate,api,esc}) {
    holder.textContent='Loading daily checks…';
    try {
      if(!cached || Date.now()-cached.time>60000)cached={time:Date.now(),result:dailyRows(api)};
      const rows=await cached.result;
      if(!holder.isConnected)return;
      const names=new Map(records.map(r=>[r.key,r.value.name]));
      const issues=rows.filter(r=>names.has(r.key) && r.status!=='match').sort((a,b)=>
        rank.indexOf(a.status)-rank.indexOf(b.status) || names.get(a.key).localeCompare(names.get(b.key)) || a.device.localeCompare(b.device));
      counts(issues.length+' device checks need review');
      holder.innerHTML=issues.map(r=>`<a class="record" data-reference href="${esc(href(r.key,r.device,r.followsApr?'':r.fileKey,term))}"><strong>${esc(names.get(r.key))}</strong><small>${esc(r.device)} · ${esc(labels[r.status])}</small></a>`).join('')||'<p>No copy issues in this view.</p>';
      holder.querySelectorAll('a').forEach(a=>a.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();navigate(a.href);});
    } catch {
      if(!holder.isConnected)return;reset();counts('Copy checks unavailable');holder.innerHTML='<p>Reload the library to retry.</p>';
    }
  }
  function difference(row,esc,observedLabel='Live') {
    const lower=observedLabel.toLowerCase();
    const titles={rate:'Rate placeholders',placeholder:'Unfilled rate placeholder',extra:'Extra '+lower+' bullet',missing:'Missing '+lower+' bullet',changed:'Wording differs'};
    const nums=row.expectedNumber && row.liveNumber && row.expectedNumber!==row.liveNumber?
      'Approved '+row.expectedNumber+' / '+lower+' '+row.liveNumber:'Bullet '+(row.expectedNumber || row.liveNumber);
    const line=side=>row.parts.filter(p=>p.side===side || p.side==='both').map(p=>p.side==='both'?esc(p.value):'<mark>'+esc(p.value)+'</mark>').join('');
    return `<li><strong>${esc(nums)} · ${esc(titles[row.kind])}</strong><div class="copy-pair"><div><b>Approved</b><p>${line('approved') || '—'}</p></div><div><b>${observedLabel}</b><p>${line('live') || '—'}</p></div></div></li>`;
  }
  async function fileBullets(file) {
    if(file.size>128000)throw Error('Choose a text file under 128 KB.');
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()).replace(/(?:\r\n|\r|\n)+$/,'');
    const bullets=raw.split(/\r\n|\r|\n/);
    if(bullets.some(line=>!line.trim()))throw Error('Use one complete bullet per line and remove blank lines.');
    return bullets;
  }
  function proposalLink(id,fileKey) {
    const u=new URL(location.href);u.searchParams.set('check','1');u.searchParams.delete('field');u.searchParams.delete('edit');
    u.searchParams.set('device',u.searchParams.get('device')==='mobile'?'mobile':'desktop');
    if(fileKey)u.searchParams.set('reference',fileKey);
    if(id)u.searchParams.set('proposal',id);else u.searchParams.delete('proposal');
    return u.pathname+u.search;
  }
  function setupProposal(args,r,rpc) {
    const {panel,esc,record,navigate}=args,block=panel.querySelector('[data-proposal-section]');
    const output=block.querySelector('[data-proposal-result]'),fileKey=r.fileKey,requested=new URL(location.href).searchParams.get('proposal');
    const upload=block.querySelector('input');let retry;
    if(upload)upload.onchange=async()=>{
      const file=upload.files[0];if(!file)return;
      upload.disabled=true;panel.dataset.importing='true';
      const message=block.querySelector('[role=status]');message.textContent='Checking proposed copy…';
      try{
        const bullets=await fileBullets(file),contents=JSON.stringify(bullets);
        if(retry?.contents!==contents)retry={contents,id:crypto.randomUUID()};
        const saved=await rpc('saveProposal',{fileKey,bullets,requestId:retry.id,recordVersion:record.version},true);
        if(panel.isConnected)navigate(proposalLink(saved,fileKey));
      }catch(e){message.textContent='Check failed. '+e.message+' Choose your original file to retry.';}
      finally{delete panel.dataset.importing;upload.disabled=false;upload.value='';}
    };
    if(!requested){
      if(r.latestProposal)output.innerHTML='<a href="'+esc(proposalLink(r.latestProposal,fileKey))+'">Open latest proposed copy check</a>';
      return;
    }
    output.textContent='Opening proposed copy…';
    rpc('readProposal',{fileKey,requestId:requested}).then(p=>{
      if(!output.isConnected)return;
      const summary=(source,status)=>'<p><strong>'+esc(status)+'</strong>'+
        (source.total!==undefined?' · '+source.matched+' of '+source.total+' approved bullets matched exactly':'')+'</p>'+
        (source.rows?.length?'<ol class="copy-diffs">'+source.rows.map(row=>difference(row,esc,'Proposed')).join('')+'</ol>':'');
      const campaign=p.campaign,version=campaign.version?' · version '+campaign.version:'';
      const pdfStatus=p.status==='rates' && campaign.status==='match'?'PDF contains rate placeholders':labels[p.status];
      output.innerHTML='<h4 tabindex="-1">Proposed copy · '+esc(labels[p.gateStatus])+'</h4><p>File saved '+esc(stamp(p.createdAt))+'. Compared with the current references.</p>'+
        '<h5>Affil published marketing bullets'+esc(version)+'</h5>'+summary(campaign,feedLabels[campaign.status])+
        '<h5>Approved PDF'+(p.page?' · page '+p.page:'')+'</h5>'+summary(p,pdfStatus)+
        '<a href="'+esc(proposalLink(''))+'">Close proposed copy result</a>';
      if(panel.dataset.focusedProposal!==requested && !panel.hidden){
        panel.dataset.focusedProposal=requested;output.querySelector('h4').focus({preventScroll:true});output.scrollIntoView({block:'nearest'});
      }
    }).catch(e=>{if(output.isConnected)output.textContent='Could not open the proposed copy. '+e.message;});
  }
  async function detail(args,initialReport) {
    const {panel,button,record,device,api,esc,privatePdf}=args;
    const requestedReference=args.requestedReference??args.reference;
    if(panel.dataset.importing==='true')return;
    const rpc=(name,fields,write=false)=>api(name,{recordKey:record.key,device,...fields},write,'pdpCopyChecks');
    try {
      const r=initialReport || await rpc('review',requestedReference?{reference:requestedReference}:{});
      if(!panel.isConnected || panel.dataset.importing==='true')return;
      const reference=r.fileKey || '';
      if(!requestedReference && args.showDailyFile?.(reference,r))return;
      const status=r.stale?'stale':r.status,label=labels[status];
      if(!label)throw Error('Missing result');
      const gate=r.gateStatus || status;
      const next=r.scheduled && r.dailyFile!==r.scheduled.fileKey ? r.scheduled:null;
      const day=next?new Date(next.effectiveAt).toLocaleDateString('en-US',{timeZone:'America/Los_Angeles',month:'long',day:'numeric',year:'numeric'}):'';
      const future=!!next && next.fileKey===reference;
      const alternate=!!requestedReference && r.apr?.status==='selected' && r.dailyFile!==reference;
      const aprLabel=r.apr?.display==='numeric'?'XX.XX':'See Terms';
      const currentLink=new URL(location.href);currentLink.searchParams.delete('reference');currentLink.searchParams.delete('proposal');
      if(r.apr && args.aprChoice){
        const note=args.aprChoice;note.hidden=false;
        note.textContent=r.apr.status==='unknown'?'The scan could not determine whether this page displays a numeric APR.':
          r.apr.status!=='selected'?'The required '+aprLabel+' mockup could not be identified for this device.':
          (r.apr.display==='numeric'?'Numeric APR displayed':'No numeric APR displayed')+' · '+aprLabel+' mockup'+(alternate?' required.':'');
        if(alternate){const a=document.createElement('a');a.href=currentLink.href;a.textContent='Open current mockup';note.append(' ',a);}
      }
      const previewOnly=future && r.campaign?.status==='match' && ['mismatch','match','rates'].includes(gate);
      const comparingAlternate=alternate && r.campaign?.status==='match' && ['mismatch','match','rates'].includes(gate);
      button.textContent='Copy check · '+(previewOnly?'PDF effective '+day:comparingAlternate?'Alternate PDF':(labels[gate]||label));
      button.dataset.issue=String(!previewOnly && !comparingAlternate && gate!=='match');
      const context={pending:'A new scan is required for this record revision and reference.',error:reasons[r.error],
        'no-source':'Attach an approved PDF for this device to establish the comparison.',
        'apr-unknown':'A fresh scan must identify the live APR display before choosing a PDF.',
        'apr-reference':'Review the approved PDP files for this device and identify the required mockup.',
        unverified:'The approved Highlights bullets must be transcribed and checked against this PDF.',
        rates:r.campaign?.status==='match'?'The PDF uses placeholders. Every live bullet, including the rates, matches the published Affil version.':'The wording matches around numeric placeholders. The approved values need separate evidence.',
        stale:'The latest scan is over 30 hours old. The current page needs a fresh check.'};
      const canSelect=!!reference && r.reviewed && reference!==r.dailyFile && !r.apr && !future && !record.value.archived;
      const campaign=r.campaign;
      const campaignHtml=campaign?`<section class="copy-source"><h4>Affil published marketing bullets</h4><p><strong>${esc(feedLabels[campaign.status]||'Source unavailable')}</strong>${campaign.total!==undefined?' · '+campaign.matched+' of '+campaign.total+' bullets matched exactly':''}</p>
        ${campaign.sourceUrl && /^https:\/\/app\.affil\.ai\/products\//.test(campaign.sourceUrl)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(campaign.sourceUrl)+'">Open published version '+esc(campaign.version)+'</a>':''}
        ${campaign.syncedAt?'<p>Source checked '+esc(stamp(campaign.syncedAt))+'</p>':''}
        ${campaign.rows?.length?'<ol class="copy-diffs">'+campaign.rows.map(row=>difference(row,esc)).join('')+'</ol>':''}</section>`:'';
      const pdfLabel=previewOnly && status==='mismatch'?'Upcoming PDF differs from today’s page':status==='rates' && campaign?.status==='match'?'PDF contains rate placeholders':label;
      const scheduleNote=next?(future?'This PDF takes effect on '+esc(day)+' (Pacific).':'The daily check switches PDFs on '+esc(day)+' (Pacific). <a href="'+esc(href(record.key,device,next.fileKey))+'">View the upcoming PDF</a>'):'';
      panel.innerHTML=`<h3>Marketing copy check</h3>${campaignHtml}<h4>Approved PDF</h4>${scheduleNote?'<p class="reference-schedule">'+scheduleNote+'</p>':''}<p class="copy-status"><strong>${esc(pdfLabel)}</strong>${r.total!==undefined?' · '+r.matched+' of '+r.total+' approved bullets matched exactly':''}</p>
        <p>${r.checkedAt?'Scanned '+esc(stamp(r.checkedAt)):'No scan recorded'} · ${esc(device)}${r.page?' · approved PDF page '+r.page:''}${r.fileKey && r.fileKey===r.dailyFile?' · Daily reference':''}</p>
        ${context[status]?'<p>'+esc(context[status])+'</p>':''}
        ${r.rows?.length?'<ol class="copy-diffs">'+r.rows.map(row=>difference(row,esc)).join('')+'</ol>':''}
        ${r.dailyFile && r.fileKey!==r.dailyFile?'<p><a href="'+esc(r.apr || r.scheduled?currentLink.pathname+currentLink.search:href(record.key,device,r.dailyFile))+'">View the daily reference</a></p>':''}
        ${canSelect?'<button data-watch>Use this PDF for daily checks</button>':''}
        ${reference && r.page && !r.reviewed && !record.value.archived?'<label class="copy-import">Import verified Highlights from a text file<input type="file" accept=".txt,text/plain" data-transcript><small>Choose a UTF-8 file with one bullet per line, verified against this PDF in order.</small></label>':''}
        <p class="copy-scope">Compares the visible Highlights bullets in order. Line wrapping and layout spaces are ignored.</p><a href="https://github.com/johnta2000/johnta2000.github.io/actions/workflows/pdp-copy-check.yml" target="_blank" rel="noopener noreferrer">Open scan workflow</a><div role="status" data-copy-message></div>
        <section class="proposal-check" data-proposal-section><h4>Check copy before publishing</h4>
        ${record.value.archived?'':'<label class="copy-import">Choose proposed Highlights<input type="file" accept=".txt,text/plain" data-proposal-file><small>Use a UTF-8 text file with one bullet per line in page order. The result is saved privately for this product and device.</small></label>'}
        <div role="status"></div><div data-proposal-result></div></section>`;
      setupProposal(args,r,rpc);
      const upload=panel.querySelector('[data-transcript]');
      if(upload)upload.onchange=async()=>{
        const file=upload.files[0];if(!file)return;
        const status=panel.querySelector('[data-copy-message]');panel.dataset.importing='true';upload.disabled=true;
        try {
          const bullets=await fileBullets(file);
          status.textContent='Saving against the selected PDF…';
          const pdf=await privatePdf(reference),digest=await crypto.subtle.digest('SHA-256',await pdf.arrayBuffer());
          if(!panel.isConnected)return;
          const sha256=btoa(String.fromCharCode(...new Uint8Array(digest)));
          await rpc('saveBaseline',{fileKey:reference,page:r.page,sha256,bullets,expectedRevision:0},true);
          reset();delete panel.dataset.importing;if(panel.isConnected)await detail(args);
        } catch(e){status.textContent='Import failed. '+e.message+' Your original file is available to retry.';}
        finally {delete panel.dataset.importing;upload.disabled=false;upload.value='';}
      };
      const watch=panel.querySelector('[data-watch]');
      if(watch)watch.onclick=async()=>{
        watch.disabled=true;
        try {await rpc('selectDailyReference',{fileKey:reference,expectedFile:r.dailyFile,recordVersion:record.version},true);reset();if(panel.isConnected)await detail(args);}
        catch(e){if(panel.isConnected){watch.disabled=false;panel.querySelector('[data-copy-message]').textContent=e.message;}}
      };
    } catch {
      if(!panel.isConnected)return;
      button.textContent='Copy check · Unavailable';button.dataset.issue='true';
      panel.innerHTML='<h3>Marketing copy check</h3><p>The result could not be loaded.</p><button type="button">Retry copy check</button>';
      panel.querySelector('button').onclick=()=>detail(args);
    }
  }
  return {detail,queue,reset};
})();
