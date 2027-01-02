'use client'

import React, { useState } from 'react'
import { resolveImage, slotLabel, slotsOf, type ImageSlot } from '../../lib/builder/image-slots'
import type { SitePlanV1 } from '../../lib/builder/site-plan-schema'
import { blockRegistry, type BlockType } from '../../lib/design/registry'
import { currentThemeVersion, resolveDesign, type DesignTheme } from '../../lib/design/resolve'
import { readingLines, record, records, words } from '../../lib/design/text'
import { isPublicPath } from './links'
import { palette } from './surface'

// A03 remains inert. A08 receives only the site's authorized projection, never
// a URL from the editable block. The owning canvas button handles slot clicks.
// A15 and the visitor view must render the real PortalPage with the proper server-side scope.
function themeTokens(theme: DesignTheme) {
  const result = resolveDesign({ designVersion: 'v1', themeVersion: currentThemeVersion, theme })
  return result.kind === 'v1' ? result : null
}

type Thumbnail = { id: number; src: string; alt: string }
type Canvas = { locale?: 'zh' | 'en'; viewport?: number; images?: readonly Thumbnail[] }

function CanvasImage({ block, slot, locale, device, images }: {
  block: Readonly<Record<string, unknown>>; slot: ImageSlot; locale: 'zh' | 'en'
  device: 'desk' | 'tablet' | 'phone'; images?: readonly Thumbnail[]
}) {
  const [failed, setFailed] = useState<Thumbnail>()
  const choice = resolveImage(block, slot, locale, device)
  const image = !choice.unavailable && choice.media ? images?.find(asset => asset.id === choice.media) : undefined
  const label = slotLabel(block, slot, locale)
  const alt = words(choice.alt ?? image?.alt)
  const src = image && isPublicPath(image.src) && /^\/api\/media\/file\/[^/?#]+$/.test(image.src) ? image.src : undefined
  const available = src && image !== failed && !!alt
  if (slot === 'media' && block.variant === 'text' && !choice.media && !choice.unavailable) return null
  return <span className="hyp-thumb-media" data-image-slot={slot} data-device={device} data-loaded={available || undefined}>
    {available && <img key={src} src={src} alt={alt} loading="lazy" draggable={false}
      style={{ objectPosition: `${choice.x * 100}% ${choice.y * 100}%` }}
      onError={() => setFailed(image)} onLoad={() => setFailed(undefined)} />}
    {(!available || slot !== 'media') && <span>{label}</span>}
    {!available && <span className="hyp-thumb-note">{choice.unavailable || (choice.media && images && !src) || (src && image === failed)
      ? '图片不可用，请重新选择' : src && !alt ? '请补充替代文字' : choice.media ? '正在读取图片' : '选择图片'}</span>}
  </span>
}

function BlockContents({ block, locale, viewport, images }: { block: unknown } & Canvas) {
  const f = record(block)
  const type = words(f?.blockType ?? f?.type)
  if (!f || !Object.hasOwn(blockRegistry, type)) {
    return <span className="hyp-thumb-note">未识别的区块，原内容保留</span>
  }
  const meta = blockRegistry[type as BlockType]
  const slots = slotsOf(f)
  const device = viewport == null ? undefined : viewport < 768 ? 'phone' : viewport < 1200 ? 'tablet' : 'desk'
  const slide = records(f.slides)[0]
  const title = words(f.title) || words(f.heading) || words(slide?.title)
  const copy = readingLines(f.body ?? f.description ?? slide?.subtitle).slice(0, 2)
  const items = records(f.items ?? f.steps ?? f.milestones ?? f.locations ?? f.capabilities)
    .slice(0, 3).map(item => words(item.title ?? item.label ?? item.name)).filter(Boolean)
  return <span className="hyp-thumb-block" data-kind={type} data-layout={words(f.variant)}>
    <span className="hyp-thumb-text">
      {title && <strong>{title}</strong>}
      {copy.map((line, i) => <span key={i}>{line.text}</span>)}
      {items.map((label, i) => <span key={i} className="hyp-thumb-item">
        <span>{String(i + 1).padStart(2, '0')}</span><span>{label}</span>
      </span>)}
      {(type === 'contentList' && f.source !== 'manual' || type === 'featuredProducts') &&
        <span className="hyp-thumb-note">按本站已发布内容显示</span>}
      {!title && !copy.length && !items.length &&
        <span className="hyp-thumb-note">{meta.label} · {meta.empty}</span>}
    </span>
    {locale && device && slots.length ? slots.map(slot => <CanvasImage key={slot} block={f} slot={slot}
      locale={locale} device={device} images={images} />) : (f.media != null || f.mediaKey != null || f.image != null) &&
      <span className="hyp-thumb-media">{words(f.alt) || '图片位置'}</span>}
  </span>
}

export function BlockPreview({ block, theme = 'enterprise-navy', locale, viewport, images }: {
  block: unknown; theme?: DesignTheme
} & Canvas) {
  const design = themeTokens(theme)
  if (!design) return <span>主题版本不可用</span>
  return <span className="hyp-thumb" style={palette(design.surfaces[design.tone])}
    data-theme={theme} data-font={design.shell.fontPreset}>
    {record(block)?.hidden === true && <span className="hyp-thumb-note">已隐藏，不在访客页显示</span>}
    <BlockContents block={block} locale={locale} viewport={viewport} images={images} />
  </span>
}

export function SitePlanPreview({ plan, theme = plan.site.theme, pageKey }: {
  plan: SitePlanV1; theme?: DesignTheme; pageKey?: string
}) {
  const design = themeTokens(theme)
  const page = plan.pages.find(p => pageKey != null ? p.key === pageKey : p.role === 'home')
  if (!design || !page) return <span>未找到对应页面或主题</span>
  const blocks = page.blocks.filter(block => record(block)?.hidden !== true)
  return <span className="hyp-thumb" style={palette(design.surfaces[design.tone])}
    data-theme={theme} data-font={design.shell.fontPreset}>
    <span className="hyp-thumb-mast">
      <strong>{plan.site.shortName || plan.site.name}</strong>
      {plan.navigation.length > 0 && <span>{plan.navigation.map(n => n.label).join('　')}</span>}
    </span>
    {(!blocks.length || blocks[0].type !== 'intro' || page.leadMode === 'none') &&
      <span className="hyp-thumb-title">{page.title}</span>}
    {page.leadMode === 'finder' && <span className="hyp-thumb-note">按品名或用途查找</span>}
    {blocks.map(block => <BlockContents block={block} key={block.key} />)}
  </span>
}
