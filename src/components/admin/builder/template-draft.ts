import type { PageTemplate } from '../../../lib/design/page-templates'
import { standardLayout, standardModule } from '../../../lib/design/registry'
import type { EditableBlock, PageFields, PageSummary } from './contracts'

// Reuse IDs only for the same native row in this page. Neither a template nor
// another tenant supplies an asset, a target, an approved sheet or a form ID.
export function templateDraft(template:PageTemplate, role:PageSummary['role'], fields:PageFields, modules:readonly string[]) {
  if (!template.roles.includes(role)) return
  const previous = new Map(fields.layout.map(block => [block.blockKey,block]))
  const layout:EditableBlock[] = []
  const skipped:string[] = []
  let intake = false
  let binding:string|undefined
  function add(block:EditableBlock) {
    const old = previous.get(block.blockKey)
    if (old?.blockType === block.blockType) {
      block.id = old.id
      if (block.blockType === 'intro') {
        block.imageSlots = old.imageSlots ?? []
        block.targetPageId = old.targetPageId
        if (block.showcase && old.showcase?.kind === block.showcase.kind) {
          block.showcase = {...block.showcase,...old.showcase}
        }
      }
    }
    layout.push(block)
  }
  for (const [index,part] of template.sections.entries()) {
    const recipe = standardLayout(part.type,part.variant)?.runtime
    if (!recipe) return
    if ('intakePlacement' in recipe) {
      intake = role === 'contact' && modules.includes('inquiries') && !fields.layout.some(b=>b.blockType==='embeddedForm')
      if (!intake) skipped.push(part.title)
      continue
    }
    if (!('blockType' in recipe)) return
    const kind = recipe.blockType === 'intro' ? recipe.showcase?.kind : undefined
    const dependency = standardModule(recipe)
    if (dependency && !modules.includes(dependency)) {
      skipped.push(part.title)
      continue
    }
    const blockKey = template.scene.toLowerCase() + '-' + (index + 1) + '-' + part.type.toLowerCase()
    const title = part.type === 'hero' && fields.title ? fields.title : part.title
    const block:EditableBlock = {blockKey,title,version:1,hidden:false,...structuredClone(recipe)}
    if (block.blockType === 'intro') {
      block.imageSlots = []
      block.body = ''
      if (block.showcase?.sectionVariant === 'memberDirectory') block.showcase.sourceMode = part.sourceMode
    }
    add(block)
    if (kind === 'specComparison' && !block.showcase?.specification) binding = blockKey
    part.items?.forEach((title,i) => add({blockKey:blockKey+'-'+(i+1),version:1,hidden:false,
      blockType:'intro',variant:'split',title,body:'',imageSlots:[],showcase:{kind:'item',parent:blockKey}}))
  }
  if (role === 'contact') layout.push(...fields.layout.filter(row => row.blockType === 'embeddedForm'))
  if (!layout.length || layout.length > 24) return
  const next:PageFields = {...fields,layout,leadMode:'auto',...(intake && {intakePlacement:'contact'})}
  return {next,skipped,binding,intake}
}
