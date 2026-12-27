import type { PortalPageProps } from '../../../lib/design/public-model'
import type { PlannedBlock } from '../../../lib/design/registry'
import type { PublicEnterprise } from '../../../lib/builder/enterprise-public'

export type GroupView = PortalPageProps & {
  scene:string
  blocks:PlannedBlock[]
  policy?:string[]
  enterprise?:PublicEnterprise
  preview:boolean
}
