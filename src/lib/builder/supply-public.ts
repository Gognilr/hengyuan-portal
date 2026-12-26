import { sql } from '@payloadcms/db-sqlite'
import type { Payload } from 'payload'
import { positiveId } from '../../access/policy'
import type { Product } from '../../payload-types'
import { channelOwner } from './channel-access'
import { isoExpiry } from './editorial-image'
import { supplyKey, supplyState, type SupplyState } from './supply-contract'
import { parseSupply, supplyForms, type SupplyRow } from './supply-records'

type PublicProduct = Pick<Product,'id'|'updatedAt'|'forms'>

// The caller supplies anonymous, addressable products. Recheck the live edition
// at the same point as the decision. Only the label may leave this projection.
export async function publicSupply(payload:Payload,siteId:number,products:readonly PublicProduct[]) {
  const states = new Map<string,SupplyState>()
  if (!positiveId(siteId) || !products.length) return states
  const targets = new Map<string,{version:string;productionRef:string}>()
  const seen = new Set<number>(), duplicate = new Set<number>()
  for (const product of products) {
    if (!positiveId(product.id) || !isoExpiry(product.updatedAt)) continue
    if (seen.has(product.id)) duplicate.add(product.id)
    seen.add(product.id)
    for (const {formKey,productionRef} of supplyForms(product.forms)) {
      const k = supplyKey(product.id,formKey)
      targets.set(k,{version:product.updatedAt,productionRef})
      states.set(k,'unverified')
    }
  }
  if (!targets.size) return states
  try {
    const db = payload.db.drizzle
    const owner = await channelOwner(db,String(siteId))
    if (!owner?.active || owner.id !== siteId) return states
    // Rank before checking the product version, expiry or withdrawal. An
    // expired replacement must not silently fall back to an older approval.
    const rows = await db.all<SupplyRow & {updated:string}>(sql`
      WITH decisions AS (
        SELECT id,version,product_id AS productId,form_key AS formKey,content,
          row_number() OVER (PARTITION BY product_id,form_key ORDER BY id DESC) AS position
        FROM site_supply_evidence WHERE site_id=${String(siteId)}
          AND product_id IN (SELECT value FROM json_each(${JSON.stringify([...seen].map(String))}))
          AND CASE WHEN json_valid(content) THEN
            json_extract(content,'$.owner')=${owner.owner} AND json_extract(content,'$.action') IS NOT 'save'
            ELSE 1 END
      )
      SELECT d.*,p.updated_at AS updated FROM decisions d
      JOIN products p ON p.id=d.productId AND p.site_id=${siteId} AND p._status='published'
      JOIN sites s ON s.id=p.site_id AND s.updated_at=${owner.updated}
        AND s._status='published' AND s.site_status='active'
        AND s.design_version='v1' AND s.enabled_modules_products=1
      WHERE d.position=1`)
    if (!rows.length) return states
    const latest = await channelOwner(db,String(siteId))
    if (!latest?.active || latest.owner !== owner.owner || latest.updated !== owner.updated) return states
    const now = Date.now()
    for (const row of rows) {
      if (duplicate.has(+row.productId)) continue
      const k = supplyKey(+row.productId,row.formKey)
      const target = targets.get(k)
      if (!target || target.version !== row.updated) continue
      const decision = parseSupply(row,owner)
      states.set(k,supplyState(decision,target.version,target.productionRef,now))
    }
  } catch {
    // An unavailable ledger cannot authorize a claim.
    for (const key of states.keys()) states.set(key,'unverified')
  }
  return states
}
