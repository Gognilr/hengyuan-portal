import { createHmac } from 'node:crypto'
import { createLocalReq, type PayloadRequest } from 'payload'
import { currentAccount, type Actor } from '../../access/current'
import { can } from '../../access/policy'
import { issuePreview, previewLifetime, type PreviewTarget } from '../../access/preview'
import { moduleEnabled } from '../../access/publicSite'
import { records } from '../design/text'
import { encodeRouteSlug, pageRouteEnabled, validSlug } from '../site/routes'
import { publicBrand } from './brand-identity'
import { canonical, fail, fields, id, language, positive, record, requireGrant, scoped,
  type Language, type Obj } from './command-utils'
import { publicFiling, previewFiling } from './filing'
import { readImageRevisions, type SiteImageChoice } from './media-picker'
import { addressKey, addresses, placementsOf } from './image-slots'
import { imageIds, placementKey } from './page-images'
import { projectionScope } from './session'
import { firstPageLanguageIssues, hasVisiblePublicationText, siteLanguageIssues } from './publication-language'
import { needsTranslationReview } from './offline/assist-command'
import { getRevision, withPreviewRead } from './store'
import { previewSpecial } from './special-records'

const stale = (): never => fail('STALE','/revisionSet','版本已变化，请重新检查')
const order = ([a]: [number,unknown], [b]: [number,unknown]) => a - b

/** Page publication uses the currently public shell. Only first launch and an
 * English edition still being prepared have no such shell. Never preview an
 * unrelated pending navigation release as if it accompanied a page edit. */
export async function pageCandidate(req: PayloadRequest, siteId: string, pageId: string, locale: Language,
  action: 'preview' | 'publish' | 'edit' = 'preview', recovery?:{site:Obj;page:Obj},
  redesign?:Obj, proofPage?:Obj) {
  requireGrant(req,siteId,'page',action,pageId,locale)
  if (!can(req.user,'read',siteId,'pages',pageId,locale)) fail('DENIED')
  const base = scoped(req,locale)
  const siteVersion = (draft: boolean) => req.payload.findByID({ ...base, collection:'sites',
    id:+siteId, draft, disableErrors:true })
  const draft = await siteVersion(true)
  const live = await siteVersion(false)
  if (!draft || !live || draft.id !== +siteId || live.id !== draft.id ||
      draft.designVersion !== 'v1' || live.designVersion !== 'v1') fail('NOT_FOUND')
  if (locale === 'en' && !moduleEnabled(draft,'bilingual') &&
      (action === 'preview' || !moduleEnabled(live,'bilingual'))) fail('DENIED')
  const opening = live._status !== 'published' || locale === 'en' && !moduleEnabled(live,'bilingual')
  const persisted = await req.payload.findByID({ ...base, collection:'pages', id:+pageId,
    draft:true, disableErrors:true })
  if (!persisted || persisted.id !== +pageId || persisted.site !== live.id) fail('NOT_FOUND')
  if (recovery && (action !== 'preview' || opening || recovery.site.id !== live.id ||
      recovery.site.designVersion !== 'v1' || recovery.site.slug !== live.slug ||
      recovery.page.id !== persisted.id || recovery.page.site !== live.id)) fail('DENIED')
  if (redesign && (action !== 'publish' || recovery || redesign.id !== persisted.id ||
      redesign.site !== persisted.site || redesign.slug !== persisted.slug || redesign._status !== 'draft')) fail('DENIED')
  // A proof can predate first publication. Only the page comes from the
  // invitation. Resolve the shell and all file rights against live policy.
  if (proofPage && (action !== 'preview' || recovery || redesign || proofPage.id !== persisted.id ||
      proofPage.site !== persisted.site || draft.siteStatus === 'paused' || live.siteStatus === 'paused' ||
      !pageRouteEnabled(draft,persisted.slug,!!persisted.isHome))) fail('DENIED')
  // A site comparison uses a complete published homepage. Merging in the
  // current draft would leak fields that are absent from that public version.
  const site = recovery ? recovery.site as unknown as typeof live : opening ? draft : live
  const page = (recovery?.page ?? redesign ?? proofPage ?? persisted) as typeof persisted
  if (!validSlug(site.slug) || !pageRouteEnabled(site,page.slug,!!page.isHome) ||
      (page.slug === 'home') !== !!page.isHome || (page.pageRole === 'home') !== !!page.isHome) fail('INVALID_PLAN')
  const siteRevision = positive(await getRevision(req,'site',siteId))
  const revision = positive(await getRevision(req,'page',pageId))
  const brand = { req, media:new Map<number,SiteImageChoice>() }
  const identity = await publicBrand(req.payload,{...site},brand)
  const registration = opening ? await previewFiling(req.payload,site,brand)
    : { pending:false, filing:await publicFiling(req.payload,site,brand) }
  const { projectPreview, publicPageStamp } = await import('../site/queries')
  const result = await projectPreview(req,{ ...site, identity, registration:registration.filing,
    filingPending:registration.pending },page,locale,action)
  if (!result) fail('INVALID_PLAN')
  const { media, props, dependencies, pageRevisions } = result
  const special = await previewSpecial(req,{...site},{...page},locale,media)
  if (special) props.page.special = special
  const layout = records(page.layout)
  const review = locale === 'en' && await needsTranslationReview(req,pageId,revision,locale)
  const issues = [...firstPageLanguageIssues({...page},locale), ...siteLanguageIssues({...site},locale,true),
    ...result.imageLanguageIssues]
  if (review) issues.push({ code:'UNVERIFIED_TRANSLATION', severity:'error', path:'/title',
    message:'请人工核对英文标题并重新保存草稿。' })
  for (const [key,image] of brand.media) media.set(key,image)
  // Retain clocks for independent language/device overrides, empty placements,
  // hidden rows and withdrawn originals. They confer no right to fetch a file.
  const clocks = await readImageRevisions(req,siteId,new Set([...imageIds(layout),...media.keys()]))
  const revisionSet: Record<string,number> = { ...pageRevisions,
    ['site/' + siteId]:siteRevision, ['page/' + pageId]:revision }
  const hasGrid = layout.some(block => placementsOf(block).length || block.variant === 'locations')
  for (const block of hasGrid ? layout : []) {
    const slots = addresses(block)
    if (!slots.length) continue
    if (!validSlug(block.blockKey)) fail('INVALID_PLAN')
    const rows = new Map(placementsOf(block).map(row => [addressKey(row),row]))
    for (const address of slots) {
      const name = placementKey(siteId,pageId,block.blockKey,address)
      revisionSet[name] = positive(rows.get(addressKey(address))?.revision ?? 1)
    }
  }
  for (const [key,image] of media) {
    if (image.owner.siteId !== siteId || clocks.get(key) !== image.revision ||
        (image.expiresAt && Date.parse(image.expiresAt) <= Date.now())) stale()
    revisionSet['asset/' + key] = image.revision
    revisionSet['license/' + siteId + ':' + key] = image.revision
  }
  const published = live.siteStatus === 'active' && !opening && live.slug === site.slug &&
    hasVisiblePublicationText(live.name) && (locale === 'zh' || hasVisiblePublicationText(live.shortName))
    ? await req.payload.findByID({ req:{ transactionID:req.transactionID }, collection:'pages',
      id:page.id, locale, fallbackLocale:false, draft:false, overrideAccess:false, depth:0, disableErrors:true,
      select:{ site:true, slug:true, title:true, isHome:true, pageRole:true, _status:true, updatedAt:true } }) : null
  const comparable = published && !!published.updatedAt && published.site === site.id && published.id === page.id &&
    published._status === 'published' && published.slug === page.slug && !!published.isHome === !!page.isHome &&
    (published.pageRole === 'home') === !!page.isHome && hasVisiblePublicationText(published.title)
  const path = '/sites/' + site.slug + (page.isHome ? '' : '/' + encodeRouteSlug(page.slug))
  // Device and ticket expiry do not change a candidate. The active authorization
  // generation does. Redacted references stay inside the keyed commitment.
  const input = JSON.parse(JSON.stringify({ locale, revisionSet, site, page, props, issues, dependencies,
    published:comparable ? published : null, clocks:[...clocks].sort(order), media:[...media].sort(order) }))
  const candidateId = createHmac('sha256',req.payload.secret).update('qy/page-candidate/v1\0')
    .update(projectionScope(req)).update('\0').update(canonical(input)).digest('hex')
  // Only the server compares this projection across a submitter and a reviewer.
  // All preview tickets and client comparisons still use the session-bound ID.
  const contentStamp = createHmac('sha256',req.payload.secret).update('qy/release-page/v1\0')
    .update(canonical(input)).digest('hex')
  return { candidateId, contentStamp, revisionSet, props, media, issues, path,
    ...(result.layoutProblems && { layoutProblems:result.layoutProblems }),
    publicVersion:comparable && published ? publicPageStamp(live,published,locale) : undefined,
    target:{site:site.slug,page:page.slug,lang:locale}, publicPath:comparable ? path + '?lang=' + locale : undefined }
}

export type PageCandidate = Omit<Awaited<ReturnType<typeof pageCandidate>>,'contentStamp'>

function sign(req:PayloadRequest, candidate:PageCandidate, siteId:string, pageId:string,
  view:'studio'|'native'|'thumbnail') {
  const now = Date.now()
  const token = issuePreview(req.payload.secret,req.user,candidate.target,now,siteId,pageId,
    { candidateId:candidate.candidateId,view })
  if (!token) fail('DENIED')
  return { token, expiresAt:new Date(now + previewLifetime).toISOString() }
}

export async function issuePagePreview(req:PayloadRequest,siteId:string,pageId:string,body:Obj,
  view:'studio'|'thumbnail' = 'studio') {
  fields(body,['locale','siteId','siteRevision','baseRevision','revisionSet','candidateId'])
  const locale = language(body.locale)
  if (body.siteId !== undefined && id(body.siteId) !== siteId) fail('NOT_FOUND')
  const snapshot = await pageCandidate(req,siteId,pageId,locale)
  const { candidateId, revisionSet, path, publicPath, publicVersion, issues } = snapshot
  if ((body.baseRevision !== undefined && positive(body.baseRevision) !== revisionSet['page/' + pageId]) ||
      (body.siteRevision !== undefined && positive(body.siteRevision) !== revisionSet['site/' + siteId]) ||
      (body.candidateId !== undefined && body.candidateId !== candidateId) ||
      (body.revisionSet !== undefined && canonical(record(body.revisionSet)) !== canonical(revisionSet))) stale()
  const {token,expiresAt} = sign(req,snapshot,siteId,pageId,view)
  const previewPath = path + '?' + new URLSearchParams({ preview:token,lang:locale })
  return { previewPath, expiresAt, candidateId, revisionSet, issues, publicPath, publicVersion }
}

export async function issueNativeCandidate(req:PayloadRequest,user:Actor,target:PreviewTarget,site:number,page:number) {
  if (req.transactionID) return ''
  const local = await createLocalReq({user,fallbackLocale:false},req.payload)
  try {
    return await withPreviewRead(local,async tx => {
      const account = await currentAccount(tx)
      if (!account?._sid || account._sid !== user._sid) return ''
      tx.user = account
      const candidate = await pageCandidate(tx,String(site),String(page),language(target.lang))
      if (candidate.target.site !== target.site || candidate.target.page !== target.page) return ''
      return sign(tx,candidate,String(site),String(page),'native').token
    })
  } catch { return '' }
}
