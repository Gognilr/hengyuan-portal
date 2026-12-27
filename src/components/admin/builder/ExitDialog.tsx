'use client'

import React, { useLayoutEffect, useRef, useState } from 'react'
import { exitActions, exitChecks, type ExitAction, type ExitCommand, type ExitMapping,
  type ExitReceipt, type ExitView } from '../../../lib/builder/exit-contract'
import { redirectPath } from '../../../lib/discovery/seo-path'
import { routeCollisionKey, validOrdinarySlug } from '../../../lib/site/routes'
import { TransferDialog, type TransferProps } from './TransferDialog'
import { exitReceipt, stamp } from './transfer-view'
import { isObject } from './transport'
import { NoAccess, Notice, useLeaveWarning } from './ui'
import s from './studio.module.css'
import a from './management.module.css'

export type ExitProps = TransferProps & {
  view:ExitView; receipt?:ExitReceipt; reload:(receipt?:ExitReceipt) => void
}
type Props = ExitProps & {action:ExitAction;close:() => void}
type Check = keyof typeof exitChecks
export const checks = Object.keys(exitChecks) as Check[]
type Address = ExitMapping & {checked:boolean}
const limit = 32 * 1024 * 1024

async function hash(bytes:ArrayBuffer) {
  const result = await crypto.subtle.digest('SHA-256',bytes)
  return Array.from(new Uint8Array(result),n => n.toString(16).padStart(2,'0')).join('')
}

async function verifyFile(file:Blob,view:ExitView) {
  if (!view.digest || !file.size || file.size > limit) return false
  const bytes = await file.arrayBuffer()
  if (await hash(bytes) !== view.digest) return false
  const data:unknown = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if (!isObject(data) || data.format !== 'qianyu-portable-v1' || data.siteId !== view.siteId ||
      data.revision !== view.revision || !isObject(data.content) || !isObject(data.report) ||
      !Array.isArray(data.report.errors) || data.report.errors.length || !Array.isArray(data.redirects) ||
      data.redirects.length !== view.mappings.length || !isObject(data.recovery) || data.recovery.days !== view.days) return false
  const content = new TextEncoder().encode(JSON.stringify(data.content))
  return await hash(content.buffer) === data.report.contentSha256
}

async function receive(props:Props,body:unknown,command:ExitCommand,active:() => boolean) {
  if (!exitReceipt(body,props.view,command)) return false
  if (command.action === 'download') {
    if (!body.file) return false
    const file = new Blob([body.file],{type:'application/json;charset=utf-8'})
    if (!await verifyFile(file,props.view) || !active()) return false
    const url = URL.createObjectURL(file)
    try {
      const link = document.createElement('a')
      link.href = url
      link.download = '千屿-站点' + props.site.id + '-移交包-' + body.eventId + '.json'
      link.click()
    } finally {
      setTimeout(() => URL.revokeObjectURL(url),30000)
    }
  }
  const {siteId,eventId,version,action,digest} = body
  props.reload({siteId,eventId,version,action,digest})
  return true
}

function Confirmation(props:Props & {command?:ExitCommand;children:React.ReactNode}) {
  const {view,action,command,children} = props
  const title = exitActions[action]
  if (!view.actions.includes(action)) return <NoAccess />
  return <TransferDialog<ExitCommand> {...props} kind="offboard" title={title} version={view.version}
    size={action === 'prepare' ? 'wide' : 'standard'} refresh={() => props.reload()}
    choices={[{label:action === 'cancel' ? '确认撤销' : title,command}]}
    receive={(body,attempt,active) => receive(props,body,attempt,active)}>
    {children}
  </TransferDialog>
}

function mappingProblems(addresses:Address[],targets:string[]) {
  const occupied = new Set(targets.map(routeCollisionKey))
  const names = new Map<string,number>()
  for (const item of addresses) {
    const key = routeCollisionKey(item.from)
    names.set(key,(names.get(key) ?? 0)+1)
  }
  return addresses.map(({from,to}) => {
    const key = routeCollisionKey(from)
    if (!from || redirectPath(from,true) !== from || !validOrdinarySlug(from.slice(1))) return '请输入本站公开旧路径，如 /about-old，不含域名或参数。'
    if (names.get(key) !== 1) return '这个旧址已出现过，请只保留一项。'
    if (occupied.has(key)) return '这个地址仍被公开内容使用。'
    if (to !== null && !occupied.has(routeCollisionKey(to))) return '请改选可移交的等价目标，或标为下架。'
    return ''
  })
}

function Prepare(props:Props) {
  const {view} = props
  const [recipientId,setRecipient] = useState('')
  const [period,setPeriod] = useState('')
  const [addresses,setAddresses] = useState<Address[]>(() => view.mappings.map(item => ({...item,checked:false})))
  const [position,setPosition] = useState(0)
  const address = addresses[position]
  const problems = mappingProblems(addresses,view.targets)
  const remaining = addresses.filter((item,i) => !item.checked || problems[i]).length
  const days = Number(period)
  const validPeriod = Number.isInteger(days) && days >= 1 && days <= 3650
  const ready = validPeriod && !remaining && view.recipients.some(person => person.id === recipientId) && !view.errors.length
  useLeaveWarning(!!(period || recipientId || addresses.length !== view.mappings.length || addresses.some((item,i) =>
    item.checked || item.to !== view.mappings[i]?.to)))
  function change(update:Partial<Address>) {
    setAddresses(addresses.map((item,i) => i === position ? {...item,checked:false,...update} : item))
  }
  return <Confirmation {...props} command={ready ? {action:'prepare',recipientId,days,equivalent:true,
    mappings:addresses.map(({from,to}) => ({from,to}))} : undefined}>
    <p>仅生成本机离线移交清单。发起人和指定接收人可下载，接收人需用本人账号核对并签收。</p>
    <label>接收人<select value={recipientId} onChange={e => setRecipient(e.target.value)}>
      <option value="">请选择另一位有本站移交权的人员</option>
      {view.recipients.map(person => <option key={person.id} value={person.id}>{person.name} · 编号 {person.id}</option>)}
    </select></label>
    <label>企业核定的恢复期（天）<input type="number" min={1} max={3650} step={1} value={period}
      aria-invalid={!!period && !validPeriod} onChange={e => setPeriod(e.target.value)} />
      <small>填写 1 至 3650 的整数，从关站演练开始计算。到期保留待审，不自动删除。</small></label>
    <div className={s.split}>
      <strong>旧址对照 · {addresses.length} 项，待核 {remaining} 项</strong>
      <button type="button" disabled={addresses.length >= 500} onClick={() => {
        setAddresses([...addresses,{from:'',to:null,checked:false}])
        setPosition(addresses.length)
      }}>补充旧址</button>
    </div>
    <small>多个旧址可指向同一等价内容。下架项不跳转。仅登记离线方案，不改变访客访问路径。</small>
    {address && <>
      <label>选择要核对的旧址<select value={position} onChange={e => setPosition(Number(e.target.value))}>
        {addresses.map((row,i) => <option key={i} value={i}>
          {i+1} · {row.from || '新增旧址'} · {problems[i] || !row.checked ? '待核对' : '已核对'}</option>)}
      </select></label>
      <label>原本站路径<input maxLength={512} value={address.from} readOnly={position < view.mappings.length}
        onChange={e => change({from:e.target.value})} /></label>
      <label>新地址或处理方式<select value={address.to ?? ''} onChange={e => change({to:e.target.value || null})}>
        <option value="">下架，不跳转</option>
        {view.targets.map(target => <option key={target} value={target}>{target}</option>)}
      </select></label>
      {problems[position] && <Notice tone="warning">{problems[position]}</Notice>}
      <label className={s.check}><input type="checkbox" checked={address.checked && !problems[position]}
        disabled={!!problems[position]} onChange={e => change({checked:e.target.checked})} />
        {address.to ? '已逐项核对，新旧内容等价' : '已核对该旧址下架，不跳转'}</label>
      <div className={s.row}>
        {!!remaining && <button type="button" onClick={() =>
          setPosition(addresses.findIndex((item,i) => !item.checked || !!problems[i]))}>定位待核旧址</button>}
        {position >= view.mappings.length && <button type="button" onClick={() => {
          setAddresses(addresses.filter((_,i) => i !== position))
          setPosition(Math.max(0,position-1))
        }}>移除这条补充项</button>}
      </div>
    </>}
    <p>可移交内容 {view.counts.entries} 项，获准资产 {view.counts.assets} 项，排除 {view.counts.excluded} 项。</p>
    <small>不随包移交来件、私件、个人资料、内部资料、凭据及不可转移资源。</small>
  </Confirmation>
}

function Accept(props:Props) {
  const [result,setResult] = useState<'idle'|'checking'|'valid'|'invalid'|'unavailable'>('idle')
  const [readable,setReadable] = useState(false)
  const sequence = useRef(0)
  useLayoutEffect(() => () => { sequence.current++ },[])
  async function check(file?:File) {
    const read = ++sequence.current
    setReadable(false)
    setResult(file ? 'checking' : 'idle')
    if (!file) return
    try {
      const valid = await verifyFile(file,props.view)
      if (read === sequence.current) setResult(valid ? 'valid' : 'invalid')
    } catch {
      if (read === sequence.current) setResult('unavailable')
    }
  }
  const digest = props.view.digest
  return <Confirmation {...props} command={digest && result === 'valid' && readable ?
    {action:'accept',digest,readable:true} : undefined}>
    <label>选择本次下载的移交包<input type="file" accept=".json,application/json"
      onChange={e => void check(e.target.files?.[0])} /></label>
    <small>浏览器在本机核对整包和内容摘要，签收只提交摘要及确认结果，不上传文件。</small>
    <div className={a.summary}><strong>本次整包 SHA-256</strong><code>{digest}</code></div>
    {result === 'checking' && <p role="status">正在核对本地文件…</p>}
    {result === 'invalid' && <Notice tone="warning">文件与本次移交清单不符，或内容校验未通过。请重新下载原包。</Notice>}
    {result === 'unavailable' && <Notice tone="warning">无法读取文件或计算摘要，请检查浏览器及所选文件后重试。</Notice>}
    {result === 'valid' && <>
      <Notice tone="success">整包、内容摘要与本站版次一致。</Notice>
      <label className={s.check}><input type="checkbox" checked={readable} onChange={e => setReadable(e.target.checked)} />
        已打开移交包，确认内容与结构可读，已核对许可、旧址及校验报告。</label>
    </>}
  </Confirmation>
}

export function ExitDialog(props:Props) {
  const {view,action} = props
  const [marked,setMarked] = useState<Check[]>([])
  if (action === 'prepare') return <Prepare {...props} />
  if (action === 'accept') return <Accept {...props} />
  if (action === 'close') return <Confirmation {...props} command={checks.every(key => marked.includes(key)) ?
    {action,checks:marked} : undefined}>
    <Notice tone="warning">演练会停用本站本机连接。公开网站仍可访问，域名、解析、证书和外部账号不变。</Notice>
    <p>已核定恢复期 {view.days} 天。请逐项确认演练中的接续安排。</p>
    {checks.map(key => <label key={key} className={s.check}><input type="checkbox" checked={marked.includes(key)}
      onChange={e => setMarked(e.target.checked ? [...marked,key] : marked.filter(value => value !== key))} />
      {exitChecks[key]}</label>)}
  </Confirmation>
  return <Confirmation {...props} command={{action}}>
    {action === 'download' && <>
      <p>仅将获准移交的内容、结构、版本、许可、旧址与接续清单保存为本机 JSON 文件。</p>
      <div className={a.summary}><strong>整包 SHA-256</strong><code>{view.digest}</code></div>
      <small>下载将留存站内回执。接收人需用本人账号下载并另行签收。</small>
    </>}
    {action === 'cancel' && <Notice tone="warning">撤销后本清单停止下载和签收。已下载的文件请由接收人另行处理。本站内容和访问状态不变。</Notice>}
    {action === 'reopen' && <Notice tone="warning">恢复期至 {view.recoverUntil && stamp(view.recoverUntil)}。
      重开演练允许重新配置本机连接，旧授权不恢复。公开网站、真实域名和外部账号不变。</Notice>}
  </Confirmation>
}
