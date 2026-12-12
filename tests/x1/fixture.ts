/** Creates a brand-new loopback demo DB. Never accepts an existing DB or production profile. */
import {existsSync,readFileSync,writeFileSync,realpathSync} from 'node:fs'
import {basename,dirname,join} from 'node:path'
import {tmpdir} from 'node:os'
import {randomBytes,createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const dir=realpathSync(process.argv[2]||'/nonexistent')
if(dirname(dir)!==realpathSync(tmpdir())||!basename(dir).startsWith('hy-x1-')||process.env.PORTAL_PROFILE!=='demo'||process.env.NODE_ENV==='production')throw Error('Requires a new private X1 demo directory')
const file=join(dir,'hengyuan-demo.sqlite')
if(existsSync(file)||process.env.DATABASE_URI!=='file:'+file||process.env.PORTAL_DEMO_DIR!==dir||process.env.PORTAL_MEDIA_DIR!==join(dir,'media'))throw Error('X1 demo path mismatch or DB exists')
const {getPayload}=await import('payload'),{default:config}=await import('../../src/payload.config')
const db=await getPayload({config})
try {
 await db.db.migrate()
 const password=randomBytes(32).toString('hex')
 const admin=await db.create({collection:'users',data:{email:'admin-x1@example.invalid',displayName:'测试平台管理员',role:'super_admin',password}})
 const opts={user:admin,overrideAccess:false}
 const site=await db.create({collection:'sites',...opts,data:{slug:'hytcl',theme:'industrial-blue-dark',domain:'hytcl.example.invalid',name:'恒源碳材 · 合成验收',shortName:'碳材验收站',navigation:[
   {label:'目录',href:'/products',children:[{label:'材料样品',href:'/products/pilot-coke'}]},
 ],_status:'published',siteStatus:'active'}})
 await db.update({collection:'sites',id:site.id,...opts,locale:'en',data:{name:'Carbon materials · synthetic pilot',shortName:'Materials pilot',
   navigation:site.navigation!.map(item=>({...item,label:'Catalogue',children:item.children!.map(child=>({...child,label:'Material sample'}))})),
   _status:'published'}})
 const landscape=await db.create({collection:'pages',...opts,locale:'zh',data:{site:site.id,slug:'home',title:'验收首页',isHome:true,_status:'published',layout:[
  {blockType:'ctaBanner',heading:'旧版首页询价推广',primaryLabel:'原立即询价入口',primaryHref:'#inquiry',secondaryLabel:'原产品目录',secondaryHref:'/products'},
 ]}})
 await db.update({collection:'pages',id:landscape.id,...opts,locale:'en',data:{title:'Pilot home',_status:'published',layout:landscape.layout!.map(block=>({
  ...block,heading:'Old homepage inquiry promotion',primaryLabel:'Old request a quote',secondaryLabel:'Original product directory',
 }))}})
 const contact=await db.create({collection:'pages',...opts,locale:'zh',data:{site:site.id,slug:'contact',title:'联系我们（合成）',_status:'published'}})
 await db.update({collection:'pages',id:contact.id,...opts,locale:'en',data:{title:'Contact (synthetic)',_status:'published'}})
 await db.create({collection:'users',...opts,data:{email:'desk-x1@example.invalid',displayName:'试点商务经办',role:'business' as any,password,sites:[site.id]}})
 await db.create({collection:'users',...opts,data:{email:'peer-x1@example.invalid',displayName:'第二位试点经办',role:'business' as any,password,sites:[site.id]}})
 execFileSync('python',['tests/t1/make-pdf.py',dir])
 const media=await db.create({collection:'media',...opts,filePath:join(dir,'source.pdf'),data:{site:site.id,alt:'合成核准资料',purpose:'editorial',visibility:'private'} as any})
 const hash=createHash('sha256').update(readFileSync(join(dir,'source.pdf'))).digest('hex')
 for(const [i,slug] of ['pilot-coke','pilot-graphite'].entries()) {
   const product=await db.create({collection:'products',...opts,locale:'zh',data:{site:site.id,slug,name:i?'石墨样品（合成）':'针状焦（合成）',seriesCode:i?'GX':'CX',summary:'隔离测试样品，无商业效力。',_status:'published',
    applications:[{label:i?'储能':'石墨电极'}],grades:i?[{gradeCode:'G-X'}]:[{gradeCode:'C-A'},{gradeCode:'C-B'},{gradeCode:'C-C'}],
    specMatrix:[{indicator:'测试粒径',unit:'μm',method:'合成方法',gradeValues:i?[]:[{value:'≥ 5'},{value:'0'},{value:'≤ 8'}]},{indicator:'未披露指标',gradeValues:[]}],
    ...(!i?{tdsFile:media.id,originalApproval:{mediaId:media.id,issuedAt:'2025-01-01',revision:'SYN-R1',sha256:hash}}:{})
   } as any})
   await db.update({collection:'products',id:product.id,...opts,locale:'en',data:{name:i?'Graphite (fixture)':'Needle coke (fixture)',summary:'Synthetic specimen; not for commercial use.',_status:'published',
    applications:product.applications!.map(a=>({...a,label:i?'Energy storage':'Graphite electrodes'})),specMatrix:product.specMatrix!.map((r,k)=>({...r,indicator:k?'Undisclosed parameter':'Test particle size',method:k?'':'Synthetic method'}))}})
 }
 for(let i=0;i<51;i++)await db.create({collection:'inquiries',data:{site:site.id,category:'inquiry',status:i===0?'new':'resolved',receiptNo:randomBytes(20).toString('hex'),
   contactName:i===0?'最早一张待办':'已办结合成记录',phone:'00000000000',message:'Synthetic UI queue record'}})
 writeFileSync(join(dir,'session.json'),JSON.stringify({password,siteId:site.id,hash}),{mode:0o600})
 console.log('X1_SYNTHETIC_FIXTURE_READY')
} finally {await db.destroy()}
