'use client'

import { useConfirmation } from './ui'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, CalendarClock, FileCheck, RefreshCw, Server, ShieldCheck } from 'lucide-react'
import type { BindingView, IngressView } from '../../../lib/ingress/contract'
import type { BuilderAccess } from './contracts'
import { accessLost, isObject } from './transport'
import m from './platform-flow.module.css'

type View = Omit<IngressView, 'actorId' | 'role' | 'sessionScope'>
type Command = { action: 'bind'; host: string } | { action: 'filing' | 'verify' | 'inspect' | 'remove' | 'deploy' | 'deactivate'; id: string } |
  { action:'sharedDefault' } | { action: 'activate'; id: string; alias: boolean } | { action: 'apply' | 'renew'; id: string; renew: boolean } |
  ({ certificate: string; privateKey: string } & ({ action: 'upload'; id: string; renew: boolean } | { action: 'shared' }))
const confirmations = {
  sharedDefault:'已提交切换，请核对共用入口证书指纹。',
  filing:'已选择复核域名，尚未切换入口。',
  inspect:'已核对实际入口证书。', bind:'已登记域名。请添加 DNS 记录并核验。', verify:'已重新查询 DNS，结果见下方核验状态。', remove:'已解除绑定。',
  apply:'已保存托管申请。部署后由网关向签发机构申请证书。', upload:'证书已校验并保存。请核对后部署。',
  deploy:'已提交网关部署。请核对下方的实际入口状态。', renew:'已更新续期计划。', shared:'已提交共用证书更新，请核对入口指纹。',
  activate:'已提交入口切换，请核对实际访问状态。', deactivate:'已提交停用，请核对实际访问状态。',
}

export function useIngress({request, session}: BuilderAccess, siteId?: string, enabled = true) {
  const [data,setData] = useState<View>()
  const [message,setMessage] = useState('')
  const [problem,setProblem] = useState('')
  const [busy,setBusy] = useState(false)
  const latest = useRef<AbortController | undefined>(undefined)
  const writing = useRef(false)
  const load = useCallback(async (command?:Command, version?:string, background=false) => {
    if (!enabled || writing.current) return
    latest.current?.abort()
    const controller = new AbortController()
    latest.current = controller
    writing.current = !!command
    const timeout = setTimeout(() => controller.abort(), command ? 90000 : 20000)
    if (!background) { setBusy(true); setMessage(''); setProblem('') }
    try {
      const id = siteId ? Number(siteId) : undefined
      const {status,body} = await request(command
        ? {method:'POST',path:'/api/ingress',body:{...command,version,siteId:id}}
        : {method:'GET',path:'/api/ingress' + (siteId ? '?siteId=' + siteId : '')},controller.signal)
      if (latest.current !== controller) return
      if (accessLost(status)) { session.onAccessLost(); return }
      if (status < 200 || status >= 300 || !isObject(body) || body.siteId !== id || typeof body.version !== 'string' ||
          !Array.isArray(body.bindings) || !isObject(body.permissions) || !isObject(body.shared) ||
          !Array.isArray(body.events) || !Array.isArray(body.tasks)) {
        setProblem(isObject(body) && typeof body.error === 'string' ? body.error : '读取入口状态失败，请刷新后核对。')
        return
      }
      const result = body as View
      setData(result)
      setProblem('')
      if(command) setMessage(confirmations[command.action])
      return result
    } catch {
      if (latest.current === controller) setProblem(command ? '未收到操作回执，请刷新核对后再操作。' : '暂时无法读取网关状态。')
    } finally {
      clearTimeout(timeout)
      if(latest.current === controller) { writing.current=false; setBusy(false) }
    }
  }, [request,session,siteId,enabled])
  useEffect(() => {
    if(enabled) void load()
    return () => { latest.current?.abort(); latest.current=undefined }
  }, [load,enabled])
  const waiting = data?.bindings.some(b => b.deployed && (!b.status?.ready || b.status.live !== (b.route !== 'pending')))
  useEffect(() => {
    if(!data || busy || problem || !enabled) return
    const timer = setInterval(() => { if(!document.hidden) void load(undefined,undefined,true) }, waiting?6000:30000)
    return () => clearInterval(timer)
  }, [waiting,busy,problem,data,load,enabled])
  return { data, busy, problem, message, reload:()=>void load(), submit:(command:Command) => load(command,data?.version) }
}

type Edge = ReturnType<typeof useIngress>
type Ready = { edge:Edge; data:View }
export const stamp = (s?:string) => s && Number.isFinite(Date.parse(s))
  ? new Date(s).toLocaleString('zh-CN', { hour12:false, dateStyle:'medium', timeStyle:'short' }) : '—'

export function IngressNotice({ edge }: {edge:Edge}) {
  const { data, message, problem, reload, busy } = edge
  return <div className={m.notice} role={problem ? 'alert' : 'status'}>
    <span>{busy ? '正在核对入口…' : problem || message ||
      (data?.enabled === false ? '当前环境未启用独立网关。' : data?.gatewayOnline === false ? '网关离线，请检查网关服务。' :
        data?.privateCA ? '隔离演练 · 使用私有 CA 和 .test 域名' : '公网域名 · ACME')}</span>
    <button type="button" className={m.link} onClick={reload} disabled={busy}><RefreshCw size={14}/>刷新状态</button>
  </div>
}

export function Row({title,children}: {title:string; children:React.ReactNode}) {
  return <div className={m.field}><span>{title}</span><div>{children}</div></div>
}

function Switch({ checked, onChange, label }: {checked:boolean;onChange:(checked:boolean)=>void;label:string}) {
  return <label className={m.toggle}>{checked ? '开启' : '关闭'}
    <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={e=>onChange(e.target.checked)}/>
  </label>
}

function CertificateFiles({ edge, binding, origin }: {edge:Edge;binding?:BindingView;origin:string}) {
  const { ask, confirmation } = useConfirmation()
  const [renew,setRenew]=useState(false)
  const [problem,setProblem]=useState('')
  const scope = useRef<HTMLFormElement>(null)
  async function upload(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setProblem('')
    const form = e.currentTarget
    const files = new FormData(form)
    const chain = files.get('chain'), key = files.get('key')
    if (!(chain instanceof File) || !(key instanceof File) || !chain.size || !key.size ||
        chain.size > 100000 || key.size > 24000) return setProblem('请选择完整的 PEM 证书链及对应私钥，文件大小请控制在 100 KB 和 24 KB 以内。')
    if (!binding && !await ask('更新 ' + origin + ' 的共用证书将影响后台和全部共用网站。确认部署？')) return
    try {
      const [certificate,privateKey]=await Promise.all([chain.text(),key.text()])
      if (form !== scope.current) return
      form.reset()
      await edge.submit(binding ? {action:'upload',id:binding.id,certificate,privateKey,renew}
        : {action:'shared',certificate,privateKey})
    } catch { setProblem('无法读取证书文件，请重新选择。') }
  }
  return <form ref={scope} onSubmit={upload} autoComplete="off">
    {confirmation}
    <div className={m.files}>
      <label>证书链文件<input type="file" name="chain" required accept=".crt,.cer,.pem"/><small>PEM 格式，叶证书在前，附完整中间链。</small></label>
      <label>私钥文件<input type="file" name="key" required accept=".key,.pem"/><small>仅写入，不回显或提供下载。</small></label>
    </div>
    {binding && <div className={m.line}><div><strong>自动续期</strong><small>开启后，到期前由平台申请新证书替换上传证书。</small></div>
      <Switch label="上传证书自动续期" checked={renew} onChange={setRenew}/></div>}
    {problem && <div role="alert" className={m.error}>{problem}</div>}
    <div className={m.end}><span>检查域名、私钥配对、证书链和有效期。</span>
      <button type="submit" className={m.primary}>{binding ? '校验并上传' : '更换共用证书'}</button></div>
  </form>
}

export function SharedCertificate({ edge,data,platform,manage }:Ready & {platform?:()=>void;manage?:boolean}) {
  const { ask, confirmation } = useConfirmation()
  const { shared }=data
  const [details,setDetails]=useState(false)
  const [upload,setUpload]=useState(false)
  return <section className={m.panel}>
    {confirmation}
    <div className={m.live}><ShieldCheck size={23}/>
      <div><strong>{manage ? '平台共用入口' : '平台共用证书'}</strong>
        <small>{shared.origin}{shared.expiresAt && '　·　有效至 ' + stamp(shared.expiresAt)}</small></div>
      {!manage && <button type="button" aria-expanded={details} onClick={()=>setDetails(!details)}>{details?'收起':'证书详情'}</button>}
    </div>
    {shared.error && <div role="alert" className={m.error}>{shared.error}</div>}
    {(details || manage) && <>
      <Row title="签发方">{shared.issuer || '尚未读取'}</Row>
      <Row title="证书指纹"><code>{shared.fingerprint || '尚未读取'}</code></Row>
      <Row title="覆盖范围">管理后台和使用共用入口的网站</Row>
      {platform && <div className={m.end}><button type="button" onClick={platform}>管理共用入口</button></div>}
      {manage && shared.canReplace && <>
        {shared.defaultFingerprint && shared.defaultFingerprint!==shared.fingerprint &&
          <div className={m.line}><span>部署提供的证书</span><button type="button" onClick={async ()=>{
            if(await ask('确认切换管理后台和所有共用网站的证书？生效后将清除原上传文件。'))void edge.submit({action:'sharedDefault'})
          }}>使用部署证书</button></div>}
        <div className={m.line}><span>替换前请核对全部关联入口。</span><button type="button" aria-expanded={upload}
          onClick={()=>setUpload(!upload)}>{upload?'取消更新':'更新证书'}</button></div>
        {upload && <CertificateFiles edge={edge} origin={shared.origin}/>}
      </>}
    </>}
  </section>
}

type BindingProps=Ready & {binding?:BindingView; go:(step:number)=>void}
export function DomainBinding({edge,data,binding:b,go,choose}:BindingProps & {choose:(id:string)=>void}) {
  const { ask, confirmation } = useConfirmation()
  const [host,setHost]=useState('')
  const [adding,setAdding]=useState(false)
  const allowed = data.permissions.domain && data.enabled
  async function bind(e:React.FormEvent) {
    e.preventDefault()
    const next=await edge.submit({action:'bind',host:host.trim()})
    const created=next?.bindings.find(row=>!data.bindings.some(previous=>previous.id===row.id))
    if (created) { setHost('');setAdding(false);choose(created.id) }
  }
  return <section className={m.panel}>
    {confirmation}
    <div className={m.line}><h2>域名接入</h2>
      {allowed && b && <button type="button" onClick={()=>setAdding(!adding)}>{adding?'取消':'添加域名'}</button>}
    </div>
    {allowed && (!b || adding) && <form className={m.line} onSubmit={bind}>
      <label className={m.host}>独立域名<input aria-label="绑定域名" placeholder="输入完整主机名" type="text"
        maxLength={253} value={host} autoComplete="off" required onChange={e=>setHost(e.target.value)}/></label>
      <button type="submit" className={m.primary}>绑定域名</button>
    </form>}
    {!b ? <div className={m.line}>尚未绑定独立域名。添加域名不会立即切换访问地址。</div> : <>
      <Row title="核验状态">{b.dnsError || (b.verifiedAt ? '上次通过于 ' + stamp(b.verifiedAt) : '待验证域名归属和解析')}</Row>
      <Row title="TXT 主机名"><code>{b.txtName}</code></Row>
      <Row title="TXT 记录值"><code>{b.txtValue}</code></Row>
      <Row title="A / AAAA">{data.targets.join('、') || '网关尚未配置目标 IP'}</Row>
      <div className={m.end}>
        {allowed && b.route==='pending' && (data.permissions.deploy || !b.deployed && !b.status) && <button type="button" className={m.link} onClick={async ()=>{
          if(await ask('解除 '+b.host+' 绑定并停止相关证书任务？')) void edge.submit({action:'remove',id:b.id})
        }}>解除绑定</button>}
        <div className={m.buttons}>{allowed && <button type="button" onClick={()=>void edge.submit({action:'verify',id:b.id})}>核验归属与解析</button>}
          {b.verifiedAt && <button type="button" className={m.primary} onClick={()=>go(2)}>配置证书 <ArrowRight size={15}/></button>}
        </div>
      </div>
    </>}
  </section>
}

export function Certificate({edge,data,binding:b,go}:BindingProps) {
  const { ask, confirmation } = useConfirmation()
  const [mode,setMode]=useState<'managed'|'upload'|'external'>(b?.mode ?? 'managed')
  const [renew,setRenew]=useState(b?.mode==='managed' ? b.renew : true)
  const allowed=data.enabled && data.permissions.certificate
  const status=b?.status
  const valid=!!b?.verifiedAt && !b.dnsError
  const staged=!!b?.mode && !b.deployed
  const renewal=b?.deployed ? b.renew : renew
  const changed=staged && b?.mode==='managed' && mode==='managed' && b.renew!==renew
  return <section className={m.panel}>
    {confirmation}
    <div className={m.line}><h2>独立域名证书</h2>
      <span className={m.tag}>{staged ? '待部署' : status?.ready ? '已部署并核验' : b?.deployed ? '部署待核对' : '尚未启用'}</span></div>
    {b?.mode && <>
      <Row title={staged?'待部署方案':'证书来源'}>{b.mode==='upload'?'上传证书':'平台托管'}　·　{b.renew?'自动续期':'人工换证'}</Row>
      {staged && b.uploaded && <>
        <Row title="待部署证书到期日">{stamp(b.uploaded.expiresAt)}</Row>
        <Row title="待部署证书指纹"><code>{b.uploaded.fingerprint}</code></Row>
      </>}
      {status?.expiresAt && <Row title="当前入口到期日">{stamp(status.expiresAt)}</Row>}
      {status?.issuer && <Row title="当前签发方">{status.issuer}</Row>}
      {status?.fingerprint && <Row title="当前入口指纹"><code>{status.fingerprint}</code></Row>}
      {b.deployed && <Row title="续期记录">已续期 {status?.renewals ?? 0} 次，最近一次 {stamp(status?.renewedAt)}
        {b.renew && <small>下次计划　{stamp(status?.nextRenewal)}</small>}</Row>}
      {status?.error && <div role="alert" className={m.error}>{status.error}</div>}
      {b.deployed && allowed && status?.ready && (data.permissions.deploy || b.renew) && <div className={m.line}><strong>已部署证书自动续期</strong>
        <Switch label="已部署证书自动续期" checked={b.renew} onChange={value=>void edge.submit({action:'renew',id:b.id,renew:value})}/></div>}
    </>}
    {!allowed && b?.inspection && <Row title="入口检查">{b.inspection.issuer}　·　有效至 {stamp(b.inspection.expiresAt)}<small><code>{b.inspection.fingerprint}</code></small></Row>}
    {allowed && <>
      <div className={m.tabs}>
        <button type="button" aria-pressed={mode==='managed'} onClick={()=>setMode('managed')}>平台托管</button>
        <button type="button" aria-pressed={mode==='upload'} onClick={()=>setMode('upload')}>上传证书</button>
        <button type="button" aria-pressed={mode==='external'} onClick={()=>setMode('external')}>外部管理</button>
      </div>
      {mode==='external' ? <>
        <div className={m.line}><div><strong>检查实际入口证书</strong>
          <small>由外部服务商签发和续期。检查不会修改网关配置或托管计划。</small></div>
          {b && valid && <button type="button" onClick={()=>void edge.submit({action:'inspect',id:b.id})}>检查证书</button>}
        </div>
        {b?.inspection && <>
          <Row title="检查时间">{stamp(b.inspection.at)}</Row>
          <Row title="签发方">{b.inspection.issuer}</Row>
          <Row title="有效期至">{stamp(b.inspection.expiresAt)}</Row>
          <Row title="证书指纹"><code>{b.inspection.fingerprint}</code></Row>
        </>}
      </> : mode==='managed' ? <>
        <div className={m.line}><div><strong>签发方式</strong><small>域名核验后申请，部署时由 CA 签发证书。</small></div><span className={m.tag}>ACME</span></div>
        {!b?.deployed && <div className={m.line}><div><strong>自动续期</strong><small>到期前自动换证并核验入口。</small></div>
          <Switch checked={renew} label="自动续期" onChange={setRenew}/></div>}
        {renewal && <div className={m.renew}>
          <span><CalendarClock size={16}/>到期前检查</span><ArrowRight size={15}/>
          <span><FileCheck size={16}/>自动签发</span><ArrowRight size={15}/>
          <span><Server size={16}/>自动部署</span><ArrowRight size={15}/>
          <span><ShieldCheck size={16}/>验证生效</span></div>}
        {b && valid && (b.mode!=='managed'|| !b.deployed && b.renew!==renew || b.deployed && status?.error && !status.ready) &&
          <div className={m.end}><span>申请后还需部署证书。</span><button type="button" className={m.primary}
            onClick={()=>void edge.submit({action:'apply',id:b.id,renew:renewal})}>申请托管证书</button></div>}
      </> : b && valid ? <CertificateFiles edge={edge} binding={b} origin={b.host}/> :
        <div className={m.line}>域名核验后可上传 PEM 证书链和匹配的私钥。</div>}
    </>}
    {!b || !valid ? <div className={m.end}><span>先绑定域名并核验归属与解析。</span>
      <button type="button" className={m.primary} onClick={()=>go(1)}>{b?'核验域名':'绑定域名'}<ArrowRight size={15}/></button></div> :
      b.mode && <div className={m.end}><span>{b.host} · {b.mode==='upload'?'上传证书':'托管证书'}</span>
        <div className={m.buttons}>
          {data.permissions.deploy && !changed && (!b.deployed || !!status?.error) &&
            <button type="button" className={m.primary} onClick={async ()=>{
              if (await ask('确认在 '+b.host+' 部署'+(b.mode==='upload'?'上传证书':'托管证书')+'？')) void edge.submit({action:'deploy',id:b.id})
            }}>{b.deployed?'重试部署':'部署证书'}</button>}
          {b.deployed && status?.ready && <button type="button" className={m.primary} onClick={()=>go(3)}>上线检查<ArrowRight size={15}/></button>}
        </div></div>}
  </section>
}

export function Launch({edge,data,binding:b,go}:BindingProps) {
  const { ask, confirmation } = useConfirmation()
  const canSwitch=data.permissions.switchTraffic && data.enabled
  async function activate(alias:boolean) {
    const primary=data.bindings.find(other=>other.route==='primary')
    const impact=!alias && primary ? '现有主域名 '+primary.host+' 和关联别名将停用。' : ''
    if(b && await ask('确认将 '+b.host+' 作为'+(alias?'访问别名':'主域名')+'对外启用？'+impact+'请先确认备案和目标版本。'))
      void edge.submit({action:'activate',id:b.id,alias})
  }
  return <section className={m.panel}>
    {confirmation}
    <div className={m.line}><h2>上线检查</h2><span className={m.tag}>{b?.status?.live?'已开放':b && b.route!=='pending'?'切换待核对':'未切换'}</span></div>
    <Row title="域名解析">{b?.verifiedAt && !b.dnsError?'已核验':<button type="button" onClick={()=>go(1)}>核验域名</button>}</Row>
    <Row title="证书部署">{b?.deployed && b.status?.ready?'已核验':<button type="button" onClick={()=>go(2)}>配置证书</button>}</Row>
    <Row title="访问策略">强制 HTTPS{b?.route==='alias'?'，别名跳转至主域名':''}</Row>
    {b && <div className={m.end}><span>{b.host}</span><div className={m.buttons}>
      {canSwitch && b.deployed && b.status?.ready && b.route==='pending' && <>
        <button type="button" className={m.primary} onClick={()=>activate(false)}>启用主域名</button>
        {data.bindings.some(row=>row.route==='primary' && row.status?.live) && <button type="button" onClick={()=>activate(true)}>启用别名</button>}
      </>}
      {canSwitch && b.route!=='pending' && <button type="button" onClick={async ()=>{
        if(await ask('停用 '+b.host+' 后该域名将不再提供网站访问。确认停用？')) void edge.submit({action:'deactivate',id:b.id})
      }}>停用入口</button>}
      <button type="button" onClick={()=>go(4)}>运行维护</button>
    </div></div>}
  </section>
}
