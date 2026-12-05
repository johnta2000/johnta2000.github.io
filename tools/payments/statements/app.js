(() => {
'use strict';
const API='https://rapid-shark-565.convex.cloud', FILE='https://rapid-shark-565.convex.site/statement-pdf';
const $=id=>document.getElementById(id), people=['parents','john','jevin','other'];
const token=location.hash.slice(1).split('&')[0], pending=new Map(), expandedRows=new Set(), failures=new Map(), needsRefresh=new Set();
let openingReplacement=false;
const pdfHome=$('pdf-panel').parentElement;
let data=null,filter='unassigned',editing=null,pdfUrl=null,pdfLoading=null,request=0,saveWarning='',managerEpoch=0,sharedViewVersion=null,viewSaving=false,desiredView=null,viewRevision=0,viewTimer=null,viewRetryDelay=1000,viewReading=false;
const money=n=>(n/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const title=s=>s[0].toUpperCase()+s.slice(1);
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function errorText(e){const m=(e?.message||'').match(/(?:This statement link is unavailable\.|This charge changed on another device\.[^\n]*|The split must[^\n]*|Keep notes[^\n]*|Charge not found\.|This item is ignored\.[^\n]*)/);return m?.[0]||'Could not confirm the change. Check your connection and try again.';}
async function call(kind,name,args,auth){const response=await fetch(`${API}/api/${kind}`,{method:'POST',cache:'no-store',signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json',...(auth?{Authorization:`Bearer ${auth}`}:{})},body:JSON.stringify({path:`statements:${name}`,args,format:'json'}),keepalive:name==='saveView'});const result=await response.json();if(!response.ok||result.status!=='success')throw Error(result.errorMessage||'Request failed');return result.value;}
function saved(){
 const warning=failures.values().next().value||saveWarning;
 $('save-status').textContent=pending.size?`Saving ${pending.size} ${pending.size===1?'change':'changes'}…${warning?' Some changes need review.':''}`:desiredView||viewSaving?'Saving view…':warning||'All changes saved';
 $('save-status').classList.toggle('error',!!warning);
}
let order='newest',kindFilter='all',dateFrom='',dateTo='',totalsMode='collect';
const kindNames={purchase:'Purchases',credit:'Credits & refunds',payment:'Payments',fee:'Fees',interest:'Interest',opening:'Opening balance'};
const pickers=Object.fromEntries(['sort-order','filter-assignment','filter-kind','filter-period'].map(id=>[id,SearchableSelect.enhance($(id))]));
let linkedView=new URLSearchParams(location.hash.split('&').slice(1).join('&')).has('view');
const linkParams=()=>new URLSearchParams(location.hash.split('&').slice(1).join('&'));
function readLinkView(){
 const params=linkParams();
 totalsMode=params.get('totals')==='charges'?'charges':'collect';
 order=['newest','oldest','amount','type'].includes(params.get('sort'))?params.get('sort'):'newest';
 kindFilter=['purchase','credit','payment','fee','interest','opening'].includes(params.get('type'))?params.get('type'):'all';
 dateFrom=/^\d{4}-\d{2}-\d{2}$/.test(params.get('from'))?params.get('from'):'';
 dateTo=/^\d{4}-\d{2}-\d{2}$/.test(params.get('to'))?params.get('to'):'';
 filter=normalizeFilter(params.get('view')||data?.view?.filter);
}
function writeLinkView(replace=false,panel=$('filters-dialog').open){
 const params=new URLSearchParams({view:filter,sort:order});
 if(totalsMode==='charges')params.set('totals','charges');
 if(kindFilter!=='all')params.set('type',kindFilter);
 if(dateFrom)params.set('from',dateFrom);if(dateTo)params.set('to',dateTo);
 if(panel)params.set('panel','filters');
 history[replace?'replaceState':'pushState'](null,'',location.pathname+location.search+'#'+token+'&'+params);
 linkedView=true;
}
readLinkView();
addEventListener('popstate',()=>{readLinkView();if(data){restoreFilterPanel();updateTotals();renderRows();}});
function effectiveFilter(){return filter;}
function normalizeFilter(value){return ['all','unassigned','ignored',...people].includes(value)?value:'unassigned';}
function syncViewControls(){
 const current=effectiveFilter();
 for(const b of document.querySelectorAll('[data-filter]')){const active=b.dataset.filter===current;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
 $('sort-order').value=order;pickers['sort-order'].sync();
 const chips=$('active-filters');chips.replaceChildren();
 function chip(label,remove){const b=el('button',label);b.type='button';b.append(el('span','×','chip-close'));b.setAttribute('aria-label','Remove '+label+' filter');b.onclick=()=>{remove();writeLinkView();renderRows();queueView();};chips.append(b);}
 if(people.includes(filter))chip(title(filter),()=>{filter='all';});
 if(kindFilter!=='all')chip(kindNames[kindFilter],()=>{kindFilter='all';});
 if(dateFrom||dateTo){const year=dateFrom.slice(0,4);const label=dateFrom===year+'-01-01'&&dateTo===year+'-12-31'?year:dateFrom&&dateTo?dateFrom+' – '+dateTo:dateFrom?'From '+dateFrom:'Through '+dateTo;chip(label,()=>{dateFrom='';dateTo='';});}
 const count=chips.children.length;
 $('filter-count').textContent=count;$('filter-count').hidden=!count;
 if(count||$('search').value){const clear=el('button','Clear all','clear-all');clear.id='clear-filters';clear.onclick=()=>{kindFilter='all';dateFrom='';dateTo='';filter='all';$('search').value='';writeLinkView();renderRows();queueView();};chips.append(clear);}
 chips.hidden=!chips.children.length;
}

function setPicker(id,value){$(id).value=value;pickers[id].sync();}
function showFilterPanel(navigate=true){
 if(!data)return;
 const period=$('filter-period');period.replaceChildren(new Option('All dates','all'));
 for(const year of [...new Set(data.rows.map(r=>r.date.slice(0,4)))].sort().reverse())period.add(new Option(year,year));
 period.add(new Option('Custom dates','custom'));
 setPicker('filter-assignment',filter);setPicker('filter-kind',kindFilter);
 const year=dateFrom.slice(0,4),fullYear=dateFrom===year+'-01-01'&&dateTo===year+'-12-31'&&[...period.options].some(o=>o.value===year);
 setPicker('filter-period',fullYear?year:dateFrom||dateTo?'custom':'all');
 $('date-from').value=dateFrom;$('date-to').value=dateTo;$('custom-dates').hidden=period.value!=='custom';$('filter-error').hidden=true;
 if(!$('filters-dialog').open)$('filters-dialog').showModal();
 if(navigate)writeLinkView(false,true);
 updateFilterPreview();
}
function closeFilterPanel(navigate=true){
 $('filters-dialog').close();$('open-filters').focus({preventScroll:true});
 if(navigate)writeLinkView(true,false);
}
function restoreFilterPanel(){if(linkParams().get('panel')==='filters'){if(!$('filters-dialog').open)showFilterPanel(false);}else if($('filters-dialog').open)closeFilterPanel(false);}
function matchesView(r,assignment,kind,from,to,search){
 const collecting=totalsMode==='collect',entry=collecting?StatementReconciliation.collectionForRow(r):null;
 const match=assignment==='all'||assignment==='ignored'&&r.ignored||assignment==='unassigned'&&(collecting?entry.unassigned!==0:!r.ignored&&!r.allocation)||people.includes(assignment)&&(collecting?(entry.allocation?.[assignment]??0)!==0:!r.ignored&&(r.allocation?.[assignment]??0)!==0);
 return match&&(kind==='all'||r.kind===kind)&&(!from||r.date>=from)&&(!to||r.date<=to)&&(!search||`${r.description} ${r.date} ${r.note} ${r.collectionNote||''} ${money(r.amountCents)}`.toLowerCase().includes(search));
}
function updateFilterPreview(){
 const from=$('date-from').value,to=$('date-to').value,invalid=!!(from&&to&&from>to);
 $('filter-error').hidden=!invalid;$('filter-error').textContent=invalid?'Choose an end date on or after the start date.':'';$('apply-filters').disabled=invalid;
 const count=data.rows.filter(r=>matchesView(r,$('filter-assignment').value,$('filter-kind').value,from,to,$('search').value.toLowerCase().trim())).length;
 $('apply-filters').textContent=`Show ${count} ${count===1?'transaction':'transactions'}`;
}
function updateTotals(){
 const math=StatementReconciliation.calculate(data),chargeMode=totalsMode==='charges';
 const totals={...(chargeMode?math.personCharges:math.personCollection),unassigned:chargeMode?math.chargeUnassigned:math.collectionUnassigned};let assigned=0,ignored=0,ignoredAmount=0;
 for(const r of data.rows){if(r.ignored){ignored++;ignoredAmount+=r.amountCents;continue;}if(r.allocation)assigned++;}
 for(const [p,n] of Object.entries(totals))$(p+'-total').textContent=money(n);
 renderReconciliation(math);
 $('ignored-summary').hidden=!ignored;$('ignored-summary').textContent=chargeMode?`${ignored} ignored ${ignored===1?'item':'items'} · ${money(ignoredAmount)} excluded from person totals. Restore them from Ignored.`:`${ignored} ignored original ${ignored===1?'entry':'entries'} · ${money(ignoredAmount)}. To collect applies saved prior splits; other excluded amounts remain unassigned.`;
 $('progress').textContent=assigned+ignored===data.rows.length?(ignored?'All remaining items assigned':'All items assigned'):`${data.rows.length-assigned-ignored} ${data.rows.length-assigned-ignored===1?'item':'items'} left to assign`;
 $('progress-bar').max=data.rows.length;$('progress-bar').value=assigned+ignored;saved();
}
function renderReconciliation(math){
 const chargeMode=totalsMode==='charges',csv=data.sourceType==='csv',hasLaterPayments=csv&&data.rows.some(row=>row.page===0),ready=math.collectionReady&&!csv&&!pending.size&&!failures.size&&!saveWarning;
 $('totals-title').textContent=chargeMode?'Purchase history':ready?'To collect':'To collect · provisional';
 $('unassigned-label').textContent=chargeMode?'Unassigned':'Unassigned adjustments';
 $('totals-help').textContent=chargeMode?'This period’s purchases, refunds, fees and interest, split by person. Prior balances and card payments stay in the statement reconciliation below.':csv?'Payments reduce the assigned shares. This CSV has no opening balance; confirm the issuer balance before requesting money.':'What remains after the prior split and allocated card payments. Purchases stay in their original history. Resolve unassigned adjustments before making final payment requests.';
 const params=linkParams();
 for(const [id,mode] of [['charges-view','charges'],['balances-view','collect']]){
  const p=new URLSearchParams(params);if(mode==='charges')p.set('totals','charges');else p.delete('totals');
  const link=$(id);link.href=location.pathname+location.search+'#'+token+(p.size?'&'+p:'');
  if(mode===totalsMode)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 }
 const equation=$('statement-equation');equation.replaceChildren();
 for(const [label,amount] of [['New charges & refunds',math.charges],[csv?'Opening balance not provided':'Carried balance',csv&&!data.rows.some(r=>r.kind==='opening')?null:math.opening],['Card payments',math.payments],[csv?(hasLaterPayments?'Net reviewed activity':'Net imported activity'):'Statement balance',data.balanceCents]]){
  const card=el('div',undefined,'equation-item');card.append(el('span',label),el('strong',amount===null?'—':money(amount)));equation.append(card);
 }
 $('statement-math-status').textContent=math.importMatches?csv?'Imported activity arithmetic matches':'Statement arithmetic matches':'Imported amounts need review';
 $('statement-math-help').textContent=csv?'The reviewed activity includes payments and refunds. No opening balance was provided; this is not the issuer’s current balance.':'New charges + carried balance + card payments = statement balance. Older charges stay with their original statement. Paying the card does not by itself mean someone has reimbursed you.';
 const context=data.rows.filter(r=>r.kind==='opening'&&(r.collectionNote||r.note)).map(r=>r.collectionNote||r.note).join('\n');
 $('prior-context').textContent=context;$('prior-context').hidden=!context;
 if(chargeMode){
  $('allocation-check').classList.remove('needs-review');
  const assigned=Object.values(math.personCharges).reduce((a,b)=>a+b,0);
  $('allocation-check').textContent=math.invalidSplits?'A saved split needs review.':math.chargeUnassignedCount?`${math.chargeUnassignedCount} charge ${math.chargeUnassignedCount===1?'item still needs':'items still need'} a label · ${money(math.chargeUnassigned)} net unassigned. Assigned ${money(assigned)} + unassigned ${money(math.chargeUnassigned)} + ignored charges ${money(math.chargeIgnored)} = ${money(math.charges)}.`:`Charge review complete. Assigned ${money(assigned)} + ignored charges ${money(math.chargeIgnored)} = ${money(math.charges)}. This is spending after refunds, before card payments.`;
 }else{
  const count=math.collectionUnassignedCount;
  let summary;
  if(pending.size||failures.size||saveWarning) summary='Finish saving before collecting.';
  else if(math.invalidSplits||!math.importMatches) summary='Review the statement totals before collecting.';
  else if(count) summary=`${count} ${count===1?'item':'items'} to assign · ${money(math.collectionUnassigned)} net unassigned`;
  else if(csv) summary='All items assigned. Confirm the issuer balance before collecting.';
  else summary=`Ready to collect · ${money(data.balanceCents)}`;
  $('allocation-check').textContent=summary;
  $('allocation-check').classList.toggle('needs-review',!ready);
 }
}
for(const [id,mode] of [['charges-view','charges'],['balances-view','collect']])$(id).addEventListener('click',event=>{
 if(event.button||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 event.preventDefault();totalsMode=mode;writeLinkView();updateTotals();renderRows();
});
function renderRowAssignment(item,r,label){
 const split=label==='split';
 item.classList.toggle('is-split',split);
 item.querySelector('.row-actions').hidden=split;
 const summary=item.querySelector('.split-text');
 summary.hidden=!split;
 const edit=item.querySelector('.edit-row');
 edit.textContent=split?'Edit split':'Split / note';
 summary.replaceChildren();
 if(!split)return;
 for(const person of people){
  const amount=r.allocation[person];
  if(!amount)continue;
  const share=el('div');
  share.append(el('dt',title(person)),el('dd',money(amount)));
  summary.append(share);
 }
}
function updateRow(r){
 const item=[...$('transactions').querySelectorAll('.row')].find(n=>n.dataset.id===r._id);if(!item)return;
 const label=allocationLabel(r);item.classList.toggle('saving',pending.has(r._id));item.classList.toggle('ignored',!!r.ignored);
 const ignore=item.querySelector('.ignore-row');ignore.textContent=r.ignored?'Restore row':'Ignore row';ignore.setAttribute('aria-pressed',String(!!r.ignored));ignore.disabled=needsRefresh.has(r._id);item.querySelector('.ignored-badge').hidden=!r.ignored;
 for(const b of item.querySelectorAll('[data-label]')){b.setAttribute('aria-pressed',String(label===b.dataset.label));b.title=label===b.dataset.label?'Click again to clear this label':'Assign to '+title(b.dataset.label);b.disabled=!!r.ignored||needsRefresh.has(r._id);}
 item.querySelector('.edit-row').disabled=!!r.ignored||pending.has(r._id)||needsRefresh.has(r._id);
 const clear=item.querySelector('.clear-row');clear.hidden=!r.allocation;clear.disabled=!!r.ignored||needsRefresh.has(r._id);
 renderRowAssignment(item,r,label);
 item.querySelector('summary').textContent=r.note?'Details · Note added':'Details';
 const note=item.querySelector('.row-note');note.hidden=!r.note;note.textContent=r.note;
}

function clearReview(){++request;for(const entry of pending.values())entry.resolve(false);pending.clear();needsRefresh.clear();failures.clear();closePdf();data=null;sharedViewVersion=null;desiredView=null;clearTimeout(viewTimer);$('review').hidden=true;$('balance').hidden=true;$('copy-link').hidden=true;$('transactions').replaceChildren();if(pdfUrl)URL.revokeObjectURL(pdfUrl);pdfUrl=null;StatementPdf.reset();$('pdf-open').removeAttribute('href');$('edit-dialog').close();editing=null;}
async function refresh(silent=false){if(openingReplacement||pending.size||editing||viewSaving||desiredView)return;const seq=++request;try{const value=await call('query','review',{token});if(seq!==request||pending.size||editing||viewSaving||desiredView)return;if(value.replaced){openingReplacement=true;clearReview();void manager(true);return;}const oldRows=new Map((data?.rows||[]).map(r=>[r._id,r]));const sameList=data&&data.rows.length===value.rows.length&&value.rows.every(r=>oldRows.has(r._id));value.rows=value.rows.map(r=>{const old=oldRows.get(r._id);if(old){delete old.allocation;delete old.ignored;delete old.collectionAllocation;delete old.collectionNote;Object.assign(old,r);return old;}return r;});const viewChanged=sharedViewVersion!==(value.viewVersion??0);data=value;if(viewChanged){sharedViewVersion=value.viewVersion??0;if(!linkedView||sameList){filter=normalizeFilter(value.view?.filter);if(linkedView)writeLinkView(true);}$('search').value=value.view?.search||'';}needsRefresh.clear();$('status').textContent='';syncViewControls();if(sameList&&!viewChanged&&filter==='all'&&!$('search').value){updateTotals();data.rows.forEach(updateRow);}else render();}catch(e){if(seq!==request)return;if(/unavailable/.test(e.message)){clearReview();$('status').textContent='This statement link is unavailable. Ask John for a current link.';}else if(!silent||!data){$('status').textContent='Could not load the statement. Check your connection, then reload this page.';}else{saveWarning='Could not refresh. Displaying the last loaded version.';saved();}}}
function allocationLabel(row){if(!row.allocation)return null;return people.find(p=>row.allocation[p]===row.amountCents&&people.filter(x=>x!==p).every(x=>(row.allocation[x]??0)===0))||'split';}
function render(){
 $('review').hidden=false;$('balance').hidden=false;$('copy-link').hidden=false;$('title').textContent=data.title;$('period').textContent=data.period;$('balance-amount').textContent=money(data.balanceCents);$('due-date').textContent=data.dueDate?'Due '+new Date(data.dueDate+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'Due date not provided';
 const hasLaterPayments=data.sourceType==='csv'&&data.rows.some(row=>row.page===0);
 $('balance-label').textContent=data.sourceType==='csv'?(hasLaterPayments?'Net reviewed activity':'Net imported activity'):'Statement balance';
 if(hasLaterPayments)$('period').textContent+=' · Includes later payments';
 $('show-pdf').textContent=data.sourceType==='csv'?'Download source CSV ↗':'View statement ↗';
 $('reconciliation-help').textContent=data.sourceType==='csv'?'Totals allocate the imported activity only. The CSV provides no opening balance, so these are not verified current balances. Unassigned items are never assumed to belong to John.':'Charge allocations show this period’s spending after refunds. Balance allocations additionally include assigned opening balances and payments. Ignored rows still count toward the issuer’s statement, even when excluded from person totals. Unassigned items are never assumed to belong to John.';
 updateTotals();
 const kinds={opening:'Opening balance',purchase:'Purchases',credit:'Credits & adjustments',payment:'Card payments',fee:'Fees',interest:'Interest'};
 $('breakdown').replaceChildren();for(const [kind,label] of Object.entries(kinds)){const sum=data.rows.filter(r=>r.kind===kind).reduce((s,r)=>s+r.amountCents,0);if(!sum)continue;const n=el('div',undefined,'breakdown-row');n.append(el('span',label),el('strong',money(sum)));$('breakdown').append(n);}
 const sum=data.rows.reduce((s,r)=>s+r.amountCents,0);$('reconciled').textContent=sum===data.balanceCents?(hasLaterPayments?'Reviewed amounts match':'Imported amounts match'):'Amounts need review';
 renderRows();restoreFilterPanel();
}
function renderRows(){
 syncViewControls();
 const root=$('transactions');root.replaceChildren();const search=$('search').value.toLowerCase().trim(),current=effectiveFilter();
 const rows=data.rows.filter(r=>matchesView(r,current,kindFilter,dateFrom,dateTo,search));
 rows.sort((a,b)=>(order==='amount'?Math.abs(b.amountCents)-Math.abs(a.amountCents):order==='oldest'?a.date.localeCompare(b.date):b.date.localeCompare(a.date))||a.page-b.page||a._id.localeCompare(b._id));
 $('result-count').textContent=`${rows.length} of ${data.rows.length} · ${money(rows.reduce((sum,r)=>sum+r.amountCents,0))} net`;
 const groups=[['purchase','Purchases',''],['credit','Credits & adjustments',data.sourceType==='csv'?'Assign refunds to the person whose purchase they offset.':'Assign the rent adjustment to the same person as the corresponding rent charge if it offsets that charge.'],['fee','Fees',''],['interest','Interest',''],['opening','Opening balance','Allocate the carried balance based on the previous month’s split.'],['payment','Card payments','Assign payments to the share they paid down. They reduce the amount still owed.']];
 if(order!=='type'){for(const r of rows)root.append(row(r));}
 else for(const [kind,label,help] of groups){const group=rows.filter(r=>r.kind===kind);if(!group.length)continue;const heading=el('div',undefined,'group-heading');heading.append(el('h2',label),el('span',`${group.length} ${group.length===1?'item':'items'} · ${money(group.reduce((s,r)=>s+r.amountCents,0))}`));root.append(heading);if(help)root.append(el('p',help,'group-help'));for(const r of group)root.append(row(r));}
 if(!rows.length)root.append(el('p',current==='unassigned'&&!search&&kindFilter==='all'&&!dateFrom&&!dateTo?(data.rows.some(r=>r.ignored)?'All remaining items are assigned. Choose Ignored to restore excluded rows.':'All items are assigned. Choose All items to review them.'):'No items match this view.','empty'));
}
function merchantName(description){
 // Display-only shortening. The exact imported description stays in Details and export.
 const known=[[/^Wellhub\b/i,'Wellhub'],[/^OURARING\b/i,'Oura'],[/^STARBUCKS\b/i,'Starbucks'],[/^BJS WHOLESALE\b/i,"BJ’s Wholesale"],[/^TRADER JOE[ ’]?S\b/i,'Trader Joe’s'],[/^WHOLEFDS\b/i,'Whole Foods']];
 for(const [pattern,name] of known)if(pattern.test(description))return name;
 return description.replace(/^TST\*\s*/i,'').split(/\s+\d{1,6}\s+(?=[A-Za-z])|\s+\d{7,}\b/)[0].trim()||description;
}
function row(r){
 const item=el('article',undefined,'row'+(r.ignored?' ignored':''));item.dataset.id=r._id;
 const top=el('div',undefined,'row-top'),heading=el('div'),amount=el('div',money(r.amountCents),'amount'+(r.amountCents<0?' negative':''));
 heading.append(el('h3',merchantName(r.description),'merchant'),el('div',new Date(r.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}),'date'));top.append(heading,amount);item.append(top);const badge=el('p',r.collectionAllocation?'Prior split recorded · original entry ignored':'Ignored · excluded from person assignments','ignored-badge');badge.hidden=!r.ignored;item.append(badge);
 const actions=el('div',undefined,'row-actions'),label=allocationLabel(r);
 for(const p of people){const b=el('button',title(p),'label-button');b.dataset.label=p;b.setAttribute('aria-pressed',String(label===p));b.title=label===p?'Click again to clear this label':'Assign to '+title(p);b.setAttribute('aria-label',`Assign ${r.description} to ${title(p)}`);b.disabled=!!r.ignored||needsRefresh.has(r._id);b.onclick=()=>saveRow(r,allocationLabel(r)===p?null:Object.fromEntries(people.map(k=>[k,k===p?r.amountCents:0])),r.note);actions.append(b);}
 const ignore=el('button',r.ignored?'Restore row':'Ignore row','quiet ignore-row');ignore.setAttribute('aria-pressed',String(!!r.ignored));ignore.disabled=needsRefresh.has(r._id);ignore.onclick=()=>saveRow(r,r.allocation,r.note,false,!r.ignored);
 item.append(actions);
 const split=el('dl',undefined,'split-text');split.setAttribute('aria-label','Split amounts');item.append(split);
 const details=el('details',undefined,'charge-details');details.open=expandedRows.has(r._id);
 details.append(el('summary',r.note?'Details · Note added':'Details'));
 details.append(el('p',r.description,'full-description'));
 const secondary=el('div',undefined,'secondary-actions');
 const edit=el('button',undefined,'edit-row');edit.disabled=!!r.ignored||pending.has(r._id)||needsRefresh.has(r._id);edit.onclick=()=>openEditor(r);
 const primaryActions=el('div',undefined,'split-actions');
 primaryActions.append(edit);item.append(primaryActions);
 renderRowAssignment(item,r,label);
 {const undo=el('button','Clear label','quiet clear-row');undo.hidden=!r.allocation;undo.disabled=!!r.ignored||needsRefresh.has(r._id);undo.setAttribute('aria-label','Clear assignment for '+r.description);undo.onclick=()=>saveRow(r,null,r.note);secondary.append(undo);}
 secondary.append(ignore);
 if(r.page===0)secondary.append(el('span','Added after CSV export','muted'));
 else{const source=el('button',data.sourceType==='csv'?`CSV row ${r.page} ↗`:`PDF p. ${r.page} ↗`,'quiet source');source.onclick=()=>showPdf(r.page);secondary.append(source);}
 details.append(secondary);
 const noteText=el('p',r.note,'row-note');noteText.hidden=!r.note;details.append(noteText);
 details.addEventListener('toggle',()=>{if(!details.isConnected)return;if(details.open)expandedRows.add(r._id);else expandedRows.delete(r._id);});item.append(details);return item;
}
// Each charge has its own serial queue. The visible intent changes immediately;
// later taps replace queued intent, while acknowledged versions advance in order.
function saveRow(r,allocation,note,fromEditor=false,ignored=!!r.ignored){
 if(needsRefresh.has(r._id))return Promise.resolve(false);
 ++request;failures.delete(r._id);saveWarning='';
 let entry=pending.get(r._id);
 if(!entry){let resolve;const done=new Promise(r=>resolve=r);entry={row:r,confirmed:{allocation:r.allocation,ignored:!!r.ignored,note:r.note,version:r.version},revision:0,done,resolve,fromEditor,running:false};pending.set(r._id,entry);}
 entry.desired={allocation:allocation||undefined,ignored,note:note.trim()};entry.revision++;
 Object.assign(r,entry.desired);updateRow(r);updateTotals();
 if(!entry.running){entry.running=true;void flushRow(entry);}
 return entry.done;
}
async function flushRow(entry){
 const r=entry.row;
 while(pending.get(r._id)===entry){
  const revision=entry.revision,desired={...entry.desired};
  try{
   const result=await call('mutation','save',{token,id:r._id,expectedVersion:entry.confirmed.version,allocation:desired.allocation||null,ignored:desired.ignored,note:desired.note});
   if(pending.get(r._id)!==entry)return;
   entry.confirmed={...desired,version:result.version};r.version=result.version;
   if(revision!==entry.revision)continue;
   pending.delete(r._id);entry.resolve(true);updateRow(r);updateTotals();
   // Keep rapid taps stable until saves finish, then remove completed work from the queue.
   if(!pending.size&&!editing&&(filter!=='all'||$('search').value))renderRows();
  }catch(e){
   if(pending.get(r._id)!==entry)return;
   Object.assign(r,entry.confirmed);pending.delete(r._id);needsRefresh.add(r._id);
   const message=errorText(e);failures.set(r._id,message);
   if(entry.fromEditor)$('edit-error').textContent=message;
   entry.resolve(false);
   if(/unavailable/.test(e.message)){clearReview();$('status').textContent='This statement link is unavailable.';return;}
   updateRow(r);updateTotals();
  }
 }
 // Read after an uncertain write before accepting a retry with an old version.
 if(!pending.size&&needsRefresh.size&&!editing)void refresh(true);
}
function openEditor(r){editing=r;$('edit-description').textContent=r.description;$('edit-amount').textContent='Total: '+money(r.amountCents);for(const p of people)$('split-'+p).value=r.allocation?((r.allocation[p]??0)/100).toFixed(2):'';$('edit-note').value=r.note;$('edit-error').textContent='';$('edit-dialog').showModal();}
function closeEditor(){if(editing&&pending.has(editing._id))return;$('edit-dialog').close();editing=null;refresh(true);}
$('edit-close').onclick=closeEditor;$('edit-dialog').addEventListener('cancel',e=>{e.preventDefault();closeEditor();});
$('edit-form').onsubmit=async e=>{e.preventDefault();if(!editing)return;let allocation=null;const values=people.map(p=>$('split-'+p).value.trim());if(values.some(Boolean)){allocation={};for(let i=0;i<people.length;i++){const raw=values[i]||'0';if(!/^-?\d+(\.\d{1,2})?$/.test(raw)){$('edit-error').textContent='Enter dollar amounts with up to two decimal places.';return;}const [whole,decimal='']=raw.replace('-','').split('.');allocation[people[i]]=(Number(whole)*100+Number(decimal.padEnd(2,'0')))*(raw.startsWith('-')?-1:1);}if(Object.values(allocation).some(n=>!Number.isSafeInteger(n)||(editing.amountCents>=0?n<0:n>0))||Object.values(allocation).reduce((s,n)=>s+n,0)!==editing.amountCents){$('edit-error').textContent='The split must add up to '+money(editing.amountCents)+', with the same sign.';return;}}
 $('edit-save').disabled=true;$('edit-close').disabled=true;const ok=await saveRow(editing,allocation,$('edit-note').value,true);$('edit-save').disabled=false;$('edit-close').disabled=false;if(ok)closeEditor();};
async function downloadSource(){
 const button=$('show-pdf');button.disabled=true;
 try{const res=await fetch(FILE,{headers:{'X-Statement-Token':token},cache:'no-store',signal:AbortSignal.timeout(20000)});if(!res.ok)throw Error('Unavailable');const blob=await res.blob();const url=URL.createObjectURL(blob),link=el('a');link.href=url;link.download=data.sourceName||'activity.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch{$('status').textContent='Could not download the source CSV. Try again.';}finally{button.disabled=false;}
}
async function showPdf(page=1){if(data.sourceType==='csv'){await downloadSource();return;}$('pdf-panel').hidden=false;if(matchMedia('(max-width:700px)').matches&&!$('pdf-dialog').open){$('pdf-dialog').append($('pdf-panel'));$('pdf-dialog').showModal();}else if(!$('pdf-dialog').open&&innerWidth<1050)$('pdf-panel').scrollIntoView({block:'start'});$('pdf-status').textContent='Loading original PDF…';try{if(!pdfUrl){if(!pdfLoading)pdfLoading=(async()=>{const res=await fetch(FILE,{headers:{'X-Statement-Token':token},cache:'no-store',signal:AbortSignal.timeout(20000)});if(!res.ok||!res.headers.get('content-type')?.includes('application/pdf'))throw Error('PDF unavailable');const blob=await res.blob();await StatementPdf.load(await blob.arrayBuffer());return URL.createObjectURL(blob);})();pdfUrl=await pdfLoading;}
 $('pdf-open').href=`${pdfUrl}#page=${page}`;$('pdf-open').hidden=false;await StatementPdf.show(page);$('pdf-status').textContent='Original statement · All pages included';
 }catch(e){console.warn('Statement PDF preview:',e?.message||'Load failed');$('pdf-status').textContent='Could not load the PDF. Tap “View statement” to retry.';}finally{pdfLoading=null;}}
function closePdf(){ $('pdf-panel').hidden=true; if($('pdf-dialog').open)$('pdf-dialog').close();pdfHome.append($('pdf-panel'));}
$('show-pdf').onclick=()=>showPdf();$('close-pdf').onclick=closePdf;
$('pdf-dialog').addEventListener('cancel',e=>{e.preventDefault();closePdf();});
$('copy-link').onclick=async()=>{try{await navigator.clipboard.writeText(location.href);$('copy-link').textContent='Link copied';setTimeout(()=>$('copy-link').textContent='Copy review link',2000);}catch{$('status').textContent='Copy the full address from your browser to share this review.';}};
function queueView(delay=0){
 if(!data)return;
 ++request;++viewRevision;desiredView={filter,search:$('search').value};clearTimeout(viewTimer);
 $('view-status').classList.remove('error');$('view-status').textContent='Saving view…';saved();
 if(delay)viewTimer=setTimeout(flushView,delay);else void flushView();
}
async function flushView(){
 clearTimeout(viewTimer);
 if(!data||!desiredView||viewSaving)return;
 viewSaving=true;
 try{while(data&&desiredView){
  const revision=viewRevision,view={...desiredView};
  const result=await call('mutation','saveView',{token,view});
  if(!data)return;
  data.view=result.view;data.viewVersion=result.viewVersion;sharedViewVersion=result.viewVersion;viewRetryDelay=1000;
  if(revision!==viewRevision)continue;
  desiredView=null;$('view-status').classList.remove('error');$('view-status').textContent='View saved';
 }}catch(e){
  if(!data)return;
  if(/unavailable/.test(e.message)){clearReview();$('status').textContent='This statement link is unavailable.';return;}
  $('view-status').classList.add('error');$('view-status').textContent='View could not sync. Retrying automatically…';
  viewTimer=setTimeout(flushView,viewRetryDelay);viewRetryDelay=Math.min(viewRetryDelay*2,15000);
 }finally{viewSaving=false;if(data)saved();}
}
async function syncSharedView(){
 if(!data||document.hidden||desiredView||viewSaving||viewReading||pending.size||editing)return;
 const revision=viewRevision;viewReading=true;
 try{const result=await call('query','view',{token});
  if(!data||desiredView||viewSaving||revision!==viewRevision||pending.size||editing)return;
  if(result.viewVersion!==sharedViewVersion){data.view=result.view;data.viewVersion=result.viewVersion;sharedViewVersion=result.viewVersion;filter=normalizeFilter(result.view.filter);if(linkedView)writeLinkView(true);$('search').value=result.view.search;$('view-status').textContent='View synced';renderRows();}
 }catch(e){if(/unavailable/.test(e.message)){clearReview();$('status').textContent='This statement link is unavailable.';}}
 finally{viewReading=false;}
}
for(const b of document.querySelectorAll('[data-filter]'))b.onclick=()=>{filter=b.dataset.filter;writeLinkView();renderRows();queueView();};
$('sort-order').onchange=()=>{order=$('sort-order').value;writeLinkView();renderRows();};
$('open-filters').onclick=()=>showFilterPanel();
$('close-filters').onclick=()=>closeFilterPanel();
$('filters-dialog').addEventListener('cancel',e=>{e.preventDefault();closeFilterPanel();});
let filterBackdropPress=false;
$('filters-dialog').addEventListener('pointerdown',e=>{filterBackdropPress=e.target===$('filters-dialog');});
$('filters-dialog').addEventListener('click',e=>{if(filterBackdropPress&&e.target===$('filters-dialog'))closeFilterPanel();filterBackdropPress=false;});
$('filter-period').onchange=()=>{const value=$('filter-period').value;$('custom-dates').hidden=value!=='custom';if(value==='all'){$('date-from').value='';$('date-to').value='';}else if(value!=='custom'){$('date-from').value=value+'-01-01';$('date-to').value=value+'-12-31';}updateFilterPreview();};
for(const id of ['filter-assignment','filter-kind','date-from','date-to'])$(id).addEventListener('change',updateFilterPreview);
$('reset-filter-draft').onclick=()=>{setPicker('filter-assignment','all');setPicker('filter-kind','all');setPicker('filter-period','all');$('date-from').value='';$('date-to').value='';$('custom-dates').hidden=true;updateFilterPreview();};
$('filters-form').onsubmit=e=>{e.preventDefault();updateFilterPreview();if($('apply-filters').disabled)return;filter=$('filter-assignment').value;kindFilter=$('filter-kind').value;dateFrom=$('date-from').value;dateTo=$('date-to').value;closeFilterPanel(false);writeLinkView(true,false);renderRows();queueView();};
$('search').oninput=()=>{if(data){renderRows();queueView(200);}};
$('export').onclick=()=>{const cell=(value,index)=>'"'+String(value??'').replace(index===1||index===people.length+5?/^[=+@\t\r-]/:/^[=+@\t\r]/,"'$&").replaceAll('"','""')+'"';const rows=[['Date','Description','Type','Amount',...people.map(title),'Unassigned','Note',data.sourceType==='csv'?'CSV row':'PDF page','Ignored amount'],...data.rows.map(r=>[r.date,r.description,r.kind,(r.amountCents/100).toFixed(2),...people.map(p=>r.allocation&&!r.ignored?((r.allocation[p]??0)/100).toFixed(2):''),r.allocation||r.ignored?'':(r.amountCents/100).toFixed(2),r.note,r.page||'',r.ignored?(r.amountCents/100).toFixed(2):''])];const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='statement-split.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
async function manager(replacing=false){
 $('manager').hidden=false;
 $('status').textContent=replacing?'Sign in to open the full statement.':'Sign in to see your statement library. Shared review links open without sign-in.';
 async function script(src,attributes={}){
  await new Promise((resolve,reject)=>{
   const s=document.createElement('script');s.src=src;s.crossOrigin='anonymous';
   Object.entries(attributes).forEach(([k,v])=>s.setAttribute(k,v));
   s.onload=resolve;s.onerror=reject;document.head.append(s);
  });
 }
 try{
  await script('https://clerk.john-ta.com/npm/@clerk/ui@1/dist/ui.browser.js');
  await script('https://clerk.john-ta.com/npm/@clerk/clerk-js@6/dist/clerk.browser.js',{'data-clerk-publishable-key':'pk_live_Y2xlcmsuam9obi10YS5jb20k'});
  await window.Clerk.load({ui:{ClerkUI:window.__internal_ClerkUICtor}});
  let previous=null;
  const sessionToken=async session=>{
   const auth=await session.getToken();
   try{return await session.getToken({template:'convex'})||auth;}catch{return auth;}
  };
  async function update({session}){
   if(previous===session?.id)return;
   previous=session?.id;
   const epoch=++managerEpoch;
   $('statement-list').replaceChildren();
   if(!session){
    $('status').textContent=replacing?'Sign in to open the full statement.':'Sign in to manage statement links.';
    window.Clerk.mountSignIn($('sign-in'),replacing?{forceRedirectUrl:location.href}:undefined);
    return;
   }
   window.Clerk.unmountSignIn($('sign-in'));
   try{
    const auth=await sessionToken(session);
    if(replacing){
     const replacement=await call('query','replacement',{token},auth);
     if(epoch!==managerEpoch)return;
     if(!/^[A-Za-z0-9_-]{43}$/.test(replacement.token)||replacement.token===token)throw Error('Invalid replacement.');
     const params=linkParams();
     location.replace(location.pathname+location.search+'#'+replacement.token+(params.size?'&'+params:''));
     return;
    }
    const statements=await call('query','list',{},auth);
    if(epoch!==managerEpoch)return;
    $('status').textContent=statements.length?'Only shared review links open without sign-in.':'No statements imported yet.';
    for(const s of statements){
     const card=el('article',undefined,'statement-card'),details=el('div'),actions=el('div');
     details.append(el('h2',s.title),el('p',s.period,'muted'));
     if(s.enabled){
      const a=el('a',s.replaced?'Open full statement ↗':'Open review ↗','button');
      a.href='#'+s.token;actions.append(a);
      const revoke=el('button','Disable link');
      revoke.onclick=async()=>{
       if(!confirm('Disable this statement link? Everyone using it will lose access.'))return;
       revoke.disabled=true;
       try{
        await call('mutation','revoke',{id:s._id},await sessionToken(session));
        previous=undefined;await update({session});
       }catch{
        $('status').textContent='Could not disable the link. Please try again.';
        revoke.disabled=false;
       }
      };
      actions.append(revoke);
     }else actions.append(el('span','Link disabled'));
     card.append(details,actions);$('statement-list').append(card);
    }
   }catch{
    if(epoch===managerEpoch)$('status').textContent=replacing?'Could not open the full statement. Check that you are signed in with an approved Payments account and reload.':'Sign in with an approved Payments account to see statements.';
   }
  }
  window.Clerk.addListener(update);
  await update({session:window.Clerk.session});
 }catch{$('status').textContent='Could not load sign-in. Reload this page to try again.';}
}
window.addEventListener('hashchange',()=>{if(location.hash.slice(1).split('&')[0]!==token)location.reload();});
window.addEventListener('beforeunload',e=>{if(desiredView)void flushView();if(pending.size||desiredView||viewSaving){e.preventDefault();e.returnValue='';}});
if(token){if(/^[A-Za-z0-9_-]{43}$/.test(token)){refresh();setInterval(()=>{if(!document.hidden)refresh(true);},20000);setInterval(syncSharedView,3000);document.addEventListener('visibilitychange',()=>{if(document.hidden){if(desiredView)void flushView();}else{if(desiredView)void flushView();refresh(true);void syncSharedView();}});window.addEventListener('online',()=>{if(desiredView)void flushView();refresh(true);void syncSharedView();});}else $('status').textContent='This statement link is unavailable. Ask John for a current link.';}else manager();
})();
