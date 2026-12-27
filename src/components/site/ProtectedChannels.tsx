import React from 'react'
import type { Site } from '@/payload-types'
import type { BrandKey } from '@/lib/design/brand-assets'
import type { Locale } from '@/lib/design/public-model'
import type { ProtectedQueue, PublicProtected } from '@/lib/intake/protected-contract'
import { publicProtected } from '@/lib/intake/protected-public'
import { getSitePage, getSiteRedirect } from '@/lib/portal-data'
import { getPublicSitePage } from '@/lib/site/queries'
import { ProtectedForm } from './ProtectedForm'
import { Eyebrow, Icon } from './group-d/HomeParts'
import './group-d/services.css'
import s from './ProtectedChannels.module.css'

const queues: readonly ProtectedQueue[] = ['complaint', 'report']
const titles = {
  complaint: { zh:'投诉建议', en:'Complaints and suggestions' },
  report: { zh:'违规举报', en:'Report misconduct' },
}

// A directory or supplier page may link to a published contact page. Neither
// its own intake nor the regular department list can open a protected queue.
export async function protectedChannels(site: Site, lang: Locale, fromDirectory: boolean) {
  const channels = (await Promise.all(queues.map(queue => publicProtected(Number(site.id),lang,queue))))
    .filter((channel, index): channel is PublicProtected => channel !== null && channel.queue === queues[index]
      && channel.locale === lang && (channel.open || !!channel.guidance.trim()))
  if (!fromDirectory || !channels.length) return channels
  if (await getSiteRedirect(site.id,'/contact',site,lang)) return []
  if (site.designVersion === 'v1') {
    const contact = await getPublicSitePage(site.slug,'contact',lang)
    return contact?.page.pageRole === 'contact' && !contact.page.state ? channels : []
  }
  const page = await getSitePage(site.id,'contact',lang,undefined,site.slug,true)
  return page?.slug === 'contact' && page.title?.trim() && !page.isHome && page.pageRole !== 'home' ? channels : []
}

export function protectedLinks(channels: readonly PublicProtected[], path: string, selected?: ProtectedQueue) {
  if (!channels.length) return null
  return <nav className={selected ? s.tabs : s.links}
    aria-label={channels[0].locale === 'en' ? 'Feedback channels' : '反馈渠道'}>
    {channels.map(({queue,locale}) => <a key={queue} href={path + '#' + queue}
      aria-current={selected === queue ? 'page' : undefined}>{titles[queue][locale]}</a>)}
  </nav>
}

// R14 股份 GD67、GD68。通用说明沿用原稿，接收方、范围和联系办法仅来自本站核准内容。
function Preparation({report, en}: {report: boolean; en: boolean}) {
  const steps = report ? [
    [en ? 'Check the matter' : '核对事项', en ? 'Check whether the issue is misconduct or a product or service problem.'
      : '区分普通产品或服务问题与违规行为，确认事项属于受理范围。'],
    [en ? 'Organise the facts' : '整理事实', en ? 'Give dates and facts. Distinguish what you witnessed from what needs verification.'
      : '说明相关时间、事项和事实经过，区分亲历情况与尚待核实的信息。'],
    [en ? 'Confirm the recipient' : '确认接收方', en ? 'Check the receiving channel and required materials against the notice.'
      : '按受理公告核实接收渠道和所需材料。'],
  ] : [
    [en ? 'Product or service' : '相关业务', en ? 'Identify the business unit, product or service.'
      : '先说明业务单位、产品或服务名称，方便核对事项。'],
    [en ? 'What happened' : '事情经过', en ? 'Describe the issue and any previous contact in order of occurrence.'
      : '按时间顺序简述您遇到的问题和已经沟通的情况。'],
    [en ? 'What you would like us to do' : '希望的处理方式', en ? 'State what needs checking or improving. You need not send full contracts or ID documents at first contact.'
      : '说明需要核实的内容或改进建议，无需在初次联系时发送完整合同或个人证件。'],
  ]
  return <section className={s.split+' sv-preparation'}>
    <div>
      <p className={s.kicker}>{report ? 'BEFORE REPORTING' : 'WHAT TO INCLUDE'}</p>
      <h2>{report ? (en ? 'Before reporting' : '提交前请核实') : (en ? 'How to describe the issue' : '如何说明问题')}</h2>
    </div>
    <ol className={s.steps}>{steps.map(([title, description], i) => <li key={title}>
      <span aria-hidden="true">0{i + 1}</span><div><h3>{title}</h3><p>{description}</p></div>
    </li>)}</ol>
  </section>
}

function Related({ channel, other, privacyHref }: { channel: PublicProtected; other?: PublicProtected; privacyHref?:string }) {
  const en = channel.locale === 'en'
  const report = channel.queue === 'report'
  if (!report && !other && !privacyHref) return null
  return <section className={s.related}>
    <div className={s.split}>
      <div>
        <p className={s.kicker}>{report || !other ? 'RELATED SERVICES' : 'SEPARATE CHANNEL'}</p>
        <h2>{report || !other ? (en ? 'Related services' : '其他事项') : (en ? 'Suspected misconduct?' : '涉及违规行为？')}</h2>
      </div>
      <div>
        {other && (report ? <a className={s.cross} href="#complaint">
          <span aria-hidden="true">01</span>
          <div><h3>{titles.complaint[channel.locale]}</h3>
            <p>{en ? 'For product or service issues' : '反馈一般产品与服务问题'}</p>
          </div>
        </a> : <>
          <p>{en ? 'Please check the separate reporting notice and follow its instructions.'
            : '请查阅单独的受理公告，按其中列明的方式联系。'}</p>
          <a className={s.action} href="#report">{en ? 'View reporting channel' : '查看违规举报'}<Icon/></a>
        </>)}
        {privacyHref ? (report ? <a className={s.cross} href={privacyHref}>
          <span aria-hidden="true">{other ? '02' : '01'}</span>
          <div><h3>{en ? 'Privacy notice' : '隐私说明'}</h3>
            <p>{en ? 'How information is used' : '了解资料与个人信息的使用范围'}</p>
          </div>
        </a> : <a className="sv-privacy-link" href={privacyHref}>{en ? 'Privacy notice' : '隐私说明'}<Icon type="arrow"/></a>)
          : <details className={s.privacy}>
          <summary>{en ? 'Privacy notice' : '隐私说明'}</summary>
          <p className={s.prose}>{channel.notice}</p>
        </details>}
      </div>
    </div>
  </section>
}

// Only the current approved guidance may describe a receiving office or the
// scope of a report. Preserve each published line without inventing a URL.
function Guidance({channel}:{channel:PublicProtected}) {
  const report = channel.queue === 'report'
  const [first,...lines] = channel.guidance.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  return <div className="gd-site">
    <section className={'gd-services sv-guidance pad night'+(report ? ' sv-report' : '')}>
      <article>
        <Eyebrow>{report ? 'OFFICIAL NOTICE' : 'SERVICE FEEDBACK'}</Eyebrow>
        <h2>{report ? '先核对受理公告' : '反馈产品或服务问题'}</h2>
        <p>{first}</p>
      </article>
      {!!lines.length && <aside>{lines.map((line,i) => <div key={i}>
        {report && <em>{String(i+1).padStart(2,'0')}</em>}{line}
        {report && <svg viewBox="0 0 20 20" className="star" fill="currentColor" aria-hidden="true">
          <path d="M10 0C11 8 12 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z"/>
        </svg>}
      </div>)}</aside>}
    </section>
  </div>
}

export function ProtectedPanels({ siteId, siteSlug, lang, channels, legacy, brand, privacyHref }: {
  siteId: number; siteSlug: string; lang: Locale; channels: readonly PublicProtected[]; legacy?: boolean; brand?: BrandKey
  privacyHref?:string
}) {
  const en = lang === 'en'
  return <>{queues.map(queue => {
    const channel = channels.find(item => item.queue === queue && item.locale === lang)
    const report = queue === 'report'
    // Reserve even a withdrawn fragment. An old direct link must never show
    // the business enquiry form as the destination for a report.
    if (!channel) return <div key={queue} className={s.panel} id={queue} tabIndex={-1} data-legacy={legacy}>
      <p className={s.unavailable} role="status">{en ? 'This content is unavailable.' : '内容已撤回或暂不可用。'}</p>
    </div>
    const group = brand === 'group'
    return <article key={queue} id={queue} tabIndex={-1} className={s.panel} data-legacy={legacy} data-design={brand}
      data-group-design={group ? report ? 'GD68' : 'GD67' : undefined}>
      <header className={s.head}>
        <div className={s.inner}>
          {group && <p className={s.kicker}>{report ? 'REPORT MISCONDUCT' : 'SERVICE FEEDBACK'}</p>}
          <h1>{titles[queue][lang]}</h1>
          {channel.open && <p className={s.lead}>{!group || report ? channel.purpose :
            en ? 'If a product or service did not meet your expectations, describe the problem and what you would like resolved.'
              : '如果产品或服务体验未达预期，您可以说明遇到的问题和希望解决的事项。'}</p>}
        </div>
      </header>
      <div className={s.bar}>{protectedLinks(channels,'',queue)}</div>
      {group && channel.open && !report && <Preparation report={false} en={en} />}
      {channel.guidance && (group && !en ? <Guidance channel={channel}/> : <section className={s.guidance}>
        <div className={s.inner}>
          {group && <p className={s.kicker}>{report ? 'OFFICIAL NOTICE' : 'SERVICE FEEDBACK'}</p>}
          <h2>{report ? (en ? 'Check the official notice first' : '先核对受理公告') :
            (en ? 'Product or service feedback' : '反馈产品或服务问题')}</h2>
          <p className={s.prose}>{channel.guidance}</p>
        </div>
      </section>)}
      {group && channel.open && report && <Preparation report en={en} />}
      {channel.open && <ProtectedForm key={[siteId,siteSlug,lang,queue,channel.version].join(':')}
        siteId={Number(siteId)} siteSlug={siteSlug} channel={channel} />}
      {group && channel.open && <Related channel={channel} privacyHref={privacyHref}
        other={channels.find(item => item.queue !== queue && item.locale === lang)} />}
    </article>
  })}</>
}
