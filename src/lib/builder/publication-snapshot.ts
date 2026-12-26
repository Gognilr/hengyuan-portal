import type { PayloadRequest } from 'payload'
import { specialPage } from '../site/routes'
import { compareFooter } from './footer-release'
import { compareNavigation } from './navigation-release'
import { specialDifferences } from './special-records'
import { publicationFields, summaryText, type PublicationField } from './publication-fields'
import { objectKey, releaseDigest } from './release-candidate'
import type { Candidate } from './publication-changes'
import type { ReleaseField, ReleaseScope, ReleaseTarget } from './publication-contract'
import type { Language, Obj } from './command-utils'

export type PublicationPair = {draft:Obj;published:Obj}
type Summary = {navigationChanges?:PublicationField[];footerChanges?:PublicationField[]}
type Versions = Record<string,number>

export function releaseSnapshot(req:PayloadRequest,input:{
  siteId:string;scope:ReleaseScope;targets:ReleaseTarget[];locales:Language[];visitorPath:string
  revisionSet:Versions; clocks:Versions; contentStamps:string[]; pairs:Map<string,PublicationPair>
  summary?:Summary; special:Versions; extra:ReleaseField[]
}):Candidate {
  const {siteId,scope,targets,locales,visitorPath,revisionSet,pairs,contentStamps,special,summary} = input
  const fields = new Map<string,ReleaseField>()
  const revisions:Versions = {}
  const dependencies:Versions = {...input.clocks}
  for (const [key,value] of Object.entries(revisionSet)) {
    if (/^(site|page|asset|placement|license|link|links|destination)\//.test(key)) dependencies[key] = value
  }
  for (const target of targets) {
    const key = objectKey(target)
    revisions[key] = revisionSet[key]
    delete dependencies[key]
    const pair = pairs.get(key)!
    const from = scope === 'first' || pair.published._status !== 'published' ? {} : pair.published
    const to = pair.draft
    function append(row:PublicationField) {
      const locale = row.locale ?? (row.path.endsWith('/en') ? 'en' : row.path.endsWith('/zh') ? 'zh' : 'shared')
      const path = '/' + key + '/' + locale + row.path
      const label = row.label.replace(/^(?:中文|英文|共用) · /,'')
      fields.set(path,{...target,locale,path,label,before:summaryText(row.before),after:summaryText(row.after)})
    }
    if (target.kind === 'page') {
      for (const lang of locales) for (const row of publicationFields('page',from,to,lang)) append(row)
    } else {
      if (scope === 'first' || scope === 'appearance') {
        for (const lang of locales) for (const row of publicationFields(scope,from,to,lang)) append(row)
      }
      const navigation = scope === 'first' ? compareNavigation([],to.navigation).navigationChanges : summary?.navigationChanges
      const footer = scope === 'first' ? compareFooter({},to) : summary?.footerChanges
      for (const row of navigation ?? []) append(row)
      for (const row of footer ?? []) append(row)
    }
  }
  for (const row of input.extra) fields.set(row.path,row)
  // Omit session-specific candidate, photo and navigation keys from the
  // cross-person basis. Rebuild and bind them separately at each confirmation.
  const detail = {siteId,scope,targets,locales,revisions,dependencies,visitorPath,fields:[...fields.values()]}
  const basis = releaseDigest(req,{...detail,contentStamps,special,pairs:[...pairs]})
  return {...detail,basis}
}

export function specialFields(pageId:string,locale:Language,live:Obj|undefined,page:Obj):ReleaseField[] {
  if (!specialPage(page)) return []
  return specialDifferences(live,page).map((row,index) => ({
    kind:'page',id:pageId,locale,path:'/page/'+pageId+'/'+locale+'/special/'+index,label:row.label,
    before:summaryText(row.before).slice(0,240),after:summaryText(row.after).slice(0,240),
  }))
}
