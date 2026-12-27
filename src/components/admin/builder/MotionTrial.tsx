'use client'

import React, { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import { availableEffects } from '../../../lib/motion/options'
import type { BuilderAccess, EditableBlock, Locale, Motion, PageSummary, SiteContext } from './contracts'
import { PreviewDevice, usePagePreview, type PreviewGrant } from './DraftPreview'
import { MotionCenter } from './MotionCenter'
import { Notice } from './ui'

type Props = BuilderAccess & {
  site: SiteContext
  page: PageSummary
  block: EditableBlock
  locale: Locale
  grant: PreviewGrant
  initialWidth: number
  onClose: (message?: string) => void
  onApply: (motion: Motion) => void
}
type Colors = { ink:string; accent:string; paper:string }
type Report = (id:string, colors:Colors | 'waiting' | null) => void

function Poster({ grant, block, locale, pageId, width, height, report, fail }: {
  grant: PreviewGrant; block: EditableBlock; locale: Locale; pageId: string
  width: number; height: number; report: Report; fail: () => void
}) {
  const id = useId()
  useLayoutEffect(() => {
    report(id, 'waiting')
    return () => report(id, null)
  }, [id,report])
  const isolate = useCallback((section: HTMLElement) => {
    if (section.dataset.kind !== block.blockType || section.dataset.layout !== block.variant) return false
    const style = section.ownerDocument.defaultView?.getComputedStyle(section)
    if (!style) return false
    report(id, { ink:style.getPropertyValue('--hy-ink'), accent:style.getPropertyValue('--hy-accent'),
      paper:style.getPropertyValue('--hy-paper') })
    return true
  }, [block,id,report])
  return <PreviewDevice {...{ grant, locale, pageId, width, height, isolate, fail }}
    target={block.blockKey} publicVersion={false} />
}

/** No draft mutation while comparing or scrubbing. Reauthorize the same
 * candidate (including media and related content) before touching the queue. */
export function MotionTrial(props: Props) {
  const { block, locale, grant, page, onClose, onApply, initialWidth } = props
  const [frames,setFrames] = useState(() => new Map<string,Colors | 'waiting'>())
  const [failed,setFailed] = useState(false)
  const [pending,setPending] = useState<Motion>()
  const submitted = useRef(false)
  const { preview, stale } = usePagePreview(props, locale, !!pending, grant)
  const fail = useCallback(() => setFailed(true), [])
  const report = useCallback<Report>((id,value) => setFrames(before => {
    const next = new Map(before)
    if (value) next.set(id,value)
    else next.delete(id)
    return next
  }), [])
  const poster = useCallback((width:number, height:number) => (
    <Poster key={width} {...{ width,height,grant,block,locale,report,fail }} pageId={page.id} />
  ), [grant,block,locale,report,fail,page.id])
  const colors = Array.from(frames.values()).find((value): value is Colors => value !== 'waiting')
  const ready = !!colors && !Array.from(frames.values()).includes('waiting') && !failed
  useLayoutEffect(() => {
    if (submitted.current || !pending || preview === 'waiting') return
    submitted.current = true
    if (ready && typeof preview === 'object' && preview.candidateId === grant.candidateId &&
        Date.now() < Math.min(grant.expiresAt,preview.expiresAt)) onApply(pending)
    else onClose(stale ? '页面或关联素材已更新，请重新读取后再试看。' : '无法确认原预览版本，动效未应用。')
  }, [pending,preview,ready,grant,stale,onApply,onClose])
  if (failed) return <Notice tone="warning">
    无法读取同版区块。请核对区块内容和预览有效期，原稿未改动。
    <button type="button" onClick={() => onClose()}>返回画布</button>
  </Notice>
  return <div data-motion-block={block.blockKey} data-preview-candidate={grant.candidateId}
    style={colors ? { '--hy-ink':colors.ink, '--hy-accent':colors.accent, '--hy-paper':colors.paper } as React.CSSProperties : undefined}>
    {pending && <Notice>正在核对区块和素材版本…</Notice>}
    <div inert={!!pending}>
      <MotionCenter {...{ block,locale,initialWidth }} preview={poster}
        allowed={availableEffects(block.blockType,block.variant,block.source)}
        disabled={!ready || !!pending} onClose={() => onClose()}
        onApply={motion => { if (ready && !pending) setPending(motion) }} />
    </div>
  </div>
}
