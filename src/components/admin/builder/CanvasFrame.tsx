'use client'

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { slotLabel, slotsOf } from '../../../lib/builder/image-slots'
import { blockName, blockTitle } from './BlockInspector'
import type { EditableBlock, Locale, PageFields } from './contracts'
import { applyPreviewAlt, deviceHeight, readPreviewDocument, type PreviewGrant } from './DraftPreview'
import { Notice, Viewport } from './ui'
import s from './studio.module.css'

export type CanvasPosition = {
  candidateId: string; width: number; selection?: string; position: number
  left: number; top: number; outerLeft: number; outerTop: number
}

type Props = {
  grant: PreviewGrant
  width: number
  actual: boolean
  onScale?: (scale:number) => void
  outlines: boolean
  layout: EditableBlock[]
  locale: Locale
  selection?: string
  bookmark: React.RefObject<CanvasPosition | undefined>
  locate: (path: string) => void
  reload: () => void
}

/** The iframe is keyed by its grant. Until both the URL and the server's
 * candidate marker match, even an HTML error response stays concealed. */
export function CanvasFrame(props: Props) {
  const { grant, width, actual, reload } = props
  const [page, setPage] = useState<Document | null>()
  const height = deviceHeight(width)
  useEffect(() => {
    if (page !== undefined) return
    const timeout = setTimeout(() => setPage(null), 20_000)
    return () => clearTimeout(timeout)
  }, [page])
  if (page === null) return <Notice tone="warning">
    此次画布预览已失效。<button type="button" onClick={reload}>重新获取</button>
  </Notice>
  return <Viewport width={width} actual={actual} onScale={props.onScale} label="区块编辑画布" height={height}>
    {!page && <p role="status" style={{ position:'absolute', inset:24 }}>正在读取已保存的页面…</p>}
    <iframe className={s.frame} title="已保存的页面画布" width={width} height={height}
      src={grant.path} sandbox="allow-same-origin" referrerPolicy="no-referrer"
      data-preview-candidate={page ? grant.candidateId : undefined}
      style={{ visibility: page ? 'visible' : 'hidden' }}
      onLoad={event => setPage(readPreviewDocument(event.currentTarget, grant))}
      onError={() => setPage(null)} />
    {page && <CanvasControls {...props} page={page} candidateId={grant.candidateId} />}
  </Viewport>
}

type Region = {
  path: string; label: string; blockKey?: string; slot?: string; style: React.CSSProperties
}
const pageFields = { title:'页面标题', 'pageHero.eyebrow':'栏目眉标', 'pageHero.summary':'页面导语' }

/** The signed page and the local edit surface share the same selection layer. */
export type ControlProps = Omit<Props, 'grant' | 'reload'>
export function CanvasControls({ page, candidateId, width, layout, locale, bookmark, selection, outlines, locate, fields }:
  ControlProps & { page: Document; candidateId: string; fields?: PageFields }) {
  const layer = useRef<HTMLDivElement>(null)
  const [regions, setRegions] = useState<Region[]>([])
  const position = layout.findIndex(row => row.blockKey === selection && !row.hidden)
  useLayoutEffect(() => {
    const plane = layer.current!
    // 画布通过 portal 进入独立文档，只复制编辑控件使用的令牌。
    const palette = getComputedStyle(document.documentElement)
    for (const token of new Set(canvasStyles.match(/--qy-[\w-]+/g))) {
      plane.style.setProperty(token, palette.getPropertyValue(token))
    }
    page.documentElement.style.scrollbarWidth = 'none'
    applyPreviewAlt(page)
    const frame = page.defaultView?.frameElement
    const content = Array.from(page.body.children).filter(node => node !== plane && !node.hasAttribute('inert'))
    content.forEach(node => node.setAttribute('inert', ''))
    const nodes = Array.from(page.querySelectorAll<HTMLElement>('[data-page-field], [data-block-key], [data-image-slot]'))
      .filter(node => !plane.contains(node))
    function measure() {
      // Viewport scales the site. The editor badge and outline keep the
      // original A08 dimensions even on a narrow workbench.
      const scale = width / (frame?.getBoundingClientRect().width || width)
      plane.style.setProperty('--editor-zoom', String(scale))
      const origin = plane.getBoundingClientRect()
      const next: Region[] = []
      for (const node of nodes) {
        const rect = node.getBoundingClientRect()
        if (!rect.width || !rect.height) continue
        const style = { left:rect.left - origin.left, top:rect.top - origin.top, width:rect.width, height:rect.height }
        const field = node.dataset.pageField as keyof typeof pageFields | undefined
        if (field && Object.hasOwn(pageFields, field)) {
          next.push({ path:'/' + field.replace('.', '/'), label:pageFields[field], style })
          continue
        }
        const key = node.closest<HTMLElement>('[data-block-key]')?.dataset.blockKey
        const block = layout.find(item => item.blockKey === key)
        if (!block || block.hidden) continue
        const path = '/blocks/' + block.blockKey + '/'
        const slot = slotsOf(block).find(item => item === node.dataset.imageSlot)
        if (slot) {
          next.push({ path:path + slot, label:slotLabel(block, slot, locale), slot, style })
        } else if (node.dataset.blockKey) {
          const field = block.blockType === 'mediaFigure' ? 'alt' : 'title'
          next.push({ path:path + field, label:blockTitle(block), blockKey:block.blockKey, style })
        }
      }
      setRegions(next)
    }
    const observer = new ResizeObserver(measure)
    for (const node of [page.body, ...nodes]) observer.observe(node)
    const scaledBox = frame?.parentElement?.parentElement
    if (scaledBox) observer.observe(scaledBox)
    page.defaultView?.addEventListener('resize', measure)
    measure()
    return () => {
      observer.disconnect()
      page.defaultView?.removeEventListener('resize', measure)
      content.forEach(node => node.removeAttribute('inert'))
    }
  }, [page, layout, locale, width, fields])

  useLayoutEffect(() => {
    const view = page.defaultView
    if (!view) return
    const viewport = view.frameElement?.closest<HTMLElement>('[role="region"]')
    const saved = bookmark.current
    if (saved?.candidateId === candidateId && saved.width === width && saved.selection === selection &&
        saved.position === position) {
      view.scrollTo({ left:saved.left, top:saved.top, behavior:'instant' })
      viewport?.scrollTo({ left:saved.outerLeft, top:saved.outerTop, behavior:'instant' })
    } else if (selection) {
      const block = Array.from(page.querySelectorAll<HTMLElement>('[data-block-key]'))
        .find(node => node.dataset.blockKey === selection)
      const header = page.querySelector('header')
      const top = header && ['fixed','sticky'].includes(view.getComputedStyle(header).position)
        ? header.getBoundingClientRect().height : 0
      const box = block?.getBoundingClientRect()
      if (box && (box.top < top || box.top >= view.innerHeight)) {
        view.scrollBy({ top:box.top - top, behavior:'instant' })
        viewport?.scrollTo({ top:0, behavior:'instant' })
      }
    }
    const remember = () => {
      bookmark.current = { candidateId, width, selection, position, left:view.scrollX, top:view.scrollY,
        outerLeft:viewport?.scrollLeft ?? 0, outerTop:viewport?.scrollTop ?? 0 }
    }
    remember()
    view.addEventListener('scroll', remember)
    viewport?.addEventListener('scroll', remember)
    return () => {
      view.removeEventListener('scroll', remember)
      viewport?.removeEventListener('scroll', remember)
    }
  }, [page, candidateId, width, selection, position, bookmark])

  return createPortal(<div ref={layer} data-qy-canvas="" data-outlines={outlines}>
    <style>{canvasStyles}</style>
    {regions.map(area => {
      const selected = area.blockKey !== undefined && area.blockKey === selection
      const block = area.blockKey && layout.find(item => item.blockKey === area.blockKey)
      return <button type="button" key={area.path} style={area.style} data-canvas-block={area.blockKey}
        data-canvas-slot={area.slot} aria-pressed={area.blockKey ? selected : undefined}
        aria-label={'编辑' + (block ? blockName(block) + '：' : '') + area.label}
        onClick={() => locate(area.path)}>
        {selected && <><span>{area.label}</span><b /><b /><b /><b /></>}
      </button>
    })}
  </div>, page.body)
}

// The same-origin document has its own CSS scope. Limit A08 chrome to the
// transparent controls and keep the visitor template untouched.
const canvasStyles = `
[data-qy-canvas] {
  position:absolute; inset:0 auto auto 0; width:100%; height:0; z-index:2147483646;
  --stroke:calc(2px * var(--editor-zoom,1));
}
[data-qy-canvas] > button {
  all:unset; display:block; position:absolute; box-sizing:border-box; cursor:pointer;
  outline-offset:calc(-1 * var(--stroke)); touch-action:manipulation;
}
[data-qy-canvas]:where([data-outlines=true]) > [data-canvas-block] { outline:var(--stroke) dashed var(--qy-muted); }
[data-qy-canvas] > button:is([aria-pressed=true],:hover,:focus-visible) {
  outline:var(--stroke) solid var(--qy-accent);
}
[data-qy-canvas] > button:focus-visible { outline-color:var(--qy-accent); }
[data-qy-canvas] > button :is(span,b) { zoom:var(--editor-zoom,1); }
[data-qy-canvas] > button span {
  position:absolute; inset:0 auto auto 0; max-width:90%; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;
  color:var(--qy-surface); background:var(--qy-accent); font:12px/1.5 var(--qy-font); padding:5px 12px; border-radius:0 0 6px 0;
}
[data-qy-canvas] > button b {
  position:absolute; width:8px; height:8px; inset:-3px auto auto 0;
  border:1px solid var(--qy-accent); border-radius:2px; background:var(--qy-surface);
}
[data-qy-canvas] > button b:nth-last-child(even) { left:auto; right:0; }
[data-qy-canvas] > button b:nth-last-child(-n+2) { top:auto; bottom:-3px; }
`
