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
  if (!isPublicPath(notice.href) || !/^\/sites\/[a-z0-9-]+\/news\/$/.test(prefix) ||
    notice.href !== notice.href.split('?')[0] + (en ? '?lang=en' : '')) return null
  return <section className="hyb-wrap hyr-section hyr-notice" aria-label={heading}>
    <h2>{heading}</h2>
    <dl>
      <div><dt>{en ? 'Notice reference' : '公告编号'}</dt>
        <dd className="hyr-number">{notice.noticeCode || missing}</dd></div>
      <div><dt>{en ? 'Stage' : '阶段'}</dt>
        <dd>{notice.stage ? stageLabels[notice.stage][lang] : missing}</dd></div>
      <div><dt>{en ? 'Deadline' : '截止时间'}</dt>
        <dd>{deadline.state === 'provided' ?
          <time dateTime={deadline.value}>{deadline.value.replace('T', ' ')}</time>
          : deadline.state === 'unknown' ? (en ? 'Awaiting confirmation' : '待核实') : missing}</dd></div>
    </dl>
    {!disclosure && related && isPublicPath(related.href) && related.href.startsWith(prefix) &&
      related.href === related.href.split('?')[0] + (en ? '?lang=en' : '') &&
      <RouteLink link={{ href: related.href, label: (related.kind === 'origin'
        ? (en ? 'Original notice: ' : '原招标公告：') : (en ? 'Award notice: ' : '结果公示：')) + related.title }} />}
  </section>
}
