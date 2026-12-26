import type { PayloadRequest, Where } from 'payload'
import type { CustomForm, Site } from '../../payload-types'
import { positiveId } from '../../access/policy'
import { liveSite, moduleEnabled } from '../../access/publicSite'
import { signature, type Language } from '../builder/command-utils'
import { isLegacySite, usesComparison } from '../builder/legacy'
import { hasVisiblePublicationText } from '../builder/publication-language'
import { planLayout } from '../design/registry'
import { expandModules } from '../site/context'
import { completeModuleLocale } from '../site/module-locale'
import { addressableProducts } from '../site/product-routes'
import { encodeRouteSlug, pageRouteEnabled, readableSegment } from '../site/routes'
import type { IntakeKind } from './contract'

export type Target = {
  kind: IntakeKind
  placement: string
  label: string
  source: string
  form?: CustomForm
  revision: string
}
export const formOptions = (s?: string | null) => (s ?? '').split(/[,，]/).map(v => v.trim()).filter(Boolean)
function usable(form: CustomForm) {
  return form.active === true && readableSegment(form.slug) && completeModuleLocale('custom-forms',form)
}

function reader(req: PayloadRequest, site: number, locale: Language) {
  // Never pass the administrator's user or a draft context to public reads.
  return { req:{transactionID:req.transactionID},context:{publicSiteScope:site},locale,
    fallbackLocale:false,depth:0,draft:false,overrideAccess:false } as const
}
export async function visitorSite(req: PayloadRequest, site: number, locale: Language) {
  if (!positiveId(site)) return
  const { docs } = await req.payload.find({ ...reader(req,site,locale), collection:'sites',limit:1,
    where:{ and:[liveSite,{ id:{ equals:site } }] } })
  const row = docs[0]
  if (row?.id === site && row._status === 'published' && row.siteStatus === 'active' &&
      (locale === 'zh' || moduleEnabled(row,'bilingual'))) return row
}

// This is the same inventory for S05, rendering and the in-transaction submission check.
// A missing explicit form never silently turns into another form or a sales inquiry.
export async function positions(req: PayloadRequest, site: Site, locale: Language, wanted?: string) {
  const all = !wanted
  const output: Target[] = []
  const options = { ...reader(req,site.id,locale),sort:'id',pagination:false,limit:0 }
  const published: Where[] = [{ site:{equals:site.id} },{ _status:{equals:'published'} }]
  const legacy = isLegacySite(site), modules = expandModules(site)
  const root = '/sites/' + encodeURIComponent(site.slug)
  let forms: CustomForm[] | undefined
  async function availableForms() {
    if (!forms) {
      const { docs } = await req.payload.find({ ...options,collection:'custom-forms',
        where:{ and:[{site:{equals:site.id}},{active:{equals:true}}] } })
      const slugs = new Map<string,number>()
      for (const f of docs) slugs.set(f.slug,(slugs.get(f.slug) ?? 0) + 1)
      forms = docs.filter(f => f.site === site.id && slugs.get(f.slug) === 1 && usable(f))
    }
    return forms
  }
  function add(placement: string, label: string, source: string, revision: string, form?: CustomForm) {
    if (all || placement === wanted || (wanted === 'support:*' && placement.startsWith('support:'))) {
      const kind = placement === 'career' || placement === 'supplier' ? placement : form ? 'form' : 'inquiry'
      output.push({placement,label,source:root + source,revision,form,kind})
    }
  }
  if (modules.careers) add('career','应聘投递','/careers',site.updatedAt)
  if (modules.suppliers) add('supplier','供方准入','/suppliers',site.updatedAt)
  if (all || wanted?.startsWith('page:')) {
    const number = Number(wanted?.slice(5))
    if (!all && !positiveId(number)) return output
    const { docs } = await req.payload.find({ ...options,collection:'pages',
      where:{ and:all ? published : [...published,{id:{equals:number}}] },
      select:{site:true,slug:true,isHome:true,pageRole:true,title:true,layout:true,intakePlacement:true,updatedAt:true} })
    for (const page of docs) {
      if (page.site !== site.id || page.isHome || page.pageRole === 'home' ||
          !pageRouteEnabled(site,page.slug,false) || !hasVisiblePublicationText(page.title) ||
          (!legacy && page.pageRole !== 'contact')) continue
      const embedded = page.layout?.find(b => b.blockType === 'embeddedForm' && !('hidden' in b && b.hidden === true))
      const source = '/' + encodeRouteSlug(page.slug)
      if (embedded?.blockType === 'embeddedForm') {
        if (!modules.customForms) continue
        if (!legacy) {
          const plan = planLayout({ layout:page.layout ?? [],pageRole:'contact',enabledModules:modules,locale })
          if (plan.blocks.find(b => b.type === 'embeddedForm')?.fields.form !== embedded.form) continue
        }
        const form = (await availableForms()).find(f => f.id === embedded.form)
        if (form) add('page:' + page.id,page.title + ' · ' + form.title,source,page.updatedAt,form)
      } else if (modules.inquiries && (page.pageRole === 'contact' && page.intakePlacement === 'contact' ||
          legacy && (page.intakePlacement == null || page.intakePlacement === 'legacy'))) {
        add('page:' + page.id,page.title,source,page.updatedAt)
      }
    }
  }
  if (modules.selfService && modules.customForms && (all || wanted?.startsWith('support:'))) {
    for (const form of await availableForms()) {
      add('support:' + form.id,'自助服务 · ' + form.title,'/support',form.updatedAt,form)
    }
  }
  if (legacy && modules.products && modules.inquiries) {
    if (!usesComparison(site)) add('catalogue','产品目录','/products',site.updatedAt)
    if (all || wanted?.startsWith('product:')) {
      const { docs } = await req.payload.find({ ...options,collection:'products',where:{and:published},
        select:{site:true,slug:true,_status:true,name:true,updatedAt:true} })
      for (const row of addressableProducts(docs,site.id)) {
        if (hasVisiblePublicationText(row.name)) {
          add('product:' + row.id,'产品 · ' + row.name,'/products/' + encodeURIComponent(row.slug),row.updatedAt)
        }
      }
    }
  }
  return output
}

// Replacing a form in the same slot or changing a field needs a fresh decision.
// An unrelated page copy edit invalidates an open browser but not the entire route.
export function targetBinding(target: Target) {
  return signature('intake-target',{ source:target.source, form:target.form ? {
    id:target.form.id,slug:target.form.slug,revision:target.form.updatedAt,
    fields:target.form.fields.map(f => ({ name:f.name,label:f.label,type:f.fieldType,required:!!f.required,
      options:f.optionsText ?? '',hint:f.placeholder ?? '' })),
  } : null })
}
