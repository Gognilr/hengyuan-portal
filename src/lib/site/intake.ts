import type { CustomForm, Site } from '../../payload-types'
import type { PublicIntake } from '../intake/contract'

export type VisitorIntake = Omit<PublicIntake, 'form'> & {
  form?: Pick<CustomForm, 'title' | 'id' | 'slug' | 'description' | 'fields' | 'submitLabel' | 'successMessage'>
}

// Do not hydrate the site relationship, processing metadata or unapproved fields.
export function visitorIntake(intake: PublicIntake): VisitorIntake {
  const { kind, mode, placement, locale, version, open, purpose, notice, noticeVersion, reason,
    retentionDays, query, paused, alternative, optional, form } = intake
  if (!open) return {
    kind, mode, placement, locale, version, open, purpose, paused, alternative,
    notice:mode === 'info' ? notice : '', noticeVersion:'', reason:'', retentionDays:0, query:false, optional:[],
    ...(form && { form:{ id:form.id, title:form.title, slug:form.slug, fields:[] } }),
  }
  return {
    kind, mode, placement, locale, version, open, purpose, notice, noticeVersion, reason,
    retentionDays, query, paused:'', alternative:'', optional,
    ...(kind === 'form' && form && { form: {
      id: form.id, title: form.title, slug: form.slug, description: form.description,
      submitLabel: form.submitLabel, successMessage: form.successMessage,
      fields: form.fields.map(({ name, label, fieldType, required, optionsText, placeholder }) =>
        ({ name, label, fieldType, required, optionsText, placeholder })),
    } }),
  }
}

export function inquirySite(site: Pick<Site, 'id' | 'slug' | 'theme' | 'name' | 'shortName' | 'contact'>) {
  const { id, slug, theme, shortName, contact } = site
  return { id, slug, theme, shortName:shortName || site.name, contact: {
    phone: contact?.phone, email: contact?.email, address: contact?.address, workHours: contact?.workHours,
  } }
}
