import React, { useId } from 'react'
import type { Locale } from '../../../lib/design/public-model'
import type { PublicJournalIssue } from '../../../lib/site/journal'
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

const serial = (issue: PublicJournalIssue) => 'issue-' + issue.year + '-' + issue.number
const issueLabel = (issue: PublicJournalIssue, en: boolean) =>
  en ? issue.year + ' · Issue ' + issue.number : issue.year + ' 年 · 第 ' + issue.number + ' 期'

function issueCover(item: PublicJournalIssue, en: boolean) {
  const cover = item.cover?.src.startsWith('/api/media/file/') ? item.cover : null
  // A print-like year/number marker stays in the document if the image drops out.
  return <div className="hyr-cover">
    <PublicFigure image={cover} />
    <p><span>{item.year}</span><span>{en ? 'Issue ' : '第 '}{item.number}{en ? '' : ' 期'}</span></p>
  </div>
}

function yearHref(path: string, en: boolean, year?: number) {
  const params = new URLSearchParams()
  if (en) params.set('lang', 'en')
  if (year != null) params.set('year', String(year))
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
    const fromYear = year === String(issue.year) ? issue.year : undefined
    const files = issue.originals.filter(file => {
      const [endpoint, query] = file.href.split('?')
      return file.title.trim() && /^\/api\/documents\/[1-9]\d*\/download$/.test(endpoint) &&
        query === 'site=' + siteSlug && file.href === endpoint + '?' + query
    })
    const back = yearHref(root, en, fromYear) + '#' + serial(issue)
    return <section className="hyb-wrap hyr-section hyr-spread" aria-label={issueLabel(issue, en)}>
      {issueCover(issue, en)}
      <div className="hyr-copy">
        <h2>{en ? 'Original documents' : '本期原件'}</h2>
        {files.length ? <ul className="hyr-lines">{files.map(file => <li key={file.href}>
          <a href={file.href}>
            <span>{file.title}</span>
            <span className="hyr-row-meta">{en ? 'Download PDF' : '下载 PDF'} <span aria-hidden="true">↓</span></span>
          </a>
        </li>)}</ul> : <p>{en ? 'No approved file is available for this issue.' : '本期暂无可下载的核准原件。'}</p>}
        <RouteLink back link={{ href: back, label: en ? 'Back to issues' : '返回期刊目录' }} />
      </div>
    </section>
  }

  const selected = data.filter.kind === 'year' ? data.filter.value : undefined
  const eligible = data.entries.filter(item => canonical(item) && data.filter.kind !== 'invalid' &&
    (selected == null || selected === item.year))
  const [first, ...other] = eligible
  // Visible numbering may be discontinuous. Never manufacture a "missing" title
  // or make an assertion about the existence of private or withdrawn records.
  const gaps = eligible.some((item, i) => i > 0 && item.year === eligible[i - 1].year &&
    eligible[i - 1].number - item.number > 1)
  const target = (item: PublicJournalIssue) => yearHref(item.href.split('?')[0], en, selected)
  return <section className="hyb-wrap hyr-section hyr-archive" aria-label={en ? 'Issue archive' : '期刊归档'}>
    {!!data.years.length && <Years root={root} en={en} data={data} />}
    {!first ? <div className="hyr-copy" role="status">
      <p>{data.filter.kind === 'invalid' ? (en ? 'Select a valid year.' : '请选择有效年份。')
        : selected ? (en ? 'No public issues for this year.' : '该年份暂无公开期刊。')
          : (en ? 'No issues have been published yet.' : '暂无公开期刊。')}</p>
      {data.filter.kind !== 'all' && <RouteLink link={{
        href: yearHref(root, en), label: en ? 'Show all years' : '查看全部年份',
      }} />}
    </div> : <>
      <article id={serial(first)} tabIndex={-1} className="hyr-spread">
        <div className="hyr-copy">
          <p className="hyp-eyebrow">{selected
            ? (en ? 'Latest in ' + selected : selected + ' 年最近一期')
            : (en ? 'Latest issue' : '最新一期')}</p>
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
