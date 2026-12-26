import React from 'react'
import type { NewsRules } from '../../lib/builder/news-contract'
import type { BrandKey } from '../../lib/design/brand-assets'
import type { Locale, PortalItem } from '../../lib/design/public-model'
import { PublicFigure } from './builder-primitives'
import { anchorId } from './Directory'
import { isPublicPath, linkAttributes } from './links'

export function NewsHighlights({items,layout,lang,brand,centre=false}:{
  items:readonly PortalItem[];layout:NewsRules['layout'];lang:Locale;brand?:BrandKey;centre?:boolean
}) {
  const rows = items.filter(row => row.title.trim() && (row.disabledReason || isPublicPath(row.href)))
  if (!rows.length) return null
  const Title = centre ? 'h2' : 'h3'
  const en = lang === 'en'
  return <ol className="hyn-feed" data-layout={layout}>
    {rows.map((row,index) => {
      const lead = index === 0 && layout === 'lead'
      const picture = lead || layout === 'cards'
      return <li key={row.anchor || row.href || index} id={anchorId(row.anchor)}>
        <article data-lead={lead || undefined}>
          {picture && <PublicFigure image={row.image} lead={centre && lead} />}
          <div className="hyn-caption">
            {(row.date || row.eyebrow) && <p className="hyn-meta">
              {row.date && <time>{row.date}</time>}
              {row.eyebrow && <span>{row.eyebrow}</span>}
            </p>}
            <Title><a {...linkAttributes({label:row.title,href:row.href ?? '',disabledReason:row.disabledReason})}>
              {row.title}
            </a></Title>
            {layout !== 'list' && row.summary && <p className="hyn-deck">{row.summary}</p>}
            {centre && lead && brand && <span className="hyn-read" aria-hidden="true">
              {en ? 'Read story' : brand === 'carbon' ? '阅读全文' : brand === 'ruilai' ? '查看报道' : '阅读报道'} <span>→</span>
            </span>}
          </div>
        </article>
      </li>
    })}
  </ol>
}
