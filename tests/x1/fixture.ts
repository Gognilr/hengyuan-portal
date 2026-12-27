/** Creates a brand-new loopback demo DB. Never accepts an existing DB or production profile. */
import assert from 'node:assert/strict'
import type { GrantInput } from '../../src/access/account-contract'
import type { IntakeRoute, IntakeSettings } from '../../src/lib/intake/contract'
import type { Product } from '../../src/payload-types'
import {existsSync,readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomBytes,randomUUID,createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const dir=realpathSync(process.argv[2]||'/nonexistent')
if(dirname(dir)!==realpathSync(tmpdir())||!basename(dir).startsWith('hy-x1-')||process.env.PORTAL_PROFILE!=='demo'||process.env.NODE_ENV==='production')throw Error('Requires a new private X1 demo directory')
const file=join(dir,'hengyuan-demo.sqlite')
if(existsSync(file)||process.env.DATABASE_URI!=='file:'+file||process.env.PORTAL_DEMO_DIR!==dir||process.env.PORTAL_MEDIA_DIR!==join(dir,'media'))throw Error('X1 demo path mismatch or DB exists')
const {getPayload,createLocalReq}=await import('payload'),{default:config}=await import('../../src/payload.config')
const db=await getPayload({config})
try {
 await db.db.migrate()
 const password=randomBytes(32).toString('hex')
 const {initializeFirstAdmin}=await import('../../src/lib/builder/first-user')
 const {accountView,changeAccount}=await import('../../src/access/accounts')
 const adminEmail='admin-x1@example.invalid'
 const adminId=await initializeFirstAdmin(db,{email:adminEmail,displayName:'测试平台管理员',password})
 async function signIn(email:string){
   const {token}=await db.login({collection:'users',data:{email,password}})
   assert.ok(token)
   const {user}=await db.auth({headers:new Headers({authorization:'JWT '+token})})
   assert.ok(user && '_sid' in user && user._sid)
   return user
 }
 const admin=await signIn(adminEmail)
 assert.equal(admin.id,adminId)
 const platform={user:admin,overrideAccess:false}
 const local=()=>createLocalReq({user:admin,fallbackLocale:false},db)
 async function invite(email:string,displayName:string,grants:GrantInput[]){
   const invited=await db.create({...platform,collection:'users',data:{email,displayName,password,role:'site_editor'}})
   for(const grant of grants){
     const view=await accountView(await local())
     const target=view.accounts.find(account=>account.id===invited.id)
     assert.ok(view.manage && target)
     const result=await changeAccount(await local(),{
       action:'bind',sessionScope:view.sessionScope,target:target.id,version:target.version,
       requestId:randomUUID(),reason:'X1 synthetic role assignment',grant,
     })
     assert.equal(result.ok,true)
   }
   const saved=(await accountView(await local())).accounts.find(account=>account.id===invited.id)
   assert.ok(saved)
   assert.deepEqual(saved.grants.map(({duty,site,actions})=>({duty,site,actions})),grants)
   return invited.id
 }
 // Only this synthetic site opts into the studio's bilingual material preset.
 const {materialTerms}=await import('../../src/lib/site/catalogue-contract')
 // This is a legacy compatibility fixture. Platform creation only saves a draft.
 const site=await db.create({collection:'sites',...platform,draft:true,data:{
   slug:'hytcl',theme:'industrial-blue-dark',domain:'hytcl.example.invalid',name:'恒源碳材 · 合成验收',
   shortName:'碳材验收站',designVersion:'legacy',listed:true,_status:'draft',siteStatus:'active',
   catalogTerms:materialTerms,
 }})
 assert.equal(site._status,'draft')
 const editor='publisher-x1@example.invalid'
 await invite(editor,'试点内容负责人',[
   {duty:'site_admin',site:site.id,actions:['configure']},
   {duty:'site_editor',site:site.id,actions:['edit']},
   {duty:'publisher',site:site.id,actions:['publish']},
   {duty:'uploader',site:site.id,actions:['upload']},
 ])
 const opts={user:await signIn(editor),overrideAccess:false}
 const published=await db.update({collection:'sites',id:site.id,...opts,locale:'zh',
   data:{name:'恒源碳材 · 合成验收',shortName:'碳材验收站',_status:'published'}})
 assert.equal(published._status,'published')
 assert.deepEqual(published.catalogTerms,materialTerms)
 const english=await db.update({collection:'sites',id:site.id,...opts,locale:'en',data:{name:'Carbon materials · synthetic pilot',shortName:'Materials pilot',_status:'published'}})
 assert.equal(english._status,'published')
 assert.deepEqual(english.catalogTerms,materialTerms)
 const landscape=await db.create({collection:'pages',...opts,locale:'zh',data:{site:site.id,slug:'home',title:'验收首页',isHome:true,_status:'published',layout:[
  {blockType:'ctaBanner',heading:'旧版首页询价推广',primaryLabel:'原立即询价入口',primaryHref:'#inquiry',secondaryLabel:'原产品目录',secondaryHref:'/products'},
 ]}})
 await db.update({collection:'pages',id:landscape.id,...opts,locale:'en',data:{title:'Pilot home',_status:'published',layout:landscape.layout!.map(block=>({
  ...block,heading:'Old homepage inquiry promotion',primaryLabel:'Old request a quote',secondaryLabel:'Original product directory',
 }))}})
 const contact=await db.create({collection:'pages',...opts,locale:'zh',data:{site:site.id,slug:'contact',pageRole:'contact',intakePlacement:'contact',title:'联系我们（合成）',_status:'published'}})
 await db.update({collection:'pages',id:contact.id,...opts,locale:'en',data:{title:'Contact (synthetic)',_status:'published'}})
 const desk:GrantInput={duty:'business',site:site.id,actions:['receive','claim','process']}
 const deskId=await invite('desk-x1@example.invalid','试点商务经办',[desk])
 const peerId=await invite('peer-x1@example.invalid','第二位试点经办',[desk])
 assert.notEqual(deskId,peerId)
 execFileSync('python',['tests/t1/make-pdf.py',dir])
 const media=await db.create({collection:'media',...opts,filePath:join(dir,'source.pdf'),data:{site:site.id,alt:'合成核准资料',purpose:'editorial',visibility:'private'} as any})
 const hash=createHash('sha256').update(readFileSync(join(dir,'source.pdf'))).digest('hex')
 const peer=await signIn('peer-x1@example.invalid')
 assert.equal(peer.id,peerId)
 const matrixValues=(rows:Product['specMatrix'])=>rows?.map(row=>({
   indicator:row.indicator,unit:row.unit??null,method:row.method??null,valueMode:row.valueMode??null,
   gradeValues:(row.gradeValues??[]).map(cell=>cell.value),
   gradeEntries:(row.gradeEntries??[]).map(({gradeCode,value})=>({gradeCode,value})),
 }))
 let storageApplicationId:string|undefined
 for(const [i,slug] of ['pilot-coke','pilot-graphite'].entries()) {
   // Keep the historical rows as recorded, without assuming a grade order.
   const specMatrix:NonNullable<Product['specMatrix']>=[
     {indicator:'测试粒径',unit:'μm',method:'合成方法',gradeValues:i?[]:[{value:'≥ 5'},{value:'0'},{value:'≤ 8'}]},
     {indicator:'未披露指标',gradeValues:[]},
   ]
   const indicators=['Test particle size','Undisclosed parameter']
   if(!i){
     // Independent coded rows deliberately store entries out of display order.
     specMatrix.push(
       {indicator:'分牌号粒径',unit:'μm',method:'合成方法',valueMode:'gradeEntries',gradeEntries:[
         {gradeCode:'C-C',value:'≤ 8'},{gradeCode:'C-A',value:'≥ 5'},{gradeCode:'C-B',value:'0'},
       ]},
       {indicator:'未披露牌号指标',valueMode:'gradeEntries',gradeEntries:[]},
     )
     indicators.push('Particle size by grade','Undisclosed grade parameter')
   }
   const name={zh:i?'石墨样品（合成）':'针状焦（合成）',en:i?'Graphite (fixture)':'Needle coke (fixture)'}
   const summary={zh:'隔离测试样品，无商业效力。',en:'Synthetic specimen; not for commercial use.'}
   const application={zh:i?'储能':'石墨电极',en:i?'Energy storage':'Graphite electrodes'}
   const grades=i?[{gradeCode:'G-X'}]:[{gradeCode:'C-A'},{gradeCode:'C-B'},{gradeCode:'C-C'}]
   assert.equal(indicators.length,specMatrix.length)
   // A fresh local demo create is the only point at which these historical
   // indicators can be supplied. Both titles belong to the same saved row.
   const req=await createLocalReq({user:opts.user,locale:'all',fallbackLocale:false},db)
   const product=await db.create({collection:'products',...opts,req,depth:0,fallbackLocale:false,data:{
    site:site.id,slug,name:{zh:name.zh},seriesCode:i?'GX':'CX',summary:{zh:summary.zh},_status:'published',
    applications:[{label:{zh:application.zh}}],grades,
    specMatrix:specMatrix.map((row,k)=>({...row,indicator:{zh:row.indicator,en:indicators[k]}})),
    ...(!i?{tdsFile:media.id,originalApproval:{mediaId:media.id,issuedAt:'2025-01-01',revision:'SYN-R1',sha256:hash}}:{})
   } as any})
   assert.equal(product._status,'published')
   assert.equal(product.applications?.length,1)
   const useId=product.applications?.[0]?.id
   assert.ok(useId)
   if(slug==='pilot-graphite')storageApplicationId=useId
   const rowIds=product.specMatrix?.map(row=>row.id)
   assert.ok(rowIds?.every(id=>!!id))
   assert.equal(new Set(rowIds).size,specMatrix.length)
   // Normal English publication updates the product and the original use ID only.
   const translated=await db.update({collection:'products',id:product.id,...opts,locale:'en',fallbackLocale:false,depth:0,
     data:{name:name.en,summary:summary.en,_status:'published',applications:[{id:useId,label:application.en}]}})
   assert.equal(translated._status,'published')
   assert.ok(translated.specMatrix?.length)
   const versions=async()=>{
     const result=await db.findVersions({collection:'products',...opts,depth:0,locale:'en',fallbackLocale:false,
       where:{parent:{equals:product.id}},sort:'-id',limit:1})
     const head=result.docs[0]
     assert.ok(head?.latest)
     assert.equal(head.version._status,'published')
     assert.equal(head.version.updatedAt,translated.updatedAt)
     return {count:result.totalDocs,id:head.id}
   }
   const before=await versions()
   const altered=translated.specMatrix.map((row,k)=>k===0?{...row,indicator:'Changed historical title'}:row)
   await assert.rejects(db.update({collection:'products',id:product.id,...opts,locale:'en',fallbackLocale:false,
     data:{_status:'published',specMatrix:altered}}),
     {status:422,message:'旧指标的名称、顺序、原值、单位和方法只读。新指标请选择按牌号编码。'})
   await assert.rejects(db.update({collection:'products',id:product.id,user:peer,overrideAccess:false,locale:'en',
     data:{_status:'published',specMatrix:altered}}),{status:403})
   assert.deepEqual(await versions(),before)
   for(const locale of ['zh','en'] as const){
     const live=await db.findByID({collection:'products',id:product.id,locale,fallbackLocale:false,depth:0,draft:false,
       context:{publicSiteScope:site.id},overrideAccess:false})
     assert.equal(live.site,site.id)
     assert.equal(live.slug,slug)
     assert.equal(live._status,'published')
     assert.equal(live.updatedAt,translated.updatedAt)
     assert.equal(live.name,name[locale])
     assert.equal(live.summary,summary[locale])
     assert.deepEqual(live.applications?.map(({id,label})=>({id,label})),[{id:useId,label:application[locale]}])
     assert.deepEqual(live.grades?.map(g=>g.gradeCode),grades.map(g=>g.gradeCode))
     assert.deepEqual(live.specMatrix?.map(row=>row.id),rowIds)
     const expected=locale==='zh'?specMatrix:specMatrix.map((row,k)=>({...row,indicator:indicators[k]}))
     assert.deepEqual(matrixValues(live.specMatrix),matrixValues(expected))
     assert.equal(live.image??null,product.image??null)
     assert.equal(live.imageUrl??null,product.imageUrl??null)
     if(slug==='pilot-coke'){
       assert.equal(live.tdsFile,media.id)
       assert.equal(live.originalApproval?.mediaId,media.id)
       assert.equal(live.originalApproval?.revision,'SYN-R1')
       assert.equal(live.originalApproval?.issuedAt?.slice(0,10),'2025-01-01')
       assert.equal(live.originalApproval?.sha256,hash)
     }else{
       assert.equal(live.tdsFile??null,null)
       assert.equal(live.originalApproval?.sha256??null,null)
     }
   }
 }
 const products=await db.find({collection:'products',locale:'en',fallbackLocale:false,draft:false,
   context:{publicSiteScope:site.id},overrideAccess:false,depth:0,
   where:{and:[{site:{equals:site.id}},{slug:{equals:'pilot-coke'}},{_status:{equals:'published'}}]}})
 assert.equal(products.totalDocs,1)
 const coke=products.docs[0]
 const uses=coke.applications?.filter(a=>a.label==='Graphite electrodes') ?? []
 assert.equal(uses.length,1)
 const applicationId=uses[0].id
 assert.ok(applicationId)
 assert.ok(storageApplicationId && storageApplicationId!==applicationId)

 // Configure only the published contact and selected material through the site's S05 command.
 const {runBuilderCommand}=await import('../../src/lib/builder/commands')
 const editorReq=()=>createLocalReq({user:opts.user,fallbackLocale:false},db)
 const session=await runBuilderCommand(await editorReq(),'GET',['workbench'],null,null)
 assert.equal(session.status,200)
 assert.equal(session.body.actorId,String(opts.user.id))
 const path=['sites',String(site.id),'intake-settings']
 async function settings(){
   const result=await runBuilderCommand(await editorReq(),'GET',path,null,session.body.sessionScope)
   assert.equal(result.status,200)
   const view=result.body as IntakeSettings & typeof result.body
   assert.equal(view.siteId,String(site.id))
   assert.ok(view.configure && view.bilingual && view.selfService)
   return view
 }
 const current=await settings()
 assert.deepEqual(current.routes,[])
 const items:IntakeRoute[]=[]
 for(const locale of ['zh','en'] as const){
   const en=locale==='en'
   for(const placement of ['page:'+contact.id,'product:'+coke.id]){
     const target=current.positions.find(p=>p.locale===locale && p.placement===placement)
     assert.ok(target && !target.stale && target.kind==='inquiry')
     assert.ok([deskId,peerId].every(id=>target.recipients.some(user=>user.id===id)))
     items.push({locale,placement,mode:'open',recipientId:deskId,approved:true,
       purpose:en?'Respond to synthetic material inquiries':'答复合成材料咨询',
       reason:en?'Identify the caller, return the call and understand the request.':'用于确认联系人、电话回复和了解需求。',
       notice:en?'Only the authorized pilot desk may use these details to reply.':'仅限试点授权经办人使用所填信息答复咨询。',
       noticeVersion:'X1-'+locale+'-'+placement.split(':')[0],retentionDays:7,
       query:true,paused:'',alternative:'',optional:[]})
   }
 }
 const saved=await runBuilderCommand(await editorReq(),'POST',path,{
   action:'routes',requestId:randomUUID(),baseRevision:current.revision,basis:current.basis,items,
 },session.body.sessionScope)
 assert.equal(saved.status,200)
 const configured=await settings()
 assert.equal(configured.revision,current.revision+1)
 assert.deepEqual(configured.routes,items)

 // Existing unassigned work stays in the native inbox. New visitor submissions use the channel above.
 let oldestId:number|undefined
 for(let i=0;i<51;i++){
   const entry=await db.create({collection:'inquiries',data:{site:site.id,category:'inquiry',status:i===0?'new':'resolved',receiptNo:randomBytes(20).toString('hex'),
     contactName:i===0?'最早一张待办':'已办结合成记录',phone:'00000000000',message:'Synthetic UI queue record'}})
   if(i===0)oldestId=entry.id
 }
 assert.ok(oldestId)
 // Keep all 51 ordinary rows. Newer historical complaints must not occupy
 // their page slots, change the pending total or enter a business desk.
 const legacyIds:number[]=[]
 for(const [sourcePage,isAnonymous] of [['/sites/hytcl/contact',false],['/sites/hytcl/suppliers',false],
   ['https://visitor.invalid/contact',true]] as const){
   const legacy=await db.create({collection:'inquiries',data:{site:site.id,category:'complaint',status:'new',
     receiptNo:'',sourcePage,isAnonymous,contactName:isAnonymous?'匿名':'旧件合成联系人',
     phone:isAnonymous?'-':'00000000000',message:'未归类历史合成件'}})
   assert.match(legacy.receiptNo,/^TS-\d{8}-[A-F0-9]{32}$/)
   legacyIds.push(legacy.id)
 }
 assert.equal((await db.count({collection:'inquiries',overrideAccess:true,
   where:{and:[{site:{equals:site.id}},{category:{equals:'complaint'}}]}})).totalDocs,3)
 const deskUser=await signIn('desk-x1@example.invalid')
 const count=await db.count({collection:'inquiries',user:deskUser,
   overrideAccess:false,where:{and:[{site:{equals:site.id}},{category:{equals:'inquiry'}}]}})
 assert.equal(count.totalDocs,51)
 // /api/inquiries is the public submission endpoint. Use Payload's authenticated
 // collection API to exercise both real pages without filtering by category.
 const visible:number[]=[]
 for(const page of [1,2]){
   const result=await db.find({collection:'inquiries',user:deskUser,overrideAccess:false,depth:0,
     where:{site:{equals:site.id}},sort:'-id',page,limit:50})
   assert.equal(result.totalDocs,51)
   assert.equal(result.totalPages,2)
   assert.equal(result.page,page)
   assert.equal(result.hasNextPage,page===1)
   assert.equal(result.docs.length,page===1?50:1)
   assert.ok(result.docs.every(doc=>doc.site===site.id && doc.category==='inquiry'))
   visible.push(...result.docs.map(doc=>doc.id))
 }
 assert.equal(new Set(visible).size,51)
 assert.equal(visible.at(-1),oldestId)
 assert.ok(legacyIds.every(id=>!visible.includes(id)))
 writeFileSync(join(dir,'session.json'),JSON.stringify({password,siteId:site.id,hash,deskId,peerId,oldestId,legacyIds,
   productId:String(coke.id),productUpdatedAt:coke.updatedAt,applicationId,storageApplicationId}),{mode:0o600})
 console.log('X1_SYNTHETIC_FIXTURE_READY')
} finally {await db.destroy()}
