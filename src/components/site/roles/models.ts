import type { Locale } from '../../../lib/design/public-model'
import type { projectJournal, PublicJournalIssue } from '../../../lib/site/journal'
import type { memberTargets } from '../../../lib/site/operation-lists'
import type { projectServiceChannels } from '../../../lib/site/service-channels'
import type { publishedGradeTable } from '../../../lib/site/materials/grade-matrix'
import type { PublicTechnical } from '../../../lib/site/materials/technical-contract'
import type { TechnicalSelection } from '../technical-selection'
import type { projectNotice } from '../../../lib/site/materials/procurement-notice'
import type { projectApplications } from '../../../lib/site/applications'
import type { readIndustryProduct } from '../../../lib/site/industry-read'
import type { projectTourStops } from '../../../lib/site/tour-stops'

/** Server-only view inputs. Resolve tenant, language, status, module and current
 * publication before projecting. Never pass CMS documents, edit drafts, browser
 * request bodies, claimant data or upstream verification records as entries. */
export type Archive = ReturnType<typeof projectJournal>
export type ProductLinks = ReturnType<typeof projectApplications>['products'][number]
export type ApplicationLinks = ReturnType<typeof projectApplications>['applications'][number]
export type Tour = NonNullable<ReturnType<typeof projectTourStops>>
export type Channels = ReturnType<typeof projectServiceChannels>
export type Members = ReturnType<typeof memberTargets>
export type GradeTable = ReturnType<typeof publishedGradeTable>
export type Grade = { gradeCode: string; gradeTag?: string | null }
export type IndustryEntry =
  | { kind: 'journal'; data: Archive; issue?: PublicJournalIssue }
  | { kind: 'members'; data: Members }
  | { kind: 'channels'; data: Channels }
  | { kind: 'application'; data: ApplicationLinks }
  | { kind: 'tour'; data: Tour }
export type IndustryPageProps = {
  lang: Locale
  siteSlug: string
  /** Page.slug, not a raw pathname or URL. */
  path: string
  entry: IndustryEntry
  year?: string
}
export type IndustryProductProps = {
  lang: Locale
  codeLabel?: string
  useLabel?: string
  product: ProductLinks
  delivery?: NonNullable<Awaited<ReturnType<typeof readIndustryProduct>>>['delivery']
  table: GradeTable
  technical?: PublicTechnical
  technicalSelection?: TechnicalSelection
  compact?: boolean
  /** A standard detail may own the existing matrix with its enquiry buttons. */
  separateTable?: boolean
  /** Full authorized options for this product only; never used as an index-to-value map. */
  grades?: readonly Grade[] | null
  filters?: Readonly<Record<string, unknown>>
}
export type IndustryNoticeProps = {
  lang: Locale
  notice: ReturnType<typeof projectNotice>
}
