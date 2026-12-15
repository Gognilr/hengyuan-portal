import type { ReactNode } from 'react'
import { resolveDesign, type DesignInput } from '../../lib/design/resolve'
import { palette } from './surface'

// Legacy detail templates do not use PortalFrame. Give the scoped role
// section its own theme variables without changing surrounding chrome.
export function IndustrySlot({site,lang,children}:{site:DesignInput;lang:'zh'|'en';children:ReactNode}) {
  const design=resolveDesign(site)
  if (design.kind==='unsupported') return null
  const surface=design.kind==='v1' ? design.surfaces[design.tone] : {
    paper:design.tokens.pageBg,ink:design.tokens.pageText,action:design.tokens.primary,
    onAction:'#fff',accent:design.tokens.accent,
  }
  return <div className="hyb-frame hyp-portal" lang={lang==='en'?'en':'zh-CN'}
    style={{...palette(surface),minBlockSize:0}}>{children}</div>
}
