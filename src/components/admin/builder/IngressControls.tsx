'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { PageHeader } from '../ui/PageHeader'
import { DataTable } from '../ui/DataTable'
import { MasterDetail } from '../ui/MasterDetail'
import { StatusBadge } from '../ui/StatusBadge'
import type { BindingView, IngressView } from '../../../lib/ingress/contract'
import type { BuilderAccess } from './contracts'
import { accessLost, isObject } from './transport'
import { useConfirmation } from './ui'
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
    <button type="button" className={m.link} onClick={reload} disabled={busy}><SymbolIcon name="refresh" />刷新状态</button>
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
      <button type="submit">{binding ? '校验并上传' : '更换共用证书'}</button></div>
  </form>
}

export function SharedCertificate({ edge,data,platform,manage }:Ready & {platform?:()=>void;manage?:boolean}) {
  const { ask, confirmation } = useConfirmation()
  const { shared }=data
  const [upload,setUpload]=useState(false)
  return <section className={m.panel}>
    {confirmation}
    <div className={m.live}><SymbolIcon name="verified_user" />
      <div><strong>平台共用入口证书</strong>
        <small>{shared.origin}{shared.expiresAt && '　·　有效至 ' + stamp(shared.expiresAt)}</small></div>
    </div>
    {shared.error && <div role="alert" className={m.error}>{shared.error}</div>}
    <Row title="签发方">{shared.issuer || '尚未读取'}</Row>
    <Row title="证书指纹"><Fingerprint label="共用入口证书指纹" value={shared.fingerprint} /></Row>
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
  </section>
}

type BindingProps = Ready & { binding: BindingView }

function CopyValue({ value, label, fingerprint = false }: { value: string; label: string; fingerprint?: boolean }) {
  const [result, setResult] = useState('')
  const text = fingerprint && value.length > 20 ? value.slice(0, 12) + '…' + value.slice(-8) : value
  return <div className={m.copy}>
    <code>{text}</code>
    <button type="button" aria-label={'复制' + label} title={result || '复制' + label} onClick={async () => {
      try { await navigator.clipboard.writeText(value); setResult('已复制') }
      catch { setResult('复制失败，请手动复制') }
    }}><SymbolIcon name={result === '已复制' ? 'check' : 'content_copy'} /></button>
    {result && result !== '已复制' && <input aria-label={label + '全文'} readOnly value={value} onFocus={e => e.target.select()} />}
    <span role="status">{result}</span>
  </div>
}

function Fingerprint({ value, label }: { value?: string; label: string }) {
  if (!value) return <>尚未读取</>
  return <CopyValue value={value} label={label} fingerprint key={value} />
}

function DNSGuide({ edge, data, binding: b }: BindingProps) {
  const { ask, confirmation } = useConfirmation()
  const allowed = data.permissions.domain && data.enabled
  return <section className={m.panel}>
    {confirmation}
    <div className={m.line}><h2>DNS 归属与解析指引</h2></div>
    <div className={m.dns}>
      <div>TXT 主机名<CopyValue label="TXT 主机名" value={b.txtName} /></div>
      <div>TXT 记录值<CopyValue label="TXT 记录值" value={b.txtValue} /></div>
      <div>A / AAAA 目标 IP{data.targets.length ? data.targets.map(ip =>
        <CopyValue key={ip} label="目标 IP" value={ip} />) : <small>网关尚未配置目标 IP</small>}</div>
      <small>{b.dnsError || (b.verifiedAt ? '上次核验通过于 ' + stamp(b.verifiedAt) : '待验证域名归属和解析')}</small>
    </div>
    {allowed && <div className={m.buttons}>
      <button type="button" onClick={() => void edge.submit({ action: 'verify', id: b.id })}>核验归属与解析</button>
      {b.route === 'pending' && (data.permissions.deploy || !b.deployed && !b.status) &&
        <button type="button" className={m.danger} onClick={async () => {
          if (await ask('解除 ' + b.host + ' 绑定并停止相关证书任务？')) void edge.submit({ action: 'remove', id: b.id })
        }}>解除绑定</button>}
    </div>}
  </section>
}

function Traffic({ edge, data, binding: b }: BindingProps) {
  const { ask, confirmation } = useConfirmation()
  if (!data.permissions.switchTraffic || !data.enabled) return null
  const primary = data.bindings.find(other => other.route === 'primary')
  async function activate(alias: boolean) {
    const impact = !alias && primary ? '现有主域名 ' + primary.host + ' 和关联别名将停用。' : ''
    if (await ask('确认将 ' + b.host + ' 作为' + (alias ? '访问别名' : '主域名') + '对外启用？' + impact + '请先确认备案和目标版本。'))
      void edge.submit({ action: 'activate', id: b.id, alias })
  }
  return <>
    {confirmation}
    {b.route === 'pending' ? b.deployed && b.status?.ready && <>
      <button type="button" onClick={() => activate(false)}>启用主域名</button>
      {primary?.status?.live && <button type="button" onClick={() => activate(true)}>启用别名</button>}
    </> : <button type="button" className={m.danger} onClick={async () => {
      if (await ask('停用 ' + b.host + ' 后该域名将不再提供网站访问。确认停用？'))
        void edge.submit({ action: 'deactivate', id: b.id })
    }}>停用入口</button>}
  </>
}

const modes = { managed: '平台托管 ACME', upload: '上传证书 PEM', external: '外部管理检查' }
function canDeploy(data: View, b: BindingView) {
  return data.enabled && data.permissions.deploy && b.mode && b.verifiedAt && !b.dnsError &&
    (!b.deployed || !!b.status?.error)
}

function Certificate({ edge, data, binding: b }: BindingProps) {
  const { ask, confirmation } = useConfirmation()
  const [mode, setMode] = useState<keyof typeof modes>(b.mode ?? 'managed')
  const [renew, setRenew] = useState(b.mode === 'managed' ? b.renew : true)
  const allowed = data.enabled && data.permissions.certificate
  const status = b.status
  const valid = !!b.verifiedAt && !b.dnsError
  const staged = !!b.mode && !b.deployed
  const renewal = b.deployed ? b.renew : renew
  const changed = staged && b.mode === 'managed' && mode === 'managed' && b.renew !== renew
  const managedActive = b.deployed && status?.ready && b.renew
  const canApply = valid && !managedActive &&
    (b.mode !== 'managed' || changed || (b.deployed && status?.error && !status.ready))
  return <section className={m.panel}>
    {confirmation}
    <div className={m.line}>
      <h2>独立域名证书配置 · {b.host}</h2>
      <StatusBadge tone={staged || status?.error ? 'warning' : status?.ready ? 'verified' : 'neutral'}>
        {staged ? '待部署' : status?.error ? '部署异常' : status?.ready ? '已部署并核验' : b.deployed ? '部署待核对' : '尚未启用'}
      </StatusBadge>
    </div>
    {allowed && <div className={m.tabs}>
      {(Object.keys(modes) as (keyof typeof modes)[]).map(key =>
        <button type="button" key={key} aria-pressed={key === mode} onClick={() => setMode(key)}>{modes[key]}</button>)}
    </div>}
    {b.mode && <>
      <Row title={staged ? '待部署方案' : '证书来源'}>{b.mode === 'upload' ? '上传证书' : '平台托管'} · {b.renew ? '自动续期' : '人工换证'}</Row>
      {staged && b.uploaded && <>
        <Row title="待部署证书到期日">{stamp(b.uploaded.expiresAt)}</Row>
        <Row title="待部署证书指纹"><Fingerprint label="待部署证书指纹" value={b.uploaded.fingerprint} /></Row>
      </>}
      {status?.issuer && <Row title="签发机构">{status.issuer}</Row>}
      {status?.expiresAt && <Row title="有效期至">{stamp(status.expiresAt)}</Row>}
      {status?.fingerprint && <Row title="SHA-256 指纹"><Fingerprint label="独立域名证书指纹" value={status.fingerprint} /></Row>}
      {b.deployed && <Row title="续期记录">
        {status?.renewals != null ? '已续期 ' + status.renewals + ' 次' : '暂无续期次数'}
        {status?.renewedAt && '，最近一次 ' + stamp(status.renewedAt)}
        {status?.nextRenewal && ' / 下次计划 ' + stamp(status.nextRenewal)}
      </Row>}
      {status?.error && <div role="alert" className={m.error}>{status.error}</div>}
      {b.deployed && allowed && status?.ready && (data.permissions.deploy || b.renew) &&
        <Row title="自动续期"><Switch label="已部署证书自动续期" checked={b.renew}
          onChange={value => void edge.submit({ action: 'renew', id: b.id, renew: value })} /></Row>}
    </>}
    {(!allowed || mode === 'external') && b.inspection && <>
      <Row title="入口检查">{stamp(b.inspection.at)} · {b.inspection.issuer} · 有效至 {stamp(b.inspection.expiresAt)}</Row>
      <Row title="证书指纹"><Fingerprint label="外部证书指纹" value={b.inspection.fingerprint} /></Row>
    </>}
    {allowed && mode === 'external' && <div className={m.line}>
      <small>检查实际入口证书，不修改网关配置或托管计划。</small>
      {valid && <button type="button" onClick={() => void edge.submit({ action: 'inspect', id: b.id })}>检查证书</button>}
    </div>}
    {allowed && mode === 'upload' && valid && <CertificateFiles edge={edge} binding={b} origin={b.host} />}
    {allowed && mode === 'managed' && !b.deployed && <Row title="自动续期">
      <Switch checked={renew} label="自动续期" onChange={setRenew} />
      <small>部署时由 CA 签发，到期前自动换证并核验入口。</small>
    </Row>}
    {!valid && <div className={m.line}>请先核验域名归属与解析。</div>}
    <div className={m.buttons}>
      {allowed && mode === 'managed' && canApply && <button type="button"
        onClick={() => void edge.submit({ action: 'apply', id: b.id, renew: renewal })}>申请托管证书</button>}
      {canDeploy(data, b) && !changed && <button type="button" className={m.primary} onClick={async () => {
        if (await ask('确认在 ' + b.host + ' 部署' + (b.mode === 'upload' ? '上传证书' : '托管证书') + '？'))
          void edge.submit({ action: 'deploy', id: b.id })
      }}>部署证书</button>}
      <Traffic edge={edge} data={data} binding={b} />
    </div>
  </section>
}

export function DomainManager({ edge, binding, choose, platform, filing, maintenance, published }: {
  edge: Edge; binding?: BindingView; choose: (id: string) => void
  platform?: () => void; filing?: () => void; maintenance: () => void; published: boolean
}) {
  const { data, busy, problem, message } = edge
  const { ask, confirmation } = useConfirmation()
  const [host, setHost] = useState('')
  const [adding, setAdding] = useState(false)
  async function bind(event: React.FormEvent) {
    event.preventDefault()
    const value = host.trim()
    if (!data || !value || !await ask('确认将 ' + value + ' 绑定到本站？核验并启用前不会切换访问地址。')) return
    const next = await edge.submit({ action: 'bind', host: value })
    const created = next?.bindings.find(row => !data.bindings.some(previous => previous.id === row.id))
    if (created) { setHost(''); setAdding(false); choose(created.id) }
  }
  return <div className={m.gateway}>
    {confirmation}
    <PageHeader title="域名与证书" actions={<>
      <button type="button" disabled={busy} onClick={edge.reload}><SymbolIcon name="refresh" />刷新状态</button>
      {data?.permissions.domain && data.enabled && <button type="button" aria-expanded={adding} disabled={busy}
        className={binding && canDeploy(data, binding) ? undefined : m.primary} onClick={() => setAdding(!adding)}>
        <SymbolIcon name={adding ? 'close' : 'add'} />{adding ? '取消绑定' : '绑定独立域名'}
      </button>}
    </>} />
    <div className={m.health} role={problem ? 'alert' : 'status'}>
      <SymbolIcon name="dns" />{busy ? '正在核对入口…' : problem || (data && (!data.enabled ? '当前环境未启用独立网关' :
        data.gatewayOnline ? '入口网关在线 · 强制 HTTPS' + (data.privateCA ? ' · 私有 CA 演练' : '') : '入口网关离线，请检查网关服务'))}
      {message && <span>{message}</span>}
    </div>
    {data && <fieldset className={m.form} disabled={busy}>
      {adding && data.enabled && data.permissions.domain && <form className={m.line} onSubmit={bind}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.key !== 'Escape') return
          event.preventDefault()
          setAdding(false)
        }}>
        <label className={m.host}>独立域名<input aria-label="绑定域名" placeholder="输入完整主机名" type="text"
          maxLength={253} value={host} autoComplete="off" required onChange={e => setHost(e.target.value)} /></label>
        <button type="submit" disabled={!host.trim()}>绑定域名</button>
      </form>}
      <MasterDetail>
        <div className={m.stack}>
          <section className={m.panel}>
            <div className={m.line}><h2>本站绑定域名</h2></div>
            <DataTable label="本站绑定域名" columns={['主机名', '路由角色', 'DNS 与证书状态', '操作']}
              empty={data.bindings.length ? undefined : '尚未绑定独立域名，使用共用入口无需申请独立证书。'}>
              {data.bindings.map(row => {
                const valid = row.verifiedAt && !row.dnsError
                return <tr key={row.id} aria-selected={binding?.id === row.id}>
                  <td><button type="button" className={m.link} onClick={() => choose(row.id)}>{row.host}</button></td>
                  <td>{row.route === 'primary' ? '主域名' : row.route === 'alias' ? '别名' : '待启用'}
                    {row.status?.live && (row.route === 'alias' ? ' · 跳转主域名' : ' · 已开放')}</td>
                  <td><StatusBadge tone={valid ? 'verified' : 'warning'}>{valid ? 'DNS 已核验' : '待核验 DNS'}</StatusBadge>
                    {row.status?.expiresAt && <small>有效至 {stamp(row.status.expiresAt)}</small>}</td>
                  <td><button type="button" className={m.link} onClick={() => choose(row.id)}>查看配置</button></td>
                </tr>
              })}
            </DataTable>
          </section>
          {binding && <Certificate key={binding.id + ':' + binding.mode + ':' + binding.deployed} edge={edge} data={data} binding={binding} />}
          <section className={m.panel}>
            <div className={m.line}><strong>{published ? '已有开放版本' : '网站尚未开放，请先核对发布状态'}</strong>
              <div className={m.buttons}>
                {filing && <button type="button" onClick={filing}>核对备案与版权</button>}
                <button type="button" onClick={maintenance}>运行维护</button>
              </div>
            </div>
          </section>
        </div>
        <div className={m.stack}>
          {binding ? <DNSGuide edge={edge} data={data} binding={binding} key={binding.id} /> :
            <section className={m.panel}><div className={m.line}><h2>DNS 归属与解析指引</h2></div>
              <div className={m.line}>绑定域名后可查看专属 TXT 记录与解析目标。</div></section>}
          <SharedCertificate edge={edge} data={data} platform={platform} />
        </div>
      </MasterDetail>
    </fieldset>}
  </div>
}
