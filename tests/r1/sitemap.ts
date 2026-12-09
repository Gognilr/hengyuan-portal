import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
const dir=mkdtempSync(join(tmpdir(),'hy-r1-sitemap-'))
Object.assign(process.env,{PORTAL_PROFILE:'development',NODE_ENV:'test',PAYLOAD_SECRET:randomBytes(32).toString('hex'),DATABASE_URI:'file:'+join(dir,'map.sqlite'),PORTAL_MEDIA_DIR:join(dir,'media'),NEXT_TELEMETRY_DISABLED:'1'})
const [{getPayload},{default:config},{default:sitemap}]=await Promise.all([import('payload'),import('../../src/payload.config'),import('../../src/app/sitemap')])
const p=await getPayload({config})
try{
 const site=(slug:string,status:'active'|'paused'='active',product=true)=>p.create({collection:'sites',data:{slug,name:slug,shortName:slug,theme:'industrial-blue-dark',domain:slug+'.invalid',siteStatus:status,_status:'published',enabledModules:{products:product}}})
 const early=await site('alpha')
 for(let n=0;n<49;n++)await site('virtual-'+n)
 const late=await site('omega'),hidden=await site('retired','paused'),mute=await site('no-product','active',false)
 const product=(sid:number,slug:string,state:'published'|'draft'='published')=>p.create({collection:'products',draft:state==='draft',data:{site:sid,slug,name:slug,seriesCode:'S',summary:'Synthetic',_status:state}})
 for(let n=1;n<=201;n++)await product(early.id,'grade-'+n)
 await product(late.id,'same');await product(early.id,'same');await product(late.id,'only-omega')
 await product(hidden.id,'hidden');await product(mute.id,'closed');await product(early.id,'awaiting','draft')
 const page=(id:number,slug:string)=>p.create({collection:'pages',data:{site:id,slug,title:'Synthetic page',_status:'published'}})
 await page(late.id,'guide/overview');await page(hidden.id,'hidden-page');await page(mute.id,'products/reserved')
 const post=(id:number,slug:string)=>p.create({collection:'posts',data:{site:id,slug,title:'Fixture',summary:'Fixture',content:'Fixture',category:'company_news',publishedAt:'2025-05-01',_status:'published'}})
 await post(early.id,'alpha-news');await post(late.id,'omega-news');await post(hidden.id,'retired-news')
 delete process.env.NEXT_PUBLIC_APP_URL;await assert.rejects(sitemap(),/ORIGIN_REQUIRED/)
 process.env.NEXT_PUBLIC_APP_URL='https://review.example.invalid/';const all=await sitemap(), urls=all.map(x=>x.url), set=new Set(urls)
 assert.equal(set.size,urls.length)
 const has=(part:string)=>set.has('https://review.example.invalid'+part)
 assert.ok(has('/sites/omega/products/same')&&has('/sites/alpha/products/same')&&has('/sites/alpha/products/grade-201')&&has('/sites/omega/products/only-omega'))
 assert.equal(urls.filter(x=>x.includes('/sites/alpha/products/grade-')).length,201)
 assert.ok(!has('/sites/alpha/products/only-omega')&&!has('/sites/omega/products/grade-201')&&!has('/sites/alpha/products/awaiting')&&!has('/sites/no-product/products/closed')&&!urls.some(x=>x.includes('/sites/retired')))
 assert.ok(has('/sites/omega/guide/overview')&&!has('/sites/alpha/guide/overview')&&!has('/sites/no-product/products/reserved'))
 assert.ok(has('/sites/alpha/news/alpha-news')&&has('/sites/omega/news/omega-news')&&!has('/sites/alpha/news/omega-news'))
 assert.ok(urls.every(x=>new URL(x).origin==='https://review.example.invalid'))
 console.log('R1_SITEMAP_OK: 53 synthetic sites including paused, 201+ published scoped products, real Payload keyset pagination, no cross-site/draft/closed product URLs')
}finally{await p.destroy();rmSync(dir,{recursive:true,force:true})}
