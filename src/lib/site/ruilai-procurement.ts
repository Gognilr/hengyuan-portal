import type { Post } from '../../payload-types'
import { moduleEnabled } from '../../access/publicSite'
import type { RuilaiOwner } from '../../components/site/ruilai-d/model'
import type { Locale, PortalMenu } from '../design/public-model'
import { publicContacts } from '../intake/public'
import { getPostBySlug, getSitePosts } from '../portal-data'
import { bulletinWindow } from './bulletins'
import { newsDate, visiblePost } from './news'
import { validSlug } from './routes'
import { ruilaiNewsLabel, ruilaiStoryOrigin } from './ruilai-news'
import { publishedRows } from './ruilai-news-read'
import { disclosureCopy, ruilaiDisclosureOrigin, type DisclosureStep } from './ruilai-procurement-disclosure'

export type RuilaiChannel = {
  key:'raw'|'supplies'
  department:string
  purpose:string
  local?:string
  external?:string
}
export type RuilaiRecord = {
  title:string
  date:string
  label:string
  href:string
  project?:boolean
  steps?:DisclosureStep[]
}
export type RuilaiProcurementData = {channels:RuilaiChannel[];records:RuilaiRecord[]}

// A menu label, supplier intake or sales number never authorizes a channel.
// Only the published department with this exact service key can enable it.
async function channels(site:RuilaiOwner,lang:Locale,menu:readonly PortalMenu[]) {
  const cards = await publicContacts(site.id,lang)
  const items = menu.flatMap(item=>[item,...(item.children ?? [])])
  return cards.flatMap((card):RuilaiChannel[]=>{
    const {key,department,purpose,external} = card
    if (key!=='raw' && key!=='supplies') return []
    const path = '/sites/'+site.slug+'/procurement/'+key+(lang==='en'?'?lang=en':'')
    const local = items.find(item=>!item.disabledReason && !item.approvedExternal && item.href===path)
    return [{key,department,purpose,local:local?.href,external:external || undefined}]
  })
}

async function responsibility(site:RuilaiOwner,lang:Locale) {
  const records:RuilaiRecord[] = []
  if (!moduleEnabled(site,'news') && !moduleEnabled(site,'procurement')) return records
  const rows = publishedRows(site,lang,await getSitePosts(site.id,lang))
  // Resolve only the project in the design, never infer a timeline for the
  // newest post. Both the list and the detail must still own this revision.
  const projects = lang==='zh'?rows.filter(row=>ruilaiDisclosureOrigin(row) &&
    bulletinWindow(row,lang)?.archived===false):[]
  const current:Post|null = projects.length===1 ? await getPostBySlug(site.id,projects[0].slug,lang) : null
  for (const row of rows) {
    const date = newsDate(row.publishedAt)
    if (!date || !(Date.parse(row.publishedAt)<=Date.now())) continue
    const disclosure = row.category==='disclosure'
    const story = ruilaiStoryOrigin(row)
    if (!disclosure && story?.scene!=='RD91' && story?.scene!=='RD92') continue
    const href = '/sites/'+site.slug+'/news/'+encodeURIComponent(row.slug)+
      (lang==='en'?'?lang=en&':'?')+'tab='+(disclosure?'disclosure':'news')
    // A title-only archive may stay in the index, but cannot supply a
    // timeline, project link, attachment or summary to an expanded chapter.
    const window = bulletinWindow(row,lang)
    if (!window) continue
    const project = !window.archived && projects.length===1 && projects[0].id===row.id
    if (project && (!current || current.id!==row.id || current.updatedAt!==row.updatedAt ||
        !visiblePost(current,site.id,lang) || bulletinWindow(current,lang)?.archived!==false)) continue
    const label = window.archived ? lang==='en'?'Archived':'已归档' :
      project ? '环境公示' : ruilaiNewsLabel(row,lang)
    records.push({title:row.title,date,label,href,project,
      steps:project && current?.content ? disclosureCopy(current.content).steps : undefined})
  }
  return records
}

export async function readRuilaiProcurement(site:RuilaiOwner,lang:Locale,menu:readonly PortalMenu[],
  scene?:string):Promise<RuilaiProcurementData> {
  if (site.identity?.key!=='ruilai' || site.designVersion!=='v1' || site.siteStatus!=='active' ||
      site._status!=='published' || !validSlug(site.slug) || (lang==='en' && !moduleEnabled(site,'bilingual'))) {
    return {channels:[],records:[]}
  }
  const [contacts,records] = await Promise.all([
    (scene==='RD11' || scene===undefined) && moduleEnabled(site,'procurement') ? channels(site,lang,menu) : [],
    scene==='RD17' || scene===undefined ? responsibility(site,lang) : [],
  ])
  return {channels:contacts,records}
}
