import type { LocaleCode } from '../../lib/format'

export interface Application { id?: string | null; label?: string | null }
export interface Material {
  id: number | string; slug: string; name: string; seriesCode: string;
  summary?: string | null; subtitle?: string | null; standardCode?: string | null; packaging?: string | null;
  applications?: Application[] | null
  grades?: { gradeCode:string; gradeTag?:string|null }[] | null
  specMatrix?: { indicator:string; unit?:string|null; method?:string|null; gradeValues?:{value:string}[]|null }[] | null
}
export interface MaterialSelection { productId:string; gradeCodes:string[]; applicationId?:string; locale:LocaleCode }

export function catalogueHref(site:string, lang:LocaleCode, use='', keyword='') {
  const q=new URLSearchParams()
  if (lang==='en') q.set('lang','en')
  if (use) q.set('use',use)
  if (keyword) q.set('q',keyword)
  return '/sites/'+encodeURIComponent(site)+'/products'+(q.size?'?'+q:'')
}
export function materialHref(site:string, p:Material, lang:LocaleCode, use='', keyword='', applicationId='') {
  const [path,qs]=catalogueHref(site,lang,use,keyword).split('?')
  const params=new URLSearchParams(qs); if(applicationId) params.set('app',applicationId)
  return path+'/'+encodeURIComponent(p.slug)+(params.size?'?'+params:'')
}
export function applications(products:Material[]):string[] {
  return Array.from(new Set(products.flatMap(p=>(p.applications||[]).map(a=>(a.label||'').trim()).filter(Boolean))))
}
/** A Payload array row ID survives localization. Group duplicates by the label in the current locale. */
export function applicationFacets(products:Material[]) {
  const byLabel=new Map<string,{key:string;label:string}>()
  for(const p of products)for(const a of p.applications||[]) {
    const label=a.label?.trim(),key=a.id
    if(!label||!key)continue
    const prev=byLabel.get(label)
    if (!prev || key<prev.key) byLabel.set(label,{key,label})
  }
  return [...byLabel.values()]
}
export function facetLabel(products:Material[],key:string) {
  for(const p of products) for(const a of p.applications||[]) if(a.id===key)return a.label?.trim()||''
  return ''
}
export function materialFilter(products:Material[], use:string, keyword:string) {
  const q=keyword.trim().toLocaleLowerCase()
  return products.filter(p=>(!use||applications([p]).includes(use))&&(!q||
    [p.name,p.seriesCode,p.subtitle,...applications([p]),...(p.grades||[]).map(g=>g.gradeCode)].filter(Boolean).join(' ').toLocaleLowerCase().includes(q)))
}
export function gradeChoices(p:Material, requested:string[]) {
  const all=(p.grades||[]).map(g=>g.gradeCode).filter(Boolean)
  return [...new Set(requested)].filter(code=>all.includes(code)).slice(0,2)
}
export function gradeValue(p:Material, row:NonNullable<Material['specMatrix']>[number], code:string) {
  const index=(p.grades||[]).findIndex(g=>g.gradeCode===code)
  const raw=index<0?null:row.gradeValues?.[index]?.value
  return typeof raw==='string'&&raw.trim()?raw:null
}

// Only the public catalogue fields cross the Server → Client boundary.
export function publicMaterial(p:Material):Material {
  return {id:p.id,slug:p.slug,name:p.name,seriesCode:p.seriesCode,summary:p.summary,subtitle:p.subtitle,
    standardCode:p.standardCode,packaging:p.packaging,applications:p.applications?.map(({id,label})=>({id,label})),
    grades:p.grades?.map(({gradeCode,gradeTag})=>({gradeCode,gradeTag})),
    specMatrix:p.specMatrix?.map(({indicator,unit,method,gradeValues})=>({indicator,unit,method,gradeValues:gradeValues?.map(({value})=>({value}))}))}
}
