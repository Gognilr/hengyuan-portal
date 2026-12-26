import React from 'react'
import { PanelsTopLeft, SquarePen } from 'lucide-react'
import type { FootageAsset, FootageEntry } from '../../../lib/builder/footage-contract'
import { language, type MediaChoice } from './contracts'
import { assetStatus, expiry, kindName, statusName, usedBy } from './FootageAssets'
import { footageWarning, pageName } from './FootageEditor'
import { FootageWrite, type FootageAccess, type FootageResult } from './FootageWrite'
import { Notice } from './ui'
import a from './image-library.module.css'
import f from './footage.module.css'
import s from './studio.module.css'

type Detail = FootageAccess & { time:number; edit:() => void }
type Release = FootageEntry['history'][number]
export type Decision =
  | { action:'publish' | 'withdraw'; entry:FootageEntry }
  | { action:'restore'; entry:FootageEntry; release:Release }

export function AssetDetail({ library,site,locale,asset,time,edit,locate }:Detail & { asset:FootageAsset; locate:(id:number) => void }) {
  const status = assetStatus(asset,time)
  const references = usedBy(library,asset)
  return <>
    {library.canUpload && <button type="button" className={a.edit} onClick={edit}>
      <SquarePen size={16} />修改许可
    </button>}
    <div className={a.name}><h2>{asset.name}</h2><span data-active={status === 'active'}>{statusName[status]}</span></div>
    <small>{asset.kind === 'video' ? 'MP4' : 'WebVTT'} · {language(locale)} · #{asset.id} · 版本 {asset.version}</small>
    <dl className={a.meta}>
      <dt>用途</dt><dd>本站影像{kindName[asset.kind]}</dd>
      <dt>来源</dt><dd>{asset.source}</dd>
      <dt>许可</dt><dd>{asset.license}</dd>
      <dt>失效</dt><dd>{expiry(asset.expiresAt)}</dd>
    </dl>
    <section className={a.uses}>
      <div className={s.split}>
        <h3>引用位置 <span className={a.count}>{references.length}</span></h3><small>仅{site.name}</small>
      </div>
      {references.length === 0 && <small>当前可见的影像中没有引用。</small>}
      {references.map(row => <button type="button" key={row.id + row.stage} className={a.usage}
        onClick={() => locate(row.id)}>
        <PanelsTopLeft size={16} />
        <span>{row.title}<small>{row.stage} · {pageName(library,locale,row.page)}</small></span>
      </button>)}
    </section>
    <small className={a.end}>文件许可变更后，旧引用失效。重新发布对应影像后，访客才能使用新许可下的文件。</small>
  </>
}

export function EntryDetail({ library,locale,time,entry,cover,edit,decide }:Detail & {
  entry:FootageEntry; cover?:MediaChoice; decide:(value:Decision) => void
}) {
  const { draft,published,publishedVersion } = entry
  const warning = footageWarning(draft,library,locale,time)
  function clip(id:number | null) {
    const asset = library.assets.find(item => item.id === id && item.locale === locale)
    return asset ? asset.name + ' · ' + statusName[assetStatus(asset,time)] : id ? '#' + id + ' 暂不可用' : '未设置'
  }
  return <>
    {entry.canEdit && <button type="button" className={a.edit} onClick={edit}><SquarePen size={16} />编辑影像</button>}
    {cover && <div className={a.preview}><img src={cover.src} alt={cover.alt} referrerPolicy="no-referrer" /></div>}
    <div className={a.name}>
      <h2>{draft.title}</h2><span data-active={!!publishedVersion}>{publishedVersion ? '公开版 ' + publishedVersion :
        entry.history.length ? '已撤回' : '草稿'}</span>
    </div>
    <small>{language(locale)} · #{entry.id} · 当前版本 {entry.version}</small>
    <dl className={a.meta}>
      <dt>页面</dt><dd>{pageName(library,locale,draft.pageId)}</dd>
      <dt>相册</dt><dd>{draft.photos.length} 张{draft.coverId && ' · 封面 #' + draft.coverId}</dd>
      <dt>片源</dt><dd>{clip(draft.videoId)}</dd>
      <dt>字幕</dt><dd>{clip(draft.captionsId)}</dd>
      <dt>海报</dt><dd>{draft.posterId ? '#' + draft.posterId : '未设置'}</dd>
      {cover && <><dt>图源</dt><dd>{cover.source}</dd><dt>许可</dt><dd>{cover.license} · {expiry(cover.expiresAt)}</dd></>}
    </dl>
    <div className={a.end}>
      {draft.photos.length > 0 && <details>
        <summary>相册顺序与题注</summary>
        <ol>{draft.photos.map(item => <li key={item.mediaId}>#{item.mediaId}　{item.caption || '未填题注'}</li>)}</ol>
      </details>}
      {draft.transcript && <details><summary>视频文字稿</summary><p className={f.text}>{draft.transcript}</p></details>}
      {published && <small>公开版「{published.title}」 · {pageName(library,locale,published.pageId)}。文件按当前许可显示。</small>}
      {warning && <Notice tone="warning">{warning}</Notice>}
      {entry.canPublish && <button type="button" className={s.primary} disabled={!!warning}
        onClick={() => decide({ action:'publish',entry })}>{publishedVersion ? '重新发布影像' : '发布影像'}</button>}
      {entry.canWithdraw && publishedVersion && <button type="button" className={s.danger}
        onClick={() => decide({ action:'withdraw',entry })}>撤回公开版</button>}
      {entry.history.length > 0 && <details>
        <summary>发布记录（{entry.history.length}）</summary>
        {entry.history.map(release => <div key={release.version} className={f.history}>
          <strong>版本 {release.version} · {release.title}</strong>
          <small>{pageName(library,locale,release.pageId)} · {new Date(release.publishedAt).toLocaleString('zh-CN')}</small>
          {entry.canRestore && <button type="button" onClick={() => decide({ action:'restore',entry,release })}>恢复到草稿</button>}
        </div>)}
      </details>}
    </div>
  </>
}

const labels = { publish:'发布影像',withdraw:'撤回公开版',restore:'恢复到草稿' }
export function FootageDecision(props:FootageAccess & FootageResult & { decision:Decision }) {
  const { decision,site,locale,library } = props
  const { action,entry } = decision
  const { draft,published } = entry
  const subject = decision.action === 'restore' ? decision.release : action === 'withdraw' && published ? published : draft
  return <FootageWrite {...props} title={labels[action]} label={labels[action]} valid
    prepare={requestId => {
      const base = { requestId,locale,id:entry.id,version:entry.version }
      return decision.action === 'restore' ? { ...base,action:'restore',restoreVersion:decision.release.version } :
        { ...base,action:decision.action }
    }}>
    {() => <>
      <strong>{site.name} · {language(locale)} · {subject.title}</strong>
      <p>展示页面　{pageName(library,locale,subject.pageId)}</p>
      {decision.action === 'restore' ? <p>用发布记录中的版本 {decision.release.version} 替换当前草稿。
        将重新核对图片和文件许可，公开版保持不变。</p> : action === 'withdraw' ?
        <p>撤回公开版 {entry.publishedVersion}，关闭对应影片和字幕链接。保留草稿、历史和其他影像独立使用的素材。</p> : <>
          <p>即将发布当前草稿。相册 {draft.photos.length} 张
            {draft.videoId && ' · 片源 #' + draft.videoId}{draft.captionsId && ' · 字幕 #' + draft.captionsId}
            {draft.posterId && ' · 海报 #' + draft.posterId}</p>
          {published && <p>将替换「{published.title}」在{pageName(library,locale,published.pageId)}的公开版，原影片与字幕链接失效。</p>}
          <p>请确认页面、题注和文字稿，以及每项素材的来源、允许用途和许可期限。</p>
        </>}
    </>}
  </FootageWrite>
}
