import { imageSources, validImageBlock, type ImageSlot } from '../builder/image-slots'
import { ruilaiAsset } from './ruilai-assets'
import { ruilaiTemplates } from './ruilai-layout'
import { carbonAsset } from './carbon-assets'
import { carbonTemplates } from './carbon-layout'
import { corporateTemplates } from './group-corporate'
import { homeTemplates } from './group-home'
import { industryTemplates } from './group-industries'
import { journalTemplates } from './group-journal'
import { serviceTemplates } from './group-services'
import type { GroupSection, GroupTemplate } from './group-template'
import type { BlockBinding, ImageView, Locale, PlacedImage, PortalLink } from './public-model'
import type { PlannedBlock } from './registry'
import { words } from './text'

export const groupTemplates:readonly GroupTemplate[] = [
  ...homeTemplates, ...corporateTemplates, ...industryTemplates, ...journalTemplates, ...serviceTemplates,
  {scene:'GD69',lang:'zh',slug:'sitemap',title:'网站地图',sections:[{key:'gd69-lead',title:'网站地图'}]},
  {scene:'GD69',lang:'en',slug:'sitemap',title:'Sitemap',sections:[{key:'gd69-lead',title:'Sitemap'}]},
]

// These surfaces also consume a route-specific anonymous projection. Moving a
// block to another page must never attach a service channel to that page.
export function groupPageMatches(template:GroupTemplate, slug:string, role:string) {
  if (serviceTemplates.includes(template) || journalTemplates.includes(template)) {
    if (template.slug !== slug) return false
    if (slug === 'contact') return role === 'contact'
    if (slug === 'journal') return role === 'feature'
    return role === 'standard'
  }
  return role === (template.slug === 'home' ? 'home' : 'standard')
}

// An explicit layout choice travels with the native blocks through page history.
// Never select a template by company name, tenant slug or editable headline.
export function groupLayout(blocks:readonly PlannedBlock[], home:boolean, lang:Locale):GroupTemplate|undefined {
  const first = blocks[0]
  if (!first || first.type !== 'intro' || home !== (first.variant === 'locations')) return
  // An existing D04 two-location lead may already have a different immutable
  // key. Keep that key, both assigned slots, and all following custom blocks.
  // Only a deliberate template insertion opts into the R14 starter photographs.
  if (home && first.key !== 'gd01-lead') {
    const original = homeTemplates.find(t => t.scene === (lang === 'zh' ? 'GD01' : 'GD21'))
    if (original) return {...original,sections:[{key:first.key,title:words(first.fields.title)}]}
  }
  const still = home && lang === 'zh' && blocks.find(b => b.type === 'intro' && /^gd(18|19|20)-still$/.test(b.key))
  return groupTemplates.find(t => t.lang === lang && (t.slug === 'home') === home &&
    t.sections[0]?.key === first.key && (still ? t.sections.some(s => s.key === still.key)
      : !['GD18','GD19','GD20'].includes(t.scene)))
}

// R14/group-d/image-sources.json, assets in registration order. The template
// registry is the sole source of artwork IDs. No user-provided paths.
export function groupAsset(id?:string) {
  if (id === 'G-M37') return '/qianyu/brands/group-globe-r14.png'
  if (id === 'G-M24') return '/qianyu/brands/group-hysh-r14.png'
  if (id === 'G-M06') return '/qianyu/brands/carbon-csample-10-r14.jpg'
  if (!id || !/^G-M(?:0[1-9]|[1-3]\d|4[0-6])$/.test(id)) return
  const ext = ['G-M19','G-M22','G-M23','G-M38','G-M46'].includes(id) ? 'png' :
    ['G-M30','G-M33','G-M35'].includes(id) ? 'svg' : 'jpg'
  return '/qianyu/group-d/' + id + '-r14.' + ext
}

type Artwork = Pick<GroupSection,'asset'|'alt'>
function placed(block:PlannedBlock,slot:ImageSlot,art:Artwork,lang:Locale,photo?:PlacedImage,canvasWidth?:number):PlacedImage|undefined {
  const src = art.asset?.startsWith('R-') ? ruilaiAsset(art.asset) : art.asset?.startsWith('C-') ? carbonAsset(art.asset) : groupAsset(art.asset)
  if (!src || !validImageBlock(block.fields)) return photo
  function view(viewport:'desk'|'tablet'|'phone'): ImageView | null {
    const device = canvasWidth === undefined ? viewport : canvasWidth < 768 ? 'phone' : canvasWidth < 1200 ? 'tablet' : 'desk'
    const {file,alt,x,y} = imageSources(block.fields,slot,lang,device)
    // A file assignment ends package inheritance, including an explicit
    // suppression, a lapsed license, or a missing translation for that file.
    if (file) return device === 'desk' ? photo?.src ? photo : null : photo?.[device] ?? null
    const label = words(alt?.alt ?? art.alt)
    if (!src || !label) return null
    return {src,alt:label,focalX:x?.x,focalY:y?.y}
  }
  const desk = view('desk'), tablet = view('tablet'), phone = view('phone')
  if (!desk && !tablet && !phone) return
  return desk ? {...desk,tablet,phone} : {src:null,alt:'',tablet,phone}
}

// Apply before removing placements from the visitor DTO. The local canvas
// uses the same resolver on its authorized single-language snapshot.
export function groupBinding(template:GroupTemplate,block:PlannedBlock,binding:BlockBinding,canvasWidth?:number,
  menuTarget?:(slug:string)=>PortalLink|undefined):BlockBinding {
  const section = template.sections.find(s => s.key === block.key)
  if (!section) return binding
  if (block.key === 'gd-news' && block.type === 'contentList') {
    return {...binding,action:menuTarget?.('news')}
  }
  if (block.type !== 'intro') return binding
  if (block.variant === 'locations') {
    const locations = {...binding.locations}
    for (const key of ['left','right'] as const) {
      const source = locations[key], art = section.locations?.[key === 'left' ? 0 : 1]
      if (source && art) locations[key] = {...source,
        image:placed(block,key === 'left' ? 'locations.left.media' : 'locations.right.media',art,template.lang,source.image,canvasWidth)}
    }
    return {...binding,locations}
  }
  const image = binding.image
  // Page targets are shared. An English section with a different destination
  // must use its own published navigation entry or remain unlinked.
  const carbon = template.scene.startsWith('CD')
  const ruilai = template.scene.startsWith('RD')
  const original = template.lang === 'en' ? (ruilai ? ruilaiTemplates : carbon ? carbonTemplates : groupTemplates).find(t =>
    t.slug === template.slug && t.lang === 'zh' && (!(carbon || ruilai) || t.sections[0].key === template.sections[0].key))
    ?.sections.find(s => s.key === section.key) : undefined
  const alternate = original && original.to !== section.to
  const dedicated = section.to === 'news' || section.to === 'careers'
  const menuAction = section.to && (alternate || dedicated) ? menuTarget?.(section.to) : undefined
  const action = alternate ? menuAction : binding.action ?? menuAction
  return {...binding,action:action && section.label ? {...action,label:section.label} : action,
    ...(block.key === 'gd-contact' && {secondary:menuTarget?.('careers')}),
    ...(section.asset && {image:placed(block,'media',section,template.lang,image && 'tablet' in image ? image : undefined,canvasWidth)})}
}
