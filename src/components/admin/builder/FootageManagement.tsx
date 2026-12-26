'use client'

import React, { useEffect, useRef, useState } from 'react'
import {
  Captions, Check, ChevronDown, ChevronRight, Folder, Images, LayoutGrid, List, Plus, Search, Upload, Video,
} from 'lucide-react'
import type {
  FootageAsset, FootageEntry, FootageKind, FootageLibrary, FootageReceipt,
} from '../../../lib/builder/footage-contract'
import { language, type BuilderAccess, type Locale, type SiteContext } from './contracts'
import { assetStatus, FootageAssets, kindName, statusName } from './FootageAssets'
import { AssetDetail, EntryDetail, FootageDecision, type Decision } from './FootageDetails'
import { FootageEditor } from './FootageEditor'
import { footagePath, readFootage } from './FootageWrite'
import { accessLost, numericId } from './transport'
import { NoAccess, Notice } from './ui'
import a from './image-library.module.css'
import f from './footage.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & { site:SiteContext; onBack:() => void; backLabel:string }
type Tab = 'entries' | FootageKind
type Selection = { tab:Tab; locale:Locale; id?:number }
type Action = Decision | { action:'edit'; entry?:FootageEntry } | { action:'asset'; kind:FootageKind; asset?:FootageAsset }
const names = { entries:'影像',...kindName }
const icons = { entries:Images,video:Video,captions:Captions }

export function FootageManagement(props:Props) {
  if (!numericId(props.site.id)) return <NoAccess />
  return <Library key={JSON.stringify([props.session.scopeKey,props.site.id,props.site.revision])} {...props} />
}
function Library(props:Props) {
  const { site,request,session:{ onAccessLost },backLabel,onBack } = props
  const [library,update] = useState<FootageLibrary>()
  const [failed,setFailed] = useState(false)
  const [read,setRead] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(() => { controller.abort(); setFailed(true) },20000)
    async function load() {
      try {
        const reply = await request({ method:'GET',path:footagePath(site) },controller.signal)
        if (controller.signal.aborted) return
        if (accessLost(reply.status)) { onAccessLost(); return }
        if (reply.status === 200 && readFootage(reply.body,site)) update(reply.body)
        else setFailed(true)
      } catch { if (!controller.signal.aborted) setFailed(true) }
      finally { clearTimeout(timer) }
    }
    void load()
    return () => { clearTimeout(timer); controller.abort() }
  },[request,site,onAccessLost,read])
  function reload() {
    update(undefined)
    setFailed(false)
    setRead(value => value+1)
  }
  return <section className={s.studio + ' ' + a.library} aria-label="相册与视频">
    <div className={a.inner}>
      {library ? <Board {...props} library={library} update={update} reload={reload} /> : <>
        <div className={a.heading}><h1>相册与视频</h1><button type="button" onClick={onBack}>{backLabel}</button></div>
        {failed ? <Notice tone="warning">未能读取本站影像。<button type="button" onClick={reload}>重新读取</button></Notice> :
          <p role="status" aria-busy="true">正在读取{site.name}的相册与视频…</p>}
      </>}
    </div>
  </section>
}

function Board(props:Props & { library:FootageLibrary; update:(next:FootageLibrary) => void; reload:() => void }) {
  const { site,library,session,request,update,reload,backLabel,onBack } = props
  const [selection,select] = useState<Selection>(() => ({
    locale:library.locales[0],tab:library.entries.length || library.canCreate ? 'entries' : 'video',
  }))
  const { tab } = selection
  const locale = library.locales.includes(selection.locale) ? selection.locale : library.locales[0]
  const [action,open] = useState<Action>()
  const [receipt,setReceipt] = useState('')
  const [filter,setFilter] = useState('')
  const [query,setQuery] = useState('')
  const [list,setList] = useState(false)
  const [expanded,setExpanded] = useState(false)
  const [time,setTime] = useState(() => Date.now())
  const [broken,setBroken] = useState<number[]>([])
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    const dates = [...library.images,...library.assets].map(item => item.expiresAt && Date.parse(item.expiresAt))
    const next = dates.reduce<number>((min,date) => date && date > time ? Math.min(min,date) : min,Infinity)
    if (!Number.isFinite(next)) return
    const timer = setTimeout(() => setTime(Date.now()),Math.min(2147483647,Math.max(1,next-Date.now())))
    return () => clearTimeout(timer)
  },[library,time])
  const entries = library.entries.filter(item => item.locale === locale)
  const assets = library.assets.filter(asset => asset.locale === locale)
  const tabs = { entries,video:assets.filter(item => item.kind === 'video'),captions:assets.filter(item => item.kind === 'captions') }
  const term = query.trim().toLowerCase()
  const rows = tabs[tab].filter(item => {
    if ('draft' in item) {
      if (filter === 'published' && !item.publishedVersion || filter === 'draft' && item.publishedVersion === item.version) return false
      return [item.draft.title,...item.draft.photos.map(photo => photo.caption)].some(value => value.toLowerCase().includes(term))
    }
    const available = assetStatus(item,time) === 'active'
    return !(filter === 'active' && !available || filter === 'other' && available) &&
      [item.name,item.source,item.license].some(value => value.toLowerCase().includes(term))
  })
  const chosen = rows.find(row => row.id === selection.id) ?? rows[0]
  const imageOf = (entry:FootageEntry) => {
    const id = entry.draft.coverId ?? entry.draft.posterId
    return library.images.find(image => image.id === id && !broken.includes(image.id) &&
      (!image.expiresAt || Date.parse(image.expiresAt) > time))
  }
  function show(next:Selection) {
    select(next)
    setFilter('')
    setQuery('')
    setExpanded(!!next.id)
    setReceipt('')
  }
  function done(next:FootageLibrary,result:FootageReceipt) {
    update(next)
    open(undefined)
    show({ locale,tab:action?.action === 'asset' ? action.kind : 'entries',id:result.id })
    const note = action?.action === 'asset' ? action.asset ? '已更改许可，已发布影像需重新发布才能使用新许可' :
      '已上传，可在影像草稿中选用' : action?.action === 'publish' ? '已发布影像' :
      action?.action === 'withdraw' ? '已撤回该影像，保留独立素材' :
      action?.action === 'restore' ? '已从历史版本恢复草稿，公开内容未变' : '已保存影像草稿，公开内容未变'
    setReceipt(note + ' · #' + result.id + ' · 版本 ' + result.version)
  }
  const access = { site,locale,session,request,library }
  const result = { done,close:() => open(undefined),reload }
  const hasPage = library.pages.some(page => page.locale === locale)
  return <>
    <div className={a.heading}>
      <div>
        <div className={a.crumb}>
          <button type="button" className={s.action} onClick={onBack}>{backLabel}</button><ChevronRight size={13} />
          <b>{site.name}</b><ChevronRight size={13} />业务与内容
        </div>
        <h1>相册与视频</h1>
      </div>
      <div className={a.ops}>
        {tab === 'entries' ? library.canCreate && <button type="button" className={s.primary}
          disabled={!hasPage} onClick={() => open({ action:'edit' })}><Plus size={17} />新建影像</button> :
          library.canUpload && <button type="button" className={s.primary}
            onClick={() => open({ action:'asset',kind:tab })}><Upload size={17} />上传{kindName[tab]}</button>}
      </div>
    </div>
    {receipt && <Notice tone="success">{receipt}</Notice>}
    {tab === 'entries' && !hasPage && library.canCreate &&
      <Notice>本站还没有已发布的{language(locale)}页面。关联页面发布后即可新建影像。</Notice>}
    <div className={a.layout}>
      <section className={a.cards} aria-label="本站影像和文件">
        <div className={a.tabs + ' ' + f.tabs}>
          {(Object.keys(names) as Tab[]).map(key => {
            const Icon = icons[key]
            return <button type="button" key={key} aria-pressed={tab === key} onClick={() => show({ locale,tab:key })}>
              <Icon size={17} />{names[key]}<span className={a.count}>{tabs[key].length}</span>
            </button>
          })}
          {library.locales.length > 1 && <select value={locale} aria-label="影像语言"
            onChange={e => show({ tab,locale:e.target.value as Locale })}>
            {library.locales.map(value => <option key={value} value={value}>{language(value)}</option>)}
          </select>}
        </div>
        <div className={a.tools}>
          <label className={a.search}><Search size={16} />
            <input type="search" aria-label="搜索影像或素材" placeholder={tab === 'entries' ? '搜索标题或题注' : '搜索名称、来源或许可'}
              value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <label className={a.filter}><Folder size={16} />
            <select value={filter} aria-label="筛选状态" onChange={e => setFilter(e.target.value)}>
              <option value="">全部状态</option>
              {tab === 'entries' ? <><option value="draft">有草稿</option><option value="published">已发布</option></> :
                <><option value="active">可选用</option><option value="other">待处理</option></>}
            </select>
          </label>
          <div className={a.views}>
            <button type="button" aria-label="网格视图" aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid size={17} /></button>
            <button type="button" aria-label="列表视图" aria-pressed={list} onClick={() => setList(true)}><List size={17} /></button>
          </div>
        </div>
        {!rows.length ? <div className={s.empty}>
          <h3>{query || filter ? '没有符合条件的' : '当前语言暂无'}{names[tab]}</h3>
          {(query || filter) && <button type="button" onClick={() => show({ locale,tab })}>清除筛选</button>}
        </div> : <div className={a.grid + ' ' + f.grid} data-list={list} data-expanded={expanded}>
          {rows.map(item => {
            const isEntry = 'draft' in item
            const image = isEntry ? imageOf(item) : undefined
            const name = isEntry ? item.draft.title : item.name
            const Icon = icons[tab]
            return <button type="button" key={item.id} className={a.tile} aria-pressed={chosen.id === item.id}
              onClick={() => { select({ tab,locale,id:item.id }); heading.current?.focus() }}>
              <span className={a.frame}>
                {image ? <img src={image.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"
                  onError={() => setBroken(old => [...old,image.id])} /> :
                  <span><Icon size={20} />{isEntry ? item.draft.videoId ? '视频' : '相册' : names[tab]}</span>}
                {chosen.id === item.id && <b><Check size={15} strokeWidth={2.6} /></b>}
              </span>
              <span className={a.caption}>
                <strong title={name}>{name}</strong>
                <span>{isEntry ? item.publishedVersion === item.version ? '已发布' :
                  !item.publishedVersion && item.history.length ? '已撤回' : '草稿' : statusName[assetStatus(item,time)]}</span>
              </span>
            </button>
          })}
        </div>}
        {rows.length > 4 && <button type="button" className={a.more} data-tablet={rows.length > 8}
          aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
          {expanded ? '收起' : '查看全部 ' + rows.length + ' 条'}<ChevronDown size={16} />
        </button>}
      </section>
      <aside className={a.detail}>
        <h2 tabIndex={-1} ref={heading}>{names[tab]}详情</h2>
        {!chosen ? <small>选择一条{names[tab]}查看详情。</small> : 'draft' in chosen ?
          <EntryDetail {...access} entry={chosen} time={time} cover={imageOf(chosen)} decide={open}
            edit={() => open({ action:'edit',entry:chosen })} /> :
          <AssetDetail {...access} asset={chosen} time={time}
            edit={() => open({ action:'asset',kind:chosen.kind,asset:chosen })}
            locate={id => show({ tab:'entries',locale,id })} />}
      </aside>
    </div>
    {action?.action === 'edit' ? <FootageEditor {...access} {...result} entry={action.entry} updated={update} time={time} /> :
      action?.action === 'asset' ? <FootageAssets {...access} {...result} asset={action.asset} kind={action.kind} /> :
        action && <FootageDecision {...access} {...result} decision={action} />}
  </>
}
