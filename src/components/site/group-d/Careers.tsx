import React from 'react'
import type { getSiteJobs } from '../../../lib/portal-data'
import type { ModulePresentation } from '../../../lib/design/module-presentation'
import type { Locale, PortalSite } from '../../../lib/design/public-model'
import type { VisitorIntake } from '../../../lib/site/intake'
import { groupAsset } from '../../../lib/design/group-layout'
import { formatDateStr } from '../../../lib/format'
import { PositionApplication } from '../../CareersClient'
import { IntakeClosed } from '../../IntakeFeedback'
import type { ApplicationSite } from '../../IntakeApplication'
import { Action, Eyebrow, Heading, Icon } from './HomeParts'
import { Section } from './CorporateParts'
import './corporate.css'
import './careers.css'

type Position = Awaited<ReturnType<typeof getSiteJobs>>[number]
type Props = {
  site:ApplicationSite; shell:PortalSite; lang:Locale; jobs:Position[]; selected?:Position
  presentation?:ModulePresentation; intake:VisitorIntake|null
}
const track = (job:Position) => job.employmentType === 'campus' ? 'campus' : 'social'
const trackName = (campus:boolean,en:boolean) => campus ? en ? 'Campus recruitment' : '校园招聘'
  : en ? 'Experienced hires' : '社会招聘'

// The two picture positions belong to the recruitment design, never to a
// job record. GD65's sample vacancy has no record or application route.
function Team({en}:{en:boolean}) {
  return <Section className="ivory c-careers">
    <div className="c-lead">
      <div className="c-copy"><Eyebrow>Careers</Eyebrow><h1>{en ? 'Careers' : '人才招聘'}</h1></div>
      {!en && <p>从临邑的实验室到波德申的栈桥，认识不同岗位上的恒源人。</p>}
    </div>
    <div className="c-team">
      <figure className="c-img">
        <img src={groupAsset('G-M02')} alt={en ? 'A researcher examining a sample' : '科研人员观察样品'}/>
        <figcaption>{en ? 'Linyi, Shandong　 /　 Materials research' : '山东临邑　 /　 材料研究'}</figcaption>
      </figure>
      <figure className="c-img">
        <img src={groupAsset('G-M41')} alt={en ? 'Two workers on the jetty' : '临海管线栈桥上的两名作业人员'}/>
        <figcaption>{en ? 'Port Dickson, Malaysia　 /　 Refinery' : '马来西亚波德申　 /　 炼厂现场'}</figcaption>
      </figure>
    </div>
  </Section>
}

function openPosition(job:Position,now:number) {
  return job.status === 'open' && !job.isExpired && Date.parse(job.deadline) > now &&
    (!job.opensAt || Date.parse(job.opensAt) <= now)
}

function Positions({jobs,site,lang,now}:Props & {now:number}) {
  const en = lang === 'en'
  const anchors = new Set(jobs.map(job => String(job.id)))
  const counts = new Map<string,number>()
  for (const job of jobs) {
    const code = job.jobCode?.trim()
    if (code) counts.set(code,(counts.get(code) ?? 0)+1)
  }
  const open = (job:Position) => openPosition(job,now)
  return <section id="positions" className="pad c-sec c-hiring">
    <div className="flex c-avail">
      <Heading name="Open Positions" title={en ? 'Open positions' : '职位信息'}/>
      <nav className="row c-tabs" aria-label={en ? 'Recruitment' : '招聘类别'}>
        <a href="#campus">{trackName(true,en)}</a><a href="#social">{trackName(false,en)}</a>
      </nav>
    </div>
    {(['campus','social'] as const).map(key => {
      const campus = key === 'campus'
      const group = jobs.filter(job => track(job) === key)
      const available = group.filter(open)
      const previous = group.filter(job => !open(job))
      function row(job:Position) {
        const code = job.jobCode?.trim()
        const alias = code && counts.get(code) === 1 && !anchors.has(code) ? 'job-' + code : undefined
        const address = '/sites/' + site.slug + '/careers?job=' + job.id + (en ? '&lang=en' : '')
        return <article key={job.id} id={'job-' + job.id} className="c-post">
          <div>
            <small>{[job.department,job.location].filter(Boolean).join('　/　')}</small>
            <h3 id={alias}><a href={address}>{job.title}</a></h3>
          </div>
          <p>{job.responsibilities?.split(/\r?\n/).find(line => line.trim())}</p>
          <Action to={{label:en ? 'View position' : '查看岗位',href:address}}/>
        </article>
      }
      return <div id={key} key={key} className="c-openings" tabIndex={-1} aria-label={trackName(campus,en)}>
        {available.length ? available.map(row) : <article className="c-empty">
          <div><h3>{en ? 'No open positions' : '暂无开放职位'}</h3>
            <p>{en ? 'No positions are currently open in this category.' : campus
              ? '当前没有可申请的校园招聘岗位。你可以查看社会招聘，或先读一读恒源人的工作故事。'
              : '当前没有可申请的社会招聘岗位。'}</p>
          </div>
          <a className="link" href={campus ? '#social' : '#campus'}>
            {en ? trackName(!campus,true) : '查看'+trackName(!campus,false)}<Icon type="arrow"/>
          </a>
        </article>}
        {previous.length > 0 && <div className="c-other">
          <h3>{en ? 'Other positions' : '其他岗位'}</h3>{previous.map(row)}
        </div>}
      </div>
    })}
  </section>
}

function PositionDetail({lang,selected:job,site,intake,presentation,shell}:Props & {selected:Position}) {
  const en = lang === 'en'
  const back = '/sites/' + site.slug + '/careers' + (en ? '?lang=en' : '') + '#job-' + job.id
  const {id,updatedAt,deadline,jobCode,department,title} = job
  const status = job.isExpired ? en ? 'Deadline passed' : '已截止投递'
    : job.status !== 'open' ? en ? 'Closed' : '岗位已关闭'
    : job.opensAt && Date.parse(job.opensAt) > Date.now() ? en ? 'Not yet open' : '尚未开始投递'
    : undefined
  const journal = shell.groupLinks?.journal
  return <>
    <Section className="night c-job-header">
      <div className="c-copy" id={'job-' + id}>
        <Eyebrow>Careers</Eyebrow><h1>{title}</h1>
        <div className="c-date row">
          {[trackName(track(job) === 'campus',en),department,job.location,jobCode].map((v,i) => v && <span key={i}>{v}</span>)}
        </div>
      </div>
      <div className="c-tag">{status ?? (en ? 'Deadline' : '投递截止')}　{formatDateStr(deadline,lang)}</div>
    </Section>
    <Section className="ivory c-cols c-role">
      <div><Heading name="Role Overview" title={en ? 'Responsibilities' : '工作内容'}/>
        <Action to={{label:en ? 'Back to positions' : '返回职位列表',href:back}}/></div>
      <div className="c-text">{job.responsibilities?.split(/\r?\n/).filter(Boolean)
        .map((line,i) => <article key={i}><p>{line}</p></article>)}</div>
    </Section>
    <Section className="c-cols">
      <Heading name="About You" title={en ? 'Qualifications' : '能力要求'}/>
      <div>
        <p>{[job.education,job.experience,job.salaryRange].filter(Boolean).join('　/　')}</p>
        <p>{job.requirements}</p>
        <div className="flex c-credit">
          {status ? <span>{status}</span> : job.canApply && intake?.open && intake.kind === 'career'
            ? <><PositionApplication key={[site.id,lang,id,updatedAt,intake.version].join(':')}
                site={site} job={{id,updatedAt,deadline,jobCode,department,title}} intake={intake} presentation={presentation}/>
              <noscript>{en ? 'Enable JavaScript to apply online.' : '在线投递需要启用 JavaScript。'}</noscript></>
            : intake && !intake.open ? <IntakeClosed intake={intake}/> :
              <span>{en ? 'Online applications unavailable' : '暂未开放在线投递'}</span>}
          {journal && <Action to={{...journal,label:en ? journal.label : '阅读恒源期刊'}}/>}
        </div>
      </div>
    </Section>
  </>
}

export function GroupCareers(props:Props) {
  const {lang,selected,shell,jobs} = props
  const people = shell.groupLinks?.people
  const now = Date.now()
  const scene = selected ? 'GD65' : jobs.some(job => openPosition(job,now)) ? 'GD64' : 'GD66'
  return <div className={lang === 'en' ? 'gd-site en' : 'gd-site'} data-group-design={scene}>
    <div className="gd-corporate gd-jobs">
      {selected ? <PositionDetail {...props} selected={selected}/> : <>
        <Team en={lang === 'en'}/><Positions {...props} now={now}/>
        {!!people?.length && <Section className="c-cols ivory">
          <Heading name="Our People" title={lang === 'en' ? 'Our people' : '岗位故事'}/>
          <div className="c-list">{people.map((item,i) => <article key={item.href}>
            <em>{String(i+1).padStart(2,'0')}</em><div><h3><a href={item.href}>{item.label}</a></h3>
              {item.description && <p>{item.description}</p>}</div><Icon/>
          </article>)}</div>
        </Section>}
      </>}
    </div>
  </div>
}
