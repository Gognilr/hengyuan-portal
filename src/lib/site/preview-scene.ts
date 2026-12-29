import { homeFrames } from '../design/ruilai-layout'

// A scene selects a view within the signed page. It cannot select another
// document, a visitor route or a different language.
export function isRuilaiPreviewScene(page:string, lang:string, view:unknown): view is string {
  if (typeof view !== 'string' || (lang !== 'zh' && lang !== 'en')) return false
  if (page === 'home') return homeFrames.includes(view)
  if (page === 'about') return view === 'RD80'
  if (page === 'tour') return view === 'RD77'
  return (page === 'technology' || page === 'research') && lang === 'zh' && view === 'RD29'
}
