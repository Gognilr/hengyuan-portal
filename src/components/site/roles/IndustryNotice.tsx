import React from 'react'
import { isPublicPath, RouteLink } from '../links'
import type { IndustryNoticeProps } from './models'

const stageLabels = {
  bidding: { zh: '招标 / 询比', en: 'Bidding / quotation' },
  awarded: { zh: '中标 / 成交结果公示', en: 'Award notice' },
  compliance: { zh: '环评 / 合规信息披露', en: 'Environmental / compliance disclosure' },
  closed: { zh: '已截止归档', en: 'Closed' },
} as const

/** Dates retain the stored precision and offset. Never substitute a publication
 * date, browser-local time zone, or today's date for a missing deadline. */
export function IndustryNotice({ lang, notice }: IndustryNoticeProps) {
  if (notice.state !== 'available') return null
  const en = lang === 'en'
  const { deadline, related } = notice
  const missing = en ? 'Not provided' : '未提供'
  const disclosure = notice.kind === 'disclosure'
  const heading = disclosure ? (en ? 'Disclosure details' : '公示信息') : (en ? 'Procurement details' : '招采信息')
  const prefix = notice.href.slice(0, notice.href.lastIndexOf('/') + 1)
  const local = (href:string) => isPublicPath(href) && href.startsWith(prefix) &&
    href === href.split('?')[0] + (en ? '?lang=en' : '')
  if (!isPublicPath(notice.href) || !/^\/sites\/[a-z0-9-]+\/news\/$/.test(prefix) ||
    notice.href !== notice.href.split('?')[0] + (en ? '?lang=en' : '')) return null
  return <section className="hyb-wrap hyr-section hyr-notice" aria-label={heading}>
    <h2>{heading}</h2>
    <dl>
      <div><dt>{en ? 'Notice reference' : '公告编号'}</dt>
        <dd className="hyr-number">{notice.noticeCode || missing}</dd></div>
      {!notice.archived && <div><dt>{en ? 'Stage' : '阶段'}</dt>
        <dd>{notice.stage ? stageLabels[notice.stage][lang] : missing}</dd></div>}
      {!notice.archived && <div><dt>{en ? 'Deadline' : '截止时间'}</dt>
        <dd>{deadline.state === 'provided' ?
          <time dateTime={deadline.value}>{deadline.value.endsWith('Z') ?
            new Date(Date.parse(deadline.value)+8*3600000).toISOString().slice(0,19).replace('T',' ')+(en?' UTC+8':' 北京时间') :
            deadline.value.replace('T', ' ')}</time>
          : deadline.state === 'unknown' ? (en ? 'Awaiting confirmation' : '待核实') : missing}</dd></div>}
    </dl>
    {notice.archived && <p>{en ? 'Archived' : '已归档'}</p>}
    {!disclosure && related && [related,...(notice.moreResults ?? [])].map(row => local(row.href) &&
      <RouteLink key={row.href} link={{ href: row.href, label: (row.kind === 'origin'
        ? (en ? 'Original notice: ' : '原招标公告：') : (en ? 'Award notice: ' : '结果公示：')) + row.title }} />)}
    {notice.correction && <p>{en ? 'Correction: ' : '更正说明：'}{notice.correction}</p>}
    {notice.changes?.map(row => local(row.href) && <RouteLink key={row.href} link={{href:row.href,
      label:(row.original ? (en ? 'Original: ' : '原文：') : (en ? 'Correction: ' : '更正公告：')) + row.title}} />)}
  </section>
}
