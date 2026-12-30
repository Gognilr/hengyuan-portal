import React, { useState } from 'react'
import {
  enterpriseDraft, enterpriseLabels, enterpriseWarning, factMetric, metricDisplay, metricWarning,
  type EnterpriseCommand, type EnterpriseDraft,
  type EnterpriseEntry, type EnterpriseKind, type EnterpriseLibrary, type EnterpriseOptions, type EnterpriseReceipt,
} from '../../../lib/builder/enterprise-contract'
import { language, type BuilderAccess, type MediaChoice, type SiteContext } from './contracts'
import { EnterpriseFields, initialEnterprise } from './EnterpriseFields'
import { ImageLibrary, isChoice } from './ImageLibrary'
import { same } from './merge'
import { api, failure, isObject, isRevision, issuesOf, requestKey } from './transport'
import { Dialog, NoAccess, Notice, useLeaveWarning, useOperation } from './ui'
import s from './studio.module.css'
import e from './enterprise.module.css'

export const enterprisePath = (site:SiteContext,kind:EnterpriseKind) => api + '/sites/' + site.id + '/' + kind
export function readEnterprise(value:unknown,site:SiteContext,kind:EnterpriseKind):value is EnterpriseLibrary {
  if (!isObject(value) || value.siteId !== site.id || value.kind !== kind || typeof value.canCreate !== 'boolean' ||
      !Array.isArray(value.entries) || !Array.isArray(value.options) || !value.options.length) return false
  const locales = new Set<string>()
  const choice = (v:unknown) => isObject(v) && isRevision(v.id) && typeof v.title === 'string' && typeof v.href === 'string'
  for (const item of value.options) {
    if (!isObject(item) || item.locale !== 'zh' && item.locale !== 'en' || !site.locales.includes(item.locale) ||
        locales.has(item.locale) || item.siteAvailable !== undefined && typeof item.siteAvailable !== 'boolean' ||
        !Array.isArray(item.pages) ||
        !item.pages.every(p => choice(p) && isObject(p) && typeof p.home === 'boolean') ||
        !Array.isArray(item.sites) || !item.sites.every(choice) || !Array.isArray(item.products) ||
        !item.products.every(choice) || !Array.isArray(item.images) ||
        !item.images.every(image => isChoice(image,site.id))) return false
    locales.add(item.locale)
  }
  const ids = new Set<number>()
  for (const entry of value.entries) {
    if (!isObject(entry) || !isRevision(entry.id) || ids.has(entry.id) || !isRevision(entry.version) ||
        typeof entry.locale !== 'string' || !locales.has(entry.locale) || !enterpriseDraft(entry.draft,kind) ||
        entry.publishedVersion !== null && !isRevision(entry.publishedVersion) ||
        entry.originalId !== undefined && !isRevision(entry.originalId) || !Array.isArray(entry.history) ||
        !entry.history.every(row => isObject(row) && isRevision(row.version) &&
          (row.pageId === null ? typeof row.display === 'string' : isRevision(row.pageId)) &&
          typeof row.title === 'string' && typeof row.publishedAt === 'string') ||
        ![entry.canEdit,entry.canPublish,entry.canWithdraw,entry.canRestore].every(v => typeof v === 'boolean')) return false
    ids.add(entry.id)
  }
  return true
}

function confirmed(row:EnterpriseEntry,command:EnterpriseCommand) {
  if (command.action === 'save') return same(row.draft,command.draft) &&
    (!command.originalId || row.originalId === command.originalId)
  if (command.action === 'publish') return row.publishedVersion === row.version
  if (command.action === 'withdraw') return row.publishedVersion === null
  const metric = factMetric(row.draft)
  return command.action === 'restore' && row.history.some(h => h.version === command.restoreVersion &&
    h.title === row.draft.title && h.pageId === row.draft.pageId && (!metric || h.display === metricDisplay(metric)))
}

export type EnterpriseSelection = {options:EnterpriseOptions; type:EnterpriseDraft['type'] | 'metric'; entry?:EnterpriseEntry;
  original?:EnterpriseEntry}
type Props = EnterpriseSelection & BuilderAccess & {
  site:SiteContext; kind:EnterpriseKind; close:() => void; reload:() => void
  done:(value:EnterpriseLibrary,receipt:EnterpriseReceipt,action:EnterpriseCommand['action']) => void
}
const actions = {save:'保存草稿',publish:'核准并发布',withdraw:'撤回公开版',restore:'恢复为草稿'}

export function EnterpriseEditor(props:Props) {
  const {site,kind,entry,options,original,request,session,close,done} = props
  const {locale} = options
  const originalMetric = original && factMetric(original.draft)
  const [initial] = useState(() => entry?.draft ?? initialEnterprise(props.type,options,originalMetric))
  const [draft,update] = useState(initial)
  const metric = factMetric(draft)
  const [picker,setPicker] = useState(false)
  const [photo,setPhoto] = useState<MediaChoice>()
  const [pending,setPending] = useState<EnterpriseCommand>()
  const [decision,decide] = useState<EnterpriseCommand>()
  const [receipt,setReceipt] = useState<EnterpriseReceipt>()
  const [exit,setExit] = useState<'cancel' | 'reload'>()
  const [message,setMessage] = useState('')
  const [stale,setStale] = useState(false)
  const {run,busy,denied} = useOperation(props)
  const changed = !same(initial,draft)
  const locked = !!pending || busy || stale
  const editable = !entry || entry.canEdit
  const current = photo ? {...options,images:[photo,...options.images.filter(i => i.id !== photo.id)]} : options
  const warning = !enterpriseDraft(draft,kind) ? metric
    ? metricWarning(metric) ?? '请核对标题、来源和排序。'
    : '请核对标题、必填文字、展示页面和排序。' : enterpriseWarning(draft,current,false)
  const blocked = warning || enterpriseWarning(draft,current,true)
  useLeaveWarning(!denied && (!!pending || changed))
  if (denied) return <NoAccess />
  const path = enterprisePath(site,kind)
  const label = metric ? '企业事实 · 共享数据' : enterpriseLabels[draft.type]
  const destination = options.pages.find(page => page.id === draft.pageId)
  const title = [site.name,language(locale),label,entry && '版本 ' + entry.version].filter(Boolean).join(' · ')
  const base = () => ({requestId:requestKey(),locale,id:entry?.id ?? null,version:entry?.version ?? 0})
  function cancel() {
    if (busy) return
    if (changed || pending) setExit('cancel')
    else close()
  }
  async function send(command:EnterpriseCommand) {
    if (busy || stale) return
    decide(undefined)
    setPending(command)
    setMessage('')
    let saved = receipt
    if (!saved) {
      const reply = await run({method:'POST',path,body:command},true,20000)
      if (!reply) return
      const {status,body} = reply
      if (status !== 200 && status !== 201 || !isObject(body) || body.siteId !== site.id ||
          !isRevision(body.id) || command.id !== null && body.id !== command.id || body.version !== command.version+1) {
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
          setPending(undefined)
          if (status === 404 || status === 409) setStale(true)
        }
        setMessage(issuesOf(body)?.map(issue => issue.message).join(' ') || failure(status ? reply : undefined))
        return
      }
      saved = {siteId:site.id,id:body.id,version:command.version+1}
      setReceipt(saved)
    }
    const fresh = await run({method:'GET',path},false,20000)
    if (!fresh) return
    if (fresh.status !== 200 || !readEnterprise(fresh.body,site,kind)) {
      setMessage('已收到回执，请重新读取版本 ' + saved.version + ' 的结果。')
      return
    }
    const {id,version} = saved
    const latest = fresh.body.entries.find(item => item.id === id && item.locale === locale)
    if (!latest || latest.version !== version || !confirmed(latest,command)) {
      setStale(true)
      setMessage('回执与当前记录不一致。已保留输入，请重新读取后核对。')
      return
    }
    done(fresh.body,saved,command.action)
  }
  return <Dialog title={title} busy={busy} close={cancel} size="wide">
    {original && <details className={e.original} open={!entry}>
      <summary>中文原稿 · #{original.id} · {original.draft.title}</summary>
      <p>{original.draft.body}</p>
      {originalMetric && <p>{metricDisplay(originalMetric)}　{originalMetric.scope}</p>}
      {original.draft.type === 'culture' && <p>{original.draft.principles.join('、')}</p>}
      {original.draft.type === 'milestone' && <p>{original.draft.period}</p>}
      {original.draft.type === 'unit' && original.draft.businesses.map((line,index) =>
        <p key={index}>{line.name} · {line.contact}</p>)}
      <small>{original.draft.source} · {original.draft.edition}</small>
    </details>}
    <fieldset className={s.stack} disabled={locked || !editable}>
      <EnterpriseFields draft={draft} update={update} options={current} fixed={!!entry || !!original}
        chooseImage={() => setPicker(true)}/>
    </fieldset>
    {!!entry?.history.length && <details className={e.original}>
      <summary>发布记录 · {entry.history.length} 版</summary>
      {entry.history.map(row => <div className={s.split} key={row.version}>
        <span>版本 {row.version} · {row.title}{row.display && ' · ' + row.display} · {new Date(row.publishedAt).toLocaleString('zh-CN')}
          {entry.publishedVersion === row.version && ' · 公开中'}</span>
        {entry.canRestore && <button type="button" disabled={locked || changed}
          onClick={() => decide({...base(),action:'restore',id:entry.id,restoreVersion:row.version})}>
          恢复为草稿</button>}
      </div>)}
    </details>}
    {blocked && <Notice tone="warning">{blocked}</Notice>}
    {message && <Notice tone="warning">{message}</Notice>}
    <div className={s.row}>
      <button type="button" disabled={busy} onClick={cancel}>返回列表</button>
      {stale ? <button type="button" onClick={() => setExit('reload')}>重新读取</button> :
        pending ? <button type="button" disabled={busy} onClick={() => void send(pending)}>
          {busy ? '正在处理…' : receipt ? '重新读取结果' : '原请求重试'}</button> : <>
          {editable && <button type="button" className={s.primary} disabled={locked || !!warning || !changed}
            onClick={() => void send({...base(),action:'save',draft,...(!entry && original && {originalId:original.id})})}>
            保存草稿</button>}
          {entry?.canPublish && entry.publishedVersion !== entry.version &&
            <button type="button" disabled={locked || changed || !!blocked}
              onClick={() => decide({...base(),id:entry.id,action:'publish'})}>核准并发布</button>}
          {entry?.canWithdraw && !!entry.publishedVersion &&
            <button type="button" className={s.danger} disabled={locked || changed}
              onClick={() => decide({...base(),id:entry.id,action:'withdraw'})}>撤回公开版</button>}
        </>}
    </div>
    {picker && <ImageLibrary {...{site,session,request,locale}} position="default" basis={entry?.version ?? 0}
      current={draft.image?.id} pageTitle={draft.title || label} positionLabel={label + '配图'} figure={false}
      close={() => setPicker(false)} apply={image => {
        setPicker(false)
        setPhoto(image)
        update({...draft,image:{id:image.id,revision:image.revision},confirmed:false})
      }}/>}
    {decision && <Dialog title={actions[decision.action]} close={() => decide(undefined)}>
      <p>{title}</p>
      {decision.action === 'restore' ? <p>版本 {decision.restoreVersion} 将替换现有草稿，公开版不变。</p> :
        decision.action === 'withdraw' ? <p>撤回当前公开的版本 {entry?.publishedVersion}，保留工作室记录。
          {metric ? '本站引用该数据的页面将停止展示该项。' : '所属页面和关联资源不受影响。'}</p> :
          metric ? <p>将“{draft.title}”更新为“{metricDisplay(metric)}”。本站引用该数据的同语言页面将同步更新。</p> :
          <p>将“{draft.title}”发布到“{destination?.title}”。
            {draft.type === 'culture' && draft.homePageId && '本站首页首屏将同步更新方针。'}
            {draft.type === 'unit' && '请逐项核对业务与咨询去向。'}</p>}
      <div className={s.row}>
        <button type="button" onClick={() => decide(undefined)}>继续核对</button>
        <button type="button" className={decision.action === 'withdraw' ? s.danger : s.primary}
          onClick={() => void send(decision)}>{actions[decision.action]}</button>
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
