import type { GroupTemplate } from './group-template'
import type { Locale } from './public-model'
import type { PlannedBlock } from './registry'
import { ruilaiHomeTemplates } from './ruilai-home'
import { ruilaiCorporateTemplates } from './ruilai-corporate'
import { ruilaiContactTemplates } from './ruilai-contact'
import { ruilaiProcurementTemplates } from './ruilai-procurement'

export const ruilaiTemplates:readonly GroupTemplate[] = [
  ...ruilaiHomeTemplates,...ruilaiCorporateTemplates,...ruilaiContactTemplates,...ruilaiProcurementTemplates,
]

export function ruilaiPageMatches(template:GroupTemplate,slug:string,role:string) {
  if (template.slug==='home') return slug==='home' && role==='home'
  if (template.scene==='RD18') return slug==='contact' && role==='contact'
  if (template.scene==='RD11') return (slug==='procurement' || slug==='cooperation') && role==='standard'
  if (template.scene==='RD19') return slug==='tour' && role==='feature'
  if (template.scene==='RD16') return (slug==='research' || slug==='technology') &&
    (role==='feature' || role==='standard')
  return template.slug===slug && role==='standard'
}

export function ruilaiLayout(blocks:readonly PlannedBlock[],lang:Locale,owner?:{slug:string;role:string}) {
  const first = blocks[0]
  if (first?.type!=='intro' || first.variant==='locations') return
  return ruilaiTemplates.find(t=>t.lang===lang && t.sections[0]?.key===first.key &&
    (!owner || ruilaiPageMatches(t,owner.slug,owner.role)))
}

const subpages:Readonly<Record<string,readonly string[]>> = {
  RD11:['RD12'],
  RD17:['RD75'],
  RD18:['RD39'],
  RD19:['RD32','RD33','RD59','RD76','RD77'],
  RD04:['RD30','RD31','RD80'],
  RD16:['RD25','RD26','RD27','RD28','RD29','RD52','RD53','RD92'],
}
export const homeFrames = ['RD48','RD84','RD85','RD86','RD87']
export const previewOnlyViews = [...homeFrames,'RD80','RD29','RD52','RD53','RD32','RD33','RD59','RD76','RD77']

// Selecting an internal view never changes the published document or restores
// a removed section. Sample material cannot be selected on a visitor URL.
export function ruilaiScene(scene:string,blocks:readonly PlannedBlock[],view:unknown,preview=false) {
  if (typeof view!=='string' || !subpages[scene]?.includes(view) ||
      (!preview && previewOnlyViews.includes(view))) return scene
  return blocks.some(b=>b.type==='intro' && b.key===view.toLowerCase()+'-lead') ? view : scene
}

export function selectedRuilaiView(key?:string) {
  const id = key?.match(/^rd(\d\d)-/)?.[1]
  return id && Object.values(subpages).some(list=>list.includes('RD'+id)) ? 'RD'+id : undefined
}
