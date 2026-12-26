import { createLocalReq, type Payload } from 'payload'
import { sql } from '@payloadcms/db-sqlite'
import { resolvePublicSite, moduleEnabled } from '../../access/publicSite'
import { database, firstRow } from '../builder/store'
import { approvedDocumentFile, approvedTargets, currentDocument, documentProjection, validFormKey, validTargets } from './document-policy'
import { documentProducts, registeredPdf } from './document-read'
import { originalResponse, unavailable } from './original-response'

const identifier = (s:string) => /^[1-9]\d*$/.test(s) && Number.isSafeInteger(Number(s))

// The record ID is the immutable version. A missing version parameter on a
// historical URL never means "follow the newest version of the same code".
export async function downloadDocument(payload:Payload, query:URLSearchParams, key:string) {
  const siteSlug = query.get('site')
  const locale = query.get('lang') ?? 'zh'
  const product = query.get('product'), form = query.get('form'), version = query.get('version')
  if (!identifier(key) || !siteSlug || (locale !== 'zh' && locale !== 'en') ||
      [...query.keys()].some(k => !['site','lang','product','form','version'].includes(k) || query.getAll(k).length !== 1) ||
      (product !== null && !identifier(product)) || (form !== null && (!product || !validFormKey(form)))) return unavailable()
  const site = await resolvePublicSite(payload,{siteSlug},'downloads')
  if (!site || (locale === 'en' && !moduleEnabled(site,'bilingual'))) return unavailable()
  const req = await createLocalReq({locale,fallbackLocale:false},payload)
  const db = await database(req,true)
  // Never reveal the existence of a private, unapproved or other-tenant file.
  const gone = async () => {
    const former = await firstRow(db,sql`SELECT id FROM documents WHERE site_id=${site.id} AND id=${+key}
      AND publication_state='withdrawn' AND withdrawn_at IS NOT NULL AND published_at IS NOT NULL
      AND access_mode='download' AND language_tag IN (${locale},'zh-en')
      ${version !== null ? sql`AND version=${version}` : sql``}
      ${product ? sql`AND EXISTS (SELECT 1 FROM json_each(applicability) WHERE
        json_extract(value,'$.productId')=${+product} AND json_extract(value,'$.formKey') IS ${form})` : sql``}`)
    return former ? new Response(locale === 'zh' ? '此版资料已撤回，原下载地址已停用。' :
      'This edition has been withdrawn. Its original link is no longer available.', {
      status:410,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','Content-Type':'text/plain; charset=utf-8'},
    }) : unavailable()
  }
  const { docs } = await payload.find({ req, collection:'documents', locale, fallbackLocale:false, depth:0,
    overrideAccess:false, draft:false, limit:1, context:{ publicSiteScope:site.id,...documentProjection },
    where:{ id:{equals:+key},site:{equals:site.id} } })
  const row = docs[0]
  if (!row) return gone()
  if (row.id !== +key || !currentDocument(row,site.id,locale) || !approvedDocumentFile(row) ||
      (version !== null && version !== row.version)) return unavailable()
  const { applicability } = row
  if (!validTargets(applicability)) return unavailable()
  const permitted = async () => {
    const products = applicability.length ? await documentProducts(payload,site.id,locale) : new Map()
    const scope = approvedTargets(row.category,applicability,products)
    return !!scope && (product === null || scope.active.some(t => t.productId === +product && t.formKey === form))
  }
  if (!await permitted()) return unavailable()
  const file = await registeredPdf(req,site.id,row.file)
  if (!file || file.digest !== row.fileDigest) return unavailable()
  // Re-read the live gate after file I/O. A slow disk must not extend the grant.
  const current = await resolvePublicSite(payload,{siteSlug,siteId:site.id},'downloads')
  if (!current || (locale === 'en' && !moduleEnabled(current,'bilingual')) ||
      !currentDocument(row,site.id,locale) || applicability.length && !await permitted()) return unavailable()
  const live = await firstRow(db,sql`SELECT d.id FROM documents d JOIN media m ON m.id=d.file_id
    WHERE d.site_id=${site.id} AND d.id=${+key} AND d.revision=${row.revision}
      AND d.publication_state='approved' AND d.withdrawn_at IS NULL AND d.access_mode='download'
      AND d.original_approval_sha256=${file.digest} AND m.id=${row.file} AND m.site_id=d.site_id
      AND m.visibility='private' AND m.purpose='editorial' AND m.category='document'
      AND NOT EXISTS(SELECT 1 FROM inquiries WHERE attachment_id=m.id)`)
  return live ? originalResponse(file) : gone()
}
