import { carbonTemplates as homes } from './carbon-home'
import { carbonCorporateTemplates } from './carbon-corporate'
import { carbonServiceTemplates } from './carbon-services'
import type { GroupTemplate } from './group-template'
import type { PlannedBlock } from './registry'
import type { Locale } from './public-model'

export const carbonTemplates:readonly GroupTemplate[] = [...homes,...carbonCorporateTemplates,...carbonServiceTemplates]

// Industry roots are reserved for new ordinary pages. Existing installations
// may own the original root. Never rewrite a page ID, alias or intake binding.
export function carbonPageMatches(template:GroupTemplate,slug:string,role:string) {
  if (template.slug==='home') return role==='home' && slug==='home'
  if (template.scene==='CD71') return role==='contact' && slug==='contact'
  if (template.scene==='CD24') return (slug==='research' || slug==='institute') &&
    (role==='standard' || role==='feature')
  if (template.scene==='CD32') return role==='standard' && (slug==='procurement' || slug==='cooperation')
  return role==='standard' && slug===template.slug
}

export function carbonLayout(blocks:readonly PlannedBlock[],lang:Locale,owner?:{slug:string;role:string}) {
  const lead = blocks[0]
  if (lead?.type !== 'intro' || lead.variant === 'locations') return
  return carbonTemplates.find(item => item.lang === lang && item.sections[0]?.key === lead.key &&
    (!owner || carbonPageMatches(item,owner.slug,owner.role)))
}

const views:Readonly<Record<string,readonly string[]>> = {
  CD20:['CD81','CD21','CD65','CD79','CD80'], CD22:['CD23'], CD24:['CD25','CD73'],
  CD71:['CD17','CD18'], CD32:['CD59','CD60','CD61'],
}

// Only the page's own visible native sections may provide a detail view.
export function carbonScene(scene:string,blocks:readonly PlannedBlock[],view:unknown) {
  if (typeof view!=='string' || !views[scene]?.includes(view)) return scene
  const key = view.toLowerCase() + (view==='CD18' ? '-summary' : '-lead')
  return blocks.some(block=>block.key===key && block.type==='intro') ? view : scene
}

export function selectedCarbonView(key?:string) {
  const code = key?.match(/^cd(\d\d)-/)?.[1]
  return code && Object.values(views).some(group=>group.includes('CD'+code)) ? 'CD'+code : undefined
}
