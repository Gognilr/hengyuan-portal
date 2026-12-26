'use client'

import React, { useState } from 'react'
import type { BuilderAccess, BuilderRequest, SiteRow } from './contracts'
import { api, failure, isObject, isRevision, issuesOf, numericId, requestKey, savedRevision, validSegment } from './transport'
import { Dialog, Notice, useOperation } from './ui'
import s from './studio.module.css'

type Setting = { listed: boolean; directoryGroup: string | null }
type Review = { siteId: string; revision: number; current: Setting; draft: Setting; blockers: string[] }

function exact(input: unknown, names: string[]): input is Record<string, unknown> {
  return isObject(input) && Object.keys(input).length === names.length && names.every(name => Object.hasOwn(input, name))
}
function setting(input: unknown): input is Setting {
  return exact(input, ['listed', 'directoryGroup']) && typeof input.listed === 'boolean' &&
    (input.directoryGroup === null || (typeof input.directoryGroup === 'string' && validSegment(input.directoryGroup)))
}
function review(input: unknown, id: string): input is Review {
  return exact(input, ['siteId', 'revision', 'current', 'draft', 'blockers']) &&
    input.siteId === id && isRevision(input.revision) &&
    setting(input.current) && setting(input.draft) && Array.isArray(input.blockers) &&
    input.blockers.every(x => typeof x === 'string' && x.trim().length > 0)
}
const same = (a: Setting, b: Setting) => a.listed === b.listed && a.directoryGroup === b.directoryGroup
const summary = (value: Setting) =>
  (value.listed ? '列入总目录' : '不列入总目录') + ' · ' + (value.directoryGroup ?? '未分组')

type Props = BuilderAccess & { site: SiteRow; refresh: () => void }
export function DirectorySettings(props: Props) {
  const { session, site } = props
  if (!session.platform?.directory || !site.permissions.configure || site.state !== 'active' ||
      !site.published || !numericId(site.id)) return null
  return <DirectoryEditor key={session.scopeKey + ':' + site.id} {...props} />
}
function DirectoryEditor({ site, refresh, ...access }: Props) {
  const { busy, denied, run } = useOperation(access)
  const [open, setOpen] = useState(false)
  const [wrote, setWrote] = useState(false)
  const [pair, setPair] = useState<Review>()
  const [input, setInput] = useState<Setting>()
  const [confirm, setConfirm] = useState(false)
  const [pending, setPending] = useState<BuilderRequest>()
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  if (denied) return null
  const path = api + '/sites/' + site.id + '/directory'
  const changed = pair && input && !same(input, pair.draft)
  const hasDraft = pair && !same(pair.current, pair.draft)
  const invalid = input && input.directoryGroup !== null && !validSegment(input.directoryGroup)

  async function load() {
    setOpen(true)
    setPair(undefined)
    setInput(undefined)
    setConfirm(false)
    setPending(undefined)
    setError('')
    setMessage('')
    const reply = await run({ method: 'GET', path }, false, 15000)
    if (!reply) return
    if (reply.status !== 200 || !review(reply.body, site.id)) {
      setError(issuesOf(reply.body)?.[0]?.message ?? '未能核对目录设置，请重新载入。')
      return
    }
    setPair(reply.body)
    setInput(reply.body.draft)
    return reply.body
  }

  async function send(command: BuilderRequest) {
    if (busy || !pair || !input) return
    setWrote(true)
    setMessage('')
    setError('')
    const reply = await run(command, false, 20000)
    if (!reply) return
    if (!exact(reply.body, ['revision', 'issues', 'eventId']) || !numericId(reply.body.eventId) ||
        savedRevision(reply, pair.revision) !== pair.revision + 1 ||
        issuesOf(reply.body)?.some(issue => issue.severity === 'error')) {
      const unknown = reply.status < 400 || reply.status >= 500
      setPending(unknown ? command : undefined)
      setConfirm(false)
      setError(unknown ? '结果尚未确认，请重试原请求或重新载入核对。' :
        issuesOf(reply.body)?.[0]?.message ?? failure(reply))
      return
    }
    // A replay can return a valid receipt even after another operator has
    // changed the site. Only a fresh GET can confirm what is live now.
    const next = await load()
    if (!next) return
    const publish = command.method === 'POST'
    if (next.revision !== reply.body.revision || !same(next.current, publish ? pair.draft : pair.current) ||
        !same(next.draft, publish ? pair.draft : input) || (publish && next.blockers.length)) {
      setError('当前目录与本次操作的预期结果不一致，请重新载入后核对。')
      return
    }
    setMessage(publish ? '已发布目录与分组，站点访问和页面内容未变。' :
      same(next.current, next.draft) ? '已恢复当前公开设置。' : '已保存目录草稿，尚未发布。')
  }

  function close() {
    if (busy) return
    setOpen(false)
    setMessage('')
    if (wrote) refresh()
  }
  return <>
    <button type="button" onClick={() => void load()}>目录与分组</button>
    {open && <Dialog title={site.name + ' · 目录与分组'} busy={busy} close={close}>
      <div className={s.stack}>
        <p>分组仅用于整理公开目录，不会自动建立站间链接或共享权限。移出目录后仍可按原地址访问。</p>
        {message && <Notice tone="success">{message}</Notice>}
        {error && <Notice tone="danger">{error}</Notice>}
        {pair && input && <>
          <div className={s.two}>
            <section className={s.panel}><h3>当前公开设置</h3><p>{summary(pair.current)}</p></section>
            <section className={s.panel}><h3>{hasDraft ? '待发布设置' : '已保存设置'}</h3><p>{summary(pair.draft)}</p></section>
          </div>
          {!!pair.blockers.length && <Notice tone="warning">
            站点另有未发布的{pair.blockers.join('、')}，请先处理。{hasDraft && '如需撤回目录修改，可恢复当前公开设置后保存草稿。'}
          </Notice>}
          {confirm ? <Notice tone="warning">确认仅发布以上目录与分组差异？站点导航、正文和访问权限保持不变。</Notice> :
            <fieldset className={s.stack} disabled={busy || !!error || !!pair.blockers.length}>
              <legend>编辑目录草稿</legend>
              <label className={s.check}><input type="checkbox" checked={input.listed}
                onChange={event => setInput({ ...input, listed: event.target.checked })} />列入门户总目录</label>
              <label>分组键（选填）
                <input type="text" autoCapitalize="none" spellCheck={false} autoComplete="off" maxLength={48}
                  value={input.directoryGroup ?? ''} aria-invalid={invalid}
                  onChange={event => setInput({ ...input, directoryGroup: event.target.value || null })} />
                <small>最多 48 位小写英文字母或数字，可用单个短横线连接。留空即取消分组。</small>
              </label>
              {invalid && <Notice tone="danger">分组键格式不正确。</Notice>}
            </fieldset>}
        </>}
        {busy && <span role="status">正在核对目录设置…</span>}
        <div className={s.row}>
          {error ? <>
            {pending && <button type="button" disabled={busy} onClick={() => void send(pending)}>重试原请求</button>}
            <button type="button" disabled={busy} onClick={() => void load()}>重新载入</button>
          </> : pair && input && (confirm ? <>
            <button type="button" className={s.primary} disabled={busy} onClick={() => void send({
              method: 'POST', path: path + '-publish', body: { requestId: requestKey(),
                baseRevision: pair.revision, current: pair.current, draft: pair.draft },
            })}>确认只发布目录与分组</button>
            <button type="button" disabled={busy} onClick={() => setConfirm(false)}>返回修改</button>
          </> : <>
            {changed && <button type="button" className={s.primary} disabled={busy || invalid}
              onClick={() => void send({ method: 'PATCH', path, body: { requestId: requestKey(),
                baseRevision: pair.revision, changes: input },
              })}>保存目录草稿</button>}
            {!changed && hasDraft && !pair.blockers.length && <button type="button" className={s.primary}
              disabled={busy} onClick={() => setConfirm(true)}>核对并发布目录</button>}
            {hasDraft && !same(input, pair.current) && <button type="button" disabled={busy}
              onClick={() => setInput(pair.current)}>恢复当前公开设置</button>}
          </>)}
          <button type="button" disabled={busy} onClick={close}>{changed ? '放弃未保存的输入并关闭' : '关闭窗口'}</button>
        </div>
      </div>
    </Dialog>}
  </>
}
