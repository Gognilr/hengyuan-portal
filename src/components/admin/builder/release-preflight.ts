import type { ReleaseField } from '../../../lib/builder/publication-contract'
import type { Issue, Locale, PublishScope } from './contracts'

/** A changed English label is a review reminder, never an exception to a
 * server-side missing-translation error. Removed rows have no editor target. */
export function englishMenuFields(fields: ReleaseField[]) {
  return fields.filter(field => field.kind === 'site' && field.locale === 'en' &&
    /^\/site\/[1-9]\d*\/en\/navigation\/\d+(?:\/children\/\d+)?\/(?:label|badge|description)\/en$/.test(field.path))
}

export function releaseConfirmation(scope: PublishScope, issues: Issue[], locales: Locale[],
  confirmedLocales: Locale[], confirmed: boolean) {
  const warnings = issues.filter(issue => issue.severity === 'warning')
  const reviewLanguages = scope === 'navigation' || locales.length > 1
  const acknowledge = warnings.length > 0 || locales.length > 1
  return {
    warnings, reviewLanguages, acknowledge,
    blocked: issues.some(issue => issue.severity === 'error') ||
      acknowledge && !confirmed || reviewLanguages && !locales.every(locale => confirmedLocales.includes(locale)),
  }
}
