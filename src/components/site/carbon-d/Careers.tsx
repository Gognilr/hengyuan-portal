import React from 'react'
import type { Locale, PortalSite } from '../../../lib/design/public-model'
import type { ModulePresentation } from '../../../lib/design/module-presentation'
import type { getSiteJobs } from '../../../lib/portal-data'
import type { VisitorIntake } from '../../../lib/site/intake'
import { jobWindow } from '../../../lib/site/job-window'
import { formatDateStr } from '../../../lib/format'
import { PositionApplication } from '../../CareersClient'
import type { ApplicationSite } from '../../IntakeApplication'
import { IntakeClosed } from '../../IntakeFeedback'
import { carbonAsset } from './assets'
import { Action, Mark } from './DetailActions'

type Position = Awaited<ReturnType<typeof getSiteJobs>>[number]
type Props = {
  site:ApplicationSite; lang:Locale; jobs:Position[]; selected?:Position; shell?:PortalSite
  intake:VisitorIntake|null; presentation?:ModulePresentation; preview?:boolean
}

function track(job:Position) {
  return job.employmentType==='campus' ? 'campus' : 'social'
}

function trackTitle(campus:boolean,en:boolean) {
  return campus ? en ? 'Campus recruitment' : '校园招聘' : en ? 'Experienced hires' : '社会招聘'
}

function availability(job:Position,now:number) {
  if (job.status!=='open' || job.isExpired || !(Date.parse(job.deadline)>now)) return 'closed'
  return job.opensAt && !(Date.parse(job.opensAt)<=now) ? 'waiting' : 'open'
}

function Team({en}:{en:boolean}) {
  const lab = en ? 'Research institute　 /　 Sample observation' : '研究院　 /　 样品观察'
  const plant = en ? 'Production site　 /　 Staff' : '生产现场　 /　 工作人员'
  return <section className="pad c-career c-sec">
    <div className="c-intro">
      <article><div className="route">Careers</div><h1>{en?'Careers':'人才招聘'}</h1></article>
      <p>{en?'Explore our work in the laboratory and at the production site.':'走进实验室与生产现场，了解恒源碳材的工作。'}</p>
    </div>
    <div className="c-faces">
      <figure className="c-image"><img className="shot" src={carbonAsset('C-M09')} alt={lab}/><figcaption>{lab}</figcaption></figure>
      <figure className="c-image"><img className="shot" src={carbonAsset('C-M18')} alt={plant}/><figcaption>{plant}</figcaption></figure>
    </div>
  </section>
}

function Positions({jobs,site,lang,now}:Props & {now:number}) {
  const en = lang==='en'
  const ids = new Set(jobs.map(job=>String(job.id)))
  const counts = new Map<string,number>()
  for (const job of jobs) {
    const code = job.jobCode?.trim()
    if (code) counts.set(code,(counts.get(code) ?? 0)+1)
  }
  const tracks = ['campus','social'] as const
  const active = jobs.filter(job=>availability(job,now)==='open')
  const social = active.length>0 && active.every(job=>track(job)==='social')
  return <section className="pad c-sec c-jobs" id="positions" data-social={social || undefined}>
    <div className="flex">
      <h2>{en?'Positions':'职位信息'}</h2>
      <nav className="c-filter row" aria-label={en?'Recruitment':'招聘类别'}>
        {tracks.map(key=><a key={key} href={'#'+key}>{trackTitle(key==='campus',en)}</a>)}
      </nav>
    </div>
    {tracks.map(key=>{
      const campus = key==='campus'
      const rows = jobs.filter(job=>track(job)===key)
      const vacancies = rows.filter(job=>availability(job,now)==='open')
      return <div key={key} id={key} className="c-track" tabIndex={-1}>
        {rows.map(job=>{
          const code = job.jobCode?.trim()
          const alias = code && counts.get(code)===1 && !ids.has(code) ? 'job-'+code : undefined
          const href = '/sites/'+site.slug+'/careers?job='+job.id+(en?'&lang=en':'')
          const status = availability(job,now)
          return <article className="c-jobrow" key={job.id} id={'job-'+job.id} tabIndex={-1} data-open={status==='open'}>
            <div><small>{[trackTitle(campus,en),job.department].filter(Boolean).join('　 /　 ')}</small>
              <h3 id={alias}><a href={href}>{job.title}</a></h3></div>
            <p>{status==='open' ? job.responsibilities.split(/\r?\n/).find(line=>line.trim()) :
              status==='waiting' ? en?'Not yet open':'尚未开始投递' : en?'Position closed':'岗位已关闭'}</p>
            <Action href={href} icon="right">{en?'Position details':'岗位详情'}</Action>
          </article>
        })}
        {!vacancies.length && <div className="c-jobnone">
          <h3>{en?'No open positions':'暂无开放岗位'}</h3>
          <p>{en?'There are no open positions in this category. Please check the other category or return later.' :
            campus?'校园招聘目前没有可申请的岗位。您可以查看社会招聘，或稍后回到这里。':
              '社会招聘目前没有可申请的岗位。您可以查看校园招聘，或稍后回到这里。'}</p>
          <Action href={campus?'#social':'#campus'} icon="right">{!en && '查看'}{trackTitle(!campus,en)}</Action>
        </div>}
      </div>
    })}
  </section>
}

function FurtherReading({shell,lang}:Props) {
  const en = lang==='en'
  const links = shell?.carbonLinks
  const items = [
    [links?.institute,en?'Carbon Materials Research Institute':'高端碳材料研究院',
      en?'From heavy oils to the microstructure of needle coke':'从重质油研究到针状焦显微结构观察'],
    [links?.plant,en?'Linyi production base':'临邑生产基地',
      en?'Five stages of needle coke production':'了解针状焦的五道工序'],
  ]
  return items.some(([href])=>href) ? <section className="c-col c-sec pad c-stack">
    <div><div className="route">Meet Hengyuan</div><h2>{en?'About Hengyuan Carbon':'认识恒源碳材'}</h2></div>
    <div className="c-list">{items.map(([href,title,summary],i)=>href && <article key={href}>
      <small>0{i+1}</small><div><h3><a href={href}>{title}</a></h3><p>{summary}</p></div><Mark/>
    </article>)}</div>
  </section> : null
}

function Detail({site,lang,selected:job,intake,presentation,preview,now}:Props & {selected:Position;now:number}) {
  const en = lang==='en'
  const campus = track(job)==='campus'
  const status = availability(job,now)
  const closed = status==='closed'
  const waiting = status==='waiting'
  const list = preview ? undefined : '/sites/'+site.slug+'/careers'+(en?'?lang=en':'')
  const apply = !preview && job.canApply && jobWindow(job,now).canApply && intake?.kind==='career' && intake.locale===lang
  const {id,updatedAt,deadline,jobCode,department,title} = job
  const details = [trackTitle(campus,en),department,job.location,jobCode,closed ? en?'Position closed':'岗位已关闭' :
    waiting ? en?'Not yet open':'尚未开始投递' : undefined].filter(Boolean)
  const note = closed ? en?'Applications are closed. The position is available for reference only.':
    '本岗位已关闭，无法提交申请。原岗位信息仅供回看。' :
    waiting ? (en?'Applications open on ':'开始投递时间　')+formatDateStr(job.opensAt,lang) :
    (en?'Application deadline　':'投递截止日期　')+formatDateStr(deadline,lang)
  const qualifications = [job.education,job.experience].filter(Boolean).join('　 /　 ')
  return <>
    <section className="c-jobdetail pad white" id={'job-'+id}>
      <article><div className="route">{campus?'Campus Recruitment':'Experienced Hires'}</div><h1>{title}</h1>
        <div className="c-meta">{details.map((text,i)=><React.Fragment key={i}>{i>0 && <em/>}{text}</React.Fragment>)}</div>
      </article>
      <figure className="c-image"><img className="shot" src={carbonAsset('C-M17')} alt={en?'Research laboratory':'研究院实验室'}/></figure>
    </section>
    <section className="pad c-job-note"><div className="c-note">
      {closed ? <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg> : <Mark icon="document"/>}
      <span>{note}</span>
    </div></section>
    <section className="c-col c-sec pad c-job-main">
      <div><div className="route">Role Overview</div><h2>{en?'Role overview':'岗位介绍'}</h2>
        <Action href={list && list+'#job-'+id} icon="back">{en?'Back to ':'返回'}{trackTitle(campus,en)}</Action>
      </div>
      <div>
        <div className="c-paras">
          <div><h3>{en?'Responsibilities':'岗位职责'}</h3><p>{job.responsibilities}</p></div>
          <div><h3>{en?'Requirements':'能力要求'}</h3>{qualifications && <p>{qualifications}</p>}<p>{job.requirements}</p></div>
          {job.salaryRange && <div><h3>{en?'Salary range':'薪资范围'}</h3><p>{job.salaryRange}</p></div>}
        </div>
        <div className="c-apply flex">
          {apply && intake?.open ? <>
            <PositionApplication key={[site.id,lang,id,updatedAt,intake.version].join(':')} site={site}
              job={{id,updatedAt,deadline,jobCode,department,title}} intake={intake} presentation={presentation}/>
            <noscript>{en?'Enable JavaScript to apply online.':'在线投递需要启用 JavaScript。'}</noscript>
          </> : apply && intake && !intake.open ? <IntakeClosed intake={intake}/> :
            <span>{closed ? en?'Applications closed':'申请已关闭' : en?'Applications unavailable':'未开放投递'}</span>}
          <Action href={list && list+'#'+track(job)} icon="right">{en?'Browse other positions':'浏览其他岗位'}</Action>
        </div>
      </div>
    </section>
  </>
}

export function CarbonCareers(props:Props) {
  const now = Date.now()
  const {selected,jobs} = props
  const scene = selected ? availability(selected,now)==='closed'?'CD84':'CD63' :
    jobs.some(job=>availability(job,now)==='open')?'CD62':'CD41'
  return <div className="cd-careers" data-carbon-design={scene}>
    {selected ? <Detail {...props} selected={selected} now={now}/> : <>
      <Team en={props.lang==='en'}/><Positions {...props} now={now}/><FurtherReading {...props}/>
    </>}
  </div>
}
