import { createHash } from 'node:crypto'
import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { cookies, headers } from 'next/headers'
import { createLocalReq, getPayload, type PayloadRequest } from 'payload'
import config from '@payload-config'
import { currentAccount } from '../../access/current'
import { can, hasAction } from '../../access/policy'
import { privateMediaDir } from '../../access/mediaStorage'
import { previewBinding, previewCookie, readPreviewGrant, type PreviewTarget } from '../../access/preview'
import { scoped } from '../builder/command-utils'
import { editorTransaction } from '../builder/editor-transaction'
import { navigationPreviewCandidate } from '../builder/navigation-preview'
import { pageCandidate, type PageCandidate } from '../builder/page-preview'
import { proofPreviewCandidate, requireProofAccess } from '../builder/proof-preview'
import { recoveryPreviewCandidate } from '../builder/recovery-preview'
import { siteImageCandidate, siteImageSelect } from '../builder/media-picker'
import { withPreviewRead } from '../builder/store'
import type { PortalPageProps } from '../design/public-model'
import { planLayout } from '../design/registry'
import { ruilaiLayout, ruilaiScene } from '../design/ruilai-layout'
import { words } from '../design/text'
import { isRuilaiPreviewScene } from './preview-scene'

type PageRequest = PreviewTarget & { scene?:unknown }

// Resolve only against the authorized projection used by PortalPage. A
// removed or hidden section must not fall back to a different draft view.
function hasPreviewScene({target,props}:PageCandidate, scene:string) {
  const {site,page,lang} = props
  if (site.identity?.key !== 'ruilai' || !page.ruilai?.preview || page.state || lang !== target.lang) return false
  const plan = planLayout({...page,locale:lang,enabledModules:site.enabledModules})
  const layout = plan.leadKey && !plan.finder
    ? ruilaiLayout(plan.blocks,lang,{slug:target.page,role:page.pageRole}) : undefined
  if (!layout || layout.scene !== page.ruilai.scene) return false
  if (layout.slug === 'home') return true
  const sections = plan.blocks.filter(block => block.type === 'intro' && words(block.fields.title) &&
    layout.sections.some(section => section.key === block.key))
  // The internal wording screen uses the culture section as its lead.
  return ruilaiScene(layout.scene,sections,scene,true) === scene &&
    (scene !== 'RD80' || sections.some(block => block.key === 'rd30-lead'))
}

// Neither a preview query nor a logged-in Payload cookie alone authorizes a
// draft. A request for an image passes through this same candidate check.
async function resolveGrant<T>(token:string, target:PageRequest | undefined,
  read:(req:PayloadRequest, candidate:PageCandidate, scene?:string) => Promise<T>, purpose?:'theme'|'image') {
  if (typeof token !== 'string' || !token || token.length > 2048) return null
  try {
    const incoming = await headers()
    if (incoming.get('sec-fetch-site') === 'cross-site') return null
    const payload = await getPayload({config})
    const { user } = await payload.auth({headers:incoming})
    if (!user || user.collection !== 'users') return null
    const req = await createLocalReq({user,fallbackLocale:false},payload)
    const actor = await currentAccount(req)
    const grant = readPreviewGrant(payload.secret,actor,token)
    if (!grant || (target && (grant.site !== target.site || grant.page !== target.page || grant.lang !== target.lang))) return null
    const scene = target?.scene
    if (scene !== undefined && (purpose || !grant.candidateId || grant.view !== 'studio' ||
        !isRuilaiPreviewScene(grant.page,grant.lang,scene))) return null
    if (purpose === 'theme' && (grant.view !== 'studio' ||
        !(can(actor,'configure',grant.s,'sites',grant.s) || hasAction(actor,'edit',grant.s,'pages')))) return null
    if (!grant.candidateId) return target ? { legacy:true } as const : null
    if ((grant.view === 'studio' || grant.view === 'navigation' || grant.view === 'proof') &&
        (await cookies()).get(previewCookie)?.value !== previewBinding(token)) return null
    if (grant.view === 'recovery' && (!grant.renderId || (await cookies()).get(previewCookie)?.value !== previewBinding(grant.renderId))) return null
    if (grant.lang !== 'zh' && grant.lang !== 'en') return null
    const locale = grant.lang
    // An appearance comparison frame can close while its snapshot is still open.
    // Let both frames read together, but finish those reads before restore writes.
    const snapshot = purpose === 'image' || grant.view === 'studio' || grant.view === 'thumbnail' ||
      (grant.view === 'recovery' && grant.recovery?.scope === 'appearance')
      ? editorTransaction(true) : withPreviewRead
    const result = await snapshot(req,async tx => {
      const current = await currentAccount(tx)
      if (!current || !readPreviewGrant(payload.secret,current,token)) return null
      tx.user = current
      const candidate = grant.view === 'proof'
        ? await proofPreviewCandidate(tx,String(grant.s),String(grant.p),locale,grant.proofId)
        : grant.view === 'navigation'
        ? await navigationPreviewCandidate(tx,String(grant.s),String(grant.p),locale)
        : grant.view === 'recovery'
          ? await recoveryPreviewCandidate(tx,String(grant.s),String(grant.p),locale,grant.recovery,grant.side)
          : await pageCandidate(tx,String(grant.s),String(grant.p),locale)
      if (grant.view === 'navigation' && (!target || !grant.renderId ||
          !('renderId' in candidate) || grant.renderId !== candidate.renderId)) return null
      if (candidate.candidateId !== grant.candidateId || candidate.target.site !== grant.site ||
          candidate.target.page !== grant.page) return null
      if (scene !== undefined && !hasPreviewScene(candidate,scene)) return null
      const value = await read(tx,candidate,scene)
      if (!readPreviewGrant(payload.secret,await currentAccount(tx),token)) return null
      return { legacy:false, value } as const
    })
    // A revocation committed while the snapshot was open must win.
    const latest = result && await currentAccount(req)
    if (!latest || !readPreviewGrant(payload.secret,latest,token)) return null
    if (grant.view === 'proof') {
      req.user = latest
      await requireProofAccess(req,String(grant.s),String(grant.p),locale,grant.proofId)
    }
    return result
  } catch {
    // Preview failures expose neither the draft title nor the failing dependency.
    return null
  }
}

export async function signedPage(token:string, target:PageRequest, purpose?:'theme') {
  return resolveGrant(token,target,async (_req,candidate,scene) => {
    const sources = new Map([...candidate.media].map(([key,image]) =>
      [image.src,'/api/site-preview/' + key + '?grant=' + token] as const))
    // Only the renderer DTO leaves this module. Never rewrite a user's text
    // or copy the capability onto a navigation or form target.
    const props: PortalPageProps = JSON.parse(JSON.stringify(candidate.props,(k,v) =>
      (k === 'src' || k === 'icon') && typeof v === 'string' ? sources.get(v) ?? v : v))
    return { props, candidateId:candidate.candidateId, scene,
      ...(purpose === 'theme' && { layoutProblems:candidate.layoutProblems }) }
  },purpose)
}

export async function signedOriginal(token:string, id:number) {
  if (!Number.isSafeInteger(id) || id < 1) return null
  const result = await resolveGrant(token,undefined,async (req,candidate) => {
    const allowed = candidate.media.get(id)
    if (!allowed) return null
    const { docs } = await req.payload.find({ ...scoped(req,candidate.props.lang),collection:'media',
      select:siteImageSelect, limit:1, where:{ and:[{id:{equals:id}},{site:{equals:+allowed.owner.siteId}}] } })
    const source = docs[0] && siteImageCandidate(docs[0],allowed.owner.siteId,candidate.props.lang)
    if (!source || source.choice.id !== id || source.choice.src !== allowed.src ||
        source.choice.revision !== allowed.revision) return null
    const path = join(privateMediaDir(),source.filename)
    const info = await lstat(path)
    if (!info.isFile() || info.isSymbolicLink() || info.size !== source.size) return null
    const bytes = await readFile(path)
    if (bytes.length !== source.size || createHash('sha256').update(bytes).digest('hex') !== source.digest ||
        (allowed.expiresAt && Date.parse(allowed.expiresAt) <= Date.now())) return null
    return { bytes, type:allowed.mimeType }
  },'image')
  return result && !result.legacy ? result.value : null
}
