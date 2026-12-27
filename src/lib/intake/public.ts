import { createHmac } from 'node:crypto'
import { createLocalReq, getPayload, type PayloadRequest } from 'payload'
import config from '@payload-config'
import { moduleEnabled } from '../../access/publicSite'
import { canonical, type Language } from '../builder/command-utils'
import { withPreviewRead } from '../builder/store'
import { activeRecipient, currentRules, routeKey } from './rules'
import { positions, targetBinding, visitorSite, type Target } from './placements'
import { protectedContact, type ContactCard, type IntakeRoute, type PublicIntake } from './contract'

async function live(req: PayloadRequest, siteId: number, locale: Language) {
  const site = await visitorSite(req,siteId,locale)
  if (!site) return
  const state = await currentRules(req,site.id)
  if (!state?.owner.active || state.owner.slug !== site.slug) return
  return { ...state, site }
}

type Live = NonNullable<Awaited<ReturnType<typeof live>>>
async function project(req: PayloadRequest, state: Live, route: IntakeRoute, target: Target) {
  const { site, rules, scope, revision } = state
  const { recipientId, mode, approved, ...disclosure } = route
  const binding = targetBinding(target)
  const valid = rules.bindings[routeKey(route)] === binding
  const open = mode === 'open' && approved && valid && !!recipientId &&
    await activeRecipient(req,recipientId,site.id,target.form?.id,target.kind)
  const version = createHmac('sha256',req.payload.secret).update(canonical({
    scope,revision,binding,route,document:target.revision,siteVersion:site.updatedAt,
  })).digest('hex')
  const view: PublicIntake = {
    ...disclosure, mode:open ? 'open' : mode === 'info' ? 'info' : 'paused',
    open, version, kind:target.kind,
    query:open && route.query && moduleEnabled(site,'selfService'),
    ...(!open && {reason:'',notice:mode === 'info' && approved ? route.notice : '',
      noticeVersion:'',optional:[],retentionDays:0}),
    alternative:mode === 'paused' ? route.alternative : '',
    paused:open ? '' : mode !== 'open' ? route.paused :
      route.locale === 'zh' ? '该渠道暂时停止受理。' : 'This channel is temporarily closed.',
    ...(target.form && { form:open ? target.form : {
      ...target.form,fields:[],description:null,submitLabel:null,successMessage:null,
    } }),
  }
  return { view, recipientId, source:target.source, slug:site.slug }
}

// Re-evaluated with the submission transaction. Neither the web page nor a
// caller-supplied source path can confer permission to create a record.
export async function resolveIntake(req: PayloadRequest, siteId: number, locale: Language, placement: string) {
  const current = await live(req,siteId,locale)
  const route = current?.rules.routes.find(r => r.placement === placement && r.locale === locale)
  if (!current || !route) return
  const targets = await positions(req,current.site,locale,placement)
  if (targets.length === 1) return project(req,current,route,targets[0])
}

async function read<T>(locale: Language, fallback: T, fn: (tx: PayloadRequest) => Promise<T>) {
  try {
    const payload = await getPayload({config})
    return await withPreviewRead(await createLocalReq({locale,fallbackLocale:false},payload),fn)
  } catch {
    // A damaged/private route must not suppress the page's public directions.
    return fallback
  }
}

export async function publicIntake(siteId: string | number, locale: Language, placement: string) {
  return read<PublicIntake | null>(locale,null,async req =>
    (await resolveIntake(req,Number(siteId),locale,placement))?.view ?? null)
}
export async function publicSupportIntakes(siteId: string | number, locale: Language) {
  return read<PublicIntake[]>(locale,[],async req => {
    const current = await live(req,Number(siteId),locale)
    if (!current) return []
    const routes = current.rules.routes.filter(r => r.locale === locale && r.placement.startsWith('support:'))
    if (!routes.length) return []
    const targets = await positions(req,current.site,locale,'support:*')
    const views: PublicIntake[] = []
    for (const route of routes) {
      const target = targets.find(t => t.placement === route.placement)
      if (target) views.push((await project(req,current,route,target)).view)
    }
    return views
  })
}
export async function publicContacts(siteId: string | number, locale: Language) {
  return read<ContactCard[]>(locale,[],async req => {
    const current = await live(req,Number(siteId),locale)
    if (!current) return []
    const procurement = moduleEnabled(current.site,'procurement')
    return current.rules.contacts.flatMap(({verified,locale:lang,...card}) =>
      verified && lang === locale && !protectedContact(card.key) &&
        (procurement || !['raw','supplies','tender','cooperation'].includes(card.key)) ? [card] : [])
  })
}
