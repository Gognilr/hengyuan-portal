import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const dir=mkdtempSync(join(tmpdir(),'hy-x1-claim-'))
Object.assign(process.env,{NODE_ENV:'production',PORTAL_PROFILE:'production',PAYLOAD_SECRET:randomBytes(32).toString('hex'),DATABASE_URI:pathToFileURL(join(dir,'case.sqlite')).href,PORTAL_MEDIA_DIR:join(dir,'media'),NEXT_TELEMETRY_DISABLED:'1'})
const base='https://fixture.invalid'
process.env.NEXT_PUBLIC_APP_URL=base
execFileSync(process.execPath,['--import','tsx','scripts/init-production.ts'],{env:process.env,stdio:'pipe'})
const [{getPayload},{default:config},{POST:claim},{POST:track},{publicReceipt}]=await Promise.all([
    import('payload'),import('../../src/payload.config'),import('../../src/app/(frontend)/api/inquiries/[id]/claim/route'),import('../../src/app/(frontend)/api/receipt-status/route'),import('../../src/access/receipt')])
const p=await getPayload({config})
try{
 // Keep the production profile throughout. Bootstrap only this new temporary
 // database, authenticate, then create and first-publish each synthetic site
 // via the guarded local command layer. Never seed legacy records in production.
 const {initializeFirstAdmin}=await import('../../src/lib/builder/first-user')
 const {createLocalReq}=await import('payload')
 const {runBuilderCommand}=await import('../../src/lib/builder/commands')
 const {record,id}=await import('../../src/lib/builder/command-utils')
 const setup={email:'setup@fixture.invalid',password:randomBytes(32).toString('hex')}
 const adminId=await initializeFirstAdmin(p,{...setup,displayName:'X1 setup'})
 const {token}=await p.login({collection:'users',data:setup})
 assert.ok(token)
 const {user}=await p.auth({headers:new Headers({authorization:'JWT '+token})})
 assert.ok(user?.id===adminId && user.role==='super_admin')
 const operator={user,overrideAccess:false}
 const local=()=>createLocalReq({user:operator.user,fallbackLocale:false},p)
 const bootstrap=await runBuilderCommand(await local(),'GET',['sites'],null,null)
 assert.equal(bootstrap.status,200)
 async function command(path:string[],body:object,status:number){
   const reply=await runBuilderCommand(await local(),'POST',path,body,bootstrap.body.sessionScope)
   assert.equal(reply.status,status)
   return record(reply.body)
 }
 async function makeSite(slug:string){
   const plan={
     schemaVersion:'1.0',
     site:{slug,name:slug,shortName:slug,starterKey:'blank',primaryLocale:'zh',locales:['zh'],
       theme:'industrial-blue-dark',catalogMode:'standard',modules:['inquiries','careers','selfService']},
     pages:[{key:'home',slug:'home',title:slug,role:'home',leadMode:'auto',
       blocks:[{key:'intro',type:'intro',variant:'text',title:slug,body:'Synthetic only'}]}],
     navigation:[],
   }
   const created=await command(['sites'],{requestId:'x1-create-'+slug,plan},201)
   const siteId=id(created.siteId),pageId=id(record(created.pageIds).home)
   const scope={scope:'first',locales:['zh'],targets:[{kind:'site',id:siteId},{kind:'page',id:pageId}]}
   const checked=await command(['sites',siteId,'check'],scope,200)
   assert.equal(checked.canPublish,true)
   await command(['sites',siteId,'publish'],{...scope,revisionSet:checked.revisionSet,requestId:'x1-publish-'+slug},200)
   const live=await p.findByID({collection:'sites',id:Number(siteId),depth:0,draft:false,overrideAccess:false})
   assert.ok(live.slug===slug && live._status==='published' && live.siteStatus==='active')
   return live
 }
 const a=await makeSite('first'),b=await makeSite('second')
 async function actor(who:string,role:'business'|'compliance'|'hr'|'site_editor'|'site_admin'|'super_admin',site:number){
    const email=who.replaceAll(' ','-')+'@fixture.invalid',password=randomBytes(24).toString('hex')
    const u=await p.create({...operator,collection:'users',data:{email,password,displayName:who,role,sites:[site]}})
    const login=await p.login({collection:'users',data:{email,password}});assert.ok(login.token)
    return {user:u,token:login.token}
 }
 const w1=await actor('Agent A','business',a.id),w2=await actor('Agent B','business',a.id),outsider=await actor('Other site','business',b.id),hr=await actor('HR','hr',a.id),compliance=await actor('Audit','compliance',a.id),editor=await actor('Editor','site_editor',a.id)
 const add=(site:number,category:'inquiry'|'complaint'|'career',status:'new'|'processing'='new')=>p.create({collection:'inquiries',data:{receiptNo:'',site,category,status,contactName:'Synthetic',phone:'00000001234',message:'Synthetic only'}})
 const row=await add(a.id,'inquiry'),career=await add(a.id,'career'),complaint=await add(a.id,'complaint'),old=await add(a.id,'inquiry','processing')
 const go=(id:number,token?:string,tag='claim',origin=base,body?:string)=>claim(new Request('http://127.0.0.1:3100/api/inquiries/'+id+'/claim',{method:'POST',headers:{origin,'X-Portal-Action':tag,...(token?{authorization:'JWT '+token}:{})},body}),{params:Promise.resolve({id:String(id)})})
 assert.equal((await go(row.id)).status,401)
 assert.equal((await go(row.id,w1.token,'')).status,403)
 assert.equal((await go(row.id,w1.token,'claim','http://other.invalid')).status,403)
 assert.equal((await go(row.id,w1.token,'claim',base,'{}')).status,400)
 for(const token of [outsider.token,hr.token,compliance.token,editor.token])assert.equal((await go(row.id,token)).status,404)
 assert.equal((await go(999999,w1.token)).status,404)
 await assert.rejects(p.update({collection:'inquiries',id:row.id,user:w1.user,overrideAccess:false,data:{status:'processing'}}),/claim action/)
 const siteAdmin=await actor('Local manager','site_admin',a.id), superAdmin=await actor('Platform manager','super_admin',b.id)
 assert.equal((await go((await add(b.id,'career')).id,siteAdmin.token)).status,404)
 assert.equal((await go((await add(a.id,'career')).id,siteAdmin.token)).status,200)
 assert.equal((await go((await add(a.id,'complaint')).id,superAdmin.token)).status,200)
 // An issued session does not freeze assignments: the CAS joins the current users and membership tables.
 const moved=await actor('Moved employee','business',a.id),onlyA=await add(a.id,'inquiry')
 await p.update({...operator,collection:'users',id:moved.user.id,data:{sites:[b.id]}})
 assert.equal((await go(onlyA.id,moved.token)).status,404)
 const emptyStream=await add(a.id,'inquiry')
 assert.equal((await go(emptyStream.id,w1.token,'claim',base,'')).status,200)
 const start=Date.now()
 const outcomes=await Promise.all([go(row.id,w1.token),go(row.id,w2.token)])
 assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409])
 const winner=outcomes[0].status===200?w1:w2, resp=await outcomes.find(r=>r.status===200)!.json()
 assert.equal(resp.claimedBy,winner.user.id);assert.ok(Date.parse(resp.claimedAt)>=start-1000&&Date.parse(resp.claimedAt)<=Date.now()+1000)
 const persisted=await p.findByID({collection:'inquiries',id:row.id,depth:0})
 assert.equal(persisted.claimedBy,winner.user.id);assert.equal(persisted.claimedByName,winner.user.displayName);assert.equal(persisted.claimedAt,resp.claimedAt)
 assert.equal((await go(row.id,winner.token)).status,409)
 await p.update({collection:'inquiries',id:row.id,user:winner.user,overrideAccess:false,data:{status:'resolved',claimedBy:0,claimedAt:'2001-01-01T00:00:00.000Z'}})
 const done=await p.findByID({collection:'inquiries',id:row.id,depth:0});assert.equal(done.status,'resolved');assert.equal(done.claimedBy,winner.user.id);assert.equal(done.claimedAt,resp.claimedAt)
 assert.equal((await go(career.id,hr.token)).status,200);assert.equal((await go(complaint.id,compliance.token)).status,200)
 assert.equal((await go(old.id,winner.token)).status,409);const untouched=await p.findByID({collection:'inquiries',id:old.id});assert.equal(untouched.claimedBy,null);assert.equal(untouched.claimedAt,null)
 const pub=await track(new Request(base+'/api/receipt-status',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({siteSlug:a.slug,receiptNo:publicReceipt(p.secret,a.id,row.receiptNo),phoneLast4:'1234'})}));assert.equal(pub.status,200)
 const publicBody=await pub.json();assert.equal(publicBody.ok,true);for(const key of ['claimedBy','claimedByName','claimedAt','selection'])assert.ok(!(key in publicBody.record))
 assert.ok(!JSON.stringify(publicBody).includes(winner.user.displayName!))
 console.log('X1_CLAIM_OK: 2 authenticated concurrent handlers, one persisted claim; site/role separation, unchanged legacy, no identities in public receipt')
}finally{await p.destroy();rmSync(dir,{recursive:true,force:true})}
