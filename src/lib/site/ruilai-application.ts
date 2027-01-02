import { planLayout, type LayoutRequest } from '../design/registry'
import { displayOf, type Display } from '../design/showcase'
import { words } from '../design/text'

// Project text from this published page only. No block targets, sources,
// upload IDs or other editor fields become part of an application.
export function ruilaiApplicationSections(input:LayoutRequest) {
  const plan = planLayout(input)
  if (plan.issues.some(issue=>issue.severity==='error')) return
  const sections = plan.blocks.flatMap(block=>{
    if (block.type!=='intro') return []
    const settings = displayOf(block.fields.showcase)
    const title = words(block.fields.title), body = words(block.fields.body)
    return settings && title ? [{key:block.key,settings,title,body}] : []
  })
  function section(...kinds:Display[]) {
    const matches = sections.filter(row=>kinds.includes(row.settings.kind))
    if (matches.length!==1) return
    const {key,settings,title,body} = matches[0]
    const items = sections.flatMap(row=>row.settings.kind==='item' && row.settings.parent===key && row.body
      ? [{key:row.key,title:row.title,body:row.body}] : [])
    return {key,title,body,eyebrow:settings.eyebrow,caption:settings.caption,items}
  }
  if (sections.length) return {
    lead:section('cover','banner','overview'),feature:section('feature','values'),
    chapter:section('chapter','prose'),path:section('process','sequence'),questions:section('disclosure'),
  }
}

export type ApplicationSections = ReturnType<typeof ruilaiApplicationSections>
