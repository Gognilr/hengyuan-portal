import assert from 'node:assert/strict'

type Send = (method:'GET'|'POST'|'PATCH',path:string,body?:object) => Promise<{status:number;body:any}>

/** Run after E05's original three-tenant assertions, in the same disposable DB. */
export async function ordinaryPageCases({send,editor,siteId,sourceId,otherId,publicIds,publicSurfaces}:{
  send:Send; editor:Send; siteId:string; sourceId:string; otherId:string; publicIds:()=>Promise<string[]>
  publicSurfaces:(path:string,title:string)=>Promise<{direct:string|null; search:boolean; sitemap:boolean; redirect:boolean}>
}) {
  const route = 'sites/' + siteId
  const pages = route + '/pages'
  const book = await send('GET',pages + '/zh')
  assert.equal(book.status,200)
  const baseRevision = book.body.site.revision
  const source = { id:sourceId, revision:book.body.pages.find((p:{id:string})=>p.id===sourceId).revision }
  const before = (await publicIds()).sort()
  assert.ok(before.includes(sourceId))
  const cmd = { requestId:'ordinary-new', baseRevision, title:'空白普通页', slug:'notes/one' }
  const fresh = await editor('POST',pages,cmd)
  assert.equal(fresh.status,200,JSON.stringify(fresh.body))
  assert.equal(fresh.body.revision,1)
  assert.equal((await editor('POST',pages,cmd)).body.eventId,fresh.body.eventId)
  assert.equal((await editor('POST',pages,{ ...cmd, title:'变更' })).body.code,'KEY_REUSED')
  assert.equal((await send('POST',pages,{ ...cmd, requestId:'ordinary-taken' })).body.code,'PATH_TAKEN')
  assert.equal((await send('POST',pages,{ ...cmd, requestId:'ordinary-role', pageRole:'home' })).status,400)
  assert.equal((await send('POST',pages,{ ...cmd, requestId:'ordinary-reserved', slug:'products/one' })).status,422)
  const copy = { ...cmd, requestId:'ordinary-copy', slug:'notes/two', title:'复制普通页', source }
  assert.equal((await send('POST',pages,{ ...copy, source:{ ...source,id:otherId } })).status,404)
  assert.equal((await send('POST',pages,{ ...copy, source:{ ...source,revision:source.revision+1 } })).status,409)
  const saved = await send('POST',pages,copy)
  assert.equal(saved.status,200,JSON.stringify(saved.body))
  const target = saved.body.pageIds.page
  assert.notEqual(target,sourceId)
  const draft = await send('GET',pages + '/' + target + '/zh')
  assert.equal(draft.body.fields.layout.length,1)
  const original = await send('GET',pages + '/' + sourceId + '/zh')
  assert.notEqual(draft.body.fields.layout[0].blockKey,original.body.fields.layout[0].blockKey)
  assert.equal(draft.body.fields.layout[0].body,original.body.fields.layout[0].body)
  const after = await send('GET',pages + '/zh')
  assert.deepEqual(after.body.navigation,book.body.navigation)
  assert.equal(after.body.site.revision,baseRevision)
  assert.deepEqual((await publicIds()).sort(),before)
  const absent = { direct:null, search:false, sitemap:false, redirect:false }
  assert.deepEqual(await publicSurfaces(copy.slug, copy.title), absent)
  const withdraw = 'pages/' + sourceId + '/unpublish'
  const ref = { requestId:'ordinary-ref',siteId,siteRevision:baseRevision,baseRevision:source.revision,
    confirmSlug:original.body.fields.slug }
  assert.equal((await editor('POST',withdraw,ref)).status,403)
  assert.equal((await send('POST',withdraw,ref)).body.code,'PUBLISH_BLOCKED')
  const scope = { scope:'page',targets:[{kind:'page',id:target}],locales:['zh'] }
  const checked = await send('POST',route+'/check',scope)
  assert.equal(checked.body.canPublish,true,JSON.stringify(checked.body))
  const published = await send('POST',route+'/publish',{ ...scope,requestId:'ordinary-publish',
    revisionSet:checked.body.revisionSet })
  assert.equal(published.status,200)
  assert.ok((await publicIds()).includes(target))
  assert.deepEqual(await publicSurfaces(copy.slug, copy.title),
    { direct:copy.title, search:true, sitemap:true, redirect:false })
  const takeDown = { ...ref,requestId:'ordinary-withdraw',confirmSlug:copy.slug,
    baseRevision:published.body.objects[0].revision }
  const endpoint = 'pages/' + target + '/unpublish'
  assert.equal((await send('POST',endpoint,{...takeDown,baseRevision:1})).status,409)
  const result = await send('POST',endpoint,takeDown)
  assert.equal(result.status,200,JSON.stringify(result.body))
  assert.equal(result.body.revision,takeDown.baseRevision+1)
  assert.equal((await send('POST',endpoint,takeDown)).body.eventId,result.body.eventId)
  assert.deepEqual((await publicIds()).sort(),before)
  assert.deepEqual(await publicSurfaces(copy.slug, copy.title), absent)
  assert.deepEqual((await send('GET',pages + '/' + target + '/zh')).body.fields,draft.body.fields)
  assert.equal((await send('POST',pages,{ ...cmd,requestId:'ordinary-held',slug:copy.slug })).body.code,'PATH_TAKEN')
}
