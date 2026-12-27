import React, { useId } from 'react'
import {
  ArrowRight, Ban, Bot, Box, Check, ChevronDown, CirclePlay, CloudOff, History, KeyRound,
  LockKeyhole, Monitor, Save, ShieldCheck, SlidersHorizontal, Sparkles,
} from 'lucide-react'
import {
  assistTimeoutMaxMs, type AssistConfigHistory, type AssistConfigView, type OfflineConfig,
} from '../../../lib/builder/offline/config-contract'
import ui from './studio.module.css'
import shell from './site-center.module.css'
import s from './assistant-config.module.css'

const panel = shell.panel + ' ' + s.panel
const button = shell.button + ' ' + shell.primary
const savedTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const fields: Record<string, string> = {
  enabled: '启停', provider: '服务提供方', model: '模型预设', capabilities: '允许使用的能力', credentialRef: '密钥引用',
  maxCalls: '外部请求上限', maxRetries: '重试上限', budget: '总预算', perRequest: '单次预算', timeoutMs: '超时',
}
const actions = { save: '保存草稿', restore: '恢复为草稿', activate: '启用', disable: '停用', simulate: '本地模拟' }
const outcomes = { ok: '成功', timeout: '超时', limit: '预算不足', disabled: '已停用', invalid: '结果无效' }
const capabilities = [
  { name: '生成结构', help: '根据授权布局说明生成', allowed: true },
  { name: '翻译辅助', help: '仅限词表内的英文标题', allowed: true },
  { name: '文案润色', help: '不支持自由改写', allowed: false },
  { name: '素材建议', help: '不读取或识别原图', allowed: false },
  { name: '发布提示', help: '由发布检查处理', allowed: false },
]
export const describeConfig = (config: OfflineConfig) =>
  (config.enabled ? '启用' : '停用') + ' · 超时 ' + config.timeoutMs + ' 毫秒'

export type ConfigEdit = { enabled: boolean; timeout: string }
type FieldProps = {
  view: AssistConfigView; form: ConfigEdit; locked: boolean; dirty: boolean; valid: boolean; canActivate: boolean
  change: (value: ConfigEdit) => void; history: () => void; discard: () => void; save: () => void; activate: () => void
}

export function ConfigFields({ view, form, locked, dirty, valid, canActivate, change, history, discard, save, activate }: FieldProps) {
  const help = useId()
  const { active, activeRevision, draft, revision } = view
  const config = draft ?? active
  const last = view.audit.find(event => event.action === 'save' || event.action === 'restore')
  const intent = form.enabled ? '启用' : '停用'
  return <section className={panel}>
    <div className={s.split + ' ' + s.title}>
      <div className={s.row}>
        <span className={s.box}><Sparkles size={21} /></span>
        <div><h2>工作室助手</h2>
          <span className={s.sub}>{dirty ? '修改尚未保存' : draft ? '草稿 v' + revision + ' · 尚未生效' : '为所有网站提供编辑建议'}</span>
        </div>
      </div>
      <button type="button" role="switch" className={s.toggle} aria-checked={form.enabled} disabled={locked}
        aria-label="在草稿中启用工作室助手" onClick={() => change({ ...form, enabled: !form.enabled })}>
        <b>{dirty || draft ? '拟' + intent : '已' + intent}</b><span aria-hidden="true" />
      </button>
    </div>
    <div className={s.services}>
      <label className={s.field}>服务提供方
        <span className={shell.select}><Box size={16} />
          <select disabled value={config.provider}><option value="local-rules">内置离线规则</option></select>
          <ChevronDown size={14} />
        </span>
      </label>
      <label className={s.field}>模型预设
        <span className={shell.select}><Bot size={16} />
          <select disabled value={config.model}><option value="portal-fixed-v1">结构与文案预设</option></select>
          <ChevronDown size={14} />
        </span>
      </label>
    </div>
    <div className={s.field}>密钥引用
      <div className={s.row + ' ' + s.none}><KeyRound size={16} /><span>未绑定</span><LockKeyhole size={15} /></div>
      <small>离线模式无需密钥。仅显示引用状态，不读取密钥原文。</small>
    </div>
    <div className={s.split + ' ' + s.capHead}>
      <h3>允许使用的能力</h3><span className={s.sub}>预设固定 {config.capabilities.length} 项</span>
    </div>
    <div className={s.caps}>
      {capabilities.map(({ name, help, allowed }) => <div className={s.capability} key={name} data-allowed={allowed}>
        <span className={s.check} aria-hidden="true">{allowed && <Check size={13} />}</span>
        <div><b>{name}<span className={s.srOnly}>{allowed ? '已允许' : '未开放'}</span></b><small>{help}</small></div>
      </div>)}
    </div>
    <details className={s.advanced}>
      <summary className={s.split}>
        <span className={s.row}><SlidersHorizontal size={17} /><b>预算与超时</b></span>
        <span className={s.row}>{config.maxCalls} 次外呼<em />{valid ? Number(form.timeout) / 1000 + ' 秒' : '待修改'}<ChevronDown size={14} /></span>
      </summary>
      <div className={s.limits}>
        <label className={s.field}>超时时间（毫秒）
          <input type="text" inputMode="numeric" value={form.timeout} disabled={locked}
            aria-invalid={!valid} aria-describedby={help} autoComplete="off" spellCheck={false}
            onChange={event => change({ ...form, timeout: event.target.value })} />
          <small id={help}>请输入 1 至 {assistTimeoutMaxMs} 之间的整数。</small>
        </label>
        <div>
          <b>本地固定规则</b>
          <small>{config.provider} · {config.model}</small>
          <small>外部请求上限 {config.maxCalls} 次 · 重试上限 {config.maxRetries} 次</small>
          <small>单次预算 {config.perRequest} 元 · 总预算 {config.budget} 元</small>
        </div>
      </div>
    </details>
    <div className={s.split + ' ' + s.save}>
      <button type="button" onClick={history} className={s.history} aria-label="变更记录与恢复" title="变更记录与恢复">
        <History size={15} />变更记录
        <span>{last ? '上次保存　' + savedTime.format(Date.parse(last.createdAt)) : '生效版 v' + activeRevision}</span>
      </button>
      <div className={s.row}>
        <button className={s.discard} type="button" disabled={locked || !dirty} onClick={discard}>放弃修改</button>
        {!dirty && draft ? <button type="button" className={button} disabled={!canActivate} onClick={activate}>
          {draft.enabled ? '启用此版' : '停用助手'}
        </button> : <button type="button" className={button} disabled={locked || !valid} onClick={save}>
          <Save size={17} />保存草稿
        </button>}
      </div>
    </div>
  </section>
}

export function RunStatus({ view, enabled, canSimulate, simulate }: {
  view: AssistConfigView; enabled: boolean; canSimulate: boolean; simulate: () => void
}) {
  const { active, activeRevision, simulation } = view
  const error = simulation?.issues[0]?.code
  const status = !enabled ? '总开关已关' : active.enabled ? '本机可用' : '已停用'
  const result = error === 'TIMEOUT' ? '已超时' : error === 'LIMIT' ? '模拟费用超出预算' :
    error === 'DISABLED' ? '助手已停用' : '离线结果无效'
  return <aside className={s.side}>
    <section className={panel + ' ' + s.run}>
      <div className={s.split}><h2>运行状态</h2>
        <span className={s.tag} data-available={enabled && active.enabled}><span />{status}</span>
      </div>
      <div className={s.flow}>
        <div><span className={s.box}><Monitor size={23} /></span>工作室</div>
        <b><ArrowRight size={17} /></b>
        <div><span className={s.box}><Bot size={25} /></span>离线助手</div>
        <b><Ban size={15} /></b>
        <div><span className={s.box}><CloudOff size={21} /></span>外部服务</div>
      </div>
      <div className={s.stats}>
        <div className={s.split}><span>当前生效版</span><b>v{activeRevision} · {active.enabled ? '启用' : '停用'}</b></div>
        <div className={s.split}><span>外部请求上限</span><b>{active.maxCalls} 次</b></div>
        <div className={s.split}><span>资料外发</span><b>禁止</b></div>
      </div>
      {simulation && <div className={s.simulation} data-ok={simulation.ok} role="status">
        <b>草稿 v{simulation.revision} · {simulation.ok ? '本地模拟通过' : result + '，可手工继续'}</b>
        <small>外部请求 {simulation.requests} 次 · 重试 {simulation.retries} 次 · 预计费用 {simulation.estimatedCost} 元</small>
      </div>}
      <button type="button" className={shell.button} disabled={!canSimulate} onClick={simulate}>
        <CirclePlay size={17} />测试已保存的设置
      </button>
    </section>
    <section className={panel + ' ' + s.guard}>
      <h2 className={s.row}><ShieldCheck size={20} />使用边界</h2>
      <p>只提供建议。采纳前先核对差异，改动保存为草稿，仍需人工确认发布。</p>
      <p>停用助手或用完额度后，可继续手动编辑。停用或换版后，旧建议无法再采纳。</p>
    </section>
  </aside>
}

export function ConfigHistory({ view, locked, restore }: {
  view: AssistConfigView; locked: boolean; restore: (value: AssistConfigHistory) => void
}) {
  return <>
    <dl className={ui.summary}>
      <dt>当前生效版</dt><dd>v{view.activeRevision} · {describeConfig(view.active)}</dd>
      <dt>已保存草稿</dt><dd>{view.draft ? 'v' + view.revision + ' · ' + describeConfig(view.draft) : '暂无草稿'}</dd>
    </dl>
    <h3>历史生效版</h3>
    {!view.history.length ? <p>暂无可恢复的版本。</p> : <>
      <small>保留最近 20 个历史生效版供选择。恢复只生成草稿，启用前须重新模拟。请先保存或放弃未保存的修改。</small>
      <ul className={ui.summaryRows}>
        {view.history.map(item => <li key={item.revision}>
          <span>v{item.revision} · {describeConfig(item.config)}</span>
          <button type="button" disabled={locked} onClick={() => restore(item)}>恢复为草稿</button>
        </li>)}
      </ul>
    </>}
    <h3>变更记录</h3>
    {!view.audit.length ? <p>暂无变更记录。</p> : <ul className={ui.summaryRows}>
      {view.audit.map(event => <li key={event.eventId}>
        <div><strong>v{event.revision} · {actions[event.action]} · {outcomes[event.result]}</strong>
          <small><time dateTime={event.createdAt}>{savedTime.format(Date.parse(event.createdAt))}</time> · 操作人编号 {event.actorId}</small>
        </div>
        <span>{event.fields.length ? event.fields.map(name => fields[name]).join('、') : '未改动配置字段'}</span>
      </li>)}
    </ul>}
  </>
}
