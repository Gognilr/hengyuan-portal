import { sql } from '@payloadcms/db-sqlite'
import { positiveId } from '../../access/policy'
import type { Product } from '../../payload-types'
import { validFormKey } from '../trust/document-policy'
import type { ChannelDB, ChannelOwner } from './channel-access'
import { fail } from './command-utils'
import { firstRow } from './store'
import { supplyEvent, supplyKey, type SupplyEvent, type SupplyTarget } from './supply-contract'

export function supplyForms(forms:Product['forms']) {
  // The original product keeps its own URL and its own decision. An empty
  // key addresses only that entry, never the collection of forms.
  const base = {formKey:'',formName:'',productionRef:'',producedAt:''}
  if (forms == null || Array.isArray(forms) && !forms.length) return [base]
  if (!Array.isArray(forms)) return []
  const seen = new Set<string>()
  const targets = [{...base,formName:'仅原产品'}]
  for (const form of forms) {
    if (!form || !validFormKey(form.key) || seen.has(form.key)) return []
    seen.add(form.key)
    targets.push({ formKey:form.key,formName:form.name?.trim() || form.key,
      productionRef:form.productionRef ?? '',producedAt:form.producedAt ?? '' })
  }
  return targets
}

export async function quoteSource(db:ChannelDB,site:number,ref:string) {
  return !!await firstRow<{found:number}>(db,sql`SELECT 1 AS found FROM prices
    WHERE site_id=${site} AND lower(trim(source_ref))=lower(trim(${ref})) LIMIT 1`)
}

export type SupplyRow = { id:number; version:number; productId:string; formKey:string; content:string }
export function parseSupply(row:SupplyRow,owner:ChannelOwner) {
  const data = JSON.parse(row.content)
  if (data?.owner !== owner.owner || data?.siteId !== String(owner.id) ||
      !positiveId(data?.productId) || String(data.productId) !== row.productId || data.formKey !== row.formKey ||
      row.formKey !== '' && !validFormKey(row.formKey)) return
  const {action,at,actorId,productVersion,evidence} = data
  const event = {id:row.id,version:row.version,action,at,actorId,productVersion,evidence}
  if (supplyEvent(event)) return event
}

function scope(owner:ChannelOwner) {
  return sql`site_id=${String(owner.id)} AND json_valid(content) AND json_extract(content,'$.owner')=${owner.owner}`
}

export async function supplyHistory(db:ChannelDB,owner:ChannelOwner,products:number[],formKey?:string) {
  const history = new Map<string,SupplyEvent[]>()
  if (!products.length) return history
  const rows = await db.all<SupplyRow>(sql`SELECT id,version,product_id AS productId,form_key AS formKey,content
    FROM site_supply_evidence WHERE ${scope(owner)}
      AND product_id IN (SELECT value FROM json_each(${JSON.stringify(products.map(String))}))
      ${formKey === undefined ? sql`` : sql`AND form_key=${formKey}`}
    ORDER BY id DESC`)
  for (const row of rows) {
    const event = parseSupply(row,owner)
    if (!event) fail('RETRY_LATER')
    const k = supplyKey(+row.productId,row.formKey)
    const events = history.get(k) ?? []
    if (events.length && events[events.length-1].version !== event.version+1) fail('RETRY_LATER')
    events.push(event)
    history.set(k,events)
  }
  return history
}

// Each operation adds a new row. The generation in owner prevents an old
// decision from resurfacing after a transfer back to the same enterprise.
export async function appendSupply(db:ChannelDB,owner:ChannelOwner,target:SupplyTarget,version:number,
  event:Omit<SupplyEvent,'id'|'version'|'productVersion'>) {
  const siteId = String(owner.id), product = String(target.productId)
  const content = JSON.stringify({siteId,owner:owner.owner,productId:target.productId,
    formKey:target.formKey,productVersion:target.productVersion,...event})
  const row = await firstRow<{id:number;version:number}>(db,sql`
    INSERT INTO site_supply_evidence (site_id,product_id,form_key,content,version)
    SELECT ${siteId},${product},${target.formKey},${content},${version+1}
    WHERE ${version} = (SELECT COALESCE(MAX(version),0) FROM site_supply_evidence
      WHERE ${scope(owner)} AND product_id=${product} AND form_key=${target.formKey})
    RETURNING id,version`)
  if (!row || !positiveId(row.id) || row.version !== version+1) fail('STALE')
  return {siteId,productId:target.productId,formKey:target.formKey,id:row.id,version:row.version}
}
