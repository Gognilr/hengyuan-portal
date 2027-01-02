import type { Product } from '../../payload-types'
import { sdrlxcSeed } from '../../seed-data/sdrlxc'
import type { Locale } from '../design/public-model'
import { publicFormNames } from './applications'

export function ruilaiSolidForm(forms:Product['forms']) {
  const named = [...publicFormNames(forms)]
  const stable = ['solid','solid-form','solid-maleic-anhydride']
  if (forms?.some(row=>stable.includes(row.key))) {
    const exact = named.filter(([key])=>stable.includes(key))
    return exact.length===1 ? exact[0] : undefined
  }
  // Historical studio rows have random keys, no physical state field, and
  // share the parent CAS number. Never treat an arbitrary sole form as solid.
  const legacy = named.filter(([key,label])=>/^f-[a-f0-9]{24}$/.test(key) &&
    /^(?:固酐|固态顺酐|solid maleic anhydride|solid form)$/i.test(label))
  return legacy.length===1 ? legacy[0] : undefined
}

// Server loaders only. The imported catalogue predates the R14 short names
// and copy. Compare each field with its own original on this exact product.
// An edit to one field must not switch the other fields to old catalogue text.
type Source = Pick<Product,'slug'|'seriesCode'|'name'|'summary'|'subtitle'|'highlights'>
export function ruilaiR14Product(row:Source,lang:Locale) {
  const original = sdrlxcSeed.products.find(p=>p.slug===row.slug && p.seriesCode===row.seriesCode)?.[lang]
  const highlights = row.highlights?.flatMap(item=>item.title?.trim()
    ? [{title:item.title.trim(),detail:item.detail?.trim() || ''}] : []) ?? []
  const inherited = original && original.highlights.length===highlights.length &&
    highlights.every((item,i)=>item.title===original.highlights[i].title && item.detail===original.highlights[i].detail)
  return {
    classicName:!!original && original.name===row.name,
    summary:original && row.summary===original.summary && (lang==='zh' || row.slug==='maleic-anhydride')
      ? undefined : row.summary,
    subtitle:original && row.subtitle===original.subtitle ? undefined : row.subtitle,
    highlights:inherited ? undefined : highlights,
  }
}
