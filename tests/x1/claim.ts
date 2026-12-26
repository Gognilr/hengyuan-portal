import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {randomBytes,randomUUID} from 'node:crypto'
import type { GrantInput } from '../../src/access/account-contract'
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
 const {accountView,changeAccount}=await import('../../src/access/accounts')
 let bootstrap=await runBuilderCommand(await local(),'GET',['sites'],null,null)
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
   // Provisioning binds the founder to this site, which changes the server session scope.
   const previous=bootstrap.body.sessionScope
   bootstrap=await runBuilderCommand(await local(),'GET',['sites'],null,null)
   assert.equal(bootstrap.status,200)
   assert.notEqual(bootstrap.body.sessionScope,previous)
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
 async function actor(who:string,initial:GrantInput){
   const email=who.replaceAll(' ','-').toLowerCase()+'@fixture.invalid',password=randomBytes(24).toString('hex')
   const invited=await p.create({...operator,collection:'users',data:{email,password,displayName:who,role:'site_editor'}})
   async function change(operation:{action:'bind';grant:GrantInput}|{action:'revoke';grantId:string}){
     const view=await accountView(await local())
     const target=view.accounts.find(account=>account.id===invited.id)
     assert.ok(view.manage && target)
     const result=await changeAccount(await local(),{...operation,target:target.id,version:target.version,
       sessionScope:view.sessionScope,requestId:randomUUID(),reason:'X1 synthetic queue assignment'})
     assert.equal(result.ok,true)
     const after=(await accountView(await local())).accounts.find(account=>account.id===invited.id)
     assert.ok(after && after.version===target.version+1)
     return after.grants
   }
   async function signIn(){
     const login=await p.login({collection:'users',data:{email,password}})
     assert.ok(login.token)
     const {user:current}=await p.auth({headers:new Headers({authorization:'JWT '+login.token})})
     assert.ok(current && current.id===invited.id && '_sid' in current && current._sid)
     return {user:current,token:login.token}
   }
   const assigned=await change({action:'bind',grant:initial})
   assert.equal(assigned.length,1)
   assert.equal(assigned[0].duty,initial.duty)
   assert.equal(assigned[0].site,initial.site)
   return {...await signIn(),signIn,change,grantId:assigned[0].id}
 }
 const queue=(duty:'business'|'hr'|'compliance',site:number):GrantInput=>({duty,site,actions:['receive','claim','process']})
 const w1=await actor('Agent A',queue('business',a.id)),w2=await actor('Agent B',queue('business',a.id))
 const outsider=await actor('Other site',queue('business',b.id)),hr=await actor('HR',queue('hr',a.id))
 const compliance=await actor('Audit',queue('compliance',a.id))
 const editor=await actor('Editor',{duty:'site_editor',site:a.id,actions:['edit'],resource:'pages'})
 const add=(site:number,category:'inquiry'|'complaint'|'career',status:'new'|'processing'='new')=>p.create({collection:'inquiries',data:{
   receiptNo:'',site,category,status,contactName:'Synthetic',phone:'00000001234',message:'Synthetic only',
   ...(category==='complaint'?{sourcePage:'/sites/'+(site===a.id?a.slug:b.slug)+'/contact',isAnonymous:false}:{}),
 }})
 const row=await add(a.id,'inquiry'),career=await add(a.id,'career'),complaint=await add(a.id,'complaint'),old=await add(a.id,'inquiry','processing')
 const go=(id:number,token?:string,tag='claim',origin=base,body?:string)=>claim(new Request('http://127.0.0.1:3100/api/inquiries/'+id+'/claim',{method:'POST',headers:{origin,'X-Portal-Action':tag,...(token?{authorization:'JWT '+token}:{})},body}),{params:Promise.resolve({id:String(id)})})
 assert.equal((await go(row.id)).status,401)
 assert.equal((await go(row.id,w1.token,'')).status,403)
 assert.equal((await go(row.id,w1.token,'claim','http://other.invalid')).status,403)
 assert.equal((await go(row.id,w1.token,'claim',base,'{}')).status,400)
 async function denied(id:number,loginToken:string,status:401|403|404){
   const expected={ok:false,code:({401:'LOGIN_REQUIRED',403:'DENIED',404:'NOT_FOUND'} as const)[status]}
   for(const target of [id,999999]){
     const response=await go(target,loginToken)
     assert.equal(response.status,status)
     assert.deepEqual(await response.json(),expected)
   }
 }
 for(const loginToken of [outsider.token,hr.token,compliance.token])await denied(row.id,loginToken,404)
 await denied(row.id,editor.token,403)
 assert.equal((await go(999999,w1.token)).status,404)
 const read=(id:number)=>p.findByID({collection:'inquiries',id,user:w1.user,overrideAccess:false,depth:0})
 const before=await read(row.id)
 await assert.rejects(p.update({collection:'inquiries',id:row.id,user:w1.user,overrideAccess:false,data:{status:'processing'}}),{status:403})
 const unchanged=await read(row.id)
 assert.equal(unchanged.status,'new')
 assert.equal(unchanged.claimedAt,null)
 assert.equal(unchanged.claimedBy,null)
 assert.equal(unchanged.assignedTo,null)
 assert.deepEqual(unchanged,before)

 // Neither a site's settings nor platform account management conveys a queue.
 const siteAdmin=await actor('Local manager',{duty:'site_admin',site:a.id,actions:['read','configure']})
 const superAdmin=await actor('Platform manager',{duty:'accounts',actions:['accounts']})
 const localJob=await add(a.id,'career'),otherJob=await add(b.id,'career'),localComplaint=await add(a.id,'complaint')
 await denied(localJob.id,siteAdmin.token,403)
 await denied(localComplaint.id,superAdmin.token,403)
 await denied(localComplaint.id,token,403)
 await siteAdmin.change({action:'bind',grant:queue('hr',a.id)})
 await superAdmin.change({action:'bind',grant:queue('compliance',a.id)})
 const localHr=await siteAdmin.signIn(),platformCompliance=await superAdmin.signIn()
 await denied(otherJob.id,localHr.token,404)
 assert.equal((await go(localJob.id,localHr.token)).status,200)
 assert.equal((await go(localComplaint.id,platformCompliance.token)).status,200)

 // Revoke the real assignment. The issued session must fail even after a new site is bound.
 const moved=await actor('Moved employee',queue('business',a.id)),onlyA=await add(a.id,'inquiry')
 const remaining=await moved.change({action:'revoke',grantId:moved.grantId})
 assert.deepEqual(remaining,[])
 await denied(onlyA.id,moved.token,401)
 await moved.change({action:'bind',grant:queue('business',b.id)})
 await denied(onlyA.id,moved.token,401)
 const movedToB=await moved.signIn()
 await denied(onlyA.id,movedToB.token,404)
 assert.equal((await go((await add(b.id,'inquiry')).id,movedToB.token)).status,200)
 const emptyStream=await add(a.id,'inquiry')
 assert.equal((await go(emptyStream.id,w1.token,'claim',base,'')).status,200)
 const start=Date.now()
 const outcomes=await Promise.all([go(row.id,w1.token),go(row.id,w2.token)])
 assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409])
 const winner=outcomes[0].status===200?w1:w2, resp=await outcomes.find(r=>r.status===200)!.json()
 assert.equal(resp.claimedBy,winner.user.id);assert.ok(Date.parse(resp.claimedAt)>=start-1000&&Date.parse(resp.claimedAt)<=Date.now()+1000)
 assert.equal(resp.ok,true);assert.equal(resp.status,'processing');assert.equal(resp.replayed,false)
 assert.equal(resp.assignedTo,winner.user.id)
 const persisted=await read(row.id)
 assert.equal(persisted.status,'processing');assert.equal(persisted.assignedTo,winner.user.id)
 assert.equal(persisted.claimedBy,winner.user.id);assert.equal(persisted.claimedByName,winner.user.displayName);assert.equal(persisted.claimedAt,resp.claimedAt)
 const replay=await go(row.id,winner.token)
 assert.equal(replay.status,200)
 assert.deepEqual(await replay.json(),{...resp,replayed:true})
 assert.deepEqual(await read(row.id),persisted)
 const loser=winner===w1?w2:w1
 const conflict=await go(row.id,loser.token)
 assert.equal(conflict.status,409)
 assert.deepEqual(await conflict.json(),{ok:false,code:'NOT_CLAIMABLE'})
 assert.deepEqual(await read(row.id),persisted)
 await p.update({collection:'inquiries',id:row.id,user:winner.user,overrideAccess:false,data:{status:'resolved',assignedTo:0,claimedBy:0,claimedAt:'2001-01-01T00:00:00.000Z'}})
 const done=await read(row.id);assert.equal(done.assignedTo,winner.user.id);assert.equal(done.status,'resolved');assert.equal(done.claimedBy,winner.user.id);assert.equal(done.claimedAt,resp.claimedAt)
 assert.equal((await go(career.id,hr.token)).status,200);assert.equal((await go(complaint.id,compliance.token)).status,200)
 assert.equal((await go(old.id,winner.token)).status,409);const untouched=await p.findByID({collection:'inquiries',id:old.id});assert.equal(untouched.claimedBy,null);assert.equal(untouched.claimedAt,null)
 const pub=await track(new Request(base+'/api/receipt-status',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({siteSlug:a.slug,receiptNo:publicReceipt(p.secret,a.id,row.receiptNo),phoneLast4:'1234'})}));assert.equal(pub.status,200)
 const publicBody=await pub.json();assert.equal(publicBody.ok,true);for(const key of ['assignedTo','claimedBy','claimedByName','claimedAt','selection'])assert.ok(!(key in publicBody.record))
 assert.ok(!JSON.stringify(publicBody).includes(winner.user.displayName!))
 console.log('X1_CLAIM_OK: 2 authenticated concurrent handlers, one persisted claim; site/role separation, unchanged legacy, no identities in public receipt')
}finally{await p.destroy();rmSync(dir,{recursive:true,force:true})}
