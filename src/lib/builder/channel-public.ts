import type { Payload, PayloadRequest } from 'payload'
import { sql } from '@payloadcms/db-sqlite'
import { privateMediaDir } from '../../access/mediaStorage'
import { positiveId } from '../../access/policy'
import { channelOwner } from './channel-access'
import { publicAccount } from './channel-accounts'
import { publicGroups } from './channel-links'
import { currentChannelRevision, publishedChannels } from './channel-records'
import type { PublicChannels } from './channels-contract'
import type { Language } from './command-utils'
import { permittedPhotos, photoProjection } from './editorial-image'
import { availableSiteImage, readSiteImageMap, siteImageCandidate, siteImageSelect, type SiteImageChoice } from './media-picker'
import { database, firstRow } from './store'

type Site = { id:number; slug?:unknown; updatedAt?:unknown }
type Page = { id:number | null; pageRole?:unknown }
type PreviewChannels = {
  req:PayloadRequest
  revisions:Record<string,number>
  media:Map<number,SiteImageChoice>
}

// A signed page preview can have a newer site timestamp. Its shared channels
// still come exclusively from the independently approved public version.
export async function publicChannels(payload: Payload, site: Site, locale: Language, page?: Page, preview = false,
  capture?: PreviewChannels):
  Promise<PublicChannels | undefined> {
  if (!positiveId(site.id) || typeof site.updatedAt !== 'string') return
  const snapshot = preview && capture?.req.payload === payload ? capture : undefined
  const db = snapshot ? await database(snapshot.req,true) : payload.db.drizzle
  const owner = await channelOwner(db,String(site.id))
  if (!owner?.active || owner.slug !== site.slug) return
  if (owner.updated !== site.updatedAt) {
    if (!preview) return
    const latest = await firstRow<{ updated:string; slug:string }>(db,sql`
      SELECT version_updated_at AS updated,version_slug AS slug FROM _sites_v
      WHERE parent_id=${site.id} AND latest=1`)
    if (latest?.updated !== site.updatedAt || latest.slug !== owner.slug) return
  }
  const result: PublicChannels = { groups:[],footer:[],contact:[],sidebar:[] }
  const published = await publishedChannels(db,owner)
  const links = published.get('links'), accounts = published.get('accounts')
  const groups = links?.value.groups ?? []
  const rows = accounts?.value.accounts ?? []
  const targets = new Map<string,'footer'|'contact'|'sidebar'>([['footer','footer']])
  if (page && positiveId(page.id) && page.pageRole !== 'home') {
    if (page.pageRole === 'contact') targets.set('contact:' + page.id,'contact')
    targets.set('sidebar:' + page.id,'sidebar')
  }
  const subject = owner.subject?.trim() ?? ''
  const visible = rows.filter(a => a.subject === subject && a.locale === locale && Date.parse(a.until) > Date.now()
    && a.positions.some(key => targets.has(key)))
  const ids = [...new Set(visible.flatMap(a => a.mediaId && Date.parse(a.codeUntil) > Date.now() ? [a.mediaId] : []))]
  const images = snapshot ? await readSiteImageMap(snapshot.req,String(site.id),locale,ids) : new Map<number,SiteImageChoice>()
  if (ids.length && !snapshot) {
    const files = await payload.find({ collection:'media', locale, fallbackLocale:false,depth:0,
      pagination:false,limit:0,overrideAccess:false,select:siteImageSelect,
      context:{ ...photoProjection,publicSiteScope:site.id },where:{ and:[
        { id:{ in:ids } },{ site:{ equals:site.id } },permittedPhotos(),
      ] } }).catch(() => undefined)
    for (const file of files?.docs ?? []) {
      const candidate = siteImageCandidate(file,String(site.id),locale)
      if (!candidate || !ids.includes(candidate.choice.id)) continue
      const image = await availableSiteImage(privateMediaDir(),candidate).catch(() => undefined)
      if (image) images.set(image.id,image)
    }
  }
  // Reading the originals can span a transfer, withdrawal or a second release.
  let showAccounts = true, showGroups = true
  if (visible.length || groups.length) {
    const current = await channelOwner(db,String(site.id))
    if (!current?.active || current.owner !== owner.owner || current.subject !== owner.subject ||
        current.slug !== owner.slug || current.updated !== owner.updated) return
    if (visible.length && accounts) showAccounts = await currentChannelRevision(db,current,'accounts') === accounts.revision
    if (groups.length && links) showGroups = await currentChannelRevision(db,current,'links') === links.revision
  }
  const now = Date.now()
  result.groups = showGroups ? publicGroups(groups,locale,now) : []
  if (snapshot && links && result.groups.length) snapshot.revisions.links = links.revision
  for (const item of showAccounts ? visible : []) {
    const image = item.mediaId ? images.get(item.mediaId) : undefined
    const row = publicAccount(item,locale,subject,image,now)
    if (!row) continue
    if (snapshot && accounts) {
      snapshot.revisions.accounts = accounts.revision
      if (image && row.src === image.src) snapshot.media.set(image.id,image)
    }
    for (const ref of item.positions) {
      const place = targets.get(ref)
      if (place) result[place].push(row)
    }
  }
  return result.groups.length || result.footer.length || result.contact.length || result.sidebar.length ? result : undefined
}
