(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.StandupRevenueModel=api;})(typeof window==='object'?window:globalThis,()=>{
 const amounts=['compliance','chase','bofa','bofaMonthly','bilt','nextcard'];
 const counts=['chaseCount','bofaCount','biltCount','nextcardSubscriptions'];
 const fields=[...amounts,...counts];
 const empty=()=>Object.fromEntries(fields.map(key=>[key,null]));
 const comma=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n);
 const formatMoney=(cents,precise=false)=>{
  if(cents===null)return 'Not entered';
  const thousands=Math.abs(cents)>=100000;
  return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:thousands?0:cents%100?2:0,maximumFractionDigits:thousands?(precise?5:1):2}).format(cents/(thousands?100000:100))+(thousands?'k':'');
 };
 const money=cents=>formatMoney(cents);
 // Editable fields must round-trip every cent, even when summaries are rounded.
 const exactMoney=cents=>formatMoney(cents,true);
 function parse(raw,count=false){
  const str=String(raw??'').replace(/[,$\s]/g,'');if(!str)return null;
  let value;
  if(count){if(!/^\d+$/.test(str))throw Error('Use a whole number for counts.');value=Number(str);}
  else{
   const match=/^(\d+)(?:\.(\d*))?([kK])?$/.exec(str),places=match?.[3]?5:2;
   if(!match||(match[2]||'').length>places)throw Error('Use a dollar amount, such as 27k, 27,000 or 27,000.50.');
   value=Number(match[1])*(10**places)+Number((match[2]||'').padEnd(places,'0'));
  }
  if(!Number.isSafeInteger(value)||value>(count?100000000:1000000000000))throw Error('That number is too large.');return value;
 }
 const total=v=>amounts.reduce((sum,key)=>sum+(v[key]??0),0);
 const bofa=v=>(v.bofa??0)+(v.bofaMonthly??0);
 const acquisitions=v=>(v.chase??0)+bofa(v)+(v.bilt??0);
 const daysInMonth=date=>new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0)).getUTCDate();
 // Moving the calendar follows the standup date. Land on the last day of
 // a finished period, or today when returning to the current period.
 function periodDate(date,step,annual,today){
  const end=new Date(date+'T12:00:00Z');
  if(annual)end.setUTCFullYear(end.getUTCFullYear()+step,11,31);
  else end.setUTCMonth(end.getUTCMonth()+step+1,0);
  const last=end.toISOString().slice(0,10);
  return last.slice(0,annual?4:7)===today.slice(0,annual?4:7)?today:last;
 }
 function sourceTotals(rows){
  return [
   {label:'Compliance',read:v=>v.compliance},
   {label:'Acquisition commissions',read:v=>[v.chase,v.bofa,v.bofaMonthly,v.bilt].some(n=>n!=null)?acquisitions(v):null},
   {label:'nextcard',read:v=>v.nextcard},
  ].map(({label,read})=>{
   const amounts=rows.map(row=>read(row.values)).filter(n=>n!=null);
   return {label,cents:amounts.length?amounts.reduce((sum,n)=>sum+n,0):null};
  });
 }
 function annualSummary(rows){
  const totalCents=rows.reduce((sum,row)=>sum+row.totalCents,0);
  const best=rows.reduce((top,row)=>!top||row.totalCents>top.totalCents?row:top,null);
  return {totalCents,averageCents:rows.length?Math.round(totalCents/rows.length):null,best,sources:sourceTotals(rows)};
 }
 function monthEndForecast(rows,record,target){
  // Snapshots are cumulative. Only the change in variable revenue sets the pace.
  const month=record.date.slice(0,7);
  const first=rows.find(row=>row.date.startsWith(month)&&row.date<record.date);
  const day=Number(record.date.slice(8)),lastDay=daysInMonth(record.date);
  const remaining=lastDay-day;
  if(!first||remaining<=0)return null;
  const elapsed=day-Number(first.date.slice(8));
  const fixed=row=>(row.values.compliance??0)+(row.values.bofaMonthly??0);
  const variable=row=>row.totalCents-fixed(row);
  const pace=(variable(record)-variable(first))/elapsed;
  const projectedCents=Math.max(fixed(record),Math.round(record.totalCents+pace*remaining));
  return {
   date:month+'-'+lastDay, start:first.date, projectedCents,
   dailyCents:Math.round(pace),
   neededCents:target>record.totalCents?Math.ceil((target-record.totalCents)/remaining):null
  };
 }
 const dateLabel=date=>new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
 const reportCount=value=>value===null?'Not entered':comma(value);
 function slackItems(v){return [
  {text:'Compliance: '+money(v.compliance)},
  {text:'Acquisition commissions: '+money(acquisitions(v)),children:[
   {text:'Chase: '+reportCount(v.chaseCount)+' ('+money(v.chase)+')'},
   {text:'BOFA: '+money(bofa(v)),children:[
    {text:'Acquisitions: '+reportCount(v.bofaCount)+' ('+money(v.bofa)+')'},
    {text:'Monthly payment: '+money(v.bofaMonthly)},
   ]},
   {text:'Bilt: '+reportCount(v.biltCount)+(v.bilt===null?'':' ('+money(v.bilt)+')')},
  ]},
  {text:'nextcard: '+reportCount(v.nextcardSubscriptions)+' subscriptions ('+money(v.nextcard)+')'},
 ];}
 const reportDate=date=>new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'2-digit',day:'2-digit',year:'numeric'});
 function slack(date,v,target){
  const list=(items,depth=0)=>items.map(item=>'  '.repeat(depth)+'• '+item.text+(item.children?'\n'+list(item.children,depth+1):'')).join('\n');
  return reportDate(date)+':\n\nRevenue: '+money(total(v))+' MTD'+(target!==null?' (target: '+money(target)+')':'')+'\n'+list(slackItems(v));
 }
 function slackHtml(date,v,target){
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const list=items=>'<ul>'+items.map(item=>'<li>'+escape(item.text)+(item.children?list(item.children):'')+'</li>').join('')+'</ul>';
  return '<p><strong>'+escape(reportDate(date))+':</strong></p>'+
   '<p><strong>Revenue: '+escape(money(total(v)))+' MTD</strong>'+(target!==null?' (target: '+escape(money(target))+')':'')+'</p>'+list(slackItems(v));
 }
 return {amounts,counts,fields,empty,comma,money,exactMoney,parse,total,bofa,acquisitions,daysInMonth,monthEndForecast,periodDate,annualSummary,sourceTotals,dateLabel,slack,slackHtml};
});
