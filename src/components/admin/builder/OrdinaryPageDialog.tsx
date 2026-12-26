'use client'

import React, { useState } from 'react'
import type { BuilderAccess, BuilderRequest, PageSummary, SiteContext } from './contracts'
import { encodeRouteSlug, readableAliasSlug, validOrdinarySlug } from '../../../lib/site/routes'
import { api, creationReceipt, failure, isObject, issuesOf, numericId, requestKey } from './transport'
import { Dialog, Notice, useOperation } from './ui'
import s from './studio.module.css'

export type OrdinaryAction = 'new' | 'copy' | 'withdraw'
const labels = { new:'新建普通页', copy:'复制文字到新页', withdraw:'下架普通页' }

export function OrdinaryPageDialog(props:BuilderAccess & {
  site:SiteContext; page:PageSummary; mode:OrdinaryAction; close:()=>void; done:(id:string)=>void
}) {
  const { mode, site, page, close, done } = props
  const [title,setTitle] = useState('')
  const [slug,setSlug] = useState('')
  const [message,setMessage] = useState('')
  const [unconfirmed,setUnconfirmed] = useState<BuilderRequest>()
  const { run,busy,denied } = useOperation(props)
  const withdraw = mode === 'withdraw'
  const bilingual = withdraw ? site.liveEnglish ?? site.locales.includes('en') : site.locales.includes('en')
  const references = page.references ?? []
  const valid = withdraw ? slug === page.slug && !references.length : !!title.trim() && validOrdinarySlug(slug)
  if (denied || (!withdraw && !site.permissions.createPage) || site.id !== page.siteId || !numericId(site.id) ||
      (mode !== 'new' && (page.role !== 'standard' || !readableAliasSlug(page.slug))) ||
      (withdraw && (page.draft || !site.published || !site.permissions.configure || page.publishedSlug !== page.slug ||
        !page.permissions?.withdraw))) return null

  async function submit() {
    if (busy || !valid) return
    const command:BuilderRequest = unconfirmed ?? (withdraw ? {
      method:'POST', path:api + '/pages/' + page.id + '/unpublish',
      body:{ requestId:requestKey(), siteId:site.id, siteRevision:site.revision,
        baseRevision:page.revision, confirmSlug:slug },
    } : {
      method:'POST', path:api + '/sites/' + site.id + '/pages',
      body:{ requestId:requestKey(), baseRevision:site.revision, title:title.trim(), slug,
        ...(mode === 'copy' ? { source:{ id:page.id,revision:page.revision } } : {}) },
    })
    setMessage('')
    const reply = await run(command,false,20000)
    if (!reply) return
    const receipt = creationReceipt(reply,['page'])
    if (reply.status === 200 && receipt?.siteId === site.id && isObject(reply.body) && numericId(reply.body.eventId) &&
        (withdraw ? receipt.pageIds.page === page.id && receipt.revision === page.revision + 1 :
          receipt.pageIds.page !== page.id && receipt.revision === 1)) {
      done(receipt.pageIds.page)
      return
    }
    if (reply.status < 400 || reply.status >= 500) {
      setUnconfirmed(command)
      setMessage('结果尚未确认。请使用原请求重试，或关闭后重新打开站点核对。')
    } else {
      setUnconfirmed(undefined)
      setMessage(issuesOf(reply.body)?.map(issue=>issue.message).join(' ') || failure(reply))
    }
  }

  return <Dialog title={labels[mode]} close={close} busy={busy}>
    <div className={s.stack}>
      <strong>{site.name} · {withdraw && bilingual ? '中文和英文' : '中文'}</strong>
      <fieldset className={s.stack} disabled={busy || !!unconfirmed}>
        {withdraw ? <>
          <Notice tone="warning">下架后访客将无法打开此页。页面内容、当前路径和历史版本会保留。菜单需单独维护。</Notice>
          <p>{page.titleZh || page.title} · v{page.revision} · /sites/{site.slug}/{encodeRouteSlug(page.slug)}</p>
          {bilingual && <p>{page.titleEn || '英文版'} · /sites/{site.slug}/{encodeRouteSlug(page.slug)}?lang=en</p>}
          {!!page.oldPaths?.length && <p>将同时停用以下旧址的自动跳转<br />{page.oldPaths.join('、')}</p>}
          {references.length ? <Notice tone="warning">
            请先处理以下引用，再重新打开此页。{references.some(label=>label.includes('导航')) && '导航入口需移除并单独发布。'}
            <ul>{references.map(label=><li key={label}>{label}</li>)}</ul>
          </Notice> : <label>输入路径「{page.slug}」确认
            <input value={slug} onChange={e=>setSlug(e.target.value)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </label>}
        </> : <>
          {mode === 'copy' && <p>来源为{page.titleZh || page.title} · v{page.revision}。只复制已保存、未隐藏的中文导语和简单纯文本正文。图片、链接、联系方式、业务资料及英文不复制。</p>}
          <label>页面标题<input value={title} maxLength={120} onChange={e=>setTitle(e.target.value)} /></label>
          <label>页面路径<input value={slug} onChange={e=>setSlug(e.target.value)} autoCapitalize="none"
            aria-invalid={!!slug && !validOrdinarySlug(slug)} autoComplete="off" spellCheck={false} />
            <small>小写字母、数字和连接短横线，最多四段。例如 about/team。</small>
            {slug && !validOrdinarySlug(slug) && <small role="alert">路径格式有误或属于保留入口。不能占用首页、业务入口及其子路径。</small>}
          </label>
          <small>/sites/{site.slug}/{slug} · 只保存为本站中文草稿，不加入导航或发布。{bilingual && '中英文共用此路径，请在发布前补齐英文。'}</small>
        </>}
      </fieldset>
      {message && <Notice tone="warning">{message}</Notice>}
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={close}>取消</button>
        <button type="button" className={withdraw ? s.danger : s.primary} disabled={!valid || busy}
          onClick={()=>void submit()}>{busy ? '正在处理…' : unconfirmed ? '用原请求重试' :
            withdraw ? '确认下架' : '保存并编辑草稿'}</button>
      </div>
    </div>
  </Dialog>
}
