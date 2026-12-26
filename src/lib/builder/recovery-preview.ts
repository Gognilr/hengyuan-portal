import { randomBytes } from 'node:crypto'
import type { PayloadRequest } from 'payload'
import { issuePreview, previewLifetime } from '../../access/preview'
import { fail, fields, id, language, positive, requireGrant, scoped, type Language, type Obj } from './command-utils'
import { pageCandidate } from './page-preview'
import { recoveryOverlay, type RecoverySelection } from './recovery-overlay'

function selection(body:Obj):RecoverySelection {
  fields(body,['scope','objectId','versionId','baseRevision','groups','locale'])
  const {scope,groups} = body
  if (scope !== 'page' && scope !== 'appearance' && scope !== 'navigation' && scope !== 'footer') fail('FORMAT')
  if (groups !== undefined && (!Array.isArray(groups) || !groups.length || groups.length > 40 ||
      groups.some(value => typeof value !== 'string' || !value || value.length > 128) ||
      new Set(groups).size !== groups.length || scope === 'navigation')) fail('FORMAT')
  return {scope,objectId:id(body.objectId),versionId:id(body.versionId),baseRevision:positive(body.baseRevision),
    ...(Array.isArray(groups) && {groups})}
}

async function home(req:PayloadRequest,siteId:string,locale:Language) {
  const result = await req.payload.find({...scoped(req,locale),collection:'pages',draft:false,limit:2,
    select:{site:true,slug:true,isHome:true,pageRole:true,_status:true},
    where:{and:[{site:{equals:+siteId}},{isHome:{equals:true}},{_status:{equals:'published'}}]}})
  const page = result.docs[0]
  if (result.docs.length !== 1 || !page || page.site !== +siteId || page._status !== 'published' ||
      !page.isHome || page.slug !== 'home' || page.pageRole !== 'home') fail('NOT_FOUND')
  return id(String(page.id))
}

// Only an immutable reference and the chosen groups are signed. Every frame
// and every original must still be eligible when the projection is read.
export async function recoveryPreviewCandidate(req:PayloadRequest,siteId:string,pageId:string,locale:Language,
  recovery:RecoverySelection|undefined,side:'current'|'restored'|undefined) {
  if (!recovery || side !== 'current' && side !== 'restored') fail('DENIED')
  requireGrant(req,siteId,'page','preview',pageId,locale)
  const pair = await recoveryOverlay(req,siteId,pageId,locale,recovery)
  return pageCandidate(req,siteId,pageId,locale,'preview',pair[side])
}

export async function issueRecoveryPreview(req:PayloadRequest,siteId:string,body:Obj) {
  const recovery = selection(body)
  const locale = language(body.locale)
  if (recovery.scope !== 'page' && recovery.objectId !== siteId) fail('NOT_FOUND')
  requireGrant(req,siteId,recovery.scope === 'page' ? 'page' : 'site','restore',recovery.objectId)
  const pageId = recovery.scope === 'page' ? recovery.objectId : await home(req,siteId,locale)
  requireGrant(req,siteId,'page','preview',pageId,locale)
  const pair = await recoveryOverlay(req,siteId,pageId,locale,recovery)
  const current = await pageCandidate(req,siteId,pageId,locale,'preview',pair.current)
  const restored = await pageCandidate(req,siteId,pageId,locale,'preview',pair.restored)
  const now = Date.now()
  const renderId = randomBytes(32).toString('hex')
  function sign(side:'current'|'restored',candidate:typeof current) {
    const {candidateId,target,path} = candidate
    const token = issuePreview(req.payload.secret,req.user,target,now,siteId,pageId,
      {view:'recovery',candidateId,recovery,side,renderId})
    if (!token) fail('DENIED')
    return {candidateId,previewPath:path+'?'+new URLSearchParams({preview:token,lang:locale})}
  }
  return {siteId,pageId,versionId:recovery.versionId,baseRevision:recovery.baseRevision,
    current:sign('current',current),restored:sign('restored',restored),expiresAt:new Date(now+previewLifetime).toISOString()}
}
