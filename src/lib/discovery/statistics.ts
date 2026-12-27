import { sql } from '@payloadcms/db-sqlite'
import { deskTotals } from '../intake/desk-read'
import { record } from '../design/text'
import type { DiscoveryScope } from './access'
import type { DiscoverySettings, DiscoveryView } from './contract'
import { matchIndex, type IndexEntry } from './projection'
import { includedEntries } from './settings'

type Daily = {date:string;views:number|null;searches:number|null;downloads:number|null;gaps:string|null}
function total(value:unknown):value is number {
  return typeof value==='number' && Number.isSafeInteger(value) && value>=0
}

// Only labels explicitly cleared as non-sensitive aggregates enter the desk.
// Discard free text, identifiers, small cohorts and malformed feed records.
function safeTerm(value:unknown) {
  if (typeof value!=='string' || value.length>48) return
  const term = value.normalize('NFKC').trim().toLowerCase()
  if (term.length<2 || !/^[\p{L}\p{N} +()-]+$/u.test(term) || !/\p{L}/u.test(term) ||
      /投诉|举报|姓名|手机|身份证|电话|邮箱|地址|complaint|report|protected|private|contact|email|phone/i.test(term) ||
      term.replace(/\D/g,'').length>4) return
  return term
}

export async function statistics(ctx:DiscoveryScope,view:DiscoveryView,entries:IndexEntry[],settings:DiscoverySettings) {
  const {db,req,site,owner,locale,actor,rights,days} = ctx
  const since = new Date(Date.parse(view.checkedAt.slice(0,10)+'T00:00:00Z')-(days-1)*86400000).toISOString()
  if (rights.queues.length) {
    view.queues = []
    for (const queue of rights.queues) {
      view.queues.push(await deskTotals({req,site:site.id,actor,queue},since,view.checkedAt))
    }
  }
  if (!rights.traffic && !rights.gaps) return
  const source = sql`site_id=${site.id} AND owner=${owner} AND locale=${locale}
    AND approved=1 AND day<=${view.checkedAt.slice(0,10)} AND date(day)=day`
  const [connected] = await db.all<{traffic:number|null;gaps:number|null}>(sql`SELECT
    ${rights.traffic ? sql`MAX(views IS NOT NULL OR searches IS NOT NULL OR downloads IS NOT NULL)` : sql`NULL`} AS traffic,
    ${rights.gaps ? sql`MAX(gaps IS NOT NULL)` : sql`NULL`} AS gaps FROM discovery_daily WHERE ${source}`)
  const rows = await db.all<Daily>(sql`SELECT day AS date,
    ${rights.traffic ? sql`views,searches,downloads` : sql`NULL AS views,NULL AS searches,NULL AS downloads`},
    ${rights.gaps ? sql`gaps` : sql`NULL AS gaps`}
    FROM discovery_daily WHERE ${source} AND day>=${since.slice(0,10)} ORDER BY day`)
  if (rights.traffic) {
    const daily = rows.flatMap(r=>total(r.views) || total(r.searches) || total(r.downloads) ? [{
      date:r.date,...(total(r.views) && {views:r.views}),...(total(r.searches) && {searches:r.searches}),
      ...(total(r.downloads) && {downloads:r.downloads}),
    }] : [])
    view.traffic = connected?.traffic ? daily : null
  }
  if (!rights.gaps) return
  const counts = new Map<string,number>()
  for (const row of rows) {
    if (!row.gaps) continue
    const groups:unknown = JSON.parse(row.gaps)
    if (!Array.isArray(groups)) continue
    for (const raw of groups) {
      const group = record(raw)
      const term = safeTerm(group?.term)
      if (!term || group?.cleared!==true || !total(group.count) || group.count<5) continue
      counts.set(term,(counts.get(term) ?? 0)+group.count)
    }
  }
  const visible = includedEntries(entries,settings.excluded)
  view.gaps = connected?.gaps ? [...counts].filter(([,count])=>total(count)).sort((a,b)=>b[1]-a[1]).slice(0,100)
    .map(([term,count])=>({term,count,matches:matchIndex(visible,term,settings.aliases).length})) : null
}
