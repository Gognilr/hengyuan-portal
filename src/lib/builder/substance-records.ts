import { sql } from '@payloadcms/db-sqlite'
import { positiveId } from '../../access/policy'
import type { ChannelDB, ChannelOwner } from './channel-access'
import { fail, type Obj } from './command-utils'
import { substanceDraft, type SubstanceDraft, type SubstanceEntry } from './delivery-contract'
import { firstRow } from './store'

type Edition = {version:number;value:SubstanceDraft}
type Value = {draft:SubstanceDraft;live:Edition|null;previous:Edition[]}
type Row = {id:number;version:number;value:Value}
function validEdition(e:Edition,version:number) {
  return !!e && positiveId(e.version) && e.version <= version && substanceDraft(e.value)
}

export async function substanceRows(db:ChannelDB,owner:ChannelOwner) {
  const rows = await db.all<{id:number;version:number;content:string}>(sql`
    SELECT id,version,content FROM substances
    WHERE site_id=${String(owner.id)} AND owner_key=${owner.owner} ORDER BY id`)
  const result:Row[] = []
  for (const {id,version,content} of rows) {
    const value:Value = JSON.parse(content)
    if (!positiveId(id) || !positiveId(version) || !substanceDraft(value?.draft) ||
        !(value.live === null || validEdition(value.live,version)) ||
        !Array.isArray(value.previous) || !value.previous.every(e => validEdition(e,version))) fail('RETRY_LATER')
    result.push({id,version,value})
  }
  return result
}
export function substanceEntry({id,version,value}:Row):SubstanceEntry {
  return {id,version,draft:value.draft,live:value.live,
    history:value.previous.map(e => ({version:e.version,title:e.value.name.zh+' · '+e.value.edition}))}
}

export async function changeSubstance(db:ChannelDB,owner:ChannelOwner,action:string,id:number|null,body:Obj,english:boolean) {
  const rows = await substanceRows(db,owner)
  const current = rows.find(r => r.id === id)
  if (id === null ? action !== 'save' || body.version !== 0 : !current || body.version !== current.version) {
    fail('STALE','/version','物质记录已更新，请重新核对。')
  }
  const old = current?.value
  const version = (current?.version ?? 0)+1
  let next:Value
  if (action === 'save') {
    if (!substanceDraft(body.draft)) fail('INVALID_PLAN','/draft','请核对名称、来源和版次。混合物不填单一 CAS 或分子式，未知标识留空。')
    if (!english && body.draft.name.en !== (old?.draft.name.en ?? '')) fail('DENIED','/draft/name/en')
    const approved = old?.live ?? old?.previous[0]
    const assigned = old?.live?.value.cas || old?.previous.find(e => e.value.cas)?.value.cas
    if (approved && (approved.value.kind !== body.draft.kind || assigned && assigned !== body.draft.cas)) {
      fail('INVALID_PLAN','/draft/cas','已核准物质不能改成另一种身份，请另行登记。')
    }
    next = {draft:body.draft,live:old?.live ?? null,previous:old?.previous ?? []}
  } else {
    if (!old) fail('NOT_FOUND')
    if (action === 'restore') {
      const source = old.previous.find(e => e.version === body.versionId)
      if (!source) fail('NOT_FOUND')
      next = {...old,draft:source.value}
    } else {
      if (body.confirmed !== true) fail('FORMAT')
      const previous = old.live ? [old.live,...old.previous] : old.previous
      if (action === 'withdraw') {
        if (!old.live) fail('STALE')
        next = {draft:old.draft,live:null,previous}
      } else {
        if (action !== 'publish' || old.live?.version === current?.version) fail('STALE')
        next = {draft:old.draft,live:{version,value:old.draft},previous}
      }
    }
  }
  // Reserve a confirmed number even after withdrawal. Restoring its original
  // identity must not create two interchangeable records for a single site.
  const cas = next.draft.cas
  if (cas && rows.some(r => r.id !== id && (r.value.draft.cas === cas || r.value.live?.value.cas === cas ||
      r.value.previous.some(e => e.value.cas === cas)))) {
    fail('INVALID_PLAN','/draft/cas','本站已有该 CAS 的物质档案，请关联原记录。')
  }
  const content = JSON.stringify(next)
  const saved = await firstRow<{id:number;version:number}>(db,current ? sql`
    UPDATE substances SET content=${content},version=${version} WHERE id=${current.id} AND version=${current.version}
      AND site_id=${String(owner.id)} AND owner_key=${owner.owner} RETURNING id,version` : sql`
    INSERT INTO substances (site_id,owner_key,content,version)
      VALUES (${String(owner.id)},${owner.owner},${content},1) RETURNING id,version`)
  if (!saved || !positiveId(saved.id) || saved.version !== version) fail('STALE')
  return saved
}
