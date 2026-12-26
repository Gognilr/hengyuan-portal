import React, { useId } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import type { PublicJournalIssue } from '../../../lib/site/journal'
import { documentLink } from '../../../lib/trust/document-policy'
import { PublicFigure } from '../builder-primitives'
import { isPublicPath, RouteLink } from '../links'
import type { Archive } from './models'

type Props = {
  siteSlug: string
  lang: Locale
  data: Archive
  path: string
  issue?: PublicJournalIssue
  year?: string
}

const serial = (issue: PublicJournalIssue) => 'issue-' + issue.href.split('?')[0].split('/').pop()
const issueLabel = (issue: PublicJournalIssue, en: boolean) => [
  issue.total && (en ? 'No. ' + issue.total : '总第 ' + issue.total + ' 期'),
  issue.year && issue.number && (en ? issue.year + ' · Issue ' + issue.number : issue.year + ' 年 · 第 ' + issue.number + ' 期'),
].filter(Boolean).join(' · ')

function issueCover(item: PublicJournalIssue, en: boolean) {
  const cover = item.cover?.src.startsWith('/api/media/file/') ? item.cover : null
  // A print-like year/number marker stays in the document if the image drops out.
  return <div className="hyr-cover">
    <PublicFigure image={cover} />
    <p><span>{item.journal}</span><span>{issueLabel(item,en)}</span></p>
  </div>
}

function yearHref(path: string, en: boolean, year?: number | null, total?:number | null) {
  const params = new URLSearchParams()
  if (en) params.set('lang', 'en')
  if (year != null) params.set('year', String(year))
  if (total) params.set('total',String(total))
  return path + (params.size ? '?' + params : '')
}

function Years({ root, en, data }: { root: string; en: boolean; data: Archive }) {
  const current = data.filter.kind === 'year' ? data.filter.value : undefined
  const label = en ? 'Browse by year' : '按年份查找'
  const yearId = useId()
  const options = [
    { value: undefined, label: en ? 'All years' : '全部年份' },
    ...data.years.map(value => ({ value, label: String(value) })),
  ]
  const known = data.filter.kind === 'all' || current != null && data.years.includes(current)
  return <div className="hyr-years">
    <form method="get" action={root} className="hyr-serial" aria-label={en ? 'Find by serial number' : '按总期号查找'}>
      {en && <input type="hidden" name="lang" value="en" />}
      <label>{en ? 'Serial number' : '总期号'} <input name="total" type="number" min={1} step={1}
        defaultValue={data.selectedTotal ?? ''} required /></label>
      <button className="hyb-action" type="submit">{en ? 'Find issue' : '查询期次'}</button>
      {data.selectedTotal != null && <a href={yearHref(root,en)}>{en ? 'All issues' : '全部期次'}</a>}
    </form>
    <nav aria-label={en ? 'Year shortcuts' : '年份快捷入口'}>
      {options.map(o => <a key={o.label} href={yearHref(root, en, o.value)}
        aria-current={known && current === o.value ? 'page' : undefined}>{o.label}</a>)}
    </nav>
    <form method="get" action={root} className="hyp-search"
      aria-label={en ? 'Filter journal issues' : '筛选期刊'}>
      {en && <input type="hidden" name="lang" value="en" />}
      <label><span id={yearId}>{label}</span>
        <select name="year" defaultValue={known ? String(current ?? 'all') : ''} aria-labelledby={yearId} required>
          {!known && <option value="" disabled>{en ? 'Select a year' : '请选择年份'}</option>}
          {options.map(o => <option key={o.label} value={o.value ?? 'all'}>{o.label}</option>)}
        </select>
      </label>
      <button className="hyb-action" type="submit">{en ? 'Show issues' : '查看期刊'}</button>
    </form>
  </div>
}

/** The shell owns h1, body/summary and the HTTP status. A missing detail is
 * never replaced with an issue from the directory. */
export function Journal({ siteSlug, path, lang, data, issue, year }: Props) {
  const en = lang === 'en'
  const root = '/sites/' + siteSlug + '/journal'
  const canonical = (item: PublicJournalIssue) => isPublicPath(item.href) &&
    item.href.startsWith(root + '/') && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.href.slice(root.length + 1).split('?')[0]) &&
    item.href === item.href.split('?')[0] + (en ? '?lang=en' : '')

  if (path !== 'journal') {
    if (!issue || !canonical(issue) || issue.href !== yearHref('/sites/' + siteSlug + '/' + path, en)) return null
    const fromYear = issue.year && year === String(issue.year) ? issue.year : undefined
    const files = issue.originals.filter(file => {
      const [endpoint, query] = file.href.split('?')
      const version = new URLSearchParams(query).get('version')
      const id = Number(endpoint.split('/')[3])
      return file.title.trim() && Number.isSafeInteger(id) && id > 0 && version && version.trim() &&
        file.href === documentLink(siteSlug,id,version,lang)
    })
    const back = yearHref(root, en, fromYear,data.selectedTotal) + '#' + serial(issue)
    return <section className="hyb-wrap hyr-section hyr-spread hyr-issue" aria-label={issueLabel(issue, en)}>
      {issueCover(issue, en)}
      <div className="hyr-copy">
        <h2>{issueLabel(issue,en)}</h2>
        <dl className="hyr-facts">
          {issue.journal && <div><dt>{en ? 'Publication' : '刊物名称'}</dt><dd>{issue.journal}</dd></div>}
          {issue.total && <div><dt>{en ? 'Serial number' : '总期号'}</dt><dd>{issue.total}</dd></div>}
          <div><dt>{en ? 'Publication date' : '出版日期'}</dt><dd>{issue.issueDate || (en ? 'Unconfirmed' : '尚未核实')}</dd></div>
        </dl>
        {!!issue.contents?.length && <><h3>{en ? 'Contents' : '本期目录'}</h3>
          <ol>{issue.contents.map((line,i) => <li key={i}>{line}</li>)}</ol></>}
        {files.length ? <ul className="hyr-lines">{files.map(file => <li key={file.href}>
          <a href={file.href}>
            <span>{file.title}</span>
            <span className="hyr-row-meta">{en ? 'Download PDF' : '下载 PDF'} <span aria-hidden="true">↓</span></span>
          </a>
        </li>)}</ul> : <p>{en ? 'No approved file is available for this issue.' : '本期暂无可下载的核准原件。'}</p>}
        {data.archiveAvailable !== false && <RouteLink back link={{ href: back, label: en ? 'Back to issues' : '返回期刊目录' }} />}
      </div>
      {!!issue.reports?.length && <div className="hyr-reports">
        <h2>{en ? 'From the archive' : '往期报道'}</h2>
        <ul className="hyr-lines">{issue.reports.filter(post => isPublicPath(post.href) &&
          post.href.startsWith('/sites/'+siteSlug+'/news/')).map(post =>
          <li key={post.href}><a href={post.href}><time>{post.date}</time><span>{post.title}</span></a></li>)}</ul>
      </div>}
    </section>
  }

  const selected = data.filter.kind === 'year' ? data.filter.value : undefined
  const eligible = data.entries.filter(item => canonical(item) && data.filter.kind !== 'invalid' &&
    (selected == null || selected === item.year))
  const [first, ...other] = eligible
  // Visible numbering may be discontinuous. Never manufacture a "missing" title
  // or make an assertion about the existence of private or withdrawn records.
  const gaps = eligible.some((item, i) => i > 0 && item.number && item.year === eligible[i - 1].year &&
    item.journal === eligible[i-1].journal && (eligible[i - 1].number ?? 0) - item.number > 1)
  const target = (item: PublicJournalIssue) => yearHref(item.href.split('?')[0], en, selected,data.selectedTotal)
  return <section className="hyb-wrap hyr-section hyr-archive" aria-label={en ? 'Issue archive' : '期刊归档'}>
    <Years root={root} en={en} data={data} />
    {!first ? <div className="hyr-copy" role="status">
      <p>{data.filter.kind === 'invalid' ? (en ? 'Select a valid year.' : '请选择有效年份。')
        : data.selectedTotal !== undefined ? (en ? 'No matching public issue.' : '没有匹配的公开期次。')
        : selected ? (en ? 'No public issues for this year.' : '该年份暂无公开期刊。')
          : (en ? 'No issues have been published yet.' : '暂无公开期刊。')}</p>
      {data.filter.kind !== 'all' && <RouteLink link={{
        href: yearHref(root, en), label: en ? 'Show all years' : '查看全部年份',
      }} />}
    </div> : <>
      <article id={serial(first)} tabIndex={-1} className="hyr-spread">
        <div className="hyr-copy">
          <p className="hyp-eyebrow">{[first.journal,issueLabel(first,en)].filter(Boolean).join(' · ')}</p>
          <h2>{first.title}</h2>
          {first.summary && <p>{first.summary}</p>}
          <RouteLink action link={{ href: target(first), label: en ? 'Read issue' : '阅读本期' }} />
        </div>
        {issueCover(first, en)}
      </article>
      {other.length > 0 && <div className="hyr-copy">
        <h2>{en ? 'Earlier issues' : '往期目录'}</h2>
        {gaps && <p>{en ? 'Only public issues are shown. Issue numbers may not be consecutive.'
          : '目录只收录公开期次，期号可能不连续。'}</p>}
        <ol className="hyr-lines">{other.map(item =>
          <li key={item.href} id={serial(item)} tabIndex={-1}>
            <a href={target(item)}><span className="hyr-number">{issueLabel(item, en)}</span>
              <span>{item.title}</span><span aria-hidden="true">→</span></a>
          </li>)}</ol>
      </div>}
    </>}
  </section>
}
