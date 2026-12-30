// The edition runner supplies a disposable database with no prior intake rules.
import assert from 'node:assert/strict'
import {randomBytes,randomUUID} from 'node:crypto'
import {accountView,changeAccount} from '../../src/access/accounts.ts'
import {publicIntake} from '../../src/lib/intake/public.ts'
import {POST as inquire} from '../../src/app/(frontend)/api/inquiries/route.ts'
import * as studio from '../../src/app/(frontend)/api/builder/v1/[...segments]/route.ts'
import * as desk from '../../src/app/(frontend)/api/builder/v1/sites/[siteId]/intake-desk/[queue]/[target]/route.ts'

export async function checkEditionIntake({db,user,createLocalReq,site,slug,ids,get,settings,closed,origin}) {
  const placements=['exchange','contact'].map(k=>'page:'+ids[k])
  const before=await get('intake-settings')
  assert.equal(before.routes.length,0)
  for(const placement of placements){
    const position=before.positions.find(p=>p.locale==='zh' && p.placement===placement)
    assert.ok(position && position.kind==='inquiry')
    assert.deepEqual(position.recipients,[])
    assert.equal(await publicIntake(site,'zh',placement),null)
  }
  const base={siteSlug:slug,siteId:site,category:'inquiry',contactName:'隔离样本',phone:'00000000',message:'测试受理流程'}
  const makeKey=()=>new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+randomUUID()
  async function submit(body,expected,key=makeKey()){
    const response=await inquire(new Request(origin+'/api/inquiries',{method:'POST',body:JSON.stringify(body),
      headers:{origin,'content-type':'application/json','idempotency-key':key}}))
    assert.equal(response.status,expected,'inquiry status')
    return response.json()
  }
  for(const placement of placements) await submit({...base,intake:{placement,locale:'zh',consent:true,version:'0'.repeat(64)}},404)
  console.log('INTAKE_CLOSED_VERIFIED',placements.length)
  if(closed) return

  // The operator configures the channel. The handler only works the inbox.
  const credentials={email:'materials@example.invalid',password:randomBytes(26).toString('hex')}
  const specialist=await db.create({collection:'users',user,overrideAccess:false,
    data:{...credentials,displayName:'隔离收件验证',role:'site_editor'}})
  const view=await accountView(await createLocalReq({user},db))
  const target=view.accounts.find(u=>u.id===specialist.id)
  await changeAccount(await createLocalReq({user},db),{sessionScope:view.sessionScope,requestId:randomUUID(),
    action:'bind',target:target.id,version:target.version,reason:'隔离站点收件验证',
    grant:{site,duty:'business',actions:['receive','process','claim']}})
  const {token}=await db.login({collection:'users',data:credentials})
  assert.ok(token)
  const rules=placements.map((placement,i)=>({
    placement,locale:'zh',mode:'open',recipientId:specialist.id,approved:true,query:false,
    purpose:'隔离环境收件验证',notice:'仅限隔离环境虚构样本，请勿提交真实信息。',noticeVersion:'lab-v1',
    reason:'核对隔离站点的收件分派。',retentionDays:1,paused:'',alternative:'',
    optional:['companyName','email',i===0?'companyAddress':'productInterest']
  }))
  await settings('routes',rules)
  const configured=await get('intake-settings')
  assert.deepEqual(configured.routes,rules)
  const receipts=new Set()
  for(const [index,placement] of placements.entries()){
    const open=await publicIntake(site,'zh',placement)
    assert.ok(open?.open && open.noticeVersion==='lab-v1' && open.retentionDays===1)
    const intake={placement,locale:'zh',consent:true,version:open.version}
    const body={...base,intake,...(index===0?{companyAddress:'虚构样本地址'}:{productInterest:'接头焦'})}
    await submit({...body,intake:{...intake,consent:false}},400)
    const key=makeKey()
    const receipt=await submit(body,201,key)
    assert.ok(receipt.receiptNo && receipt.notification==='sent')
    assert.deepEqual(await submit(body,200,key),receipt)
    receipts.add(receipt.receiptNo)
  }
  assert.equal(receipts.size,2)
  let session=''
  async function call(path,body,expected=200) {
    const method=body?'POST':'GET'
    const headers={origin,authorization:'JWT '+token,'content-type':'application/json','x-portal-action':'builder',
      ...(session && {'x-builder-session':session})}
    const req=new Request(origin+'/api/builder/v1/'+path,{method,headers,body:JSON.stringify(body)})
    const segments=path.split('/')
    const response=segments[2]==='intake-desk'
      ? await desk[method](req,{params:Promise.resolve({siteId:segments[1],queue:segments[3],target:segments[4]})})
      : await studio[method](req,{params:Promise.resolve({segments})})
    assert.equal(response.status,expected,path)
    return response.json()
  }
  session=(await call('workbench')).sessionScope
  assert.ok(session)
  await call('sites/'+site+'/intake-settings',undefined,403)
  const list={page:1,filter:'open',receipt:''}
  await call('sites/'+(site+1)+'/intake-desk/inquiry/list',list,403)
  const root='sites/'+site+'/intake-desk/inquiry/'
  const inbox=await call(root+'list',list)
  assert.equal(inbox.rows.length,2)
  const found=new Set()
  for(const {id} of inbox.rows) {
    const path=root+id, row=await call(path)
    assert.ok(row.claim && !row.assign && row.notification==='sent' && row.attempts===1)
    const claimed=await call(path,{requestId:randomUUID(),action:'claim',revision:row.revision})
    assert.ok(claimed.owner===specialist.id && claimed.process && !claimed.assign)
    const data=Object.fromEntries(claimed.fields.map(f=>[f.label,f.value]))
    assert.equal(data['联系人'],'隔离样本')
    const label=data['公司地址']?'公司地址':'意向产品'
    assert.equal(data[label],label==='公司地址'?'虚构样本地址':'接头焦')
    assert.equal(data[label==='公司地址'?'意向产品':'公司地址'],undefined)
    found.add(label)
    const working=await call(path,{requestId:randomUUID(),action:'working',revision:claimed.revision,note:'隔离跟进'})
    assert.equal(working.state,'working')
    const done=await call(path,{requestId:randomUUID(),action:'resolved',revision:working.revision,note:'隔离办结'})
    assert.equal(done.state,'resolved')
  }
  assert.equal(found.size,2)
  assert.equal((await call(root+'list',list)).rows.length,0)
  assert.equal((await call(root+'list',{...list,filter:'closed'})).rows.length,2)
  console.log('INBOX_PASS',2,'consent, replay, workbench, claim, fields, follow-up, resolve, scope')
  return credentials
}
