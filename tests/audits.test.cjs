const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),path=require('node:path');
const {test}=require('node:test'),assert=require('node:assert/strict');
function loader(mocks={}){const cache=new Map();function load(file){file=path.resolve(file);if(cache.has(file))return cache.get(file);const exports={};cache.set(file,exports);const ctx={exports,Date,Intl,Math,Response,Request,URL,Buffer,process,console,setTimeout,clearTimeout,require(n){if(n==='server-only')return {};if(n in mocks)return mocks[n];if(n.startsWith('@/')){if(/\.(cjs|json|js)$/.test(n))return require(path.resolve('src',n.slice(2)));return load('src/'+n.slice(2)+'.ts');}if(n.startsWith('./')||n.startsWith('../')){const r=path.resolve(path.dirname(file),n);for(const c of [r+'.ts',r+'.tsx',r+'.json'])if(fs.existsSync(c))return load(c);return require(r);}return require(n);}};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,ctx,{filename:file});return exports;}return load;}
const engine=loader()('src/lib/audits.ts');
const row=(patch={})=>({id:'c:1',source:'complaints',caseId:'complaint:1',reference:'CMP1',href:'/complaints/1',station:'A',district:'D',officer:'EO',category:'Test',status:'PENDING',registered:'2026-11-01',updated:'2026-11-10',assigned:'',submitted:'',title:'Complaint',age:15,pending:true,findings:[],...patch});
test('audit dates normalize Indian display dates, IST timestamps, and reject impossible dates',()=>{assert.equal(engine.auditDate('12/11/2026'),'2026-11-12');assert.equal(engine.auditDate('2026-11-01T23:00:00Z'),'2026-11-02');assert.equal(engine.auditDate('2026-02-30'),'');assert.equal(engine.auditAge('2027-01-01',new Date('2026-11-16')),null);});
test('selected date dimension excludes absent dates and preserves inclusive boundaries',()=>{const rows=[row(),row({id:'2',submitted:'2026-11-10'})];assert.equal(engine.filterAudit(rows,{dateField:'submitted',from:'2026-11-10',to:'2026-11-10'}).length,1);assert.equal(engine.filterAudit(rows,{dateField:'registered',from:'2026-11-10'}).length,0);});
test('AND/OR rules remain inside source and top-level scope filters',()=>{const rows=[row(),row({id:'2',station:'B',status:'COMPLETE',source:'firs'})];assert.equal(engine.filterAudit(rows,{source:'complaints',logic:'OR',rules:[{field:'station',value:'A'},{field:'status',value:'COMPLETE'}]}).length,1);assert.equal(engine.filterAudit(rows,{logic:'AND',rules:[{field:'station',value:'A'},{field:'status',value:'COMPLETE'}]}).length,0);});
test('pending and unknown are separate; court documents do not become outstanding requirements',()=>{const rows=[row({source:'courts',pending:null}),row({id:'2',source:'courts',required:true,pending:true,status:'NOT_PREPARED'})];const s=engine.summarizeAudit(rows);assert.equal(s.total,2);assert.equal(s.pending,1);assert.equal(s.unknown,1);assert.equal(s.court.saved,1);assert.equal(s.court.notPrepared,1);assert.equal(engine.filterAudit(rows,{replyKind:'saved'}).length,1);});
test('age aggregation excludes unknown dates and computes median correctly',()=>{const s=engine.summarizeAudit([row({age:10}),row({age:20}),row({age:null}),row({age:200,pending:false})]);assert.equal(s.averageAge,15);assert.equal(s.medianAge,15);assert.equal(s.oldestAge,20);assert.equal(s.ageing.reduce((n,g)=>n+g.count,0),2);});
function api(user,rows=[row()],metadata=[]){
  const events=[];let loads=0;const removed=[],backups=[],logs=[];
  const store=new Map(metadata.map(event=>[path.join(process.cwd(),'prisma','audits',event.id+'.json'),event]));
  const runtimeStore={removeRuntimeJson:async file=>{removed.push(path.basename(file));store.delete(file);},writeRuntimeJson:async(file,value)=>{store.set(file,value);}};
  const fsMock={mkdir:async()=>{},writeFile:async(file,value)=>backups.push({file,value}),appendFile:async(file,value)=>logs.push({file,value})};
  const load=loader({'node:fs/promises':fsMock,'@/lib/runtimeJsonStore':runtimeStore,'@/lib/apiSecurity':{apiAccess:()=>user||Response.json({error:'Login required'},{status:401})},'@/services/auditRepository':{auditSupervisor:u=>u.role==='SHO',loadAuditRows:async()=>{loads++;return {rows,warnings:[],cases:new Map(rows.map(r=>[r.caseId,r]))};},auditMetadata:async()=>metadata,appendAudit:async(u,a,n,d)=>{events.push({a,n,d});return {id:'saved'};}}});
  return {route:load('src/app/api/audits/route.ts'),events,loads:()=>loads,removed,backups,logs,store};
}
test('unauthenticated audits never read sources',async()=>{const a=api(null);assert.equal((await a.route.GET(new Request('http://localhost/api/audits'))).status,401);assert.equal(a.loads(),0);});
test('API paginates rows but summary counts the same complete filtered result',async()=>{const a=api({id:'u',role:'SHO'},[row(),row({id:'2'}),row({id:'3',station:'B'})]);const res=await a.route.GET(new Request('http://localhost/api/audits?station=A&pageSize=1'));const d=await res.json();assert.equal(d.rows.length,1);assert.equal(d.total,2);assert.equal(d.summary.total,2);});
test('invalid date, source and page filters fail closed',async()=>{for(const q of ['from=2026-02-30','from=2026-11-20&to=2026-11-01','source=secret','page=0']){const a=api({id:'u',role:'SHO'});assert.equal((await a.route.GET(new Request('http://localhost/api/audits?'+q))).status,400);assert.equal(a.loads(),0);}});
test('non-supervisor cannot create reply requirements or finalize inspections',async()=>{const a=api({id:'u',role:'ENQUIRY_OFFICER'});const res=await a.route.POST(new Request('http://localhost/api/audits',{method:'POST',body:JSON.stringify({action:'requirement',name:'Bail',caseId:'complaint:1',reference:'Order 1'})}));assert.equal(res.status,403);assert.equal(a.events.length,0);});
test('reply links must belong to the same currently authorized case',async()=>{const a=api({id:'u',role:'SHO'},[row(),row({id:'court:r',source:'courts',caseId:'other'})]);const res=await a.route.POST(new Request('http://localhost/api/audits',{method:'POST',body:JSON.stringify({action:'requirement',name:'Bail',caseId:'complaint:1',reference:'Order 1',replyId:'court:r'})}));assert.equal(res.status,400);assert.equal(a.events.length,0);});
test('history snapshots disappear when source records leave current jurisdiction',async()=>{const a=api({id:'u',role:'SHO'},[row()],[{owner:'u',action:'inspection',data:{authorizedIds:['other']},at:'2026-01-01'},{owner:'u',action:'inspection',data:{authorizedIds:['c:1']},at:'2026-01-01'}]);const d=await(await a.route.GET(new Request('http://localhost/api/audits'))).json();assert.equal(d.history.length,1);});
test('export uses the identical filters and logs export activity',async()=>{const a=api({id:'u',role:'SHO'},[row(),row({id:'2',station:'B'})]);const d=await(await a.route.GET(new Request('http://localhost/api/audits?mode=export&station=A'))).json();assert.equal(d.rows.length,1);assert.equal(a.events[0].a,'export');assert.equal(a.events[0].d.total,1);});
test('repository enforces parent-case access before projecting documents from every creator',async()=>{
 const fsMock={readdir:async p=>String(p).endsWith('court-affidavits')?[{name:'a'.repeat(64),isDirectory:()=>true,isFile:()=>false}]:String(p).endsWith('a'.repeat(64))?[{name:'b'.repeat(64)+'.json',isDirectory:()=>false,isFile:()=>true}]:[],readFile:async()=>JSON.stringify({kind:'bail',record:{id:'r',affidavit:{firId:'hidden'},bailType:'REGULAR'}})};
 const load=loader({'node:fs/promises':fsMock,'@/services/complaintRepository':{readComplaints:async()=>[{id:'visible',complaintNumber:'1',policeStation:'A',district:'D',status:'PENDING',createdAt:'2026-11-01',reports:[]},{id:'hidden',complaintNumber:'2',policeStation:'B',district:'D',status:'PENDING',createdAt:'2026-11-01',reports:[{id:'secret'}]}]},'@/services/firRepository':{readFirRecords:async()=>[]},'@/utils/complaintPermissions':{canViewComplaint:(u,r)=>({allowed:r.policeStation===u.stationName})},'@/lib/firIntegrity':{isFirVisibleToUser:()=>false},'@/lib/apiSecurity':{scopeAllowed:()=>false},'@/lib/prisma':{prisma:{gDRecord:{findMany:async()=>[]}}}});
 const result=await load('src/services/auditRepository.ts').loadAuditRows({id:'sho',role:'SHO',stationName:'A'});assert.equal(result.rows.length,1);assert.equal(result.rows[0].reference,'1');
});
test('IST financial-year presets and leap-year month boundaries are accurate',()=>{assert.equal(engine.auditPeriod('Financial year',new Date('2026-02-10')).from,'2025-04-01');assert.equal(engine.auditPeriod('Previous month',new Date('2024-03-15')).to,'2024-02-29');});
test('inspection transitions preserve snapshots, reject stale revisions and prohibit reopening finalized runs',async()=>{
 const store=new Map(),locks=new Set(),root=path.join(process.cwd(),'prisma','audits');
 const first='11111111-1111-4111-8111-111111111111';
 store.set(path.join(root,first+'.json'),JSON.stringify({id:first,owner:'sho',action:'inspection',name:'Inspection',at:'2026-01-01',data:{status:'Draft',authorizedIds:['r1'],snapshot:{summary:{total:1}}}}));
 const mockFs={readdir:async p=>[...store.keys()].filter(k=>k.endsWith('.json')).map(k=>({name:path.basename(k),parentPath:path.dirname(k),isFile:()=>true,isDirectory:()=>false})),readFile:async p=>store.get(p),mkdir:async(p,options)=>{if(options?.recursive)return;if(locks.has(p))throw Error('exists');locks.add(p);},rmdir:async p=>locks.delete(p),writeFile:async(p,value)=>store.set(p,value),rename:async(a,b)=>{store.set(b,store.get(a));store.delete(a);},unlink:async p=>{}};
 // The runtime store is PostgreSQL-only now, so this test must mock it instead of relying on the fs fallback.
 const runtimeJson={usesPostgresStore:()=>true,listRuntimeJson:async dir=>[...store.keys()].filter(k=>k.startsWith(dir+path.sep)).sort(),readRuntimeJson:async file=>JSON.parse(store.get(file)),writeRuntimeJson:async(file,value)=>store.set(file,JSON.stringify(value)),removeRuntimeJson:async file=>store.delete(file)};
 const repo=loader({'node:fs/promises':mockFs,'@/lib/runtimeJsonStore':runtimeJson,'@/services/complaintRepository':{},'@/services/firRepository':{},'@/utils/complaintPermissions':{},'@/lib/firIntegrity':{},'@/lib/apiSecurity':{},'@/lib/prisma':{}})('src/services/auditRepository.ts');
 const user={id:'sho',role:'SHO'},visible=new Set(['r1']);
 let event=await repo.advanceInspection(user,{runId:first,expectedId:first,status:'Running',remarks:''},visible);
 await assert.rejects(repo.advanceInspection(user,{runId:first,expectedId:first,status:'Review Pending',remarks:''},visible),/changed/);
 event=await repo.advanceInspection(user,{runId:first,expectedId:event.id,status:'Review Pending',remarks:''},visible);
 event=await repo.advanceInspection(user,{runId:first,expectedId:event.id,status:'Finalized',remarks:'Reviewed'},visible);
 assert.equal(event.data.snapshot.summary.total,1);
 await assert.rejects(repo.advanceInspection(user,{runId:first,expectedId:event.id,status:'Draft',remarks:''},visible),/Invalid/);
 await assert.rejects(repo.advanceInspection(user,{runId:first,expectedId:event.id,status:'Closed',remarks:''},new Set()),/scope/);
 const original=JSON.parse(store.get(path.join(root,first+'.json')));assert.equal(original.data.status,'Draft');
});
test('inspection history omits full snapshot row lists from paginated browser response',async()=>{
 const a=api({id:'u',role:'SHO'},[row()],[{id:'event',owner:'u',action:'inspection',at:'2026-01-01',data:{authorizedIds:['c:1'],snapshot:{records:[{id:'c:1'}],summary:{total:1}}}}]);
 const d=await(await a.route.GET(new Request('http://localhost/api/audits'))).json();assert.equal(d.history[0].data.authorizedIds,undefined);assert.equal(d.history[0].data.snapshot.records,undefined);assert.equal(d.history[0].data.snapshot.recordCount,1);
});
const devAdmin={id:'cms_developer_admin',role:'SUPER_ADMIN'};
const evt=(patch={})=>({id:'11111111-1111-4111-8111-111111111111',owner:'u',action:'definition',name:'Saved audit',at:'2026-01-01T00:00:00.000Z',data:{},...patch});
test('only the developer admin can delete audit metadata events',async()=>{
 const a=api({id:'u',role:'SHO'},[row()],[evt()]);
 const res=await a.route.DELETE(new Request('http://localhost/api/audits?id='+evt().id));
 assert.equal(res.status,403);assert.equal(a.removed.length,0);assert.equal(a.backups.length,0);
});
test('developer admin delete keeps a 24-hour backup and appends the audit log',async()=>{
 const target=evt(),a=api(devAdmin,[row()],[target]);
 const d=await(await a.route.DELETE(new Request('http://localhost/api/audits?id='+target.id))).json();
 assert.equal(d.deleted,1);assert.equal(d.restoreWindowHours,24);
 assert.equal(a.removed.length,1);assert.match(a.backups[0].file,/backup[\\/]dev-admin[\\/]AuditEvent/);
 assert.match(a.logs[0].value,/"action":"delete-audit-event"/);assert.equal(a.store.has(path.join(process.cwd(),'prisma','audits',target.id+'.json')),false);
});
test('deleting an inspection run removes every saved step of the run',async()=>{
 const first='22222222-2222-4222-8222-222222222222',second='33333333-3333-4333-8333-333333333333';
 const a=api(devAdmin,[row()],[evt({id:first,action:'inspection',data:{runId:first,status:'Draft'}}),evt({id:second,action:'inspection',data:{runId:first,previousId:first,status:'Running'}})]);
 const d=await(await a.route.DELETE(new Request('http://localhost/api/audits?id='+second))).json();
 assert.equal(d.deleted,2);assert.equal(a.removed.length,2);
});
test('a requirement referenced by newer audit activity is not deleted',async()=>{
 const requirement='44444444-4444-4444-8444-444444444444',link='55555555-5555-4555-8555-555555555555';
 const a=api(devAdmin,[row()],[evt({id:requirement,action:'requirement',data:{caseId:'complaint:1',reference:'Order 1'}}),evt({id:link,action:'linkReply',data:{requirementId:requirement,replyId:'court:r'}})]);
 const res=await a.route.DELETE(new Request('http://localhost/api/audits?id='+requirement));
 assert.equal(res.status,409);assert.equal(a.removed.length,0);
});
test('developer admin edits a saved audit name and keeps the previous version',async()=>{
 const target=evt(),a=api(devAdmin,[row()],[target]);
 const res=await a.route.PATCH(new Request('http://localhost/api/audits',{method:'PATCH',body:JSON.stringify({id:target.id,name:'Renamed audit'})}));
 const d=await res.json();
 assert.equal(res.status,200);assert.equal(d.event.name,'Renamed audit');assert.equal(d.event.owner,'u');assert.equal(d.event.data.editedBy,'cms_developer_admin');
 assert.equal(a.store.get(path.join(process.cwd(),'prisma','audits',target.id+'.json')).name,'Renamed audit');
 assert.equal(a.backups.length,1);assert.match(a.logs[0].value,/"action":"edit-audit-event"/);
});
test('non developer admins cannot edit audit metadata or send malformed edits',async()=>{
 const target=evt(),denied=api({id:'u',role:'SHO'},[row()],[target]);
 assert.equal((await denied.route.PATCH(new Request('http://localhost/api/audits',{method:'PATCH',body:JSON.stringify({id:target.id,name:'x'})}))).status,403);
 const admin=api(devAdmin,[row()],[target]);
 assert.equal((await admin.route.PATCH(new Request('http://localhost/api/audits',{method:'PATCH',body:JSON.stringify({id:target.id})}))).status,400);
 assert.equal((await admin.route.PATCH(new Request('http://localhost/api/audits',{method:'PATCH',body:'{'}) )).status,400);
});
