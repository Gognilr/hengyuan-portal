import { createHmac } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { can } from '../../access/policy'
import { issuePreview, previewLifetime } from '../../access/preview'
import { validSlug } from '../site/routes'
import { canonical, documentById, fail, fields, id, language, positive, record, requireGrant,
  type Language, type Obj } from './command-utils'
import { navigationCandidate } from './navigation-release'
import type { PageCandidate } from './page-preview'
import { records, record as entry, words } from '../design/text'

const stale = ():never => fail('STALE','/revisionSet','导航、首页或相关目标已变更，请重新打开页面与导航。')

// Localize only reviewed menu text. No other draft site or page data may enter
// the renderer or the grant. The public page is independently loaded there.
function localize(tree:unknown,locale:Language,child = false):Obj[] {
  return records(tree).map(row => ({
    ...row,label:words(entry(row.label)?.[locale]),
    ...(child ? {description:words(entry(row.description)?.[locale])} : {
      badge:words(entry(row.badge)?.[locale]),children:localize(row.children,locale,true),
    }),
  }))
}

export async function navigationPreviewCandidate(req:PayloadRequest,siteId:string,pageId:string,locale:Language):
  Promise<PageCandidate & {renderId:string}> {
  requireGrant(req,siteId,'site','configure')
  requireGrant(req,siteId,'page','preview',pageId,locale)
  if (!can(req.user,'read',siteId,'pages',pageId,locale)) fail('DENIED')
  const live = await documentById(req,'site',siteId,'all',false)
  const latest = await documentById(req,'site',siteId,'all')
  if (live._status !== 'published' || live.siteStatus !== 'active' || !validSlug(live.slug) ||
      typeof live.updatedAt !== 'string' || locale === 'en' && record(live.enabledModules).bilingual !== true) fail('NOT_FOUND')
  const revisionSet:Record<string,number> = {}
  const {navigation,issues} = await navigationCandidate(req,live,latest,latest.navigation,revisionSet)
  const candidateId = Object.keys(revisionSet).find(key => key.startsWith('navigation/'))?.split('/')[1]
  if (!candidateId || !revisionSet['page/'+pageId]) return stale()
  const { projectNavigationPreview } = await import('../site/queries')
  const snapshot = await projectNavigationPreview(live.slug,locale,{
    siteId:+siteId,updatedAt:live.updatedAt,navigation:localize(navigation,locale),
  })
  if (!snapshot || snapshot.pageId !== +pageId || snapshot.props.page.pageRole !== 'home' ||
      !snapshot.publicVersion || snapshot.props.page.state) return stale()
  const path = '/sites/' + live.slug
  // Advancing a referenced public file or changing a live dependency must
  // invalidate this render even if the saved menu itself is unchanged.
  const renderId = createHmac('sha256',req.payload.secret).update('qy/navigation-render/v1\0')
    .update(canonical(JSON.parse(JSON.stringify([locale,candidateId,snapshot.publicVersion,snapshot.props])))).digest('hex')
  return {candidateId,renderId,revisionSet,props:snapshot.props,media:new Map(),issues,path,
    publicPath:path+'?lang='+locale,publicVersion:snapshot.publicVersion,target:{site:live.slug,page:'home',lang:locale}}
}

export async function issueNavigationPreview(req:PayloadRequest,siteId:string,body:Obj) {
  fields(body,['siteId','pageId','locale','baseRevision','siteRevision','revisionSet','candidateId'])
  if (id(body.siteId) !== siteId) fail('NOT_FOUND')
  const locale = language(body.locale)
  const pageId = id(body.pageId)
  const candidate = await navigationPreviewCandidate(req,siteId,pageId,locale)
  const {candidateId,revisionSet,renderId,path,issues,publicPath,publicVersion} = candidate
  if (positive(body.siteRevision) !== revisionSet['site/'+siteId] ||
      positive(body.baseRevision) !== revisionSet['page/'+pageId] ||
      body.candidateId !== undefined && body.candidateId !== candidateId ||
      body.revisionSet !== undefined && canonical(record(body.revisionSet)) !== canonical(revisionSet)) return stale()
  const now = Date.now()
  const token = issuePreview(req.payload.secret,req.user,candidate.target,now,siteId,pageId,
    {view:'navigation',candidateId,renderId})
  if (!token) fail('DENIED')
  return {previewPath:path+'?'+new URLSearchParams({preview:token,lang:locale}),
    expiresAt:new Date(now+previewLifetime).toISOString(),candidateId,revisionSet,issues,publicPath,publicVersion}
}
