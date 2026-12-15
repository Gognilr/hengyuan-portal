import React, { useState } from 'react'
import { Check, LockKeyhole, Settings2 } from 'lucide-react'
import { localRules } from '../../../lib/builder/offline/policy'
import {
  moduleNames, starterNames, themeKeys, themeNames, type BlockRenderer, type PlanRenderer, type Role,
  type SitePlanV1, type Starter,
} from './contracts'
import {
  requirementNames, sampleBrief, type Candidate, type Form, type Goal, type Need, type PageGoal,
  type Prompt, type Purpose, type Reference,
} from './assistant-contract'
import { Dialog, Notice, Viewport } from './ui'
import s from './studio.module.css'

/** A19 exposes the immutable offline limits, not provider credentials, raw
 * environment variables, server grants or an outbound call counter. */
export function AssistantPolicy({ role, enabled }: { role: Role; enabled: boolean }) {
  const [open, setOpen] = useState(false)
  if (role !== 'super_admin') return null
  return <>
    <button type="button" onClick={() => setOpen(true)}><Settings2 size={16} />模型与 API</button>
    {open && <Dialog title="模型与 API" close={() => setOpen(false)}>
      <Notice>仅本地固定规则，不连接外部供应商。真实调用未开放。</Notice>
      <dl className={s.summary}>
        <dt>离线助手</dt><dd>{enabled ? '入口已启用，服务端逐次复核' : '已关闭，可手工编辑'}</dd>
        <dt>提供方式</dt><dd>本地规则 · {localRules.model}</dd>
        <dt>可用范围</dt><dd>中文结构、授权版式描述、项目索引、词表内英文标题</dd>
        <dt>不支持</dt><dd>抓取网页、上传图片、理解原图、自由改写或外部推理</dd>
        <dt>密钥引用</dt><dd>无需密钥</dd>
        <dt>外部调用上限</dt><dd>{localRules.maxCalls} 次 · 重试 {localRules.maxRetries} 次</dd>
        <dt>费用上限</dt><dd>单次 {localRules.perRequest} · 总预算 {localRules.budget}</dd>
        <dt>超时</dt><dd>{localRules.timeoutMs / 1000} 秒</dd>
      </dl>
      <p>这是只读配置。入口和参考授权由运维管理，修改后需重新加载。停用不会取消已经写入草稿的英文核对要求。</p>
      <button type="button" onClick={() => setOpen(false)}>返回工作台</button>
    </Dialog>}
  </>
}

export function BriefFields({ mode, form, change }: {
  mode: Purpose; form: Form; change: (changes: Partial<Form>) => void
}) {
  return <>
    {mode === 'create' && <label className={s.check}><input type="checkbox" checked={form.sample}
      onChange={e => change({ sample: e.target.checked })} />使用虚构演练样例</label>}
    {form.sample ? <>
      <p>{sampleBrief}</p>
      <Notice tone="warning">仅供演练。采用后会在当前平台新建一份示例草稿，路径为 /sites/gravel-studio。</Notice>
    </> : <>
      <label>网站名称<input value={form.name} required autoComplete="off"
        onChange={e => change({ name: e.target.value })} /><small>1 至 80 字，按原文使用。</small></label>
      <label>简称（选填）<input value={form.shortName} autoComplete="off" onChange={e => change({ shortName: e.target.value })} />
        <small>最多 32 字，留空时取网站名称前 32 字。</small></label>
      <label>网站路径<input value={form.slug} dir="ltr" required autoComplete="off" spellCheck={false}
        autoCapitalize="none" onChange={e => change({ slug: e.target.value })} />
        <small>/sites/{form.slug || '…'} · 小写英数和单个短横线，最长 48 位。</small></label>
      {mode === 'reference' && <fieldset className={s.stack}>
        <legend>授权范围</legend>
        <label>预登记的布局键<input value={form.key} required autoCapitalize="none" spellCheck={false}
          autoComplete="off" dir="ltr" onChange={e => change({ key: e.target.value })} />
          <small>由管理员按当前账号和新站路径登记，不接收网址、原图或文件。</small></label>
        <label>参考设备<select value={form.device} onChange={e => change({ device: e.target.value as Form['device'] })}>
          <option value="desktop">桌面</option><option value="mobile">手机</option>
        </select></label>
        <small>仅参考明暗和项目索引版式，不能迁移标志、素材、联系方式或正文。</small>
      </fieldset>}
      <label>主要受众（可选）<input value={form.audience} maxLength={120}
        placeholder="例如：寻找项目案例的客户" onChange={e => change({ audience: e.target.value })} /></label>
      <label>建站目标<textarea value={form.brief} required rows={3} placeholder="例如：展示项目与联系入口，无图"
        onChange={e => change({ brief: e.target.value })} />
        <small>只匹配模板关键词，不推断全部需求。请勿填入个人信息、密钥或保密资料。</small>
      </label>
      <label>起步结构<select value={form.starter} onChange={e => change({ starter: e.target.value as Form['starter'] })}>
        <option value="">根据关键词建议</option>
        {(Object.keys(starterNames) as Starter[]).map(key => <option key={key} value={key}>{starterNames[key]}</option>)}
      </select></label>
      <label>首选风格<select value={form.theme} onChange={e => change({ theme: e.target.value as Form['theme'] })}>
        <option value="">{mode === 'reference' ? '按授权明暗建议' : '按起步结构建议'}</option>
        {themeKeys.map(key => <option key={key} value={key}>{themeNames[key]}</option>)}
      </select></label>
      <fieldset><legend>必须保留的能力</legend>
        <div className={s.checks}>
          {(Object.keys(requirementNames) as Need[]).map(key => <label className={s.check} key={key}>
            <input type="checkbox" checked={form.requirements.includes(key)} onChange={e => change({
              requirements: e.target.checked ? [...form.requirements, key] : form.requirements.filter(k => k !== key),
            })} />{requirementNames[key]}
          </label>)}
        </div>
        <small>联系页需非空白结构，产品目录需目录结构，项目索引需项目服务结构。其他能力请手工设置。</small>
      </fieldset>
    </>}
  </>
}

export function ScopeSummary({ goal, prompt }: { goal: Goal; prompt: Prompt | string }) {
  return <div className={s.assistScope}>
    <strong><LockKeyhole size={16} /> 本次只允许</strong>
    {goal.kind === 'new' ? <p>为当前站名和路径新建中文草稿。不改旧站，不加入公开目录。只使用本次输入和已核准的结构信息。</p> :
      goal.snapshot.locale === 'en' ?
        <p>补全当前页缺少的英文标题，保留中文、正文、路径和全部结构。使用前须人工核对。</p> :
        <p>将首页项目索引{typeof prompt !== 'string' && prompt.lock.kind === 'layout' && prompt.lock.after === 'rows'
          ? '恢复为列表' : '改为图廊'}，标题、图片、链接、其他区块和页面不变。</p>}
    {typeof prompt !== 'string' && <small>{prompt.path} · {prompt.base ? '基础版本 v' + prompt.base : '新建'} · 不会发布</small>}
  </div>
}

function ReferenceSummary({ source, plan }: { source: Reference; plan: SitePlanV1 }) {
  const issuedTone = plan.site.theme === 'industrial-blue-dark' ? 'dark' : 'light'
  return <section className={s.assistScope}>
    <h3>授权依据 · {source.owner}</h3>
    <p>{source.key} · {source.grantVersion} · {source.device === 'mobile' ? '手机' : '桌面'} · 仅限新站结构</p>
    <p>授权至 {readableDate(source.expiresAt)}</p>
    <ul>
      <li>{source.tone === 'dark' ? '深色' : '浅色'}：
        {!source.usedTone ? '使用你选择的首选主题' : issuedTone === source.tone ? '当前方案沿用' : '此备选使用另一套主题'}</li>
      <li>项目索引：{source.usedIndex ? source.index === 'gallery' ? '映射为图廊' : '映射为列表'
        : '当前结构不含此区，未采用。可改选项目服务。'}</li>
    </ul>
  </section>
}

export function readableDate(date: string | number) {
  return new Date(date).toLocaleString('zh-CN', { hour12: false })
}

function pathLabel(path: string, plan: SitePlanV1) {
  const labels: Record<string,string> = { '/site/name': '网站名称', '/site/shortName': '简称', '/site/slug': '网站路径', '/pages': '全部示例页面' }
  const entry = /^\/pages\/(\d+)\/blocks\/(\d+)\/(body|source)$/.exec(path)
  if (entry) {
    const page = plan.pages[Number(entry[1])]
    const block = page?.blocks[Number(entry[2])]
    if (page && block) return page.title + '：' + (entry[3] === 'source' ? '需确认产品来源' :
      'body' in block ? block.body || '正文待补充' : '内容待核对')
  }
  return labels[path] ?? path
}

function SiteComparison({ options, index, choose, renderPlan, disabled }: {
  options: Candidate[]; index: number; choose: (index: number) => void; renderPlan: PlanRenderer; disabled: boolean
}) {
  const candidate = options[index]
  const plan = candidate.plan!
  const [pageKey, setPageKey] = useState('home')
  const [width, setWidth] = useState(candidate.source?.device === 'mobile' ? 390 : 1280)
  const target = plan.pages.some(p => p.key === pageKey) ? pageKey : 'home'
  return <>
    <dl className={s.summary}>
      <dt>网站</dt><dd>{plan.site.name} · {plan.site.shortName}</dd>
      <dt>路径</dt><dd>/sites/{plan.site.slug}</dd>
      <dt>页面</dt><dd>{plan.pages.map(p => p.title).join(' / ')}</dd>
      <dt>导航</dt><dd>{plan.navigation.map(link => link.label).join(' / ')}</dd>
      <dt>模块</dt><dd>{plan.site.modules.map(key => moduleNames[key]).join('、') || '无业务模块'}</dd>
    </dl>
    {candidate.source && <ReferenceSummary source={candidate.source} plan={plan} />}
    <section className={s.assistScope}>
      <h3>采用后仍需核对</h3>
      <ul>{candidate.unverified.map(field => <li key={field}>{pathLabel(field, plan)}</li>)}</ul>
    </section>
    <div className={s.split}>
      <label className={s.row}>比较页面
        <select value={target} onChange={e => setPageKey(e.target.value)}>
          {plan.pages.map(page => <option key={page.key} value={page.key}>{page.title}</option>)}
        </select>
      </label>
      <div className={s.row}>
        {[1280, 390].map(w => <button type="button" key={w} aria-pressed={w === width}
          onClick={() => setWidth(w)}>{w === 390 ? '手机' : '桌面'} · {w}</button>)}
      </div>
    </div>
    <div className={options.length > 1 ? s.comparison : s.stack}>
      {options.map((option, i) => {
        const proposal = option.plan!
        const title = themeNames[proposal.site.theme]
        return <div key={i} className={s.theme}>
          <Viewport label={title} width={width} actual={false}>
            {renderPlan({ plan: proposal, theme: proposal.site.theme, pageKey: target })}
          </Viewport>
          <button type="button" disabled={disabled} aria-pressed={index === i} onClick={() => choose(i)}>
            {index === i && <Check size={18} />}{title}</button>
        </div>
      })}
    </div>
    <small>同样的文字和页面，只比较主题。示意图未读取其他站点或真实业务数据。</small>
  </>
}

function PageComparison({ goal, prompt, renderBlock }: { goal: PageGoal; prompt: Prompt; renderBlock: BlockRenderer }) {
  const { lock } = prompt
  if (lock.kind === 'translation') return <div className={s.stack}>
    <dl className={s.summary}>
      <dt>中文原标题</dt><dd>{goal.sourceTitle}</dd>
      <dt>原英文标题</dt><dd>未填写</dd>
      <dt>建议标题</dt><dd lang="en">{lock.title}</dd>
    </dl>
    <Notice tone="warning">采用后仍需在英文编辑器核对并另行保存。未复核的标题不能发布。</Notice>
  </div>
  if (lock.kind !== 'layout') return null
  const block = goal.snapshot.fields.layout[lock.index]
  return <div className={s.comparison}>
    {[lock.before, lock.after].map((variant, index) => <div key={variant} className={s.stack}>
      <strong>{index === 0 ? '现在' : '采用后'} · {variant === 'rows' ? '列表' : '图廊'}</strong>
      <div className={s.layoutSample} data-variant={variant}>
        {renderBlock({ block: { ...block, variant }, theme: goal.site.theme })}
      </div>
    </div>)}
  </div>
}

export function ProposalView({ options, prompt, goal, index, choose, disabled, renderPlan, renderBlock }: {
  options: Candidate[]; prompt: Prompt; goal: Goal; index: number; choose: (index: number) => void; disabled: boolean
  renderPlan: PlanRenderer; renderBlock: BlockRenderer
}) {
  return goal.kind === 'new'
    ? <SiteComparison {...{ options, index, choose, disabled, renderPlan }} />
    : <PageComparison {...{ goal, prompt, renderBlock }} />
}
