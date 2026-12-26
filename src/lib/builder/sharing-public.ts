import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { positiveId } from '../../access/policy'
import { resolvePublicSite } from '../../access/publicSite'
import { validSlug } from '../site/routes'
import { downloadDocument } from '../trust/document-download'
import { unavailable } from '../trust/original-response'
import type { SharingLocale } from './sharing-contract'
import { activeGrant, approvedFiles, endpoints, sameApproval, sharingRows, sharingSites, type Grant } from './sharing-records'
import { firstRow } from './store'

function published(grant:Grant, slug:string, locale:SharingLocale) {
  const {data} = grant
  return data.target.slug === slug && activeGrant(data) && data.resource?.locale === locale &&
    data.resource.placement === 'downloads' && !!data.resource.publishedAt && !!data.resource.approval
}

// Recheck the shared row and the specific approved edition after file I/O.
// Both the listing and the recipient URL fail closed on an intervening revoke.
async function stillGranted(payload:Payload, grant:Grant) {
  const { source,target,resource } = grant.data
  const file = resource?.approval
  if (!file || !resource?.publishedAt) return false
  const now = new Date().toISOString()
  const live = await firstRow(payload.db.drizzle,sql`
    SELECT g.id FROM site_sharing g JOIN documents d ON d.site_id=CAST(g.site_id AS INTEGER)
      JOIN sites s ON s.id=d.site_id JOIN sites t ON t.id=CAST(g.target_id AS INTEGER)
    WHERE g.id=${grant.id} AND g.version=${grant.version} AND g.kind='document'
      AND g.site_id=${source.id} AND g.target_id=${target.id}
      AND s.slug=${source.slug} AND t.slug=${target.slug} AND s._status='published' AND t._status='published'
      AND s.site_status='active' AND t.site_status='active'
      AND d.id=${file.id} AND d.revision=${file.revision} AND d.version=${file.edition} AND d.doc_code=${file.code}
      AND d.publication_state='approved' AND d.withdrawn_at IS NULL AND d.access_mode='download'
      AND d.file_digest=${file.digest} AND d.original_approval_sha256=${file.digest}
      AND d.language_tag IN (${file.locale},'zh-en') AND (d.expires_at IS NULL OR d.expires_at>${now})`)
  return !!live && activeGrant(grant.data)
}

export async function sharedDocuments(payload:Payload, siteId:string, slug:string, lang:SharingLocale) {
  const rows = (await sharingRows(payload.db.drizzle,siteId,'incoming')).filter(g => published(g,slug,lang))
  if (!rows.length) return []
  const ids = [...new Set(rows.map(g => g.data.source.id))]
  const sites = await sharingSites(payload,lang,[siteId,...ids])
  const matches = []
  for (const id of ids) {
    const group = rows.filter(g => g.data.source.id === id && endpoints(g.data,sites))
    const documents = await approvedFiles(payload,id,lang,group.flatMap(g => {
      const file = g.data.resource?.approval
      return file ? [file.id] : []
    }))
    for (const grant of group) {
      const file = grant.data.resource?.approval
      const current = file && documents.find(doc => sameApproval(file,doc))
      if (current) matches.push({grant,current})
    }
  }
  const refreshed = await sharingSites(payload,lang,[siteId,...ids])
  const result = []
  for (const {grant,current:{row,file}} of matches) {
    const pair = endpoints(grant.data,refreshed)
    if (!pair || !await stillGranted(payload,grant)) continue
    result.push({id:'shared-'+grant.id,shareId:grant.id,shareVersion:grant.version,sourceName:pair.source.name,
      title:row.title,summary:row.summary,category:row.category,docCode:file.code,version:file.edition,
      targets:file.targets,languageTag:lang,publishedAt:grant.data.resource?.publishedAt,available:true,
      expiresAt:grant.data.expiresAt})
  }
  return result
}

function identifier(value:string | null) {
  return !!value && /^[1-9]\d*$/.test(value) && positiveId(+value)
}

export async function downloadShared(payload:Payload, query:URLSearchParams, key:string) {
  const slug = query.get('site'), lang = query.get('lang'), version = query.get('version')
  if (!identifier(key) || !validSlug(slug) || !identifier(version) || (lang !== 'zh' && lang !== 'en') ||
      query.get('placement') !== 'downloads' || [...query.keys()].some(k =>
        !['site','lang','version','placement'].includes(k) || query.getAll(k).length !== 1)) return unavailable()
  const target = await resolvePublicSite(payload,{siteSlug:slug},'downloads')
  if (!target) return unavailable()
  const [grant] = await sharingRows(payload.db.drizzle,String(target.id),'incoming',+key)
  if (!grant || String(grant.version) !== version || !published(grant,slug,lang)) return unavailable()
  const {source,resource} = grant.data
  const ids = [source.id,String(target.id)]
  if (!resource?.approval || !endpoints(grant.data,await sharingSites(payload,lang,ids))) return unavailable()
  // Resolve within the source's own download policy, without a redirect or
  // a source URL in the DTO. No copied media, new file grant or fallback edition.
  const response = await downloadDocument(payload,new URLSearchParams({site:source.slug,lang,version:resource.edition}),
    String(resource.approval.id))
  if (response.status !== 200 || !endpoints(grant.data,await sharingSites(payload,lang,ids)) ||
      !await stillGranted(payload,grant)) return unavailable()
  return response
}
