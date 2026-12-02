import {mkdir,readFile,realpath,rename,writeFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,relative,isAbsolute,dirname,basename,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {ConvexHttpClient} from 'convex/browser';
import {publishedText} from './feed-text.mjs';

const [command,input]=process.argv.slice(2);
if (!['report','targets','feeds','changes','import','schedule','recover'].includes(command) || ['feeds','changes','import','schedule'].includes(command) && !input)
  throw Error('Use report, targets, feeds, changes, import, schedule or recover. Provide the private input file when required.');
const root=await realpath(fileURLToPath(new URL('../../',import.meta.url)));
function outsideCheckout(path) {
  const rel=relative(root,path);
  if (!isAbsolute(rel) && !rel.startsWith('..'+(process.platform==='win32'?'\\':'/')))
    throw Error('Keep private review files outside the public checkout.');
}
const deployment='rapid-shark-565',url='https://'+deployment+'.convex.cloud';
const account=JSON.parse(await readFile(join(homedir(),'.convex/config.json'),'utf8'));
const res=await fetch('https://api.convex.dev/api/deployment/authorize_within_current_project',{
  method:'POST',headers:{Authorization:'Bearer '+account.accessToken,'Content-Type':'application/json','Convex-Client':'npm-cli-1.41.0'},
  body:JSON.stringify({selectedDeploymentName:deployment,projectSelection:{kind:'deploymentName',deploymentName:deployment}}),
  signal:AbortSignal.timeout(30000)});
if (!res.ok) throw Error('Private tracker authorization failed.');
const cred=await res.json();if(cred.url!==url || !cred.adminKey)throw Error('Unexpected deployment.');
const client=new ConvexHttpClient(url,{logger:false});
const issuer='https://clerk.john-ta.com',subject='pdp-copy-review';
client.setAdminAuth(cred.adminKey,{issuer,subject,email:'john@affil.ai',emailVerified:true,tokenIdentifier:issuer+'|'+subject});
if(command==='recover'){
  const {dailyScanStart,hasFreshCoverage,scanInChrome}=await import('./scan.mjs');
  const checkedSince=dailyScanStart();
  if(Date.now()<checkedSince)throw Error('Today’s scheduled scan window has not started.');
  const run='local-'+randomUUID();
  const call=(name,args)=>name==='scanPage'
    ? client.query('pdpCopyChecks:ownerScanPage',args)
    : client.mutation('pdpCopyChecks:ownerSubmit',{run,...args});
  if(await hasFreshCoverage(call,checkedSince))console.log('Today’s desktop and mobile scan is already complete.');
  else {
    const totals=await scanInChrome(call);
    if(!await hasFreshCoverage(call,checkedSince))throw Error('The recovery left some pages without a current scan.');
    console.log(JSON.stringify({run,totals}));
  }
} else if(command==='targets'){
  const {records}=await client.query('pdpApprovals:workspace',{});
  const targets=[];
  for(const r of records.filter(r=>!r.value.archived))targets.push({recordKey:r.key,name:r.value.name,
    ...(await client.query('pdpCopyChecks:mapping',{recordKey:r.key})||{})});
  console.log(JSON.stringify(targets));
} else if(command==='feeds'){
  const path=await realpath(input);outsideCheckout(path);
  const rows=JSON.parse(await readFile(path,'utf8'));
  if(!Array.isArray(rows)||!rows.length)throw Error('No current Affil product responses supplied.');
  let saved=0;
  for(const r of rows)try{
    const product=r.result;
    if(!product?.productId || !Array.isArray(product.promotionalTerms))throw Error('Missing Affil product response.');
    const terms=product.promotionalTerms.filter(t=>t.programProductId===r.programProductId).map(t=>({
      campaignId:t.campaignId,version:t.version,publishedAt:Date.parse(t.publishedAt),
      expiresAt:t.expiresAt===null?null:Date.parse(t.expiresAt),sourceUrl:t.dashboardUrl,bullets:t.marketingTerms.marketingBullets.map(publishedText)}));
    await client.mutation('pdpCopyChecks:syncCampaign',{recordKey:r.recordKey,productId:product.productId,
      programProductId:r.programProductId,retrievedAt:r.retrievedAt,terms,...(r.confirmRecordVersion?{confirmRecordVersion:r.confirmRecordVersion}:{})});
    saved++;
  }catch(error){console.error(r.recordKey+': '+error.message);}
  console.log('Synced '+saved+' of '+rows.length+' Affil product references.');
  if(saved!==rows.length)process.exitCode=1;
} else if(command==='schedule'){
  const path=await realpath(input);outsideCheckout(path);
  const args=JSON.parse(await readFile(path,'utf8'));
  await client.mutation('pdpCopyChecks:scheduleDailyReferences',args);
  console.log('Saved the dated PDF change.');
} else if (command==='import') {
  const path=await realpath(input);outsideCheckout(path);
  const entries=JSON.parse(await readFile(path,'utf8'));
  if (!Array.isArray(entries) || !entries.length) throw Error('Empty transcription file.');
  const {records}=await client.query('pdpApprovals:workspace',{});
  for(const entry of entries) {
    const {daily,...args}=entry;
    await client.mutation('pdpCopyChecks:saveBaseline',args);
    if(daily===true) {
      const target={recordKey:args.recordKey,device:args.device};
      const before=await client.query('pdpCopyChecks:review',target);
      if(before.dailyFile!==args.fileKey)await client.mutation('pdpCopyChecks:selectDailyReference',{...target,
        fileKey:args.fileKey,expectedFile:before.dailyFile,recordVersion:records.find(r=>r.key===args.recordKey).version});
    }
  }
  console.log('Saved '+entries.length+' verified PDF transcriptions.');
} else {
  let cursor=null;const counts={},campaignCounts={},pdfCounts={},findings=[],scanTimes=[];
  do {
    const page=await client.query('pdpCopyChecks:overview',{cursor});
    for(const r of page.rows){
      counts[r.status]=(counts[r.status]||0)+1;scanTimes.push(r.checkedAt||0);
      if(r.campaignStatus)campaignCounts[r.campaignStatus]=(campaignCounts[r.campaignStatus]||0)+1;
      if(r.pdfStatus)pdfCounts[r.pdfStatus]=(pdfCounts[r.pdfStatus]||0)+1;
      if(r.status==='match')continue;
      const target={recordKey:r.key,device:r.device};
      const report=await client.query('pdpCopyChecks:review',target);
      const params=new URLSearchParams({filter:'copy',pdp:r.key,device:r.device,check:'1'});
      if(r.fileKey && !r.followsApr)params.set('reference',r.fileKey);
      const diffRows=rows=>(rows||[]).map(d=>({kind:d.kind,approvedBullet:d.expectedNumber,liveBullet:d.liveNumber,
        approved:d.parts.filter(p=>p.side!=='live').map(p=>p.value).join(''),live:d.parts.filter(p=>p.side!=='approved').map(p=>p.value).join('')}));
      const details=diffRows(report.rows),issuerDiff=diffRows(report.campaign?.rows);
      const signature=[r.status,r.fileKey,report.error,details,r.campaignStatus,report.campaign?.sourceUrl,issuerDiff];
      if(report.apr)signature.push(report.apr.status,report.apr.display);
      const fingerprint=createHash('sha256').update(JSON.stringify(signature)).digest('hex');
      findings.push({...target,status:r.status,checkedAt:report.checkedAt,reason:report.error,fingerprint,
        link:'https://www.john-ta.com/tools/pdp-approvals/?'+params,pdfStatus:r.pdfStatus,campaignStatus:r.campaignStatus,
        campaignSource:report.campaign?.sourceUrl,...(report.apr?{apr:report.apr}:{}),...(issuerDiff.length?{issuerDiff}:{}),...(details.length?{details}:{})});
    }
    cursor=page.done?null:page.cursor;
  }while(cursor);
  if(!scanTimes.length)throw Error('No daily scan targets were returned.');
  const coverage={counts,campaignCounts,pdfCounts,oldestCheck:Math.min(...scanTimes),latestCheck:Math.max(...scanTimes)};
  if(command==='report')console.log(JSON.stringify({...coverage,findings},null,2));
  else {
    const dir=dirname(resolve(input));outsideCheckout(dir);
    await mkdir(dir,{recursive:true,mode:0o700});
    const path=join(await realpath(dir),basename(input));outsideCheckout(path);
    let previous={};try {previous=JSON.parse(await readFile(path,'utf8'));}
    catch(error){if(error.code!=='ENOENT')throw error;}
    const key=r=>r.recordKey+'|'+r.device;
    const current=Object.fromEntries(findings.map(r=>[key(r),{status:r.status,fingerprint:r.fingerprint}]));
    const changes=findings.filter(r=>previous[key(r)]?.fingerprint!==r.fingerprint);
    const cleared=Object.keys(previous).filter(k=>!(k in current));
    if(process.argv.includes('--record')) {
      const temporary=path+'.'+randomUUID();await writeFile(temporary,JSON.stringify(current),{flag:'wx',mode:0o600});
      await rename(temporary,path);
    }
    console.log(JSON.stringify({...coverage,changes,cleared},null,2));
  }
}
