import React, { useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import type { LinkEntry, LinkGroup } from '../../../lib/builder/channels-contract'
import type { ChannelEditorProps } from './ChannelEditors'
import { ChannelDate, ChannelLocale } from './ChannelFields'
import { language } from './contracts'
import { requestKey } from './transport'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './channels.module.css'

const statuses = {
  pending:'待复核', verified:'已核准', timeout:'访问超时', redirect:'改向新域', broken:'疑似失效', paused:'已停用',
} satisfies Record<LinkEntry['status'],string>

function target(value: string) {
  try {
    const url = new URL(value)
    if (!['http:','https:'].includes(url.protocol) || url.port || url.username || url.password) return
    url.hash = ''
    return url
  } catch { return }
}

function state(row: LinkEntry) {
  if (row.status !== 'verified') return statuses[row.status]
  if (Date.parse(row.until) <= Date.now()) return '已到期'
  if (Date.parse(row.reviewAt) <= Date.now()) return '已到复查时间'
  return Date.parse(row.startsAt) > Date.now() ? '已核准 · 未开放' : statuses.verified
}

function move<T>(rows: T[], index: number, by: number) {
  const next = rows.slice()
  next.splice(index,1)
  next.splice(index + by,0,rows[index])
  return next
}

function Order({ name, index, total, shift }: {
  name: string; index: number; total: number; shift: (by: number) => void
}) {
  return <div className={s.row} role="group" aria-label={name + '顺序'}>
    <small>{name} {index + 1} / {total}</small>
    <button type="button" disabled={!index} onClick={() => shift(-1)}>上移</button>
    <button type="button" disabled={index + 1 >= total} onClick={() => shift(1)}>下移</button>
  </div>
}

export function ChannelLinks({ view, locked, onChange, focusId }: ChannelEditorProps) {
  const [groups,setGroups] = useState(view.draft.groups)
  const focused = focusId && view.draft.groups.find(row => row.links.some(link => link.id === focusId))
  const [groupId,chooseGroup] = useState(focused ? focused.id : groups[0]?.id)
  const [entryId,chooseEntry] = useState(focusId ?? groups[0]?.links[0]?.id)
  const [confirm,setConfirm] = useState<'link'|'group'|'pause'>()
  const heading = useRef<HTMLHeadingElement>(null)
  const groupIndex = Math.max(0,groups.findIndex(group => group.id === groupId))
  const group = groups[groupIndex]
  const links = group?.links ?? []
  const index = Math.max(0,links.findIndex(link => link.id === entryId))
  const missing = !!focusId && entryId === focusId && !focused
  const item = missing ? undefined : links[index]
  const total = groups.reduce((n,row) => n + row.links.length,0)
  const href = item && target(item.href)
  const observed = item && target(item.observed)
  const redirected = href && observed && (href.hostname !== observed.hostname ||
    href.protocol === 'https:' && observed.protocol !== 'https:')
  const duplicate = item && href && groups.find(row => row.links.some(other =>
    other.id !== item.id && item.locale === other.locale && target(other.href)?.href === href.href))
  const dirty = groups !== view.draft.groups

  function change(next: LinkGroup[]) {
    if (locked) return
    const same = JSON.stringify(next) === JSON.stringify(view.draft.groups)
    setGroups(same ? view.draft.groups : next)
    onChange(same ? null : { type:'links', groups:next })
  }
  function editGroup(patch: Partial<LinkGroup>) {
    change(groups.map(row => row === group ? { ...row,...patch } : row))
  }
  function edit(patch: Partial<LinkEntry>) {
    if (!item) return
    editGroup({ links:links.map(row => row === item ? { ...row,...patch } : row) })
  }
  function select(id: string) {
    chooseEntry(id)
    heading.current?.focus()
  }
  function addEntry() {
    const id = requestKey()
    editGroup({ links:[...links,{ id, label:'', href:'', locale:'zh', owner:'', startsAt:'', until:'',
      reviewAt:'', status:'pending', observed:'', note:'' }] })
    select(id)
  }
  function relocate(to: string) {
    if (!item || !groups.some(row => row.id === to) || group.id === to) return
    change(groups.map(row => row === group ? { ...row,links:links.filter(link => link !== item) } :
      row.id === to ? { ...row,links:[...row.links,item] } : row))
    chooseGroup(to)
    chooseEntry(item.id)
  }
  function accept() {
    if (confirm === 'group') change(groups.filter(row => row !== group))
    if (confirm === 'link') editGroup({ links:links.filter(row => row !== item) })
    if (confirm === 'pause') edit({ status:'paused' })
    setConfirm(undefined)
  }
  const groupOptions = groups.map((row,i) => <option key={row.id} value={row.id}>
    {i + 1}. {row.name || '未命名分组'}（{row.links.length}）
  </option>)
  return <div className={c.grid}>
    <section className={a.panel}>
      <header className={a.head}><h2>管理友情链接</h2>
        <button type="button" disabled={locked || groups.length >= 50} onClick={() => {
          const id = requestKey()
          change([...groups,{ id,name:'',links:[] }])
          chooseGroup(id)
        }}><Plus size={16} />添加分组</button>
      </header>
      <div className={a.body}>
        {!group ? <p>添加分组后，可按页脚展示顺序添加链接。</p> : <>
          <label>页脚分组
            <select value={group.id} onChange={e => chooseGroup(e.target.value)}>{groupOptions}</select>
          </label>
          <fieldset disabled={locked} className={s.stack}>
            <label>分组名称<input maxLength={80} value={group.name} onChange={e => editGroup({ name:e.target.value })} /></label>
            <Order name="分组" index={groupIndex} total={groups.length} shift={by => change(move(groups,groupIndex,by))} />
            <button type="button" className={s.danger} onClick={() => setConfirm('group')}>删除分组</button>
          </fieldset>
          <div className={s.split}>
            <h3>组内链接 · {links.length}</h3>
            <button type="button" disabled={locked || total >= 500} onClick={addEntry}><Plus size={16} />添加链接</button>
          </div>
          {!!links.length && <div className={c.records} role="group" aria-label="组内链接">
            {links.map((row,i) => <button key={row.id} type="button" aria-pressed={row === item} onClick={() => select(row.id)}>
              <strong>{i + 1}. {row.label || '未填写站名'}</strong>
              <small>{language(row.locale)} · {state(row)}{row.owner && ' · ' + row.owner}</small>
            </button>)}
          </div>}
        </>}
        <small>只有核准且在开放时段与复查期限内的链接才会展示。没有可展示的链接时，页脚自动收起整组。</small>
        {dirty && <button type="button" disabled={locked} onClick={() => change(view.draft.groups)}>放弃本次输入</button>}
      </div>
    </section>
    <section className={a.panel}>
      <header className={a.head}>
        <h2 tabIndex={-1} ref={heading}>{item ? item.label || '新链接' : '链接详情'}</h2>
        {item && <span className={s.status} data-state={state(item) === statuses.verified ? 'active' : 'paused'}>{state(item)}</span>}
      </header>
      {!item ? <div className={a.body}><small>{missing ? '原链接已变更，请返回重新检查。' : '选择组内链接，核对站名、去向和复查记录。'}</small></div> :
        <fieldset disabled={locked}>
          <div className={a.fields}>
            <label className={a.full}>从已核站点选择
              <select value="" disabled={!view.sites.length} onChange={e => {
                const site = view.sites[Number(e.target.value)]
                if (e.target.value && site) edit({ label:site.name,href:site.href,observed:'',status:'pending' })
              }}>
                <option value="">{view.sites.length ? '带入站名和地址，仍需核对去向' : '暂无可选站点，可手动填写'}</option>
                {view.sites.map((site,i) => <option key={i} value={i}>{site.name} · {site.href}</option>)}
              </select>
              <small>友情链接不改变任何站点的访问或管理权限。</small>
            </label>
            <label>站名<input value={item.label} maxLength={120} onChange={e => edit({ label:e.target.value })} /></label>
            <ChannelLocale value={item.locale} bilingual={view.bilingual} change={locale => edit({ locale })} />
            <label className={a.full}>目标地址
              <input type="url" maxLength={2048} value={item.href} autoFocus={item.id === focusId} aria-invalid={!!item.href && (!href || !!duplicate)}
                onChange={e => edit({ href:e.target.value,status:'pending',observed:'' })} />
              <small>{view.permissions.edit ? '填写使用 HTTP 或 HTTPS 的公开网页地址，不含登录信息和自定义端口。' : item.href}</small>
            </label>
            {duplicate && <div className={a.full}><Notice tone="warning">
              {language(item.locale)}已有相同目标，见「{duplicate.name || '未命名分组'}」。请合并或修改链接。
            </Notice></div>}
            <label>所属分组<select value={group.id} onChange={e => relocate(e.target.value)}>{groupOptions}</select></label>
            <Order name="链接" index={index} total={links.length} shift={by => editGroup({ links:move(links,index,by) })} />
            <ChannelDate label="开始开放（可留空）" value={item.startsAt} change={startsAt => edit({ startsAt })} />
            <ChannelDate label="结束开放" value={item.until} change={until => edit({ until })} />
            <label>责任人<input value={item.owner} maxLength={80} onChange={e => edit({ owner:e.target.value })} /></label>
            <ChannelDate label="下次复查" value={item.reviewAt} change={reviewAt => edit({ reviewAt })} />
            <small className={a.full}>时间均按本机时区填写。开始时间留空时，发布后开放。到期或逾期未复查将停止展示。</small>
            {item.startsAt && item.until && item.startsAt >= item.until &&
              <div className={a.full}><Notice tone="warning">结束时间应晚于开始时间。</Notice></div>}
          </div>
          <div className={a.fields + ' ' + c.divider}>
            <label className={a.full}>人工复查的最终地址
              <input type="url" maxLength={2048} value={item.observed} aria-invalid={!!item.observed && (!observed || !!redirected)}
                onChange={e => edit({ observed:e.target.value,status:item.status === 'verified' ? 'pending' : item.status })} />
              <small>{view.permissions.edit ? '核准前请记录实际去向。改向新域或从 HTTPS 降至 HTTP 时需重新核对。' :
                item.observed || '尚未登记最终地址'}</small>
            </label>
            {redirected && <div className={a.full}><Notice tone="warning">实际去向与登记地址不符，暂不可核准。</Notice></div>}
            <label className={a.full}>复查结果
              <select value={item.status} onChange={e => {
                const status = e.target.value as LinkEntry['status']
                if (status === 'paused') setConfirm('pause')
                else edit({ status })
              }}>
                {Object.entries(statuses).map(([value,label]) => <option key={value} value={value}
                  disabled={value === 'verified' && (!href || !observed || !!redirected || !!duplicate)}>{label}</option>)}
              </select>
            </label>
            {item.status === 'verified' && !(Date.parse(item.reviewAt) > Math.max(Date.now(),Date.parse(item.startsAt) || 0)) &&
              <div className={a.full}><Notice tone="warning">请填写晚于当前时间和开始时间的下次复查时间。</Notice></div>}
            <label className={a.full}>复查说明<input maxLength={500} value={item.note} onChange={e => edit({ note:e.target.value })} />
              {!view.permissions.edit && item.note && <small>{item.note}</small>}
            </label>
            <div className={s.row + ' ' + a.full}>
              {item.status !== 'paused' && <button type="button" onClick={() => setConfirm('pause')}>停用链接</button>}
              <button type="button" className={s.danger} onClick={() => setConfirm('link')}>删除链接</button>
            </div>
          </div>
        </fieldset>}
    </section>
    {confirm && <Dialog close={() => setConfirm(undefined)} title={confirm === 'group' ? '删除分组' :
      confirm === 'pause' ? '确认停用链接' : '删除链接'}>
      <p>{confirm === 'group' ? '将删除「' + (group.name || '未命名分组') + '」及组内 ' + links.length + ' 条链接。' :
          (confirm === 'pause' ? '已核实访问风险，停用' : '删除') + '「' + (item?.label || item?.href || '未命名链接') + '」。'}</p>
      <small>本次只改编辑稿。发布后，所有使用该页脚的位置一并更新。</small>
      <div className={s.row}>
        <button type="button" onClick={() => setConfirm(undefined)}>取消</button>
        <button type="button" className={s.danger} disabled={locked} onClick={accept}>
          {confirm === 'pause' ? '确认停用' : '确认删除'}
        </button>
      </div>
    </Dialog>}
  </div>
}
