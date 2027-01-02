'use client'

import React, { useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import type { Edition, EditionReceipt, EditionSite, EditionTarget } from '../../../lib/builder/edition-contract'
import { hasAsciiControl } from '../../../lib/ascii-controls'
import { themeKeys, themeNames, type BuilderAccess } from './contracts'
import { EditionConfirm, EditionLoading, EditionName, EditionPager } from './EditionActions'
import { useEditionRead } from './edition-client'
import { EditionPolicy } from './EditionPolicy'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import q from './provision.module.css'

type Selection = {target:EditionTarget;name:string;placement?:string}
type Props = BuilderAccess & {
  edition?:Edition
  created:(receipt:EditionReceipt)=>void
  checkCreation:(uncertain:boolean)=>void
}
const states = {staging:'筹备中',active:'已开放',paused:'暂停访问'}

export function EditionSites(props:Props) {
  const {edition,created} = props
  const [search,setSearch] = useState('')
  const [page,setPage] = useState(1)
  const [chosen,setChosen] = useState<Selection[]>([])
  const [choosing,setChoosing] = useState<EditionSite>()
  const [confirm,setConfirm] = useState(false)
  const {data,error,refresh} = useEditionRead(props,'search',{search,page})
  function remove(siteId:string) {
    setChosen(previous => previous.filter(item => item.target.siteId !== siteId))
  }
  function add(item:Selection) {
    setChosen(previous => previous.length >= 50 || previous.some(row => row.target.siteId === item.target.siteId)
      ? previous : [...previous,item])
    setChoosing(undefined)
  }
  const needsPage = edition?.spec.kind === 'component' || edition?.spec.kind === 'template'
  const selected = <ul className={a.changes}>
    {chosen.map(item => <li key={item.target.siteId}>
      <div className={s.split}>
        <strong>{item.name} · 编号 {item.target.siteId}</strong>
        {!confirm && <button type="button" onClick={() => remove(item.target.siteId)}>移除</button>}
      </div>
      {item.placement && <small>{item.placement}</small>}
    </li>)}
  </ul>
  return <>
    {edition && <section className={a.panel}>
      <div className={a.head}>
        <EditionName edition={edition} />
        <div className={s.row}>
          <small>已选 {chosen.length} / 50 站</small>
          <button type="button" className={s.primary} disabled={!chosen.length || !data}
            onClick={() => setConfirm(true)}>核对作业</button>
        </div>
      </div>
      <div className={a.body}>
        <p>{edition.note}</p>
        <small>每站只选一个目标，翻页保留选择。创建后先核对逐站差异，再明确选择一个试点。</small>
        {!!chosen.length && <details><summary>查看或调整已选站点（{chosen.length}）</summary>{selected}</details>}
      </div>
    </section>}
    <section className={q.list}>
      <div className={s.split + ' ' + q.listHead}>
        <h2>{edition ? '可选网站' : '在途作业配额'}</h2>
        <button type="button" onClick={refresh}>刷新</button>
      </div>
      <div className={s.row + ' ' + q.filters} role="search">
        <label className={s.search}>
          <SymbolIcon name="search" />
          <input type="search" maxLength={160} placeholder="搜索站名、简称或路径" aria-label="搜索站名、简称或路径"
            value={search} onChange={e => {
              const value = e.target.value
              if (hasAsciiControl(value) || value.includes('\u0085') || value.includes('\u2028') || value.includes('\u2029')) return
              setSearch(value); setPage(1)
            }} />
        </label>
        {search && <button type="button" onClick={() => { setSearch(''); setPage(1) }}>清除筛选</button>}
      </div>
      {!data ? <EditionLoading error={error} refresh={refresh} /> : <>
        <div className={q.columns} aria-hidden="true">
          <span>网站与路径</span><span>锁版状态</span><span>在途 / 配额</span><span>操作</span>
        </div>
        {data.sites.map(site => {
          const {siteId,name} = site
          const item = chosen.find(row => row.target.siteId === siteId)
          const full = site.used >= site.quota
          const theme = themeKeys.find(key => key === site.theme)
          return <article className={q.site} key={siteId}>
            <div>
              <h3>{name}</h3>
              <small>编号 {siteId} · {site.slug ? '/sites/' + site.slug : '尚未配置路径'}</small>
              <small>{states[site.state as keyof typeof states] ?? '待核对'}{theme && ' · ' + themeNames[theme]}
                {site.catalogMode === 'compare' ? ' · 指标对比' : site.catalogMode === 'standard' ? ' · 标准目录' : ''}</small>
              {item?.placement && <small>已选 {item.placement}</small>}
            </div>
            <span>{site.locked ? '整站已锁定' : '整站未锁定'}</span>
            <span>{site.used} / {site.quota}{full && <small>配额已满</small>}</span>
            <div className={s.row}>
              <EditionPolicy {...props} siteId={siteId} changed={refresh} />
              {edition && <button type="button" aria-pressed={!!item} disabled={!item && (full || chosen.length >= 50)}
                onClick={() => item ? remove(siteId) : needsPage ? setChoosing(site) : add({name,target:{siteId}})}>
                {item ? '取消选择' : needsPage ? '选择位置' : '选择本站'}
              </button>}
            </div>
          </article>
        })}
        {!data.sites.length && <p className={s.empty}>{search ? '没有匹配的网站。' : '暂无有权配置的网站。'}</p>}
        <EditionPager page={data.page} total={data.total} go={setPage} />
      </>}
    </section>
    <small>每个作业在所选各站占用一份配额，写入草稿或跳过后释放。配额已满时，先处理已有作业或调整本站配额。</small>
    {edition && choosing && <Placement {...props} edition={edition} site={choosing} add={add} close={() => setChoosing(undefined)} />}
    {edition && confirm && <EditionConfirm {...props} title="创建作业"
      changes={[{action:'create',editionId:edition.id,version:edition.version,targets:chosen.map(item => item.target)}]}
      close={(reload,uncertain) => { setConfirm(false); if (reload) props.checkCreation(uncertain) }} done={created}>
      <EditionName edition={edition} />
      <strong>仅以下 {chosen.length} 站</strong>
      {selected}
      <Notice>本次只创建待预检的作业。核对锁版、原版和本站修改后，再选择试点生成草稿。</Notice>
    </EditionConfirm>}
  </>
}

function Placement(props:BuilderAccess & {edition:Edition;site:EditionSite;add:(item:Selection)=>void;close:()=>void}) {
  const {site:{siteId,name},edition:{spec,label},add,close} = props
  const {data,error,refresh} = useEditionRead(props,'choices',{siteId})
  const matches = data?.pages.filter(page => spec.kind === 'template' ? page.role === spec.subject :
    page.blocks.some(block => block.type === spec.subject))
  return <Dialog title={name + ' · 选择' + label} close={close}>
    {!matches ? <EditionLoading error={error} refresh={refresh} /> :
      !matches.length ? <Notice>当前授权页面内没有符合该版本的目标，请返回选择其他站点或版本。</Notice> :
      matches.map(page => {
        const placement = page.name + ' · 页面编号 ' + page.pageId
        const target = {siteId,pageId:page.pageId}
        return <div className={s.stack} key={page.pageId}>
          <strong>{placement}{page.locked && ' · 已锁版'}</strong>
          <div className={s.row}>
            {spec.kind === 'template' ? <button type="button" onClick={() => add({name,placement,target})}>选择本页</button> :
              page.blocks.filter(block => block.type === spec.subject).map(({blockKey}) =>
                <button type="button" key={blockKey} onClick={() => add({name,placement:placement + ' · 区段 ' + blockKey,
                  target:{...target,blockKey}})}>选择区段 {blockKey}</button>)}
          </div>
        </div>
      })}
    <small>锁定位置可预检差异，不能直接采用新版。</small>
  </Dialog>
}
