import type { LocaleCode } from '../../lib/format'
import type { Product } from '../../payload-types'
import { productPath } from '../../lib/site/product-routes'
import { gradeOptions, selectedGrades } from '../../lib/site/materials/grade-matrix'

export interface Application { id?: string | null; label?: string | null }
export interface Material {
  id: number | string; slug: string; name: string; seriesCode?: string | null;
  entryKind?: 'product' | 'service' | null
  summary?: string | null; subtitle?: string | null; standardCode?: string | null; packaging?: string | null;
  applications?: Application[] | null
  grades?: { gradeCode:string; gradeTag?:string|null }[] | null
  specMatrix?: Product['specMatrix']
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
  const path=productPath(p.slug)
  if (!path) return
  const [,qs]=catalogueHref(site,lang,use,keyword).split('?')
  const params=new URLSearchParams(qs); if(applicationId) params.set('app',applicationId)
  return '/sites/'+encodeURIComponent(site)+path+(params.size?'?'+params:'')
}
export function applications(products:Material[]):string[] {
  return Array.from(new Set(products.flatMap(p=>(p.applications||[]).map(a=>(a.label||'').trim()).filter(Boolean))))
}
/** A Payload array row ID survives localization. Group duplicates by the label in the current locale. */
export function applicationFacets(products:readonly Pick<Material,'applications'>[]) {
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
  if (!key) return ''
  let found:Application|undefined
  for(const p of products) for(const a of p.applications||[]) if(a.id===key) {
    if (found) return ''
    found=a
  }
  return found?.label?.trim()||''
}
/** A facet groups translated labels. Its representative is not necessarily
 * an application on this product. Never pick the first of several matches. */
export function productApplicationId(product:Material,label:string,preferred?:string) {
  if (!label) return
  const rows=(product.applications??[]).filter(a=>a.id && a.label?.trim()===label)
  const exact=preferred && rows.filter(a=>a.id===preferred)
  if (exact && exact.length===1) return exact[0].id ?? undefined
  if (rows.length===1) return rows[0].id ?? undefined
}
export function materialFilter(products:Material[], use:string, keyword:string) {
  const q=keyword.trim().toLocaleLowerCase()
  return products.filter(p=>(!use||applications([p]).includes(use))&&(!q||
    [p.name,p.seriesCode,p.subtitle,...applications([p]),...(p.grades||[]).map(g=>g.gradeCode)].filter(Boolean).join(' ').toLocaleLowerCase().includes(q)))
}
export function gradeChoices(p:Material, requested:string[]) {
  return selectedGrades(gradeOptions(p.grades),requested).map(g=>g.gradeCode)
}
export function gradeValue(p:Material, row:NonNullable<Material['specMatrix']>[number], code:string) {
  if (!gradeChoices(p,[code]).length) return null
  if (row.valueMode==='gradeEntries') {
    const cells=row.gradeEntries?.filter(cell=>cell?.gradeCode===code)
    const raw=cells?.length===1 && !row.gradeValues?.length ? cells[0].value : null
    return typeof raw==='string' && raw.trim() ? raw : null
  }
  // Compatibility reader for the unmodified, stored order only. Never use
  // this positional result to convert or compare a row after a reorder.
  if (row.gradeEntries?.length || (row.valueMode!=null && row.valueMode!=='gradeValues')) return null
  const index=(p.grades??[]).findIndex(g=>g.gradeCode===code)
  const raw=row.gradeValues?.[index]?.value
  return typeof raw==='string'&&raw.trim()?raw:null
}

/** A summary has one value and no grade label. Never take the first coded
 * entry by position, or fill a missing cell from another grade. */
export function summaryValue(p:Material, row:NonNullable<Material['specMatrix']>[number]) {
  if (row.valueMode==='gradeEntries') return gradeValue(p,row,p.grades?.[0]?.gradeCode ?? '')
  if (row.gradeEntries?.length || (row.valueMode!=null && row.valueMode!=='gradeValues')) return null
  const value=row.gradeValues?.[0]?.value
  return typeof value==='string' && value.trim() ? value : null
}

// Only the public catalogue fields cross the Server → Client boundary.
export function publicMaterial(p:Material):Material {
  return {id:p.id,slug:p.slug,name:p.name,seriesCode:p.seriesCode,summary:p.summary,subtitle:p.subtitle,
    standardCode:p.standardCode,packaging:p.packaging,applications:p.applications?.map(({id,label})=>({id,label})),
    grades:p.grades?.map(({gradeCode,gradeTag})=>({gradeCode,gradeTag})),
    specMatrix:p.specMatrix?.map(({id,indicator,unit,method,valueMode,gradeEntries,gradeValues})=>({
      id,indicator,unit,method,valueMode,
      gradeEntries:gradeEntries?.map(({gradeCode,value})=>({gradeCode,value})),
      gradeValues:gradeValues?.map(cell=>({value:cell?.value})),
    }))}
}
