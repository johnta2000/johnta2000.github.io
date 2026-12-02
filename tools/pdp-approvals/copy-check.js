window.PdpCopyReview=(()=>{
  const labels={mismatch:'Approved PDF differs',rates:'Rate values need approval',match:'Exact match',
    pending:'Awaiting a fresh scan',error:'Scan failed','no-source':'Approved PDF needed',
    unverified:'Transcription needed',stale:'Scan overdue','issuer-mismatch':'Issuer copy differs',
    'issuer-only':'Issuer bullets match · PDF needed','source-review':'Affil terms need review'};
  const feedLabels={match:'Exact match',mismatch:'Wording differs',rates:'Published values need review',pending:'Awaiting a current page read',
    unmapped:'Product mapping needed','mapping-changed':'Confirm the product mapping','feed-overdue':'Source refresh overdue',
    ambiguous:'Multiple active campaigns','no-terms':'No current published bullets'};
  const reasons={unsupported:'This production URL is outside the supported NextCard PDPs.',redirect:'The page redirected.','not-found':'The saved production URL returned HTTP 404 (page not found).',
    unavailable:'The production page could not be read.',section:'The complete Highlights list could not be identified.',
    unstable:'The Highlights list kept changing during the scan.'};
  const rank=['issuer-mismatch','mismatch','error','stale','source-review','rates','pending','unverified','no-source','issuer-only'];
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
      holder.innerHTML=issues.map(r=>`<a class="record" data-reference href="${esc(href(r.key,r.device,r.fileKey,term))}"><strong>${esc(names.get(r.key))}</strong><small>${esc(r.device)} · ${esc(labels[r.status])}</small></a>`).join('')||'<p>No copy issues in this view.</p>';
      holder.querySelectorAll('a').forEach(a=>a.onclick=e=>{if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;e.preventDefault();navigate(a.href);});
    } catch {
      if(!holder.isConnected)return;reset();counts('Copy checks unavailable');holder.innerHTML='<p>Reload the library to retry.</p>';
    }
  }
  function difference(row,esc) {
    const titles={rate:'Rate placeholders',placeholder:'Unfilled rate placeholder on the live page',extra:'Extra live bullet',missing:'Missing live bullet',changed:'Wording differs'};
    const nums=row.expectedNumber && row.liveNumber && row.expectedNumber!==row.liveNumber?
      'Approved '+row.expectedNumber+' / live '+row.liveNumber:'Bullet '+(row.expectedNumber || row.liveNumber);
    const line=side=>row.parts.filter(p=>p.side===side || p.side==='both').map(p=>p.side==='both'?esc(p.value):'<mark>'+esc(p.value)+'</mark>').join('');
    return `<li><strong>${esc(nums)} · ${esc(titles[row.kind])}</strong><div class="copy-pair"><div><b>Approved</b><p>${line('approved') || '—'}</p></div><div><b>Live</b><p>${line('live') || '—'}</p></div></div></li>`;
  }
  async function detail(args) {
    const {panel,button,record,device,reference,api,esc,privatePdf}=args;
    if(panel.dataset.importing==='true')return;
    const rpc=(name,fields,write=false)=>api(name,{recordKey:record.key,device,...fields},write,'pdpCopyChecks');
    try {
      const r=await rpc('review',{reference});
      if(!panel.isConnected || panel.dataset.importing==='true')return;
      const status=r.stale?'stale':r.status,label=labels[status];
      if(!label)throw Error('Missing result');
      const gate=r.gateStatus || status;
      button.textContent='Copy check · '+(labels[gate]||label);
      button.dataset.issue=String(gate!=='match');
      const context={pending:'A new scan is required for this record revision and reference.',error:reasons[r.error],
        'no-source':'Attach an approved PDF for this device to establish the comparison.',
        unverified:'The approved Highlights bullets must be transcribed and checked against this PDF.',
        rates:r.campaign?.status==='match'?'The PDF uses placeholders. Every live bullet, including the rates, matches the published Affil version.':'The wording matches around numeric placeholders. The approved values need separate evidence.',
        stale:'The latest scan is over 30 hours old. The current page needs a fresh check.'};
      const canSelect=!!reference && r.reviewed && reference!==r.dailyFile && !record.value.archived;
      const campaign=r.campaign;
      const campaignHtml=campaign?`<section class="copy-source"><h4>Affil published marketing bullets</h4><p><strong>${esc(feedLabels[campaign.status]||'Source unavailable')}</strong>${campaign.total!==undefined?' · '+campaign.matched+' of '+campaign.total+' bullets matched exactly':''}</p>
        ${campaign.sourceUrl && /^https:\/\/app\.affil\.ai\/products\//.test(campaign.sourceUrl)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(campaign.sourceUrl)+'">Open published version '+esc(campaign.version)+'</a>':''}
        ${campaign.syncedAt?'<p>Source checked '+esc(stamp(campaign.syncedAt))+'</p>':''}
        ${campaign.rows?.length?'<ol class="copy-diffs">'+campaign.rows.map(row=>difference(row,esc)).join('')+'</ol>':''}</section>`:'';
      const pdfLabel=status==='rates' && campaign?.status==='match'?'PDF contains rate placeholders':label;
      panel.innerHTML=`<h3>Marketing copy check</h3>${campaignHtml}<h4>Approved PDF</h4><p class="copy-status"><strong>${esc(pdfLabel)}</strong>${r.total!==undefined?' · '+r.matched+' of '+r.total+' approved bullets matched exactly':''}</p>
        <p>${r.checkedAt?'Scanned '+esc(stamp(r.checkedAt)):'No scan recorded'} · ${esc(device)}${r.page?' · approved PDF page '+r.page:''}${r.fileKey && r.fileKey===r.dailyFile?' · Daily reference':''}</p>
        ${context[status]?'<p>'+esc(context[status])+'</p>':''}
        ${r.rows?.length?'<ol class="copy-diffs">'+r.rows.map(row=>difference(row,esc)).join('')+'</ol>':''}
        ${r.dailyFile && r.fileKey!==r.dailyFile?'<p><a href="'+esc(href(record.key,device,r.dailyFile))+'">View the daily reference</a></p>':''}
        ${canSelect?'<button data-watch>Use this PDF for daily checks</button>':''}
        ${reference && r.page && !r.reviewed && !record.value.archived?'<label class="copy-import">Import verified Highlights from a text file<input type="file" accept=".txt,text/plain" data-transcript><small>Choose a UTF-8 file with one bullet per line, verified against this PDF in order.</small></label>':''}
        <p class="copy-scope">Compares the visible Highlights bullets in order. Line wrapping and layout spaces are ignored.</p><a href="https://github.com/johnta2000/johnta2000.github.io/actions/workflows/pdp-copy-check.yml" target="_blank" rel="noopener noreferrer">Open scan workflow</a><div role="status"></div>`;
      const upload=panel.querySelector('[data-transcript]');
      if(upload)upload.onchange=async()=>{
        const file=upload.files[0];if(!file)return;
        const status=panel.querySelector('[role=status]');panel.dataset.importing='true';upload.disabled=true;
        try {
          if(file.size>128000)throw Error('Choose a text file under 128 KB.');
          const raw=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer()).replace(/(?:\r\n|\r|\n)+$/,'');
          const bullets=raw.split(/\r\n|\r|\n/);
          if(bullets.some(line=>!line.trim()))throw Error('Use one complete bullet per line and remove blank lines.');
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
        catch(e){if(panel.isConnected){watch.disabled=false;panel.querySelector('[role=status]').textContent=e.message;}}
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
