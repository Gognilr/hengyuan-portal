import React from 'react'
import { Search } from 'lucide-react'
import type { PortalLink } from '../../../lib/design/public-model'
import type { PublicJournalIssue as Issue } from '../../../lib/site/journal'
import { documentLink } from '../../../lib/trust/document-policy'
import type { Archive } from '../roles/models'
import { isPublicPath, validLink } from '../links'
import { PublicFigure } from '../builder-primitives'
import { Star } from './CorporateParts'
import { Action, Eyebrow, Heading, Icon } from './HomeParts'

type Parameter = string | string[]
export type JournalQuery = {
  view?:Parameter; film?:Parameter; issue?:Parameter; year?:Parameter; total?:Parameter
}
export type JournalContext = {
  en:boolean; root:string; data:Archive; query:JournalQuery; contact?:PortalLink
}
type Filters = {view?:'index'|'films'|'reports'; film?:number|string; year?:number; issue?:number; total?:number}
export function archiveHref(root:string,en:boolean,filters:Filters = {}) {
  const params = new URLSearchParams()
  if (en) params.set('lang','en')
  for (const [key,value] of Object.entries(filters)) if (value != null) params.set(key,String(value))
  return root + (params.size ? '?' + params : '')
}
const serial = (issue:Issue) => 'issue-' + issue.href.split('?')[0].split('/').pop()
const annual = (issue:Issue,en:boolean) => issue.year && issue.number ?
  (en ? issue.year + ' · Issue ' + issue.number : issue.year + ' 年 · 第 ' + issue.number + ' 期') : ''
const label = (issue:Issue,en:boolean) => issue.total ?
  (en ? 'Issue ' + issue.total : '总第 ' + issue.total + ' 期') : annual(issue,en)

export function publicIssue(issue:Issue,root:string,en:boolean) {
  const path = issue.href.split('?')[0]
  return isPublicPath(issue.href) && path.startsWith(root+'/') &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path.slice(root.length+1)) && issue.href === archiveHref(path,en)
}

// Total and annual identifiers are independent. Preserve only a filter that
// actually selected this record. Never derive a date from a linked article.
function selected(issue:Issue,query:JournalQuery):Filters {
  const year = issue.year && query.year === String(issue.year) ? issue.year : undefined
  return {year,issue:year && issue.number && query.issue === String(issue.number) ? issue.number : undefined,
    total:issue.total && query.total === String(issue.total) ? issue.total : undefined}
}

function IssueMark({issue,en}:{issue?:Issue;en:boolean}) {
  const number = issue?.total ?? issue?.number
  return <figure className="md-issue fit night">
    <svg className="md-etch" viewBox="0 0 700 500" fill="none" aria-hidden="true">
      {Array.from({length:49},(_,i) => <path key={i} stroke="#ffdfaa" strokeOpacity={.68-i*.011} strokeWidth="1.1"
        d={`M-35 ${425+i*3} Q${158+i*3} ${395-i*4} ${295+i*6} ${332+i*5} T786 ${105+i*8}`}/>)}
    </svg>
    <small lang="en"><Star/>HENGYUAN JOURNAL</small>
    {number && <div className={String(number).length > 4 ? 'md-long-number' : undefined}><em>№</em>{number}</div>}
    <figcaption>{issue?.total ? en ? 'Issue index' : '总期号索引' : issue ? annual(issue,en) :
      en ? 'Journal index' : '期次索引'}</figcaption>
  </figure>
}

export function IssueIntro({issue,en,root,title,body}:{issue?:Issue;en:boolean;root?:string;title:string;body?:string}) {
  return <section className="pad md-sec md-issuebase" data-block-key="gd13-print">
    <IssueMark issue={issue} en={en}/>
    <article><Heading name="IN PRINT" title={title}/>
      {!!body && <p>{body}</p>}
      {root && <div className="md-action">
        {issue && <a className="btn" href={issue.href}>{label(issue,en)}<Icon/></a>}
        <a className="link" href={archiveHref(root,en,{view:'index'})}>{en ? 'Journal index' : '期次索引'}<Icon type="arrow"/></a>
      </div>}
    </article>
  </section>
}

function Reports({root,en,issues}:{root:string;en:boolean;issues:Issue[]}) {
  const prefix = root.slice(0,-'journal'.length)+'news/'
  const rows = new Map<string,{title:string;date:string;journal?:string}>()
  for (const item of issues) for (const report of item.reports ?? []) {
    if (!isPublicPath(report.href) || !report.href.startsWith(prefix) ||
        report.href !== archiveHref(report.href.split('?')[0],en)) continue
    rows.set(report.href,{title:report.title,date:report.date,journal:item.journal})
  }
  const single = issues.length === 1 ? issues[0].total : null
  return <section className="pad md-sec md-split ivory">
    <article><Heading name="FROM THE ARCHIVE" title={en ? 'From the archive' : '往期报道'}/>
      {!!rows.size && <p>{en ? 'Listed by the year of the report.' : single ?
        '按报道年份收录，独立于总第 ' + single + ' 期。' : '按报道年份收录。'}</p>}
    </article>
    {rows.size ? <div className="md-lines">{Array.from(rows,([href,report]) =>
      <a href={href} key={href}>
        {/^\d{4}-/.test(report.date) && <em>{report.date.slice(0,4)}</em>}
        <div><h3>{report.title}</h3>{report.journal && <p>{en ? report.journal : '《'+report.journal+'》历史报道'}</p>}</div>
        <Icon/>
      </a>)}</div> : <p>{en ? 'No reports available.' : '暂无公开报道。'}</p>}
  </section>
}

function IssueSearch({root,en,data,query,first}:JournalContext & {first?:Issue}) {
  const year = data.filter.kind === 'year' ? data.filter.value : undefined
  const number = typeof query.issue === 'string' && /^[1-9]\d{0,15}$/.test(query.issue) ? query.issue : ''
  const fields = <>{en && <input type="hidden" name="lang" value="en"/>}<input type="hidden" name="view" value="index"/></>
  const byTotal = en ? 'Find by serial number' : '按总期号查找'
  return <>
    <form method="get" action={root} className="md-search flex" aria-label={byTotal}>{fields}
      <Search className="ic" aria-hidden="true" strokeWidth={1.5}/>
      <input type="text" inputMode="numeric" pattern="[1-9][0-9]*" name="total" maxLength={16}
        defaultValue={data.selectedTotal ?? (query.total === undefined && !year ? first?.total ?? '' : '')}
        placeholder={en ? 'Serial number' : '总期号'} aria-label={byTotal} required/>
      <button type="submit" className="md-round" aria-label={byTotal}>
        <span className="circle"><Icon type="arrow"/></span>
      </button>
    </form>
    {!!data.years.length && <details className="md-year" open={year != null || !!number}>
      <summary>{en ? 'Browse by year and issue' : '按年份和当年期号查找'}</summary>
      <form method="get" action={root}>{fields}
        <label>{en ? 'Year' : '年份'}<select name="year" required
          defaultValue={year && data.years.includes(year) ? String(year) : ''}>
          <option value="" disabled>{en ? 'Select a year' : '请选择年份'}</option>
          {data.years.map(value => <option key={value} value={value}>{value}</option>)}
        </select></label>
        <label>{en ? 'Issue in year' : '当年期号'}<input type="text" inputMode="numeric" pattern="[1-9][0-9]*"
          name="issue" maxLength={16} defaultValue={number}/></label>
        <button type="submit">{en ? 'Show issues' : '查询期次'}</button>
      </form>
    </details>}
  </>
}

export function IssueIndex(ctx:JournalContext) {
  const {root,en,data,query} = ctx
  const all = data.entries.filter(item => publicIssue(item,root,en))
  const reports = query.view === 'reports'
  const hasNumber = query.issue != null && query.issue !== ''
  const filtered = query.total !== undefined || query.year !== undefined || hasNumber
  const matches = all.filter(item => data.filter.kind !== 'invalid' &&
    (data.filter.kind === 'all' || item.year === data.filter.value) &&
    (data.selectedTotal === undefined || data.selectedTotal !== null && item.total === data.selectedTotal) &&
    (!hasNumber || data.filter.kind === 'year' && !!item.number && String(item.number) === query.issue))
  const [first,...others] = matches
  const dated = others.filter(item => item.year && item.number)
  const pending = others.filter(item => !item.year || !item.number)
  const unassigned = en ? 'Year unconfirmed' : '待编年'
  const target = (item:Issue) => archiveHref(item.href.split('?')[0],en,selected(item,query))
  const tabs = ['index','reports','films'] as const
  const names = en ? ['Journal index','From the archive','Film archive'] : ['期次索引','往期报道','影像中心']
  return <>
    <section className="pad md-sec md-lead"><article><Eyebrow>HENGYUAN JOURNAL</Eyebrow>
      <h1>{first?.journal || (en ? 'Hengyuan Journal' : '恒源期刊')}</h1>
      <p>{en ? 'Find an issue by serial number or explore earlier reports.' : '按总期号检索期刊，或从历史报道了解企业发展的不同阶段。'}</p>
    </article></section>
    <nav className="pad md-tabs" aria-label={en ? 'Journal and film archive' : '期刊与影像'}>
      {tabs.map((view,i) => <a key={view} href={archiveHref(root,en,{view})}
        aria-current={i === (reports ? 1 : 0) ? 'page' : undefined}>{names[i]}</a>)}
    </nav>
    {!reports && <>
      <section className="pad md-sec md-issuebase" id={first && serial(first)} tabIndex={-1}>
        <IssueMark issue={first} en={en}/>
        <article><Heading name="ISSUE INDEX" title={first ? label(first,en) : names[0]}/>
          <IssueSearch {...ctx} first={first}/>
          <p role="status">{first ? en ? matches.length + ' records found.' :
            '找到 ' + matches.length + ' 条期刊记录。出版日期和原件信息请以期刊目录为准。' :
            filtered ? en ? 'No matching public issue.' : '没有匹配的公开期次。' : en ? 'No issues have been published yet.' : '暂无公开期刊。'}</p>
          {first && (!first.year || !first.number) && <p>{unassigned}</p>}
          {first?.total && first.year && first.number && <p>{annual(first,en)}</p>}
          {first && <a className="link" href={target(first)}>{en ? 'View issue' : '查看本期资料'}<Icon type="arrow"/></a>}
          {filtered && <a className="link" href={archiveHref(root,en,{view:'index'})}>{en ? 'All issues' : '全部期次'}</a>}
        </article>
      </section>
      {[dated,pending].map((group,i) => group.length ? <section key={i} className="pad md-sec md-split">
        <Heading name="IN PRINT" title={i ? unassigned : en ? 'Earlier issues' : '往期目录'}/>
        <div className="md-lines">{group.map(item => <a key={item.href} id={serial(item)} href={target(item)}>
          <div><h3>{label(item,en)}</h3><p>{[item.journal,item.title,item.total && annual(item,en)].filter(Boolean).join(' · ')}</p></div><Icon/>
        </a>)}</div>
      </section> : null)}
    </>}
    <Reports root={root} en={en} issues={reports ? all : matches}/>
  </>
}

export function IssueDetail({issue,root,en,query,data,contact}:JournalContext & {issue:Issue}) {
  const lang = en ? 'en' : 'zh'
  const site = root.split('/')[2]
  const originals = issue.originals.filter(file => {
    const [path,search] = file.href.split('?')
    const version = new URLSearchParams(search).get('version')
    const id = Number(path.split('/')[3])
    return !!file.title.trim() && Number.isSafeInteger(id) && id > 0 && !!version?.trim() &&
      (!file.language || file.language === lang || file.language === 'zh-en') &&
      file.href === documentLink(site,id,version,lang)
  })
  const back = data.archiveAvailable !== false && archiveHref(root,en,{view:'index',...selected(issue,query)})+'#'+serial(issue)
  const title = label(issue,en)
  const available = !!originals.length
  return <>
    <section className="pad md-sec md-issuetitle" data-group-state={available ? 'GD55' : 'GD74'}>
      <article><Eyebrow>HENGYUAN JOURNAL</Eyebrow><h1>{title}</h1>
        {issue.title !== title && <p>{issue.title}</p>}
        {issue.summary && <p>{issue.summary}</p>}
        <dl className="md-facts">
          {issue.journal && <div><dt>{en ? 'Publication' : '刊物名称'}</dt><dd>{issue.journal}</dd></div>}
          {!!issue.total && <div><dt>{en ? 'Serial number' : '总期号'}</dt><dd>{issue.total}</dd></div>}
          {!!issue.year && !!issue.number && <div><dt>{en ? 'Year and issue' : '年份与当年期号'}</dt><dd>{annual(issue,en)}</dd></div>}
          <div><dt>{en ? 'Publication date' : '出版日期'}</dt><dd>{issue.issueDate || (en ? 'Unconfirmed' : '尚未核实')}</dd></div>
        </dl>
        {!available && <div className="md-hint" role="status"><Star/>{en ? 'The original file is unavailable.' :
          back ? '本期原件暂时无法查阅。可返回期次索引或查看其他历史报道。' : '本期原件暂时无法查阅。'}</div>}
        <div className="md-action">
          {originals.map(file => <a key={file.href} className="btn" href={file.href}>
            {file.title} · PDF{file.language === 'zh-en' ? ' · 中文 / English' : en ? ' · English' : ' · 中文'}<Icon/>
          </a>)}
          {back && <a className={available ? 'link' : 'btn'} href={back}>{en ? 'Journal index' : '返回期次索引'}
            <Icon type={available ? 'arrow' : 'go'}/></a>}
          {!available && validLink(contact) && contact.href.split('?')[0] === '/sites/'+site+'/contact' &&
            <Action to={contact} text={en ? 'Contact Hengyuan' : '联系恒源'}/>}
        </div>
      </article>
      {issue.cover && isPublicPath(issue.cover.src) && issue.cover.src.startsWith('/api/media/file/') ?
        <div className="md-cover"><PublicFigure image={issue.cover} lead/></div> : <IssueMark issue={issue} en={en}/>}
    </section>
    {!!issue.contents?.length && <section className="pad md-sec md-split">
      <Heading name="CONTENTS" title={en ? 'Contents' : '本期目录'}/>
      <ol>{issue.contents.map((line,i) => <li key={i}>{line}</li>)}</ol>
    </section>}
    <Reports root={root} en={en} issues={[issue]}/>
    <section className="pad md-sec md-split">
      <Heading name="ARCHIVE GUIDE" title={en ? 'Archive guide' : '查阅说明'}/>
      <article><p>{en ? 'Check the masthead, date and page of the original issue when citing an article.' :
        (issue.total ? '这是按总期号保存的目录记录。' : '') + '核对具体文章时，请以原刊的报头、日期和版次为准。索引画面仅用于辨认期次。'}</p>
        {back && <a className="link" href={archiveHref(root,en,{view:'films'})}>{en ? 'Film archive' : '浏览影像中心'}<Icon type="arrow"/></a>}
      </article>
    </section>
  </>
}
