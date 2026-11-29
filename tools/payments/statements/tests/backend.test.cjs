const {test,before}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const path=require('node:path');const esbuild=require('esbuild');let api;
const token='a'.repeat(43),otherToken='b'.repeat(43);
before(async()=>{const result=await esbuild.build({entryPoints:[path.join(__dirname,'../../../../convex/statements.ts')],bundle:true,write:false,platform:'node',format:'cjs',plugins:[{name:'test',setup(build){build.onResolve({filter:/\.\/_generated\/server$/},()=>({path:'server',namespace:'test'}));build.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const query=x=>x, mutation=x=>x, internalQuery=x=>x, internalMutation=x=>x;'}));}}]});const module={exports:{}};vm.runInNewContext(result.outputFiles[0].text,{module,exports:module.exports,require,process:{env:{CARD_PAYMENTS_WORKSPACE_OWNER:'owner',CARD_PAYMENTS_ALLOWED_EMAIL:'owner@example.com'}},console,TextEncoder,TextDecoder});api=module.exports;});
function fixture(identity=null){const tables={paymentStatements:[{_id:'s1',owner:'owner',token,enabled:true,title:'Sample',period:'Sample period',dueDate:'2026-10-12',balanceCents:7000,storageId:'private-file',fingerprint:'old'},{_id:'s2',owner:'other',token:otherToken,enabled:true}],paymentStatementRows:[{_id:'r1',statementId:'s1',date:'2026-09-01',description:'Test merchant',kind:'purchase',page:1,order:0,amountCents:10000,version:0,note:''},{_id:'r2',statementId:'s1',date:'2026-09-02',description:'Test refund',kind:'credit',page:2,order:1,amountCents:-3000,version:0,note:''},{_id:'r3',statementId:'s2',amountCents:5000,version:0,note:''}]};let seq=0;const ctx={auth:{getUserIdentity:async()=>identity},db:{system:{get:async()=>({contentType:'application/pdf',size:500})},query(table){const filters=[];const q={eq(k,v){filters.push(r=>r[k]===v);return q;}};const b={withIndex(_,fn){fn(q);return b;},async collect(){return tables[table].filter(r=>filters.every(f=>f(r)));},async unique(){const rows=await b.collect();assert.ok(rows.length<=1);return rows[0]||null;}};return b;},async get(id){return Object.values(tables).flat().find(r=>r._id===id)||null;},async patch(id,data){const row=await ctx.db.get(id);for(const[k,v]of Object.entries(data)){if(v===undefined)delete row[k];else row[k]=v;}},async insert(table,data){const id='new'+(++seq);tables[table].push({_id:id,...data});return id;}}};return {tables,ctx,run:(name,args={})=>api[name].handler(ctx,args)};}
const assign={token,id:'r1',expectedVersion:0,allocation:{parents:10000,john:0,other:0},note:''};
test('only owners can carry a previous split; credits stay residual and source rows and labels are preserved',async()=>{
 const f=fixture({email:'owner@example.com',emailVerified:true});
 const r=f.tables.paymentStatementRows[0];r.kind='opening';r.amountCents=9950;r.ignored=true;
 const args={id:'r1',expectedVersion:0,allocation:{parents:6000,john:4000,other:0},note:'Prior split; unassigned credit remains separate.'};
 await assert.rejects(fixture().run('setCarryover',args),/not authorized/);
 await assert.rejects(f.run('setCarryover',{...args,id:'r3'}),/not found/);
 await assert.rejects(f.run('setCarryover',{...args,id:'r2'}),/opening balance/);
 await assert.rejects(f.run('setCarryover',{...args,allocation:{parents:1.5,john:0,other:0}}),/Invalid prior split/);
 await f.run('setCarryover',args);
 assert.equal(r.collectionAllocation.john,4000);assert.equal(r.amountCents,9950);assert.equal(r.ignored,true);assert.equal(r.allocation,undefined);
 assert.equal(r.amountCents-Object.values(r.collectionAllocation).reduce((a,b)=>a+b,0),-50);
 await assert.rejects(f.run('setCarryover',args),/changed/);
 const review=await f.run('review',{token});assert.equal(review.rows[0].collectionNote,args.note);
 await f.run('setCarryover',{...args,expectedVersion:1,allocation:null});assert.equal(r.collectionAllocation,undefined);
});
test('legacy statements open to unassigned without changing their records',async()=>{
 const f=fixture(),before=JSON.stringify(f.tables);
 const result=await f.run('review',{token});
 assert.deepEqual(JSON.parse(JSON.stringify(result.view)),{filter:'unassigned',search:''});assert.equal(result.viewVersion,0);
 assert.equal(JSON.stringify(f.tables),before);
});
test('the latest shared view wins, exact search text persists, and financial writes remain protected',async()=>{
 const f=fixture(),before=JSON.stringify(f.tables.paymentStatementRows);
 await f.run('saveView',{token,expectedVersion:0,view:{filter:'parents',search:' groceries '}});
 assert.equal((await f.run('view',{token})).view.search,' groceries ');
 await f.run('saveView',{token,expectedVersion:0,view:{filter:'unassigned',search:''}});
 const result=await f.run('review',{token});assert.equal(result.view.filter,'unassigned');assert.equal(result.viewVersion,2);
 assert.equal((await f.run('view',{token:otherToken})).view.filter,'unassigned');
 await f.run('saveView',{token,view:{filter:'all',search:'rent'}});assert.equal((await f.run('view',{token})).viewVersion,3);
 assert.equal(JSON.stringify(f.tables.paymentStatementRows),before);
 await f.run('save',assign);await assert.rejects(f.run('save',assign),/changed on another device/);
});
test('invalid and revoked links cannot change a shared view; oversized searches are rejected',async()=>{
 const args={token,expectedVersion:0,view:{filter:'unassigned',search:''}};
 for(const bad of ['', 'x'.repeat(43)])await assert.rejects(fixture().run('saveView',{...args,token:bad}),/unavailable/);
 const f=fixture();f.tables.paymentStatements[0].enabled=false;await assert.rejects(f.run('saveView',args),/unavailable/);
 await assert.rejects(fixture().run('saveView',{...args,view:{filter:'all',search:'x'.repeat(161)}}),/160 characters/);
 assert.equal(api.saveView.args.expectedVersion.isOptional,'optional');await assert.rejects(fixture().run('view',{token:'x'.repeat(43)}),/unavailable/);await assert.rejects(f.run('view',{token}),/unavailable/);
});
test('Jevin supports whole charges, exact shared splits and negative credits while legacy allocations stay valid',async()=>{
 assert.equal(api.save.args.allocation.members[0].fields.jevin.isOptional,'optional');
 const f=fixture();
 await f.run('save',{...assign,allocation:{parents:0,john:0,jevin:10000,other:0}});
 assert.equal(f.tables.paymentStatementRows[0].allocation.jevin,10000);
 await f.run('save',{...assign,expectedVersion:1,allocation:{parents:5000,john:1000,jevin:4000,other:0}});
 assert.equal(f.tables.paymentStatementRows[0].allocation.jevin,4000);
 await f.run('save',{...assign,id:'r2',allocation:{parents:0,john:0,jevin:-3000,other:0}});
 assert.equal(f.tables.paymentStatementRows[1].allocation.jevin,-3000);
 await f.run('save',{...assign,expectedVersion:2});
 assert.equal(f.tables.paymentStatementRows[0].allocation.jevin,undefined);
 for(const allocation of [{parents:0,john:0,jevin:9999,other:0},{parents:10001,john:0,jevin:-1,other:0},{parents:0,john:0,jevin:9999.5,other:.5}])await assert.rejects(fixture().run('save',{...assign,allocation}),/split must/);
});
test('token grants only the selected statement; response omits secrets, owner and storage',async()=>{const f=fixture(),result=await f.run('review',{token});assert.equal(result.rows.length,2);for(const key of ['owner','token','storageId','fingerprint'])assert.equal(result[key],undefined);assert.equal(result.rows[0].statementId,undefined);assert.equal(await f.run('file',{token}),'private-file');await assert.rejects(f.run('save',{...assign,id:'r3'}),/Charge not found/);});
test('missing, guessed and revoked links cannot read, write or fetch PDFs',async()=>{for(const bad of ['', 'a'.repeat(42),'z'.repeat(43)]){const f=fixture();for(const fn of ['review','file'])await assert.rejects(f.run(fn,{token:bad}),/unavailable/);await assert.rejects(f.run('save',{...assign,token:bad}),/unavailable/);}const f=fixture();f.tables.paymentStatements[0].enabled=false;for(const fn of ['review','file'])await assert.rejects(f.run(fn,{token}),/unavailable/);await assert.rejects(f.run('save',assign),/unavailable/);});
test('amounts use exact cents; splits reject fractions, wrong sums and mixed signs',async()=>{for(const allocation of [{parents:9000,john:0,other:0},{parents:9999.5,john:.5,other:0},{parents:11000,john:-1000,other:0}])await assert.rejects(fixture().run('save',{...assign,allocation}),/split must/);const f=fixture();await f.run('save',{...assign,allocation:{parents:5001,john:4999,other:0}});assert.equal(f.tables.paymentStatementRows[0].allocation.parents,5001);await f.run('save',{...assign,id:'r2',allocation:{parents:-3000,john:0,other:0}});await assert.rejects(fixture().run('save',{...assign,id:'r2',allocation:{parents:3000,john:-6000,other:0}}),/split must/);});
test('stale saves cannot overwrite another reviewer; clear and notes preserve consistency',async()=>{const f=fixture();await f.run('save',assign);await assert.rejects(f.run('save',assign),/changed on another device/);await f.run('save',{...assign,expectedVersion:1,allocation:null,note:' ask later '});const r=f.tables.paymentStatementRows[0];assert.equal(r.allocation,undefined);assert.equal(r.note,'ask later');assert.equal(r.version,2);});
test('library and revocation require owner login and ownership',async()=>{for(const name of ['list','revoke'])await assert.rejects(fixture().run(name,{id:'s1'}),/not authorized/);const f=fixture({email:'owner@example.com',emailVerified:true});assert.equal((await f.run('list')).length,1);await assert.rejects(f.run('revoke',{id:'s2'}),/not found/);await f.run('revoke',{id:'s1'});await assert.rejects(f.run('review',{token}),/unavailable/);});
test('import rejects unreconciled or duplicate statements; fresh rows stay unassigned',async()=>{const input={token:'c'.repeat(43),title:'Test',period:'Test period',dueDate:'2026-10-12',balanceCents:100,fingerprint:'f'.repeat(64),storageId:'pdf',rows:[{date:'2026-09-01',description:'Example',amountCents:100,kind:'purchase',page:1}]};await assert.rejects(fixture().run('importStatement',{...input,balanceCents:101}),/reconcile/);const f=fixture();const id=await f.run('importStatement',input);assert.equal(f.tables.paymentStatementRows.find(r=>r.statementId===id).allocation,undefined);await assert.rejects(f.run('importStatement',input),/already imported/);});

test('CSV activity imports with unknown due date, private source metadata and unassigned rows',async()=>{
 const f=fixture();f.ctx.db.system.get=async()=>({contentType:'text/csv',size:500});
 const input={token:'c'.repeat(43),title:'Example CSV',period:'Activity export',sourceType:'csv',sourceName:'activity.csv',dueDate:'',balanceCents:7000,fingerprint:'f'.repeat(64),storageId:'csv',rows:[{date:'2026-09-01',description:'Example purchase',amountCents:10000,kind:'purchase',page:2},{date:'2026-09-02',description:'Example payment',amountCents:-3000,kind:'payment',page:3}]};
 const id=await f.run('importStatement',input);const review=await f.run('review',{token:input.token});
 assert.equal(review.sourceType,'csv');assert.equal(review.dueDate,'');assert.equal(review.balanceCents,7000);assert.equal(review.rows.length,2);assert.ok(review.rows.every(r=>!r.allocation));
 assert.equal((await f.run('source',{token:input.token})).storageId,'csv');
 await assert.rejects(f.run('source',{token:'z'.repeat(43)}),/unavailable/);
 const bad=fixture();await assert.rejects(bad.run('importStatement',input),/type does not match/);
 await assert.rejects(fixture().run('importStatement',{...input,sourceType:'pdf'}),/Invalid statement details/);
 assert.equal(f.tables.paymentStatements.find(s=>s._id===id).storageId,'csv');
});

test('ignore and restore persist separately from allocations and reject stale, revoked or cross-statement writes',async()=>{
 const f=fixture();await f.run('save',assign);
 await f.run('save',{...assign,expectedVersion:1,ignored:true,note:'Keep original assignment'});
 let row=(await f.run('review',{token})).rows[0];assert.equal(row.ignored,true);assert.equal(row.allocation.parents,10000);assert.equal(row.note,'Keep original assignment');
 await assert.rejects(f.run('save',{...assign,expectedVersion:1,ignored:false}),/changed/);
 await assert.rejects(f.run('save',{...assign,expectedVersion:2}),/ignored/);
 await assert.rejects(f.run('save',{...assign,id:'r3',ignored:true}),/not found/);
 await f.run('save',{...assign,expectedVersion:2,ignored:false,note:row.note});row=(await f.run('review',{token})).rows[0];assert.equal(row.ignored,false);assert.equal(row.allocation.parents,10000);assert.equal(row.version,3);
 await f.run('save',{...assign,id:'r2',allocation:null,ignored:true});assert.equal((await f.run('review',{token})).rows[1].ignored,true);
 await f.run('saveView',{token,view:{filter:'ignored',search:''}});assert.equal((await f.run('view',{token})).view.filter,'ignored');
 f.tables.paymentStatements[0].enabled=false;await assert.rejects(f.run('save',{...assign,expectedVersion:3,ignored:true}),/unavailable/);
});

test('a replaced activity link requires sign-in and rejects old edits and source requests',async()=>{
 const f=fixture({email:'owner@example.com',emailVerified:true});
 const [source,target]=f.tables.paymentStatements;
 source.sourceType='csv';
 target.sourceType='pdf';
 const args={sourceId:'s1',targetId:'s2',sourceVersions:[{id:'r1',version:0},{id:'r2',version:0}]};
 await assert.rejects(f.run('replaceReview',args),/cannot be linked/);
 target.owner=source.owner;
 await assert.rejects(f.run('replaceReview',{...args,sourceVersions:[]}),/changed/);
 await f.run('replaceReview',args);
 await f.run('replaceReview',args);
 assert.equal(JSON.stringify(await f.run('review',{token})),JSON.stringify({replaced:true}));
 assert.equal((await f.run('replacement',{token})).token,otherToken);
 assert.equal((await f.run('list')).find(row=>row._id==='s1').replaced,true);
 await assert.rejects(f.run('save',assign),/unavailable/);
 await assert.rejects(f.run('source',{token}),/unavailable/);
 await assert.rejects(f.run('view',{token}),/unavailable/);
 const noAuth=fixture();
 noAuth.tables.paymentStatements[0].replacedBy='s2';
 await assert.rejects(noAuth.run('replacement',{token}),/not authorized/);
 target.enabled=false;
 await assert.rejects(f.run('replacement',{token}),/unavailable/);
 assert.equal(f.tables.paymentStatementRows[0].version,0);
});

test('later CSV payments update the review total atomically and retries are idempotent',async()=>{
 const f=fixture();
 const args={statementId:'s1',date:'2026-11-20',description:'Automatic payment',amountCents:-7500};
 await assert.rejects(f.run('appendActivityPayment',args),/CSV review/);
 f.tables.paymentStatements[0].sourceType='csv';
 await assert.rejects(f.run('appendActivityPayment',{...args,date:'2026-02-31'}),/Invalid/);
 await assert.rejects(f.run('appendActivityPayment',{...args,date:'2026-09-01'}),/conflict/);
 await assert.rejects(f.run('appendActivityPayment',{...args,amountCents:7500}),/Invalid/);
 const first=await f.run('appendActivityPayment',args);
 const retry=await f.run('appendActivityPayment',args);
 assert.equal(first.id,retry.id);
 assert.equal(retry.balanceCents,-500);
 const review=await f.run('review',{token});
 assert.equal(review.balanceCents,-500);
 assert.equal(review.rows.length,3);
 assert.equal(review.rows[2].page,0);
 assert.equal(review.rows[2].kind,'payment');
 assert.equal(review.rows[2].allocation,undefined);
 assert.equal(review.rows.reduce((sum,row)=>sum+row.amountCents,0),review.balanceCents);
 assert.equal(f.tables.paymentStatements[0].storageId,'private-file');
});
