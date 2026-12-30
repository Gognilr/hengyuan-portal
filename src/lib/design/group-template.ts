import type { Locale } from './public-model'

// R14 slugs are lookup hints for the editor. Only a selected page ID is stored.
// A section is a native intro, a manual page list, or a published news source.
export type GroupSection = {
  key:string
  title:string
  body?:string
  showcase?:import('./showcase').Showcase
  asset?:string
  alt?:string
  to?:string
  label?:string
  news?:number
  links?:{title:string; to:string}[]
  locations?:{title:string; asset:string; alt:string; to:string}[]
}
export type GroupTemplate = {
  scene:string
  lang:Locale
  title:string
  slug:string
  eyebrow?:string
  description?:string
  sections:GroupSection[]
}
