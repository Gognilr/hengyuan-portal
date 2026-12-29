'use client'

import React, { useState } from 'react'
import type { Locale, PortalItem, PortalLink } from '../../lib/design/public-model'
import type { DesignTheme } from '../../lib/design/resolve'
import { PublicFigure } from './builder-primitives'
import { isImagePath, isPublicPath, linkAttributes, visibleLink } from './links'

/** Only a gallery can supply approved product covers. Plain rows, a missing
 * translation or a withdrawn image never get a replacement from the hero. */
export function StarterIndex({ items, categories, title, theme, lang }: {
  items: readonly PortalItem[]
  categories?: readonly PortalLink[]
  title: string
  theme: DesignTheme
  lang: Locale
}) {
  const rows = items.filter(row => row.title.trim() && (!row.href || isPublicPath(row.href)))
  const links = categories?.filter(visibleLink)
  const [selection, select] = useState<PortalItem>()
  const illustrated = theme === 'enterprise-navy'
    ? rows.filter(row => row.image?.alt.trim() && isImagePath(row.image.src)) : []
  const current = selection && illustrated.includes(selection) ? selection : illustrated[0]
  if (!rows.length) return null
  return <>
    {!!links?.length && <nav className="st-frame st-cats" aria-label={lang === 'zh' ? '目录分类' : 'Categories'}>
      {links.map((link, i) => <a key={i} {...linkAttributes(link)}>{link.label}</a>)}
    </nav>}
    <div className="st-frame st-chapter st-matrix">
      <div>
        {title && <h2>{title}</h2>}
        <ol className="hyp-index st-list">
          {rows.map((row, i) => {
            const content = <>
              {theme !== 'modern-chemical' && <span className="st-num">{String(i + 1).padStart(2,'0')}</span>}
              <span className="st-name">{row.title}</span>
              <span className="st-code">{row.seriesCode}</span>
              <span className="st-use">{row.summary}</span>
            </>
            return <li key={i} data-selected={row === current || undefined}
              onFocus={() => select(row)} onPointerEnter={() => select(row)}>
              {row.href || row.disabledReason
                ? <a className="st-choice" {...linkAttributes({label:row.title, href:row.href || '', disabledReason:row.disabledReason})}>{content}</a>
                : <div className="st-choice">{content}</div>}
            </li>
          })}
        </ol>
      </div>
      {current?.image && <div className="st-mirror" style={current.image.width && current.image.height
        ? { '--st-cover-ratio': `auto ${current.image.width} / ${current.image.height}` } as React.CSSProperties
        : undefined}>
        <PublicFigure image={current.image} />
        <div>{current.title}<span>{current.seriesCode}</span></div>
      </div>}
    </div>
  </>
}
