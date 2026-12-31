'use client'

import React, { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { deskTitles, type WorkbenchSite } from '../../../lib/builder/workbench-contract'
import type { DiscoveryTarget, DiscoveryView } from '../../../lib/discovery/contract'
import type { DeskQueue } from '../../../lib/intake/desk-contract'
import type { DiscoveryEdit } from './DiscoveryDialog'
import { discoveryTitles, timestamp, visitorPath, type DiscoveryPoint, type Section } from './discovery-view'
import { language } from './contracts'
import { productWorkspaceHref } from './content-modules'
import { Notice } from './ui'
import a from './management.module.css'
import n from './news-desk.module.css'
import s from './studio.module.css'
import d from './discovery.module.css'

export type OpenSource = (target:DiscoveryTarget|DeskQueue,point:DiscoveryPoint)=>void
type Props = {
  site:WorkbenchSite; view:DiscoveryView; point:DiscoveryPoint; section:Section; locked:boolean
  change:(point:DiscoveryPoint)=>void; edit:(value:DiscoveryEdit)=>void; openSource:OpenSource
}
const filters:Record<Section,Record<string,string>> = {
  issues:{blocking:'阻断',warning:'提醒',open:'未指派'},
  traffic:{}, gaps:{empty:'仍无结果',found:'已有结果'}, queues:{},
  items:{included:'可收录',excluded:'已排除',open:'缺负责人',due:'到期复核',old:'时段内未更新'},
  settings:{active:'已启用',paused:'已停用'},
}
const descriptions:Record<Section,string> = {
  issues:'仅检查本站当前公开版本和已知去向。外链依据已有复查记录，不代表实时访问结果。',
  traffic:'来源为本站当前语言获准的每日汇总。日期按协调世界时统计，缺报的日期和指标不补零。',
  gaps:'来源为当前语言已去敏的零结果词组。低频及敏感词不展示。当前匹配数按最新公开索引和同义词回查。',
  queues:'来源为时段内本站已受理的来件。汇总不分语言，未结案和未分派按读取时的状态统计。',
  items:'按当前语言核对公开版本、规范地址和复核期限。外部搜索引擎收录情况未知。',
  settings:'当前语言的摘要和同义词单独维护。旧链接在本站各语言共用，修改后立即生效。',
}
const empty:Record<Section,string> = {
  issues:'本次在授权范围内未发现问题。',traffic:'当前时段暂无获准的汇总。',gaps:'当前时段没有可展示的零结果词组。',
  queues:'当前时段暂无可查看的汇总。',items:'当前语言暂无可查看的公开内容。',settings:'本站暂未设置旧链接。',
}
const columns:Record<Section,string[]> = {
  issues:['问题与位置','责任人','影响','操作'],traffic:['日期','浏览','搜索','下载'],
  gaps:['零结果词组','发生次数','当前匹配','操作'],queues:['受理渠道','已受理','未结案','未分派'],
  items:['内容与规范地址','责任人','收录范围','操作'],settings:['原地址与去向','方式','状态','操作'],
}
const size = 10
type Row = {
  key:string; title:string; detail?:ReactNode; tags?:string[]; search?:string[]; first:ReactNode; second:ReactNode
  last?:ReactNode; actions?:(point:DiscoveryPoint)=>ReactNode
}

export function DiscoveryResults({site,view,section,point,change,edit,locked,openSource}:Props) {
  const {settings} = view
  const excluded = new Set(settings?.excluded)
  const cutoff = Date.parse(view.checkedAt) - view.days * 86400000
  const focus = useRef<HTMLElement>(null)
  const list = useRef<HTMLElement>(null)
  const options = filters[section]
  const detached = view[section] === null
  function action(title:string,run:()=>void) {
    return <button type="button" className={s.action} disabled={locked} onClick={run}>{title}</button>
  }
  function source(target:DiscoveryTarget|undefined,origin:DiscoveryPoint) {
    if (!target) return
    const {kind,id} = target
    if (kind === 'redirect') {
      if (!id && settings) {
        const alias = settings.aliases[Number(target.path.slice('/aliases/'.length))]
        return alias && action('调整同义词',() => edit({kind:'settings',settings,term:alias.term}))
      }
      const rule = view.redirects?.find(entry => entry.id === id)
      return rule && settings && action('改旧链接',() => edit({kind:'redirect',rule}))
    }
    if (kind === 'products') return site.native.products && !locked &&
      <a href={productWorkspaceHref(site.id, view.locale, id)} target="_blank" rel="noopener noreferrer">产品档案</a>
    if (kind === 'routes' ? !site.intake?.routes : !site.studio) return
    if ((kind === 'settings' || kind === 'navigation') && !site.permissions.configure ||
        (kind === 'technical' || kind === 'links') && !site.permissions[kind] ||
        kind === 'procurement' && !site.permissions[target.path === '/disclosure' ? 'disclosures' : 'procurement'] ||
        kind === 'news' && (!site.news || view.locale === 'en' && !site.news.translate)) return
    return action('定位原处',() => openSource(target,origin))
  }
  function records():Row[] {
    switch (section) {
      case 'issues': return (view.issues ?? []).map(issue => ({
        key:issue.key,title:issue.title,search:[issue.key.slice(0,10),issue.message,issue.location,issue.assignee ?? ''],
        detail:<>{issue.message}<small>编号 {issue.key.slice(0,10)}　·　{issue.location}</small>
          {issue.exception && <small>误报依据　{issue.exception}</small>}</>,
        tags:[issue.blocking ? 'blocking' : 'warning',issue.assignee ? '' : 'open'],
        first:issue.assignee ?? '未指派',
        second:<span className={n.tag} data-warning>{issue.blocking ? '阻断' : '提醒'}</span>,
        actions:origin => <>{source(issue.target,origin)}
          {!!issue.candidates.length && <>
            {action(issue.assignee ? '改派' : '指派',() => edit({kind:'assign',issue}))}
            {!issue.blocking && action('记录误报',() => edit({kind:'exception',issue}))}
          </>}
        </>,
      }))
      case 'traffic': return [...(view.traffic ?? [])].reverse().map(row => ({
        key:row.date,title:row.date,first:row.views ?? '—',second:row.searches ?? '—',last:row.downloads ?? '—',
      }))
      case 'gaps': return (view.gaps ?? []).map(row => ({
        key:row.term,title:row.term,first:row.count,second:row.matches,tags:[row.matches ? 'found' : 'empty'],
        actions:() => settings && action('调整同义词',() => edit({kind:'settings',settings,term:row.term})),
      }))
      case 'queues': return (view.queues ?? []).map(row => ({
        key:row.queue,title:deskTitles[row.queue],first:row.accepted,second:row.pending,last:row.unassigned,
        detail:row.oldest && <small>最早未结案受理日　{row.oldest}</small>,
        actions:origin => row.follow && site.intake?.[row.queue] &&
          action('跟进受理',() => openSource(row.queue,origin)),
      }))
      case 'items': return (view.items ?? []).map(item => {
        const href = visitorPath(item.href,site.slug,view.locale)
        const inherited = settings && !item.included && !excluded.has(item.href)
        const due = item.reviewAt && item.reviewAt < view.checkedAt.slice(0,10)
        const old = Date.parse(item.updatedAt) < cutoff
        return {
          key:item.href,title:item.title,search:[item.href,item.owner ?? ''],
          tags:[item.included ? 'included' : 'excluded',item.owner ? '' : 'open',due ? 'due' : '',old ? 'old' : ''],
          detail:<>
            {href ? <a href={href} target="_blank" rel="noopener noreferrer">{href}</a> : <span>{item.href}</span>}
            <small>更新　{timestamp(item.updatedAt)}{old && '　·　近 ' + view.days + ' 天未更新'}</small>
            {item.reviewAt && <small>{due ? '已到复核日' : '下次复核'}　{item.reviewAt}</small>}
            {item.rationale && <small>依据　{item.rationale}</small>}
            {inherited && <small>主产品已排除，请先恢复主产品收录。</small>}
          </>,
          first:item.owner ?? '待补充',second:item.included ? '可收录' : '已排除',
          actions:origin => <>{source(item.target,origin)}
            {!!item.candidates.length && action('登记复核',() => edit({kind:'review',item}))}
            {settings && !inherited && action(excluded.has(item.href) ? '恢复收录' : '排除收录',
              () => edit({kind:'include',item,settings}))}
          </>,
        }
      })
      case 'settings': return (view.redirects ?? []).map(rule => ({
        key:String(rule.id),title:rule.from || '旧址待更正',search:[rule.to],
        detail:<small>去向　{rule.to || '目标待更正'}</small>,first:rule.statusCode,
        second:rule.active ? '已启用' : '已停用',tags:[rule.active ? 'active' : 'paused'],
        actions:() => settings && action('调整',() => edit({kind:'redirect',rule})),
      }))
    }
  }
  const keyword = point.keyword.trim().toLowerCase()
  const rows = detached ? [] : records().filter(row => (!point.filter || row.tags?.includes(point.filter)) &&
    (!keyword || [row.title,...(row.search ?? [])].some(text => text.toLowerCase().includes(keyword))))
  const pages = Math.max(1,Math.ceil(rows.length / size))
  const page = Math.min(point.page,pages)
  const shown = rows.slice((page-1)*size,page*size)
  const filter = (patch:Partial<DiscoveryPoint>) => change({...point,anchor:undefined,page:1,...patch})
  const numerical = section === 'traffic' || section === 'queues'
  useLayoutEffect(() => {
    if (point.anchor) (focus.current ?? list.current)?.focus()
  },[point.anchor,view])
  return <section className={a.panel + ' ' + n.list} ref={list} tabIndex={-1} aria-label={discoveryTitles[section]}>
    <div className={a.body}>
      <small>{descriptions[section]}</small>
      {section === 'issues' && view.history && !!view.issues?.length &&
        <small>修复前请用“复查并记录”保存问题编号。更正并发布后再次复查，在索引记录中核对关闭结果。</small>}
      {section === 'settings' && settings && <>
        <div className={a.summary}>
          <strong>{language(view.locale)}默认分享摘要</strong>
          <p>{settings.description || '未设置'}</p>
          <small>同义词 {settings.aliases.length} 对　·　已排除 {settings.excluded.length} 个地址</small>
        </div>
        <div className={s.row}>
          <button type="button" disabled={locked} onClick={() => edit({kind:'settings',settings})}>摘要与同义词</button>
          {view.items && <button type="button" disabled={locked} onClick={() =>
            filter({section:'items',keyword:'',filter:''})}>调整收录范围</button>}
          <a target="_blank" rel="noopener noreferrer" href="/sitemap.xml">查看站点地图</a>
        </div>
        <div className={s.split}><h2>旧链接</h2>
          <button type="button" disabled={locked} onClick={() =>
            edit({kind:'redirect',rule:{id:0,from:'',to:'',statusCode:'302',active:true}})}>新增旧链接</button>
        </div>
      </>}
      {detached && <Notice>{section === 'traffic' ? '访问统计' : '零结果词统计'}未接入，当前时段没有可用数据。</Notice>}
    </div>
    {!detached && <>
      {!numerical && <div className={n.tools}>
        <div className={n.query}>
          <Search size={17} aria-hidden/>
          <input type="search" aria-label="筛选当前列表" placeholder={section === 'gaps' ? '搜索词组' :
            section === 'settings' ? '搜索原地址或去向' : '搜索标题、位置或责任人'}
            maxLength={160} autoComplete="off" value={point.keyword} onChange={e => filter({keyword:e.target.value})}/>
        </div>
        <select value={point.filter} aria-label="筛选状态" onChange={e => filter({filter:e.target.value})}>
          <option value="">全部状态</option>
          {Object.entries(options).map(([key,text]) => <option value={key} key={key}>{text}</option>)}
        </select>
        {(point.filter || point.keyword) && action('清除筛选',() => filter({filter:'',keyword:''}))}
      </div>}
      <div className={n.entry + ' ' + n.labels}>{columns[section].map(label => <span key={label}>{label}</span>)}</div>
      {shown.map(row => <article key={row.key} className={n.entry} tabIndex={-1}
        ref={point.anchor === row.key ? focus : undefined}>
        <div className={n.info}><div><h3>{row.title}</h3>{row.detail}</div></div>
        <div className={n.language}>{(numerical || section === 'gaps') &&
          <small className={d.narrow}>{columns[section][1]}</small>}{row.first}</div>
        <div className={n.status}>{(numerical || section === 'gaps') &&
          <small className={d.narrow}>{columns[section][2]} </small>}{row.second}</div>
        <div className={n.actions + ' ' + d.controls}>
          {row.last !== undefined && <span><small className={d.narrow}>{columns[section][3]} </small>{row.last}</span>}
          {row.actions?.({...point,section,page,anchor:row.key})}
        </div>
      </article>)}
      {!shown.length && <p className={a.body} role="status">
        {keyword || point.filter ? '没有符合筛选条件的记录。' : empty[section]}
      </p>}
      <footer className={n.foot}>
        <small>共 {rows.length} 条</small>
        {pages > 1 && <div className={s.row}>
          <button type="button" disabled={page === 1} onClick={() => filter({page:page-1})}>上一页</button>
          <small aria-live="polite">{page} / {pages}</small>
          <button type="button" disabled={page === pages} onClick={() => filter({page:page+1})}>下一页</button>
        </div>}
      </footer>
    </>}
  </section>
}
