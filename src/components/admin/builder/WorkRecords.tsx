'use client'

import React, { useEffect, useState } from 'react'
import type { BuilderAccess } from './contracts'
import { language } from './contracts'
import { AccessChanged } from './reader'
import { readRecords } from './workbench-reader'
import type { OpenWork } from './workbench-actions'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'

export function WorkRecords({ session, request, open, close }: BuilderAccess & { open: OpenWork; close: () => void }) {
  const [filter, setFilter] = useState({ page: 1, draft: false })
  const [data, setData] = useState<Awaited<ReturnType<typeof readRecords>>>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const source = new AbortController()
    readRecords(request, filter.page, filter.draft, source.signal).then(result => {
      if (!source.signal.aborted) setData(result)
    }).catch(error => {
      if (source.signal.aborted) return
      if (error instanceof AccessChanged) session.onAccessLost()
      else setFailed(true)
    })
    return () => source.abort()
  }, [request, session, filter])
  function change(page: number, draft = filter.draft) {
    setData(undefined)
    setFailed(false)
    setFilter({ page, draft })
  }
  return <Dialog title="我的草稿和记录" close={close}>
    <div className={s.row}>
      <button type="button" aria-pressed={!filter.draft} onClick={() => change(1, false)}>最近编辑</button>
      <button type="button" aria-pressed={filter.draft} onClick={() => change(1, true)}>仅有草稿</button>
    </div>
    {failed ? <Notice tone="danger">没有读到个人记录。<button type="button" onClick={() => change(filter.page)}>重试</button></Notice> :
      !data ? <p role="status">正在读取编辑位置…</p> :
      !data.total ? <p>暂无{filter.draft ? '可继续的草稿' : '个人编辑记录'}。</p> : <>
        <ul className={s.summaryRows}>{data.records.map(row =>
          <li key={[row.siteId, row.pageId, row.locale].join('/')}>
            <div><strong>{row.siteName} · {row.title}</strong>
              <small>{language(row.locale)} · 上次编辑 v{row.revision} · {row.draft ? '有草稿' : '已发布'}</small>
              <small>{new Date(row.time).toLocaleString('zh-CN', { hour12: false, timeZone: 'Asia/Shanghai' })}</small>
            </div>
            <button type="button" onClick={() => open(row.siteId, 'edit', row.locale, row)}>继续编辑</button>
          </li>)}</ul>
        <div className={s.split}><span>第 {data.page} / {Math.ceil(data.total / 10)} 页 · 共 {data.total} 条</span>
          <div className={s.row}>
            <button type="button" disabled={data.page <= 1} onClick={() => change(data.page - 1)}>上一页</button>
            <button type="button" disabled={data.page * 10 >= data.total} onClick={() => change(data.page + 1)}>下一页</button>
          </div>
        </div>
      </>}
  </Dialog>
}
