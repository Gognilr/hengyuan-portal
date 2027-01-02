import {approvedDestinations} from './navigation-destinations'
import type { PayloadRequest } from 'payload'
import { can, scopes } from '../../access/policy'
import { moduleEnabled } from '../../access/publicSite'
import { displayOf, type DisplayChoices } from '../design/showcase'
import { protectedContact } from '../intake/contract'
import { currentRules } from '../intake/rules'
import { newsCategory, postIdentity, visiblePost } from '../site/news'
import { fail, scoped, type Language, type Obj } from './command-utils'
import { publishedEnterprise, publishedFacts } from './enterprise-public'

// This is an editor projection. It never includes handling staff, form routing,
// privately held complaints, unverified contacts or unpublished posts.
export async function displayDepartments(req:PayloadRequest,site:Obj,locale:Language) {
  const owner = await currentRules(req,Number(site.id))
  if (!owner || owner.owner.slug!==site.slug || !owner.owner.active || site.siteStatus==='paused') return []
  return owner.rules.contacts.flatMap(({locale:lang,verified,...card})=>
    verified && locale===lang && !protectedContact(card.key) &&
    (moduleEnabled(site,'procurement') || !['raw','supplies','tender','cooperation'].includes(card.key)) ? [card] : [])
}

export async function displayChoices(req:PayloadRequest,site:Obj,locale:Language,pageId?:number):Promise<DisplayChoices> {
  const id=Number(site.id)
  const facts=await publishedFacts(req.payload,id,locale,req)
  const contacts=await displayDepartments(req,site,locale)
  const articles:DisplayChoices['articles']=[]
  if (moduleEnabled(site,'news') && scopes(req.user,'read','posts').some(g=>g.site===id && (!g.locale||g.locale===locale))) {
    const {docs}=await req.payload.find({...scoped(req,locale),collection:'posts',draft:false,
      where:{and:[{site:{equals:id}},{_status:{equals:'published'}},{category:{in:['company_news','industry_news']}}]},
      sort:['-publishedAt','-id'],limit:0,pagination:false,select:postIdentity})
    for (const row of docs) if (newsCategory(row.category) && visiblePost(row,id,locale) &&
      can(req.user,'read',id,'posts',row.id,locale)) articles.push({id:row.id,title:row.title})
  }
  const citations=(await approvedDestinations(req.payload,site,locale,req)).choices.flatMap(r=>
    r.linkId?[{key:r.linkId,label:r.title}]:[])
  const members=pageId ? (await publishedEnterprise(req.payload,id,pageId,locale,req))?.units : undefined
  return {facts,contacts,articles,citations,...(members?.length && {members})}
}

// A withdrawn reference may stay on an existing block (the public projection
// omits it). Attaching a new one requires a current, readable local record.
export async function validateDisplayChanges(req:PayloadRequest,site:Obj,locale:Language,rows:Obj[],before:Obj[]) {
  let options:DisplayChoices|undefined
  for (const [index,row] of rows.entries()) {
    const next=displayOf(row.showcase)
    if (!next) continue
    const old=displayOf(before.find(b=>b.blockKey===row.blockKey)?.showcase)
    const facts=next.facts?.filter(key=>!old?.facts?.includes(key))??[]
    const contacts=next.contacts?.filter(key=>!old?.contacts?.includes(key))??[]
    const article=next.article!==old?.article ? next.article : undefined
    const citation=next.citation!==old?.citation?next.citation:undefined
    if (!facts.length && !contacts.length && !article && !citation) continue
    const choices=options ??= await displayChoices(req,site,locale)
    if (citation && !choices.citations?.some(c=>c.key===citation) ||
        article && !choices.articles.some(a=>a.id===article) ||
        facts.some(key=>!choices.facts.some(f=>f.key===key)) ||
        contacts.some(key=>!choices.contacts.some(c=>c.key===key))) {
      fail('INVALID_PLAN','/layout/'+index+'/showcase','请选择本站当前语言可用的企业数据、联系部门、已核准链接或已发布报道。')
    }
  }
}
