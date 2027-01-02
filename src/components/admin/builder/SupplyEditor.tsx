import React, { useState } from 'react'
import {
  supplyDraft, supplyIssue, supplyLabels, supplyLibrary, supplySources,
  type SupplyCommand, type SupplyDraft, type SupplyEntry, type SupplyLibrary,
} from '../../../lib/builder/supply-contract'
import { useProductEditing } from './ProductHeader'
import { ChannelDate } from './ChannelFields'
import type { BuilderAccess, SiteContext } from './contracts'
import { same } from './merge'
import { failure, isObject, isRevision, issuesOf, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import e from './enterprise.module.css'
import s from './studio.module.css'

type Props = BuilderAccess & {
  site:SiteContext; entry:SupplyEntry; path:string; now:number; close:() => void; reload:() => void
  done:(library:SupplyLibrary,message:string) => void
}
type Fields = Omit<SupplyDraft,'state'> & {state:SupplyDraft['state'] | ''}
const labels = {save:'登记',publish:'核准公开',withdraw:'结束有效期'}
const time = (value:string) => new Date(value).toLocaleString('zh-CN')

export function SupplyEditor(props:Props) {
  const {entry,site,path,now,done,close} = props
  const {productId,formKey,productVersion,history} = entry
  const head = history[0], decision = history.find(row => row.action !== 'save')
  const current = head?.action === 'save' && head.productVersion === productVersion && entry.active
  const initial:Fields = current ? head.evidence : {state:'',sourceRef:'',scope:'',channel:'website',validUntil:''}
  const [draft,setDraft] = useState(initial)
  const [pending,setPending] = useState<SupplyCommand>()
  const [confirm,setConfirm] = useState<SupplyCommand>()
  const [receipt,setReceipt] = useState<number>()
  const [message,setMessage] = useState('')
  const [stale,setStale] = useState(false)
  const [exit,setExit] = useState<'cancel'|'reload'>()
  const {run,busy,denied} = useOperation(props)
  const changed = !same(initial,draft)
  const issue = supplyDraft(draft) ? supplyIssue(draft,'',now) : '请填写独立凭证、适用范围和有效期限。'
  const locked = !!pending || stale || busy
  useLeaveWarning(!denied && (changed || !!pending))
  useProductEditing(!denied && (changed || !!pending))
  if (denied) return <NoAccess/>
  const title = [site.name,entry.name,'#' + productId,entry.formName,formKey].filter(Boolean).join(' · ')
  const base = () => ({requestId:requestKey(),productId,formKey,productVersion,id:head?.id ?? null,version:head?.version ?? 0})
  function cancel() {
    if (busy) return
    if (changed || pending) setExit('cancel')
    else close()
  }
  async function send(command:SupplyCommand) {
    if (busy || stale) return
    setConfirm(undefined)
    setPending(command)
    setMessage('')
    let id = receipt
    if (!id) {
      const reply = await run({method:'POST',path,body:command},true,20000)
      if (!reply) return
      const {status,body} = reply
      if (status !== 200 && status !== 201 || !isObject(body) || body.siteId !== site.id ||
          body.productId !== productId || body.formKey !== formKey || !isRevision(body.id) ||
          body.version !== command.version+1) {
        if (status >= 400 && status < 500 && ![408,429].includes(status)) {
          setPending(undefined)
          if (status === 404 || status === 409) setStale(true)
        }
        setMessage(issuesOf(body)?.map(issue => issue.message).join(' ') || failure(status ? reply : undefined))
        return
      }
      id = body.id
      setReceipt(id)
    }
    const fresh = await run({method:'GET',path},false,20000)
    if (!fresh) return
    if (fresh.status !== 200 || !supplyLibrary(fresh.body,site.id)) {
      setMessage('已收到操作回执，请重新读取结果。')
      return
    }
    const latest = fresh.body.entries.find(item => item.productId === productId && item.formKey === formKey)?.history[0]
    const expected = command.action === 'save' ? command.draft : command.action === 'withdraw' ? decision?.evidence : head.evidence
    if (!latest || latest.id !== id || latest.action !== command.action || latest.version !== command.version+1 ||
        !same(latest.evidence,expected) || command.action !== 'withdraw' && latest.productVersion !== productVersion) {
      setStale(true)
      setMessage('回执与当前记录不一致。请重新读取后核对。')
      return
    }
    done(fresh.body,title + ' · 已' + labels[command.action] + ' · 版本 ' + latest.version)
  }
  return <Dialog title={title} close={cancel} size="wide" busy={busy}>
    <p>产品版本 {time(productVersion)}　{entry.hasProduction ?
      '生产依据已登记' + (entry.producedAt ? ' · ' + entry.producedAt : '') : '无生产记录'}</p>
    <Notice>核准仅适用于本站当前产品版本和所选形态。生产记录、咨询意向和报价均不能证明可供。</Notice>
    {!entry.active ? <Notice tone="warning">当前对象未公开，保留历史记录供核对。</Notice> :
      head && head.productVersion !== productVersion && <Notice tone="warning">产品已换版，请重新登记核准依据。</Notice>}
    {(entry.canEdit || current) && <>
      <h3>{current ? '待核准的依据' : '登记独立依据'}</h3>
      <fieldset className={e.fields} disabled={locked || !entry.canEdit}>
        <label>依据类型<select value={draft.state} onChange={event => setDraft({...draft,
          state:event.target.value as Fields['state'],sourceRef:''})}>
          <option value="">请选择</option>
          {Object.entries(supplySources).map(([state,label]) => <option key={state} value={state}>{label}</option>)}
        </select></label>
        <label>凭证编号或出处<input value={draft.sourceRef} maxLength={300}
          onChange={event => setDraft({...draft,sourceRef:event.target.value})}/></label>
        <label>适用范围<input value={draft.scope} maxLength={300}
          onChange={event => setDraft({...draft,scope:event.target.value})}/></label>
        <ChannelDate label="有效至（本机时间）" value={draft.validUntil} change={validUntil => setDraft({...draft,validUntil})}/>
      </fieldset>
      <small>公开渠道为本站官网。{draft.state && '核准后显示“' + supplyLabels[draft.state] + '”。'}凭证和核实人仅在工作室可见。</small>
      {issue && (current || changed) && <Notice tone="warning">{issue}</Notice>}
    </>}
    {decision?.action === 'publish' && <p>最近核准 · {supplyLabels[decision.evidence.state]} · {decision.evidence.scope}
      {' · 有效至 ' + time(decision.evidence.validUntil)}{Date.parse(decision.evidence.validUntil) <= now && '（已到期）'}</p>}
    {!!history.length && <details className={e.original}>
      <summary>核实记录 · {history.length} 条</summary>
      {history.map(row => <div className={e.line} key={row.id}>
        <strong>版本 {row.version} · {labels[row.action]} · 经办人 #{row.actorId} · {time(row.at)}</strong>
        <span>产品版本 {time(row.productVersion)} · 本站官网 · {supplyLabels[row.evidence.state]} · {row.evidence.scope}</span>
        <span>{supplySources[row.evidence.state]} · {row.evidence.sourceRef} · 有效至 {time(row.evidence.validUntil)}</span>
      </div>)}
    </details>}
    {message && <Notice tone="warning">{message}</Notice>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={cancel}>返回列表</button>
      {stale ? <button type="button" onClick={() => setExit('reload')}>重新读取</button> :
        pending ? <button type="button" disabled={busy} onClick={() => void send(pending)}>
          {busy ? '正在处理…' : receipt ? '重新读取结果' : '原请求重试'}</button> : <>
          {entry.canEdit && <button type="button" className={s.primary} disabled={locked || !!issue || !changed}
            onClick={() => { if (supplyDraft(draft)) void send({...base(),action:'save',draft}) }}>登记待核</button>}
          {current && entry.canPublish && <button type="button" className={s.primary} disabled={locked || changed || !!issue}
            onClick={() => setConfirm({...base(),action:'publish',confirmed:true})}>核准公开</button>}
          {decision?.action === 'publish' && entry.canWithdraw && <button type="button" className={s.danger}
            disabled={locked || changed} onClick={() => setConfirm({...base(),action:'withdraw'})}>结束有效期</button>}
        </>}
    </div>
    {confirm && <Dialog title={labels[confirm.action]} close={() => setConfirm(undefined)}>
      <p>{title}</p>
      {confirm.action === 'withdraw' ? <p>结束当前核准，供应状态回到待核。保留原凭证和登记记录，再次公开需重新登记。</p> :
        <p>已核对独立凭证“{draft.sourceRef}”及适用范围“{draft.scope}”，确认本站官网可公开显示
          “{draft.state && supplyLabels[draft.state]}”，有效至 {time(draft.validUntil)}。</p>}
      <div className={s.row}>
        <button type="button" onClick={() => setConfirm(undefined)}>继续核对</button>
        <button type="button" className={confirm.action === 'withdraw' ? s.danger : s.primary}
          onClick={() => void send(confirm)}>{labels[confirm.action]}</button>
      </div>
    </Dialog>}
    {exit && <Dialog title="确认放弃输入" close={() => setExit(undefined)}>
      <p>离开后未保存的输入将丢失。{pending && '请求可能已完成，请以重新读取的记录为准。'}</p>
      <div className={s.row}>
        <button type="button" onClick={() => setExit(undefined)}>继续编辑</button>
        <button type="button" className={s.danger} onClick={exit === 'reload' ? props.reload : close}>
          {exit === 'reload' ? '放弃并重新读取' : '放弃并返回'}</button>
      </div>
    </Dialog>}
  </Dialog>
}
