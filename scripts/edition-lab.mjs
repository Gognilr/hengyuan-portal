// Offline acceptance only. Always a new temp DB, never a running instance.
import assert from 'node:assert/strict'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {readFileSync,writeFileSync,mkdtempSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve,join,basename} from 'node:path'
import {spawnSync} from 'node:child_process'
import {carbonEdition,carbonContacts,carbonMeasurements,marketKeys,stages} from '../src/seed-data/carbon-edition.ts'
import {industryTemplate} from '../src/lib/design/industry-template.ts'

const rehearsal=process.argv[2]==='--three-site-copy'
const closed=process.argv[2]==='--first-preview'
assert.ok(rehearsal ? process.argv.length===5 : (closed || process.argv[2]==='--isolated') && process.argv.length===4)
assert.ok(!Object.keys(process.env).some(k=>/^(PORTAL_|PAYLOAD_|NEXT_PUBLIC_|DATABASE_URI$)/.test(k)))
assert.ok(!readdirSync('.').some(f=>f.startsWith('.env') && f!=='.env.example'))
const source=resolve(process.argv[3])
// Pin the reviewed source capture, including its photo manifest. The script
// must not accept another catalogue merely because the row counts match.
const originals={
  catalog:'0936dee99445069156f5acf5972a388c755ef223a3a297e4b5b14c9a3ed26dae',
  news:'97d83d97ed109951939d14114b5c681a9002be39ea8847837fbedebcc384411d',
  sha256:'0c2cd300c3d8a9d239d1566d0a5bb9ff1aee29502b12516cb0fb97c8012f84eb',
}
const json=name=>{
  const bytes=readFileSync(join(source,name+'.json'))
  assert.equal(createHash('sha256').update(bytes).digest('hex'),originals[name],name)
  return JSON.parse(bytes.toString('utf8'))
}
const proofs=json('sha256'), catalog=json('catalog'),news=json('news')
assert.equal(news.length,16)
assert.equal(catalog.products.length,13)
assert.equal(Object.keys(catalog.groups).length,8)
assert.equal(catalog.indicators.length,10)
const dir=mkdtempSync(join(tmpdir(),'portal-edition-'))
const origin='https://edition.example.invalid'
const env={NODE_ENV:'production',PORTAL_PROFILE:'production',PORTAL_BUILDER_V1:'1',NEXT_PUBLIC_APP_URL:origin,
  NEXT_TELEMETRY_DISABLED:'1',PAYLOAD_SECRET:randomBytes(42).toString('hex'),DATABASE_URI:'file:'+join(dir,'edition.sqlite'),
  PORTAL_MEDIA_DIR:join(dir,'media')}
Object.assign(process.env,env)
const prior=rehearsal ? await import('./three-site-fixture.mjs') : null
if(prior) prior.copyFixture(resolve(process.argv[4]),dir)
else {
  const init=spawnSync(process.execPath,['--import','tsx','scripts/init-production.ts'],{encoding:'utf8',env:process.env,timeout:120000})
  assert.equal(init.status,0,init.stderr)
  assert.match(init.stdout,/PORTAL_INIT_COMPLETE/)
}
const {getPayload,createLocalReq}=await import('payload')
const {default:config}=await import('../src/payload.config.ts')
const db=await getPayload({config})
try {
  const {initializeFirstAdmin}=await import('../src/lib/builder/first-user.ts')
  const http=await import('../src/app/(frontend)/api/builder/v1/[...segments]/route.ts')
  const {getPublicSitePage}=await import('../src/lib/site/queries.ts')
  const {currentAccount}=await import('../src/access/current.ts')
  const {withBuilderTransaction}=await import('../src/lib/builder/store.ts')
  const {writeImage}=await import('../src/lib/builder/image-command.ts')
  const account=prior ? await prior.testOperator() : {email:'operator@example.invalid',password:randomBytes(26).toString('hex')}
  if(!prior) await initializeFirstAdmin(db,{...account,displayName:'隔离工作室'})
  const {token}=await db.login({collection:'users',data:account})
  assert.ok(token)
  const {user}=await db.auth({headers:new Headers({authorization:'JWT '+token})})
  async function request(){
    const req=await createLocalReq({user,locale:'zh',fallbackLocale:false},db)
    req.user={...await currentAccount(req),collection:'users'}
    return req
  }
  const run=async fn=>withBuilderTransaction(await request(),fn)
  let session=''
  async function send(path,input,method=input?'POST':'GET') {
    const url=origin+'/api/builder/v1/'+path
    const response=await http[method](new Request(url,{method,headers:{origin,authorization:'JWT '+token,
      ...(path==='sites'&&method==='GET'?{}:{'x-builder-session':session}),'content-type':'application/json','x-portal-action':'builder'},
      ...(input?{body:JSON.stringify(input)}:{})}),{params:Promise.resolve({segments:path.split('/')})})
    const result=await response.json()
    if(![200,201].includes(response.status)) throw Error(method+' '+path+' '+response.status+' '+JSON.stringify(result).slice(0,900))
    return result
  }
  async function refresh(){session=(await send('sites')).sessionScope;assert.ok(session)}
  await refresh()
  const slug='hytcl',name='恒源碳材料股份有限公司'
  const modules=['products','news','procurement','inquiries','careers','search','customForms']
  const home=industryTemplate(name,modules,'carbon')
  const pages=[home,...carbonEdition]
  const plan={schemaVersion:'1.0',site:{slug,name,shortName:'恒源碳材料',starterKey:'brand',theme:'enterprise-navy',
    primaryLocale:'zh',locales:['zh'],catalogMode:'standard',modules},pages:pages.map(({title,slug})=>({
    key:slug,title,slug,role:slug==='home'?'home':['contact','exchange'].includes(slug)?'contact':'standard',leadMode:'auto',
    blocks:[{key:'heading',type:'intro',title,variant:'text'}]})),navigation:[]}
  const site=prior ? await prior.existingSite(send,slug) : await send('sites',{requestId:randomUUID(),plan})
  const root='sites/'+site.siteId+'/',ids=site.pageIds,id=Number(site.siteId)
  const get=path=>send(root+path)
  const post=(path,data,method='POST')=>send(root+path,{requestId:randomUUID(),...data},method)
  const board=()=>get('pages/zh')
  await refresh()
  if(prior) await prior.preparePages({get,post,patch:send,board,plan,ids,release})
  else await post('lifecycle',{action:'brand',baseRevision:site.revision,brandPack:'carbon'})
  await refresh()
  const review=await board()
  const original=review.appearance.brandReview.options.find(row=>row.ref.includes(':asset:carbon:'))
  assert.ok(original)
  await post('draft',{baseRevision:review.site.revision,locale:'zh',changes:{theme:plan.site.theme,brandIdentity:{header:original.ref,footer:original.ref}}},'PATCH')
  if(prior) await release('appearance',[{kind:'site',id:site.siteId}])
  const nav=(label,key,children=[])=>({label,...(ids[key]?{targetKind:'page',pageId:+ids[key]}:
    {targetKind:'module',moduleKey:key}),...(children.length?{children:children.map(([l,k])=>nav(l,k))}:{})})
  const navigation=[nav('走进恒源','about',[['公司简介','about'],['企业文化','culture'],['生产基地','plant'],['生产工艺','process']]),
    nav('产品中心','products',[['检测指标对比','compare']]),nav('技术研发','institute'),nav('绿色发展','sustainability'),nav('新闻中心','news',[['公司新闻','news'],['公示公告','notices']]),
    nav('采购合作','cooperation',[['采购合作','cooperation'],['原料采购','feedstock'],['物资采购','supplies'],['采购公告','tenders'],['交流合作','exchange']]),
    nav('采购公告','tenders'),nav('人才招聘','talent'),nav('联系我们','contact',[['联系方式','contact'],['投诉建议','feedback']])]
  await post('draft',{baseRevision:(await board()).site.revision,locale:'zh',changes:{navigation}},'PATCH')
  async function release(scope,targets){
    const spec={scope,targets,locales:['zh']}
    const check=await send(root+'check',spec)
    if(!check.canPublish)throw Error('发布检查 '+JSON.stringify(check.issues).slice(0,1300))
    await post('publish',{...spec,locales:check.affectedLocales,revisionSet:check.revisionSet})
  }
  if(prior) await release('navigation',[{kind:'site',id:site.siteId}])
  else await release('first',[{kind:'site',id:site.siteId},...Object.values(ids).map(id=>({kind:'page',id:String(id)}))])
  console.log('SITE',Object.keys(ids).length)
  await refresh()
  for(const {metric,title,order} of carbonMeasurements){
    const result=await post('profiles',{action:'save',locale:'zh',id:null,version:0,draft:{type:'fact',title,order,
      pageId:null,image:null,body:'',metric,source:'https://www.hytcl.cn/ABOUT/',edition:'官网企业简介',confirmed:true}})
    await post('profiles',{action:'publish',locale:'zh',id:result.id,version:result.version})
  }
  const references=[
    ['report','查看官网检测报告','jiance/'],['feedback','查看官网告知全文','complaint/'],
    ['supplies','查看官网物资采购','PURCHASE/GOODS/'],['feedstock','查看官网原料采购','PURCHASE/MATERIAL/'],
    ['tenders','查看官网采购招投标','PURCHASE/CAIGOU/'],['notices','查看官网企业公告','PUBLICITY/NOTICE/']
  ]
  const channel='channels/links'
  const saveLinkState=async(operation,extra={})=>{
    const {revision,basis}=await get(channel)
    await post(channel,{operation,basis,baseRevision:revision,...extra})
  }
  if(!(await get(channel)).draft.enabled) await saveLinkState('toggle',{enabled:true})
  // Review / expiry apply only to this disposable local run.
  const until=new Date(Date.now()+86400000).toISOString()
  await saveLinkState('submit',{change:{type:'links',groups:[{id:'official-info',name:'官网原文',
    links:references.map(([key,label,path])=>({id:'original-'+key,label,href:'https://www.hytcl.cn/'+path,
      locale:'zh',owner:name,startsAt:'',until,reviewAt:until,status:'verified',
      observed:'https://www.hytcl.cn/'+path,note:'隔离联调，仅引用原网站资料'}))}]}})
  await saveLinkState('publish')
  async function settings(action,items){
    const state=await get('intake-settings')
    await post('intake-settings',{action,baseRevision:state.revision,basis:state.basis,items})
  }
  await settings('contacts',carbonContacts)
  console.log('SHARED',carbonMeasurements.length,carbonContacts.length)
  const photos={}
  const alt={'plant.jpg':'厂区全景','Cabout-10.jpg':'厂区正门','C-12.jpg':'装置全景','about1.webp':'办公楼外景',
    'institute.jpg':'研究院人员在装置现场','labroom.jpg':'研究院实验室','lab.jpg':'研究人员观察样品',
    'bench.webp':'研究人员在设备旁记录数据','works.webp':'塔架与管线','towers.jpg':'装置近景'}
  for(const [i,[label]] of stages.entries())alt['unit'+i+'.webp']=label+'工序示意'
  for(const p of catalog.products)alt[p.image]=p.name
  for(const n of news)for(const f of n.images)alt[f]=n.title
  for(const [file,label] of Object.entries(alt)){
    assert.equal(basename(file),file)
    const data=readFileSync(join(source,file))
    assert.equal(createHash('sha256').update(data).digest('hex'),proofs[file],file)
    const type='image/'+(file.endsWith('.jpg')?'jpeg':file.split('.').at(-1))
    const form=new FormData()
    form.set('file',new Blob([data],{type}),file)
    const originUrl=news.find(n=>n.images.includes(file))?.url??(catalog.products.some(p=>p.image===file)?catalog.url:'用户确认的全站栏目样稿')
    for(const [k,v] of Object.entries({requestId:randomUUID(),locale:'zh',alt:label,source:originUrl,license:'用户提供的内部设计资料，仅用于隔离联调',expiresAt:''}))form.set(k,v)
    const {mediaId,revision}=(await run(req=>writeImage(req,site.siteId,form))).body
    photos[file]={id:mediaId,revision}
  }
  console.log('PHOTOS',Object.keys(photos).length)
  const postIds={}
  const {siteRevision,entries}=await get('news')
  if(prior) assert.equal(entries.length,news.length)
  for(const n of news){
    assert.ok(n.url.startsWith('https://www.hytcl.cn/'))
    const draft={title:n.title,content:n.paras.join('\n'),slug:'report-'+n.slug,category:'company_news',recommended:false,
      source:'恒源碳材料股份有限公司',summary:'',publishedAt:n.date,eventDate:'',cover:n.slug==='16'?photos['towers.jpg']:null,
      body:{kind:n.paras.length?'article':'poster',originalUrl:n.url,images:n.images.map(file=>({...photos[file],caption:''}))}}
    const previous=prior?.matchArticle(entries,n.title)
    if(previous) draft.slug=previous.draft.slug
    const saved=await post('news',{action:'save',draft,siteRevision,postId:previous?.id??null,baseRevision:previous?.revision??0})
    const stamp={siteRevision,postId:saved.postId,baseRevision:saved.revision,locales:['zh']}
    const {revisionSet}=await send(root+'news',{...stamp,action:'check',operation:'publish'})
    await post('news',{...stamp,action:'publish',revisionSet})
    postIds[n.slug]=+saved.postId
  }
  console.log('NEWS',Object.keys(postIds).length)
  const existing=prior && await prior.inventory(db,request,id,catalog)
  const cats=existing?.categories??{}
  if(!existing) for(const [i,[key,label]] of Object.entries(catalog.groups).entries()){
    const req=await request()
    cats[key]=(await db.create({collection:'product-categories',req,overrideAccess:false,locale:'zh',depth:0,
      data:{site:id,name:label,slug:key,sortOrder:i+1}})).id
  }
  const order=['green','pre','large','powder','joint']
  const products={}
  for(const [i,p] of catalog.products.entries()){
    const photo=photos[p.image],req=await request()
    const old=existing?.products.get(p.id)
    const input={collection:'products',req,overrideAccess:false,locale:'zh',depth:0,draft:false,
      data:{site:id,entryKind:'product',category:cats[p.group],slug:old?.slug??p.id,name:p.name,
        cataloguePhotoOnly:true,catalogueOrder:i+1,featured:order.includes(p.id),
        featuredOrder:order.includes(p.id)?order.indexOf(p.id)+1:null,image:photo.id,imageRevision:photo.revision,
        ...(old && {summary:null,subtitle:null}),_status:'published'}}
    const product=old ? await db.update({...input,id:old.id,overrideLock:false}) : await db.create(input)
    products[p.id]=product.id
  }
  console.log('PRODUCTS',Object.keys(products).length)
  const coverData={
    'report':{matrix:{columns:[catalog.reports.electrode,catalog.reports.joint],
      rows:catalog.indicators.map(t=>({name:t.name,unit:t.unit,method:t.method,condition:t.condition||'',values:[t.electrode,t.joint]}))}},
    'industry-gallery':{facts:['capital','land','installations']},
    'industry-research':{asset:'lab.jpg'},'industry-impact':{asset:'C-12.jpg',facts:['solar'],article:postIds['15']},
    'industry-supply':{asset:'towers.jpg'},'industry-contact':{asset:'Cabout-10.jpg',contacts:marketKeys},
    'reports-1':{article:postIds['15']},'reports-2':{article:postIds['12']}}
  ;['plant.jpg','Cabout-10.jpg','C-12.jpg','towers.jpg'].forEach((asset,i)=>{coverData['industry-gallery-'+(i+1)]={asset}})
  ;['lab.jpg','labroom.jpg','bench.webp'].forEach((asset,i)=>{coverData['industry-research-'+(i+1)]={asset}})
  for(const page of [...carbonEdition,home]){
    const pageId=String(ids[page.slug])
    const current=await get('pages/'+pageId+'/zh')
    const cited=references.find(([key])=>key===(page.slug==='compare'?'report':page.slug))
    const layout=page.sections.map((s,index)=>{
      const common={blockKey:s.key,version:1,hidden:false,title:s.title}
      if(s.news)return {...common,blockType:'contentList',source:'news',variant:'gallery',limit:s.news}
      const {asset=s.asset,...fields}=coverData[s.key]||{}
      const img=asset&&photos[asset]
      if(asset)assert.ok(img,asset)
      return {...common,blockType:'intro',body:s.body||'',variant:'split',showcase:{...s.showcase,...fields,...(cited&&index===(page.slug==='compare'?0:1)?{citation:'original-'+cited[0]}:{})},
        ...(s.to&&{targetPageId:+ids[s.to==='research'?'institute':s.to]}),imageSlots:img?[{
          slot:'media',device:'common',scope:'zh',media:img.id,mediaVersion:img.revision,alt:alt[asset]}]:[]}
    })
    await send('pages/'+pageId+'/draft',{requestId:randomUUID(),locale:'zh',baseRevision:current.revision,
      imageBasis:current.imageBasis,changes:{title:page.title,layout,...(plan.pages.find(p=>p.key===page.slug).role==='contact'?{intakePlacement:'contact'}:{})}},'PATCH')
    await release('page',[{kind:'page',id:pageId}])
    const shown=await getPublicSitePage(slug,page.slug,'zh')
    assert.ok(shown?.site.fullCover,page.slug)
    assert.equal(shown.page.layout.length,layout.length)
    console.log('PAGE',page.slug,layout.length)
  }
  await prior?.retirePreviousPages(board,send)
  // A separate writer may already hold BEGIN IMMEDIATE when the studio opens.
  // Exercise the same authenticated GETs as the editor, without timing sleeps.
  const writer=await db.db.drizzle.$client.transaction('write')
  try {
    const [display,links,accounts]=await Promise.all([
      get('pages/'+ids.home+'/catalogue/zh'),get('channels/links'),get('channels/accounts')
    ])
    assert.equal(display.pageId,String(ids.home))
    assert.deepEqual(display.rows.map(row=>row.id).sort(),Object.values(products).sort())
    assert.equal(links.live.groups[0].links.length,references.length)
    assert.equal(accounts.kind,'accounts')
  } finally {
    await writer.rollback()
  }
  console.log('STUDIO_READ_DURING_WRITE',Object.keys(products).length,'links','accounts')
  const {checkEditionIntake}=await import('../tests/builder/edition-intake.mjs')
  const receiver=await checkEditionIntake({db,user,createLocalReq,site:id,slug,ids,get,settings,closed,origin})
  await prior?.verify({db,request,id,catalog,news,ids,products,postIds,dir})
  if(prior && receiver) writeFileSync(join(dir,'test-handler.json'),JSON.stringify(receiver),{mode:0o600,flag:'wx'})
  writeFileSync(join(dir,'run.json'),JSON.stringify(env),{mode:0o600})
  console.log('EDITION_READY',dir)
}finally{await db.destroy()}
