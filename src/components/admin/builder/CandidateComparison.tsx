'use client'

import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { AlignLeft, ArrowRight, Contrast, createLucideIcon, Eye, Maximize, Monitor, Smartphone, SquarePen, Type } from 'lucide-react'
import { language, type BuilderAccess, type Locale, type PageSummary, type SiteContext } from './contracts'
import { DraftPreview, PreviewDevice, usePagePreview } from './DraftPreview'
import { Dialog, NoAccess, Notice } from './ui'
import s from './candidate-comparison.module.css'

const CloudCheck = createLucideIcon('CloudCheck', [
  ['path', { d: 'M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242', key: 'cloud' }],
  ['path', { d: 'm9 17 2 2 4-4', key: 'check' }],
])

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
  const { site, page, checked, onEdit, onStale, request, session } = props
  const { locale, changes } = checked
  const [expected] = useState(() => ({ candidateId:checked.candidateId, revisionSet:checked.revisionSet }))
  const [width, setWidth] = useState(1440)
  const [expanded, setExpanded] = useState<'public' | 'draft'>()
  const [full, setFull] = useState(false)
  const [failed, setFailed] = useState(false)
  const positions = useRef(new Map<string, { top:number; left:number }>())
  const notified = useRef(false)
  const mismatch = !/^[a-f0-9]{64}$/.test(expected.candidateId) ||
    expected.revisionSet['page/' + page.id] !== page.revision || expected.revisionSet['site/' + site.id] !== site.revision
  // A15 owns its own short-lived grant while open. On return the embedded
  // views reauthorize against the result of this exact publication check.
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
    if (publicVersion && !visiblePublic) return <span className={s.empty}>此页尚未公开，暂无公开版。</span>
    return <PreviewDevice {...{ grant, locale, width, publicVersion, positions, fail }} pageId={page.id} target="" />
  }
  return <section className={s.compare} aria-label={title + ' · ' + language(locale) + '发布对比'}
    data-preview-candidate={grant?.candidateId}>
    <header className={s.heading}>
      <div><h2>{title} · {language(locale)}</h2><span className={s.count}>{changes.length} 处修改</span></div>
      <div className={s.switcher} role="group" aria-label="对比设备">
        <button type="button" aria-label="电脑" aria-pressed={width === 1440} onClick={() => setWidth(1440)}>
          <Monitor size={16} /><span>电脑</span>
        </button>
        <button type="button" aria-label="手机" aria-pressed={width === 390} onClick={() => setWidth(390)}>
          <Smartphone size={16} /><span>手机</span>
        </button>
      </div>
    </header>
    {!full && !grant && (preview === 'waiting' ? <p className={s.pending} role="status">正在读取对比页面…</p> :
      <Notice tone="warning">{preview === 'expired' ? '对比预览已到期。' : '无法读取本次检查对应的页面。'}
        <button type="button" onClick={() => { setFailed(false); setExpanded(undefined); reload() }}>重新获取</button>
      </Notice>)}
    {(grant || full) && <div className={s.pair}>
      {(['public', 'draft'] as const).map(version => {
        const current = version === 'public'
        const label = current ? '当前公开' : '本次草稿'
        return <section key={version} aria-label={current ? label : '待发布'} data-version={version}>
          <div className={s.caption}>
            <b>{label}{!current && <span className={s.version}>v{page.revision}</span>}</b>
            <button type="button" aria-label={'放大' + label} disabled={!grant || (current && !visiblePublic)}
              onClick={() => setExpanded(version)}><Maximize size={16} /></button>
          </div>
          <div className={s.shot}>{expanded !== version && device(current)}</div>
        </section>
      })}
    </div>}
    {changes.length ? <div className={s.matrix} role="table" aria-label="逐字段对比">
      {changes.map(({label, before, after}, index) => {
        const Icon = /遮罩|对比度/.test(label) ? Contrast : /字体|标题/.test(label) ? Type : AlignLeft
        return <div className={s.record} key={label + index} role="row">
          <div role="rowheader"><Icon size={17} aria-hidden="true" />{label}</div>
          <span role="cell" aria-label={'当前公开，' + (before || '空')}>{before || '（空）'}</span>
          <ArrowRight size={16} aria-hidden="true" />
          <strong role="cell" aria-label={'待发布，' + (after || '空')}>{after || '（空）'}</strong>
        </div>
      })}
    </div> : <p className={s.pending}>文字和布局没有变化。图位与取景变化见发布检查。</p>}
    <footer className={s.footer}>
      <span><CloudCheck size={16} />已保存</span>
      <div>
        {canEdit && <button type="button" className={s.edit} onClick={onEdit}><SquarePen size={17} />调整草稿</button>}
        <button type="button" disabled={!grant} onClick={() => setFull(true)}><Eye size={17} />完整预览</button>
      </div>
    </footer>
    {expanded && grant && <Dialog title={(expanded === 'public' ? '当前公开' : '本次草稿') + ' · ' + title}
      close={() => setExpanded(undefined)} size="preview">
      <div className={s.enlarged} style={{maxWidth:width}}>{device(expanded === 'public')}</div>
    </Dialog>}
    {full && <DraftPreview {...{ session, request, site, page, expected }} initialLocale={locale} initialWidth={width}
      onStale={invalidate} returnLabel="返回发布检查" onClose={() => setFull(false)} />}
  </section>
}
