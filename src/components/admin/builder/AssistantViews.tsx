import React, { useEffect, useState } from 'react'
import { Check, LockKeyhole } from 'lucide-react'
import { themeNames, type BlockRenderer, type SitePlanV1 } from './contracts'
import { layoutAreas, type LayoutArea } from '../../../lib/builder/offline/planner'
import type { Form, PageGoal, Prompt, Reference, SiteCandidate } from './assistant-contract'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './assistant.module.css'

export function readableDate(date: string | number) {
  return new Date(date).toLocaleString('zh-CN', { hour12: false })
}

// Recheck when the tab becomes visible. The server rechecks the signed
// deadline and current grants independently, including on a retry.
export function useCandidateExpiry(expires?: number) {
  const [elapsed, setElapsed] = useState<number>()
  useEffect(() => {
    if (expires === undefined) return
    const invalidate = () => { if (Date.now() >= expires) setElapsed(expires) }
    const timer = setTimeout(invalidate, Math.max(0, expires - Date.now()))
    document.addEventListener('visibilitychange', invalidate)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', invalidate)
    }
  }, [expires])
  return expires !== undefined && (elapsed === expires || Date.now() >= expires)
}

export function ScopeSummary({ goal, prompt }: { goal: PageGoal; prompt: Prompt }) {
  const { lock } = prompt
  return <div className={s.assistScope}>
    <strong><LockKeyhole size={16} /> 本次只允许</strong>
    {lock.kind === 'translation' ?
      <p>{lock.before ? '撤销本人采用的英文标题，恢复为空' : '补全当前页缺少的英文标题，采用后须人工核对'}。保留中文、正文、路径和全部结构。</p> :
      <p>将首页项目索引{lock.kind === 'layout' && lock.after === 'rows' ? '恢复为列表' : '改为图廊'}，标题、图片、链接、其他区块和页面不变。</p>}
    <small>{goal.site.name} · {prompt.path} · 基础版本 v{prompt.base} · 不会发布</small>
  </div>
}

export function PageComparison({ goal, prompt, renderBlock }: { goal: PageGoal; prompt: Prompt; renderBlock: BlockRenderer }) {
  const { lock } = prompt
  if (lock.kind === 'translation') return <div className={s.stack}>
    <dl className={s.summary}>
      <dt>中文原标题</dt><dd>{goal.sourceTitle}</dd>
      <dt>原英文标题</dt><dd>{lock.before || '未填写'}</dd>
      <dt>采用后</dt><dd>{lock.title ? <span lang="en">{lock.title}</span> : '未填写'}</dd>
    </dl>
    <Notice tone="warning">{lock.before ? '只撤销这次词表翻译，英文标题需另行补充。' :
      '采用后仍需在英文编辑器核对并另行保存。未复核的标题不能发布。'}</Notice>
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

function pathLabel(path: string, plan: SitePlanV1) {
  const labels: Record<string,string> = { '/site/name': '网站名称', '/site/shortName': '简称', '/site/slug': '网站路径', '/pages': '全部示例页面' }
  const entry = /^\/pages\/(\d+)\/blocks\/(\d+)\/(body|source)$/.exec(path)
  if (entry) {
    const page = plan.pages[Number(entry[1])]
    const block = page?.blocks[Number(entry[2])]
    if (page && block) return page.title + ' · ' + (entry[3] === 'source' ? '需确认产品来源' :
      'body' in block ? block.body || '正文待补充' : '内容待核对')
  }
  return labels[path] ?? path
}

export function LockedFacts() {
  return <div className={a.protect}>
    <h3><LockKeyhole size={16} aria-hidden />保留原样</h3>
    <div>{['企业名称', '原文与数据', '联系方式'].map(label =>
      <span key={label}><Check size={16} aria-hidden />{label}</span>)}</div>
  </div>
}

const areaNames: Record<LayoutArea, string> = { tone: '页面明暗', index: '项目索引' }

export function Authority({ source }: { source: Reference }) {
  return <div className={a.authority}>
    <strong>授权方　{source.owner}</strong>
    <small>来源 {source.key} · 版本 {source.grantVersion}</small>
    <small>{source.device === 'mobile' ? '手机' : '电脑'} · 仅限本次建站 · {source.areas.map(area => areaNames[area]).join('、')}</small>
    <small>有效至 {readableDate(source.expiresAt)}</small>
  </div>
}

function mapping(area: LayoutArea, selected: boolean, candidate?: SiteCandidate) {
  const source = candidate?.source
  if (source && !source.areas.includes(area)) return { used: false, detail: '未获授权，跳过这一区域' }
  if (!selected) return { used: false, detail: '已跳过，保留起步设置' }
  if (!candidate || !source) return { used: false, detail: area === 'tone' ? '只参考主题的深浅' : '仅匹配首页项目列表' }
  if (area === 'tone') {
    if (!source.usedTone) return { used: false, detail: '未映射，使用你选择的风格' }
    const match = candidate.plan.site.theme === (source.tone === 'dark' ? 'industrial-blue-dark' : 'modern-chemical')
    return { used: match, detail: match ? (source.tone === 'dark' ? '深色' : '浅色') + ' · ' + themeNames[candidate.plan.site.theme]
      : '此备选使用独立主题，未沿用参考明暗' }
  }
  const matched = source.usedIndex && candidate.plan.pages.some(page => page.role === 'home' &&
    page.blocks.some(block => block.type === 'contentList' && block.key === 'projects' && block.variant === source.index))
  return { used: matched, detail: matched ? '首页项目索引 · ' + (source.index === 'gallery' ? '图廊' : '列表')
    : '未映射，当前结构没有项目索引' }
}

export function AreaMapping({ form, candidate, change, disabled }: {
  form: Form; candidate?: SiteCandidate; change?: (areas: LayoutArea[]) => void; disabled?: boolean
}) {
  const chosen = form.areas ?? candidate?.source?.areas ?? layoutAreas
  const rows = layoutAreas.map(area => ({ area, ...mapping(area, chosen.includes(area), candidate) }))
  return <section className={a.map}>
    <div className={a.head}><h2>对应组件</h2>
      <span className={a.tag}>{candidate ? '映射 ' + rows.filter(row => row.used).length : '已选 ' + chosen.length} 区</span>
    </div>
    <div className={a.options}>
      {rows.map(({ area, used, detail }, i) => {
        const checked = chosen.includes(area)
        return <div key={area} className={a.option} data-skip={candidate ? !used : !checked}>
          <b>{i + 1}</b>
          <div>
            {change ? <label>{areaNames[area]}
              <input type="checkbox" role="switch" checked={checked} disabled={disabled || !!candidate?.source && !candidate.source.areas.includes(area)}
                onChange={() => change(checked ? chosen.filter(key => key !== area) : [...chosen, area])} />
            </label> : <h3>{areaNames[area]}</h3>}
            <small>{detail}</small>
          </div>
        </div>
      })}
      <div className={a.option} data-skip="true">
        <b>3</b><div><h3>联系团队</h3><small>不映射原联系方式。联系页由起步结构决定，内容另填。</small></div>
      </div>
      <div className={a.option} data-skip="true">
        <b>4</b><div><h3>未匹配区域</h3><small>跳过其他组件，不复制原文、原图和标志。</small></div>
      </div>
    </div>
  </section>
}

export function SiteReview({ candidate, form }: { candidate: SiteCandidate; form: Form }) {
  return <>
    <Notice>离线候选有效至 {readableDate(candidate.expires)}。确认后仅创建这一份中文草稿。
      {form.sample && '这是固定虚构简报，会写入示例内容并新建独立企业。'}</Notice>
    {candidate.source && <div className={s.stack}>
      <Authority source={candidate.source} />
      <AreaMapping form={form} candidate={candidate} />
    </div>}
    <LockedFacts />
    <h3>采用后仍需核对</h3>
    <ul>{candidate.unverified.map(item => <li key={item}>{pathLabel(item, candidate.plan)}</li>)}</ul>
  </>
}
