'use client'

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { language, type BuilderAccess, type Locale, type PageSummary, type SiteContext } from './contracts'
import { DraftPreview, PreviewDevice, usePagePreview } from './DraftPreview'
import { Dialog, NoAccess, Notice } from './ui'
import s from './publish-panel.module.css'

export type CheckedPage = {
  pageId: string
  locale: Locale
  candidateId: string
  revisionSet: Record<string, number>
  changes: { label: string; before: string; after: string }[]
}
type Props = BuilderAccess & {
  site: SiteContext
  page: PageSummary
  checked: CheckedPage
  navigation?: boolean
  onStale: () => void
  onEdit?: () => void
}

export function CandidateComparison(props: Props) {
  const { session, site, page, checked } = props
  if (site.id !== page.siteId || checked.pageId !== page.id || !site.locales.includes(checked.locale)) return <NoAccess />
  if (!site.permissions.preview || !page.permissions?.previewLocales.includes(checked.locale)) {
    return <Notice>当前账号没有此页{language(checked.locale)}版的预览权限。</Notice>
  }
  return <Comparison key={JSON.stringify([session.scopeKey, site.id, site.revision, page.id, page.revision,
    checked.locale, checked.candidateId, checked.revisionSet])} {...props} />
}

function Comparison(props: Props) {
  const { site, page, checked, navigation, onEdit, onStale, request, session } = props
  const { locale } = checked
  const [expected] = useState(() => ({ candidateId:checked.candidateId, revisionSet:checked.revisionSet }))
  const [width, setWidth] = useState(1440)
  const [expanded, setExpanded] = useState<'public' | 'draft'>()
  const [full, setFull] = useState(false)
  const [failed, setFailed] = useState(false)
  const [position,setPosition] = useState(50)
  const positions = useRef(new Map<string, { top:number; left:number }>())
  const notified = useRef(false)
  const mismatch = !/^[a-f0-9]{64}$/.test(expected.candidateId) ||
    expected.revisionSet['page/' + page.id] !== page.revision || expected.revisionSet['site/' + site.id] !== site.revision
  const { preview, reload, stale } = usePagePreview(props, locale, !full && !mismatch, expected)
  const invalidate = useCallback(() => {
    if (notified.current) return
    notified.current = true
    onStale()
  }, [onStale])
  useLayoutEffect(() => {
    if (stale || mismatch) invalidate()
  }, [stale, mismatch, invalidate])
  const fail = useCallback(() => { setExpanded(undefined); setFailed(true) }, [])
  if (preview === 'denied') return <NoAccess />
  if (mismatch || stale) return <Notice tone="warning">页面或关联内容已变化，请重新执行发布检查。</Notice>
  const grant = !failed && typeof preview === 'object' ? preview : undefined
  const visiblePublic = !!grant?.publicPath && site.state === 'active' && site.published
  const canEdit = onEdit && page.permissions?.edit && page.permissions.readLocales.includes(locale)
  const title = page.title || (page.role === 'home' ? '首页' : '/' + page.slug)
  function device(publicVersion: boolean) {
    if (!grant) return null
    return <PreviewDevice {...{ grant, locale, width, publicVersion, positions, fail }} pageId={page.id} target="" />
  }
  // Reuse the two signed, sandboxed preview devices. The slider only changes
  // the visible portion of the draft and never changes the candidate or grant.
  return <div data-preview-candidate={grant?.candidateId} data-candidate-id={checked.candidateId}>
    <div className={s.frame}>
      <div className={s.frameHead}>
        {visiblePublic && <button type="button" aria-label="放大当前公开" onClick={() => setExpanded('public')}>
          当前公开版<SymbolIcon name="open_in_full" /></button>}
        <button type="button" aria-label="放大本次草稿" onClick={() => setExpanded('draft')} disabled={!grant}>
          本次草稿 v{navigation ? site.revision : page.revision}<SymbolIcon name="open_in_full" /></button>
        <div className={s.devices} role="group" aria-label="对比设备">
          <button type="button" aria-label="电脑" aria-pressed={width === 1440} onClick={() => setWidth(1440)}>
            <SymbolIcon name="desktop_windows" /></button>
          <button type="button" aria-label="手机" aria-pressed={width === 390} onClick={() => setWidth(390)}>
            <SymbolIcon name="smartphone" /></button>
          {canEdit && <button type="button" onClick={onEdit} aria-label="调整草稿" title="调整草稿"><SymbolIcon name="edit" /></button>}
          <button type="button" disabled={!grant} onClick={() => setFull(true)} aria-label="完整预览" title="完整预览">
            <SymbolIcon name="fullscreen" /></button>
        </div>
      </div>
      {!full && !grant && (preview === 'waiting' ? <p className={s.placeholder} role="status">正在读取对比页面…</p> :
        <Notice tone="warning">{preview === 'expired' ? '对比预览已到期。' : '无法读取本次检查对应的页面。'}
          <button type="button" onClick={() => { setFailed(false); setExpanded(undefined); reload() }}>重新获取</button>
        </Notice>)}
      {grant && <div className={s.comparison} data-device={width}>
        {visiblePublic && <div className={s.shot} data-version="public">{expanded !== 'public' && device(true)}</div>}
        <div className={s.shot} data-version="draft"
          style={visiblePublic ? {clipPath:'inset(0 0 0 ' + position + '%)'} : undefined}>
          {expanded !== 'draft' && device(false)}
        </div>
        {visiblePublic && <>
          <div className={s.handle} aria-hidden="true" style={{left:position + '%'}}><SymbolIcon name="unfold_more" /></div>
          <input type="range" min={0} max={100} value={position} aria-label="拖动或用左右方向键对比公开版与草稿"
            aria-valuetext={'当前公开版 ' + position + '%，本次草稿 ' + (100-position) + '%'}
            onChange={event => setPosition(event.target.valueAsNumber)} />
        </>}
      </div>}
      {grant && !visiblePublic && <small>此页尚未公开，暂无公开版。</small>}
    </div>
    {expanded && grant && <Dialog title={(expanded === 'public' ? '当前公开' : '本次草稿') + ' · ' + title}
      close={() => setExpanded(undefined)} size="preview">
      <div className={s.enlarged} style={{maxWidth:width}}>{device(expanded === 'public')}</div>
    </Dialog>}
    {full && <DraftPreview {...{ session, request, site, page, expected, navigation }} initialLocale={locale} initialWidth={width}
      onStale={invalidate} returnLabel="返回发布检查" onClose={() => setFull(false)} />}
  </div>
}
