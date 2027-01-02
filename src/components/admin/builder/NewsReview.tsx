'use client'

import React, { useEffect, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import {
  defaultNewsRules, newsDay, type NewsCheck, type NewsCommand, type NewsEntry, type NewsLibrary,
  type NewsLocale, type NewsOperation,
} from '../../../lib/builder/news-contract'
import type { ScheduleTarget } from '../../../lib/builder/schedule-contract'
import { groupStoryCover } from '../../../lib/site/group-news'
import { carbonStoryCover } from '../../../lib/site/carbon-stories'
import { ruilaiStoryCover } from '../../../lib/site/ruilai-news'
import { NewsArticle, NewsPreviewDialog } from './NewsEditor'
import { newsRows, NewsShelf } from './NewsDisplay'
import { ScheduleDialog, scheduleTime, type ScheduleTime } from './ReleaseSchedule'
import { baseOf, fieldNames, labels, languageName, names, newsDeadline, newsExpired, textFields, type NewsWrite } from './news-reader'
import type { SiteContext } from './contracts'
import { Dialog, Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import c from './candidate-comparison.module.css'
import n from './news-desk.module.css'
import r from './news-review.module.css'

type Props = {
  site:SiteContext; library:NewsLibrary; entry?:NewsEntry; locked:boolean; language?:NewsLocale
  operation:NewsOperation; change:(operation:NewsOperation) => void; back:() => void
  check:(command:Extract<NewsCommand,{action:'check'}>) => Promise<NewsCheck|undefined>
  write:(command:NewsWrite) => void
  schedule:(target:ScheduleTarget,time:ScheduleTime) => void
}
const instructions = {
  publish:'只公开已核对的语言。列表、推荐、分享和站内搜索随之更新。',
  submit:'仅提交当前版本和所选语言，公开内容保持不变。',
  withdraw:'撤回全部已公开语言和关联推荐。恢复后须重新发布。',
  publishRules:'只发布本站资讯区展示规则，未发布的稿件不随之公开。',
}
function languages(entry:NewsEntry|undefined,operation:NewsOperation,language?:NewsLocale):NewsLocale[][] {
  if (!entry) return [[]]
  if (operation === 'withdraw') return [entry.published]
  if (entry.submitted.length) return [entry.submitted]
  const english = entry.translationState === 'checked' && !!entry.translation
  const options:NewsLocale[][] = []
  if (operation === 'publish' || entry.edit) {
    options.push(['zh'])
    if (english) options.push(['zh','en'])
  }
  if (english && entry.canPublishEnglish && (operation === 'publish' || entry.translate)) options.push(['en'])
  if (language === 'en') options.reverse()
  return options
}

export function NewsReview({site,library,entry,locked,operation,language,check,write,schedule,change,back}:Props) {
  const options = languages(entry,operation,language)
  const [index,setIndex] = useState(0)
  const locales = options[index] ?? []
  const [locale,setLocale] = useState<NewsLocale>(locales[0] ?? 'zh')
  const [candidate,setCandidate] = useState<NewsCheck>()
  const [expired,setExpired] = useState(false)
  const [confirm,setConfirm] = useState<'now'|'schedule'|false>(false)
  const [phone,setPhone] = useState(false)
  const [expanded,setExpanded] = useState<'current'|'next'>()
  const [returnPath,setReturnPath] = useState('')
  const [reason,setReason] = useState('')
  const display = operation === 'publishRules'
  const withdraw = operation === 'withdraw'
  const submit = operation === 'submit'
  const elapsed = newsExpired(entry)
  const canPlan = display ? library.publishRules :
    operation === 'publish' && entry?.publish && (!elapsed || locales.includes('zh'))
  const deadline = operation === 'publish' ? newsDeadline(entry) : undefined
  const needsPublisher = deadline && locales.includes('zh') && !(entry?.canExpire ?? entry?.withdraw)
  const future = operation === 'publish' && !!entry && entry.draft.publishedAt > newsDay()
  const mustSchedule = future || operation === 'publish' && elapsed
  const base = baseOf(library,entry,display)
  const checked = candidate && !expired
  const fields = candidate?.fields ?? []
  const changes = fields.filter(row => row.before !== row.after).length
  const current = elapsed ? undefined : locale === 'en' ? entry?.liveTranslation : entry?.live
  const next = withdraw ? undefined : locale === 'en' ? entry?.translation : entry?.draft
  function cover(live:boolean) {
    const url = live ? entry?.live?.coverUrl : entry?.coverUrl
    if (!entry || (!library.groupDesign && !library.carbonDesign && !library.ruilaiDesign) || locale !== 'en') return url
    if (live) return entry.liveEnglishCoverUrl
    if (entry.draft.cover) return url
    const artwork = library.ruilaiDesign ? ruilaiStoryCover : library.carbonDesign ? carbonStoryCover : groupStoryCover
    const article = {slug:entry.draft.slug,category:entry.draft.category,newsSource:next?.source}
    return next && artwork(article,locale)?.src
  }
  const liveDate = entry?.live?.eventDate ?? fields.find(field => field.path === '/eventDate')?.before
  const active = library.activeRules ?? defaultNewsRules
  const canReturn = !!entry?.submitted.length && entry.publish && !withdraw
  const canSubmit = entry && !entry.submitted.length && (entry.edit ||
    entry.translate && entry.canPublishEnglish && entry.translationState === 'checked')
  const scope = display ? '资讯区展示规则' : '仅这篇新闻'
  useEffect(() => {
    if (!candidate) return
    const expires = Math.min(Date.parse(candidate.expiresAt),deadline && !elapsed ? Date.parse(deadline) : Infinity)
    function expire() {
      if (expires <= Date.now()) {setExpired(true);setConfirm(false)}
    }
    const timer = setTimeout(expire,Math.max(0,expires-Date.now()))
    document.addEventListener('visibilitychange',expire)
    return () => {clearTimeout(timer);document.removeEventListener('visibilitychange',expire)}
  },[candidate,deadline,elapsed])
  async function prepare() {
    setCandidate(undefined);setExpired(false)
    const result = await check({...base,action:'check',operation,locales})
    if (result) {
      setCandidate(result)
      setExpired(Date.parse(result.expiresAt) <= Date.now())
    }
  }
  function commit(time?:ScheduleTime) {
    if (!candidate || locked || expired || confirm !== (time ? 'schedule' : 'now') || !time && mustSchedule) return
    setConfirm(false)
    if (Date.parse(candidate.expiresAt) <= Date.now() || deadline && !elapsed && newsExpired(entry)) {
      setExpired(true);return
    }
    setCandidate(undefined)
    if (time) {
      if (canPlan && !needsPublisher && (operation === 'publish' || operation === 'publishRules')) {
        schedule({...base,action:operation,locales,revisionSet:candidate.revisionSet},time)
      }
    } else write({...base,action:operation,locales,revisionSet:candidate.revisionSet})
  }
  function frame(live:boolean) {
    if (display) {
      const rules = live ? active : library.rules
      if (live && !library.activeRules) return <span className={c.empty}>当前跟随页面展示规则</span>
      return <div className={r.mini}><NewsShelf rules={rules} rows={newsRows(library,rules,'live')} device={phone ? 'phone' : 'desktop'}/></div>
    }
    const text = live ? current : next
    if (!text || !entry) return <span className={c.empty}>
      {live ? elapsed && entry?.live ? '已到期，停止公开' : '此语言尚未公开' : '撤回后停止展示'}
    </span>
    return <div className={r.mini} data-phone={phone}><NewsArticle site={site} locale={locale} text={text}
      body={live ? entry.live?.body : entry.draft.body} covers={library.covers}
      date={live ? entry.live?.publishedAt.slice(0,10) ?? '' : entry.draft.publishedAt}
      eventDate={live ? liveDate : entry.draft.eventDate}
      cover={cover(live)}/></div>
  }
  const expandedText = expanded === 'current' ? current : next
  const summary = confirm && <>
    <strong>{site.name} · {entry?.draft.title ?? scope} · v{base.baseRevision}</strong>
    {!!locales.length && <p>涉及语言　{names(locales)}</p>}
    <Notice tone={withdraw ? 'warning' : 'info'}>{instructions[operation]}</Notice>
  </>
  return <div className={r.grid}>
    <section className={c.compare} aria-label="公开前后对比">
      <header className={c.heading}>
        <div><h2>{display ? '首页 · 新闻中心' : entry?.draft.title || '新闻原稿'}</h2>
          {candidate && <span className={c.count}>{changes} 处修改</span>}
        </div>
        <div className={c.switcher} role="group" aria-label="对比设备">
          <button type="button" aria-label="电脑" aria-pressed={!phone} onClick={() => setPhone(false)}><SymbolIcon name="desktop_windows"/><span>电脑</span></button>
          <button type="button" aria-label="手机" aria-pressed={phone} onClick={() => setPhone(true)}><SymbolIcon name="smartphone"/><span>手机</span></button>
        </div>
      </header>
      {locales.length > 1 && <div className={s.row} role="group" aria-label="对照语言">
        {locales.map(lang => <button type="button" key={lang} className={s.action} aria-pressed={lang === locale}
          onClick={() => setLocale(lang)}>{languageName(lang)}</button>)}
      </div>}
      <div className={c.pair}>
        <section><div className={c.caption}><b>当前公开</b>
          {current && <button type="button" aria-label="查看当前公开正文" onClick={() => setExpanded('current')}><SymbolIcon name="visibility"/></button>}
        </div><div className={c.shot}>{frame(true)}</div></section>
        <section data-version="draft"><div className={c.caption}>
          <b>{withdraw ? '撤回后' : '本次草稿'}<span className={c.version}>v{base.baseRevision}</span></b>
          {next && <button type="button" aria-label="查看本次草稿正文" onClick={() => setExpanded('next')}><SymbolIcon name="visibility"/></button>}
        </div><div className={c.shot}>{frame(false)}</div></section>
      </div>
      {candidate ? <div className={c.matrix} role="table" aria-label="逐字段核对">
        {fields.map(field => <div className={c.record + ' ' + r.record} role="row" key={field.path + field.locale}>
          <div role="rowheader"><SymbolIcon name="format_align_left"/>
            {field.locale !== 'shared' && languageName(field.locale)}{field.label}
          </div>
          <span role="cell" aria-label={'当前公开，' + (field.before || '空')}>{field.before || '（空）'}</span>
          <strong role="cell" aria-label={'本次内容，' + (field.after || '空')} data-unchanged={field.before === field.after}>
            {field.after || '（空）'}
          </strong>
        </div>)}
      </div> : <p className={c.pending}>选定范围并开始检查后，逐项核对公开前后的差异。</p>}
      <footer className={c.footer}><span><SymbolIcon name="check_circle"/>已保存</span>
        <div><button type="button" className={c.edit} disabled={locked} onClick={back}>返回编辑</button>
          {next && <button type="button" onClick={() => setExpanded('next')}><SymbolIcon name="visibility"/>完整预览</button>}
        </div>
      </footer>
    </section>
    <div className={r.side}>
      <section className={a.panel}>
        <div className={n.head}><h2>{submit ? '提交范围' : withdraw ? '撤回范围' : '发布范围'}</h2></div>
        <div className={r.scope}>
          <div className={r.identity}><b>{site.name}</b><small>/sites/{site.slug}</small></div>
          <div className={r.key}><span>操作对象</span><b>{scope}</b></div>
          {!display && <div className={r.key}><span>涉及语言</span>
            {options.length > 1 ? <select aria-label="涉及语言" disabled={locked} value={index} onChange={e => {
              const choice = Number(e.target.value)
              setIndex(choice);setLocale(options[choice][0]);setCandidate(undefined);setExpired(false)
            }}>
              {options.map((option,i) => <option key={i} value={i}>{names(option)}</option>)}
            </select> : <b>{names(locales)}</b>}
          </div>}
          <div className={r.key}><span>保留原样</span><b>{display ? '稿件正文、导航、外观' : '其他稿件、展示规则'}</b></div>
          {candidate && <div className={r.ranking}>
            <small>当前推荐顺序</small><p>{candidate.before.join('、') || '无可用稿件'}</p>
            <small>{submit ? '按此稿发布后' : '操作后'}推荐顺序</small><p>{candidate.after.join('、') || '收起整个楼层'}</p>
          </div>}
        </div>
      </section>
      <section className={a.panel}>
        <div className={n.head}><h2>{labels[operation]}前核对</h2></div>
        <div className={r.checks}>
          <Notice tone={expired || withdraw ? 'warning' : 'info'}>
            {expired ? '本次检查已到期，请重新检查。' : instructions[operation]}
          </Notice>
          {entry && library.bilingual && !withdraw && !locales.includes('en') &&
            !entry.canPublishEnglish && <small>中文变化后，旧英文入口将暂停展示。</small>}
          {future && <small>刊发日尚未到，完成检查后可安排定时发布。</small>}
          {deadline && <small>整稿截止　{scheduleTime(deadline)}（北京时间）。
            {elapsed ? '已到期，续期请核对中文原稿并重新设置截止时间。' : '立即发布或单独发布英文均沿用原截止时间。'}</small>}
          {needsPublisher && <small>中文重新排期需由有整稿撤回权限的发布人指定新截止时间。</small>}
          {checked ? <>
            <button type="button" disabled={locked || mustSchedule} className={withdraw ? s.danger : mustSchedule ? '' : s.primary}
              onClick={() => setConfirm('now')}>{labels[operation]}</button>
            {canPlan && !needsPublisher && <button type="button" disabled={locked} className={mustSchedule ? s.primary : ''}
              onClick={() => setConfirm('schedule')}>定时发布</button>}
          </> :
            <button type="button" className={s.primary} disabled={locked || !options.length} onClick={() => void prepare()}>
              {expired ? '重新检查' : submit ? '开始提交检查' : withdraw ? '开始撤回检查' : '开始发布检查'}
            </button>}
          {canReturn && <button type="button" disabled={locked} onClick={() => {
            setReason('');setReturnPath('/' + locales[0] + '/title')
          }}>退回修改</button>}
          {operation === 'publish' && canSubmit &&
            <button type="button" disabled={locked} onClick={() => change('submit')}>交他人核对</button>}
          {submit && entry?.publish && <button type="button" disabled={locked} onClick={() => change('publish')}>自行核对并发布</button>}
        </div>
      </section>
    </div>
    {expanded && expandedText && entry && <NewsPreviewDialog site={site} text={expandedText} locale={locale}
      body={expanded==='current' ? entry.live?.body : entry.draft.body} covers={library.covers}
      live={expanded === 'current'} date={expanded === 'current' ? entry.live?.publishedAt.slice(0,10) ?? '' : entry.draft.publishedAt}
      eventDate={expanded === 'current' ? liveDate : entry.draft.eventDate}
      cover={cover(expanded === 'current')} close={() => setExpanded(undefined)}/>}
    {confirm === 'schedule' && checked && canPlan && <ScheduleDialog locked={locked}
      news={operation === 'publish' && entry ? {entry,chinese:locales.includes('zh')} : undefined}
      close={() => setConfirm(false)} submit={commit}>{summary}</ScheduleDialog>}
    {confirm === 'now' && checked && <Dialog title={'确认' + labels[operation]} close={() => setConfirm(false)}>
      {summary}
      {deadline && <p>整稿仍将于北京时间 {scheduleTime(deadline)} 停止公开。</p>}
      <div className={s.row}>
        <button type="button" onClick={() => setConfirm(false)}>返回核对</button>
        <button type="button" className={withdraw ? s.danger : s.primary} onClick={() => commit()} disabled={locked || mustSchedule}>确认{labels[operation]}</button>
      </div>
    </Dialog>}
    {canReturn && returnPath && <Dialog title="退回修改" close={() => setReturnPath('')}>
      <label>问题字段<select value={returnPath} onChange={e => setReturnPath(e.target.value)}>
        {locales.flatMap(lang => fieldNames.map(name => <option key={lang + name} value={'/' + lang + '/' + name}>
          {languageName(lang)}{textFields[name]}
        </option>))}
        {locales.includes('zh') && <option value="/zh/body">稿件类型、正文配图及原文链接</option>}
      </select></label>
      <label>退回原因<textarea value={reason} maxLength={500} onChange={e => setReason(e.target.value)}/></label>
      <button type="button" className={s.primary} disabled={locked || !reason.trim()} onClick={() => {
        write({...base,action:'return',path:returnPath,reason:reason.trim()});setReturnPath('')
      }}>确认退回</button>
    </Dialog>}
  </div>
}
