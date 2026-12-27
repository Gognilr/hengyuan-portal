'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { hasAsciiControl } from '../../../lib/ascii-controls'
import type {
  DiscoveryIssue, DiscoveryItem, DiscoveryRedirect, DiscoverySettings, DiscoveryView,
} from '../../../lib/discovery/contract'
import { redirectPath } from '../../../lib/discovery/seo-path'
import { routeCollisionKey } from '../../../lib/site/routes'
import { language } from './contracts'
import type { Change } from './discovery-view'
import { same } from './merge'
import { Dialog, Notice, useLeaveWarning } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

export type DiscoveryEdit =
  | {kind:'assign'|'exception';issue:DiscoveryIssue}
  | {kind:'review';item:DiscoveryItem}
  | {kind:'settings';settings:DiscoverySettings;term?:string}
  | {kind:'include';settings:DiscoverySettings;item:DiscoveryItem}
  | {kind:'redirect';rule:DiscoveryRedirect}

const titles = {assign:'指派问题',exception:'记录误报依据',review:'登记内容复核',settings:'摘要与同义词',
  include:'更改收录范围',redirect:'调整旧链接'}
const validText = (input:string,limit:number) => !!input.trim() && input.length <= limit && !hasAsciiControl(input)
const folded = (value:string) => value.trim().normalize('NFKC').toLowerCase()

function aliasDraft(edit:DiscoveryEdit,search:boolean) {
  if (edit.kind !== 'settings') return
  const {term,settings} = edit
  if (!search || !term || settings.aliases.some(row => folded(row.term) === folded(term)) || settings.aliases.length >= 80) return settings
  return {...settings,aliases:[...settings.aliases,{term,target:''}]}
}

type Props = {
  name:string; view:DiscoveryView; edit:DiscoveryEdit; busy:boolean; locked:boolean
  status:React.ReactNode; close:()=>void; submit:(change:Change)=>void
}
export function DiscoveryDialog({name,view,edit,busy,locked,status,close,submit}:Props) {
  const issue = 'issue' in edit ? edit.issue : undefined
  const item = edit.kind === 'review' ? edit.item : undefined
  const candidates = issue?.candidates ?? item?.candidates ?? []
  const [assignee,assign] = useState(0)
  const [date,setDate] = useState(item?.reviewAt ?? '')
  const [note,setNote] = useState(item?.rationale ?? issue?.exception ?? '')
  const [draft,change] = useState(() => aliasDraft(edit,view.search))
  const [rule,update] = useState(edit.kind === 'redirect' ? edit.rule : undefined)
  const [leaving,leave] = useState(false)
  const aliasField = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => { aliasField.current?.focus() },[edit])
  const dirty = !!assignee || note !== (item?.rationale ?? issue?.exception ?? '') || date !== (item?.reviewAt ?? '') ||
    edit.kind === 'settings' && !same(draft,edit.settings) || edit.kind === 'redirect' && !same(rule,edit.rule)
  useLeaveWarning(dirty)
  const back = () => dirty && !leaving ? leave(true) : close()
  const confirmed = candidates.some(person => person.id === assignee)
  const aliasError = draft && (draft.aliases.some(({term,target}) => !validText(term,48) || !validText(target,48) ||
    folded(term) === folded(target)) || new Set(draft.aliases.map(row => folded(row.term))).size !== draft.aliases.length)
  const activeRule = rule && redirectPath(rule.from,true) && redirectPath(rule.to,false) &&
    routeCollisionKey(rule.from) !== routeCollisionKey(rule.to)
  let command:Change|undefined
  if (edit.kind === 'assign' && confirmed) command = {action:'assign',key:edit.issue.key,assignee}
  if (edit.kind === 'exception' && !edit.issue.blocking && validText(note,160)) {
    command = {action:'exception',key:edit.issue.key,reason:note.trim()}
  }
  if (item && confirmed && date && validText(note,160)) {
    command = {action:'review',href:item.href,assignee,reviewAt:date,rationale:note.trim()}
  }
  if (draft && dirty && !aliasError && !hasAsciiControl(draft.description)) command = {action:'save',settings:draft}
  if (edit.kind === 'include') {
    const {settings,item:{href}} = edit
    const excluded = settings.excluded.includes(href) ? settings.excluded.filter(path => path !== href) :
      [...settings.excluded,href]
    command = {action:'save',settings:{...settings,excluded}}
  }
  if (rule && edit.kind === 'redirect' && dirty &&
      (rule.active ? activeRule : view.withdraw && edit.rule.active && !!rule.id)) command = {action:'redirect',rule}
  const publicChange = command?.action === 'save' || command?.action === 'redirect'
  return <Dialog title={leaving ? '放弃本次输入' : titles[edit.kind]} close={leaving ? () => leave(false) : back}
    size={draft ? 'wide' : 'standard'} busy={busy}>
    {leaving ? <>
      <p>关闭后将失去未保存的输入。若未收到操作结果，请重新读取并核对记录。</p>
      <div className={s.row}>
        <button type="button" onClick={() => leave(false)}>继续核对</button>
        <button type="button" className={s.danger} onClick={close}>放弃并关闭</button>
      </div>
    </> : <form className={s.stack} onSubmit={event => {
      event.preventDefault()
      if (command && !locked) submit(command)
    }}>
      <strong>{name} · {edit.kind === 'redirect' ? '各语言共用' : language(view.locale)}</strong>
      <fieldset className={s.stack} disabled={locked}>
        {issue && <div className={a.summary}><strong>{issue.title}</strong>{issue.message}<small>{issue.location}</small></div>}
        {item && <div className={a.summary}><strong>{item.title}</strong>{item.href}</div>}
        {(edit.kind === 'assign' || item) && <label>责任人
          <select value={assignee} onChange={e => assign(Number(e.target.value))}>
            <option value={0}>选择有权处理的责任人</option>
            {candidates.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>}
        {item && <label>下次复核日期<input type="date" min={view.checkedAt.slice(0,10)}
          required value={date} onChange={e => setDate(e.target.value)}/></label>}
        {(edit.kind === 'exception' || item) && <label>{item ? '本次复核和更新依据' : '误报依据'}
          <input maxLength={160} required value={note} onChange={e => setNote(e.target.value)}/>
        </label>}
        {edit.kind === 'exception' && <small>依据随问题保留，复查仍会核对原位置。</small>}
        {edit.kind === 'include' && <div className={a.summary}>
          <strong>{edit.item.title}</strong><p>{edit.item.href}</p>
          <p>{edit.settings.excluded.includes(edit.item.href) ? '恢复此地址的收录资格，实际收录取决于当前公开版本。' :
            '将此地址从当前语言的收录范围移除，页面本身仍可访问。'}</p>
        </div>}
        {draft && edit.kind === 'settings' && <>
          <label>默认分享摘要
            <input value={draft.description} maxLength={180} onChange={e => change({...draft,description:e.target.value})}/>
          </label>
          <div className={s.split}><h3>站内搜索同义词</h3>
            {view.search && <button type="button" disabled={draft.aliases.length >= 80}
              onClick={() => change({...draft,aliases:[...draft.aliases,{term:'',target:''}]})}>添加同义词</button>}
          </div>
          {!view.search && <small>本站搜索已停用，同义词仅供查阅。</small>}
          {draft.aliases.map((row,index) => <div className={a.term} key={index}>
            {(['term','target'] as const).map(key => <label key={key}>{key === 'term' ? '访客用词' : '对应内容用词'}
              <input value={row[key]} maxLength={48} readOnly={!view.search} required={view.search}
                ref={key === 'target' && edit.term && folded(row.term) === folded(edit.term) ? aliasField : undefined}
                onChange={event => change({...draft,aliases:draft.aliases.map((current,i) =>
                  i === index ? {...current,[key]:event.target.value} : current)})}/>
            </label>)}
            {view.search && <button type="button" className={s.danger} onClick={() =>
              change({...draft,aliases:draft.aliases.filter((_,i) => i !== index)})}>移除</button>}
          </div>)}
          {view.search && draft.aliases.length >= 80 && <small>同义词已达 80 对上限，请先整理已有词组。</small>}
          {aliasError && <small>每个访客用词只能指向一个不同的用词，每个用词不超过 48 个字。</small>}
        </>}
        {rule && <>
          <label>原地址<input value={rule.from} placeholder="/old-page" onChange={e => update({...rule,from:e.target.value})}/></label>
          <label>本站新地址<input value={rule.to} placeholder="/new-page" onChange={e => update({...rule,to:e.target.value})}/></label>
          <label>跳转方式<select value={rule.statusCode} onChange={e =>
            update({...rule,statusCode:e.target.value === '301' ? '301' : '302'})}>
            <option value="302">302 临时跳转</option><option value="301">301 永久跳转</option>
          </select></label>
          {!!rule.id && (view.withdraw || edit.kind === 'redirect' && !edit.rule.active) &&
            <label className={s.check}><input type="checkbox" checked={rule.active}
              onChange={e => update({...rule,active:e.target.checked})}/>启用这条跳转</label>}
          <small>只填站点根路径后的部分。新地址须有等价的公开内容，不能指向首页、外站、同一地址或循环路径。</small>
          {rule.active && dirty && !activeRule && <Notice tone="warning">请检查两个地址，不要带参数或片段。</Notice>}
        </>}
      </fieldset>
      {status}
      <div className={s.row}>
        <button type="button" disabled={busy} onClick={back}>取消</button>
        <button type="submit" className={s.primary} disabled={locked || !command}>
          {publicChange ? '确认并立即应用' : '确认保存'}
        </button>
      </div>
    </form>}
  </Dialog>
}
