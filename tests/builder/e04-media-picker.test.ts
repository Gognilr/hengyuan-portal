import assert from 'node:assert/strict'
import { join } from 'node:path'
import test from 'node:test'
import type { PayloadRequest } from 'payload'
import { CommandError } from '../../src/lib/builder/command-utils'
import {
  availableSiteImage, mediaPickerPage, readSiteImages, siteImageCandidate,
} from '../../src/lib/builder/media-picker'

const image = {
  id:40, site:7, purpose:'editorial', visibility:'public', category:'photo', mimeType:'image/jpeg',
  filename:'站点 图片.jpg', filesize:104, width:128, height:96, alt:'示例站点图',
}

test('E4 image picker projects only checked metadata, without suggesting a grant or reference inventory', () => {
  const candidate = siteImageCandidate(image,'7','zh')
  assert.ok(candidate)
  assert.deepEqual(candidate.choice,{
    id:40,owner:{kind:'site',siteId:'7'},usage:'editorial',category:'photo',mimeType:'image/jpeg',
    alt:'示例站点图',label:'示例站点图',src:'/api/media/file/' + encodeURIComponent(image.filename),
    width:128,height:96,
  })
  const untranslated = siteImageCandidate({...image,alt:null,width:null,category:'brand'},'7','en')?.choice
  assert.ok(untranslated)
  assert.equal(untranslated.label,'Site image #40')
  assert.equal(untranslated.alt,'')
  assert.equal(Object.hasOwn(untranslated,'width'),false)
  for (const restricted of [
    { id:0 },{ site:3 },{ site:null },{ site:undefined },{ site:'7' },{ visibility:'private' },
    { purpose:'career' },{ purpose:'inquiry' },{ category:'notice' },{ category:'tds' },{ filesize:0 },
    { filename:'../escape.jpg' },{ filename:'pictures\\private.jpg' },{ filename:'x%2fabc.jpg' },
    { filename:'other.webm' },{ filename:'\u202emarkup.jpg' },{ mimeType:'application/pdf' },
    { mimeType:'image/svg+xml' },{ mimeType:'image/png' },
  ]) assert.equal(siteImageCandidate({...image,...restricted},'7','zh'),undefined)
})

test('E4 image picker only returns a matching, readable regular file from the existing storage dir', async () => {
  const candidate = siteImageCandidate(image,'7','zh')
  assert.ok(candidate)
  const root = '/fixture-media'
  const seen: string[] = []
  const good = { isFile:()=>true, isSymbolicLink:()=>false, size:image.filesize }
  const read = async (path: string) => { seen.push(path) }
  const found = await availableSiteImage(root,candidate,{
    stat:async path=>{assert.equal(path,join(root,image.filename)); return good},read,
  })
  assert.deepEqual(found,candidate.choice)
  assert.deepEqual(seen,[join(root,image.filename)])
  for (const info of [{...good,isFile:()=>false},{...good,isSymbolicLink:()=>true},{...good,size:43}]) {
    assert.equal(await availableSiteImage(root,candidate,{stat:async()=>info,read}),undefined)
  }
  assert.equal(seen.length,1)
  assert.equal(await availableSiteImage(root,candidate,{
    stat:async()=>{throw Object.assign(new Error(),{code:'ENOENT'})},read,
  }),undefined)
  assert.equal(await availableSiteImage(root,candidate,{
    stat:async()=>good,read:async()=>{throw Object.assign(new Error(),{code:'EACCES'})},
  }),undefined)
  await assert.rejects(availableSiteImage(root,candidate,{
    stat:async()=>{throw Object.assign(new Error(),{code:'EIO'})},read,
  }),{code:'EIO'})
})

test('E4 image picker checks revoked, cross-site, non-editor and missing-English access before any media lookup', async () => {
  const calls: { target: string; args: unknown }[] = []
  const payload = {
    findByID:async (args: unknown) => {
      calls.push({target:'site',args});return {id:7,designVersion:'v1',enabledModules:{bilingual:false}}
    },
    find:async (args: unknown) => {
      calls.push({target:'media',args});return {docs:[],hasNextPage:true,nextPage:3}
    },
  }
  const req = (role:string, sites:number[]) => ({
    payload,user:{id:1,collection:'users',role,sites},
  }) as unknown as PayloadRequest
  await assert.rejects(readSiteImages(req('site_editor',[2]),'7','zh',2), (e: unknown) =>
    e instanceof CommandError && e.code === 'NOT_FOUND')
  await assert.rejects(readSiteImages(req('site_editor',[]),'7','zh',2), (e: unknown) =>
    e instanceof CommandError && e.code === 'NOT_FOUND')
  await assert.rejects(readSiteImages(req('business',[7]),'7','zh',2), (e: unknown) =>
    e instanceof CommandError && e.code === 'NOT_FOUND')
  assert.equal(calls.length,0)
  await assert.rejects(readSiteImages(req('site_editor',[7]),'7','en',2), (e: unknown) =>
    e instanceof CommandError && e.code === 'NOT_FOUND')
  assert.deepEqual(calls.map(c=>c.target),['site'])
  const allowed = await readSiteImages(req('site_editor',[7]),'7','zh',2)
  assert.deepEqual(allowed,{siteId:'7',locale:'zh',page:2,nextPage:3,images:[]})
  const query = calls[2].args as { collection:string; depth:number; overrideAccess:boolean; page:number; limit:number; where:unknown }
  assert.equal(query.collection,'media')
  assert.equal(query.depth,0)
  assert.equal(query.overrideAccess,false)
  assert.equal(query.page,2)
  assert.equal(query.limit,20)
  assert.deepEqual(query.where,{and:[
    {site:{equals:7}},{visibility:{equals:'public'}},{purpose:{equals:'editorial'}},
    {category:{in:['photo','brand']}},{mimeType:{in:['image/jpeg','image/png','image/webp']}},
  ]})
})

test('E4 image picker bounds pages and rejects whitespace or ambiguous numbers', () => {
  assert.equal(mediaPickerPage('1'),1)
  assert.equal(mediaPickerPage('10000'),10000)
  for (const p of [undefined,1,'0','01','2\n','00002','3.0','-1','1e2','10001']) {
    assert.throws(()=>mediaPickerPage(p), (e: unknown) => e instanceof CommandError && e.code === 'FORMAT')
  }
})
