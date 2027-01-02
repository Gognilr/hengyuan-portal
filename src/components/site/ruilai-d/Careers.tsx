import React from 'react'
import type { Locale, PortalSite } from '../../../lib/design/public-model'
import type { ModulePresentation } from '../../../lib/design/module-presentation'
import type { getSiteJobs } from '../../../lib/portal-data'
import type { VisitorIntake } from '../../../lib/site/intake'
import { jobWindow } from '../../../lib/site/job-window'
import { newsDate } from '../../../lib/site/news'
import { formatDateStr } from '../../../lib/format'
import { PositionApplication } from '../../CareersClient'
import type { ApplicationSite } from '../../IntakeApplication'
import { IntakeClosed } from '../../IntakeFeedback'
import { ruilaiAsset } from './assets'
import { ordinal, Quiet } from './CatalogueParts'
import { Back, Label, Paths } from './CorporateParts'
import { Icon } from './Icon'

type Position = Awaited<ReturnType<typeof getSiteJobs>>[number]
type Props = {
  site:ApplicationSite; shell:PortalSite; lang:Locale; jobs:Position[]; selected?:Position
  presentation?:ModulePresentation; intake:VisitorIntake|null
}
type Track = 'campus'|'social'

function track(job:Position):Track {
  return job.employmentType==='campus'?'campus':'social'
}

function trackTitle(key:Track,en:boolean) {
  return key==='campus' ? en?'Campus recruitment':'校园招聘' : en?'Experienced hires':'社会招聘'
}

// A public announcement may have no online application channel.
function unavailable(job:Position,now:number,en:boolean) {
  if (job.isExpired || jobWindow(job,now).isExpired) return en?'Deadline passed':'已截止投递'
  if (job.status!=='open') return en?'Position closed':'岗位已关闭'
  if (job.opensAt && !(Date.parse(job.opensAt)<=now)) return en?'Not yet open':'尚未开始投递'
}

function People({en,shell}:{en:boolean;shell:PortalSite}) {
  const name = shell.shortName || shell.name
  const caption = [shell.contact?.address,en?'Production site':'厂区影像'].filter(Boolean).join('　 /　 ')
  return <section className="pad cp-people fit">
    <Paths/>
    <article>
      <Label a={en?'Careers':'人才发展'} b={(en?'Join ':'加入')+name}/>
      <h1>{name}<br/>{shell.tagline || (en?'Careers':'人才发展')}<i className="cp-stop"/></h1>
      <p>{en?'At the chemical plant, every document and every check matters to our colleagues.':
        '在化工现场，每一份资料、每一次核对，都关系到身边同事的工作。'}</p>
      <a href="#positions" className="cta red">{en?'View positions':'查看岗位'}<Icon name="down"/></a>
    </article>
    <figure><img className="shot" src={ruilaiAsset('R-M11')} alt={caption}/>
      <figcaption className="cp-note">{caption}</figcaption></figure>
  </section>
}

function Positions({site,jobs,lang,now}:Props & {now:number}) {
  const en = lang==='en'
  const path = '/sites/'+site.slug+'/careers'
  const ids = new Set(jobs.map(job=>String(job.id)))
  const codes = new Map<string,number>()
  for (const job of jobs) {
    const code = job.jobCode?.trim()
    if (code) codes.set(code,(codes.get(code) ?? 0)+1)
  }
  const tracks:Track[] = ['campus','social']
  return <section id="positions" className="pad cp-jobs section" tabIndex={-1}>
    <div className="cp-roles flex">
      <h2>{en?'Open positions':'职位机会'}<i className="cp-stop"/></h2>
      <nav className="row" aria-label={en?'Recruitment category':'招聘类别'}>
        {tracks.map(key=><a key={key} href={'#'+key}>{trackTitle(key,en)}</a>)}
      </nav>
    </div>
    {tracks.map(key=>{
      const label = trackTitle(key,en)
      const other = key==='campus'?'social':'campus'
      const rows = jobs.filter(job=>track(job)===key)
      const open = rows.some(job=>!unavailable(job,now,en))
      return <div className="cp-track" key={key} id={key} tabIndex={-1} aria-label={label}
        data-rd-view={!open?'RD58':key==='campus'?'RD15':'RD37'}>
        {rows.map(job=>{
          const code = job.jobCode?.trim()
          const alias = code && codes.get(code)===1 && !ids.has(code) ? 'job-'+code : undefined
          const href = path+'?job='+job.id+(en?'&lang=en':'')
          const status = unavailable(job,now,en)
          return <article className="cp-position" key={job.id} id={'job-'+job.id} tabIndex={-1}
            data-open={!status}>
            <div><small>{label}　/　{job.department}</small>
              <h3 id={alias}><a href={href}>{job.title}</a></h3></div>
            <p>{status || job.responsibilities.split(/\r?\n/).find(line=>line.trim())}</p>
            <Quiet href={href} straight>{en?'Position details':'岗位详情'}</Quiet>
          </article>
        })}
        {open ? <div className="ui-notice">{en?'See each position for its deadline and application channel.':
          '请在岗位详情中查看投递截止时间与应聘渠道。'}</div> :
          <div className="cp-emptyjob">
            <div><Label a={label} b={en?'Positions':'岗位信息'}/>
              <h3>{en?'No open positions':'暂无开放岗位'}</h3>
              <p>{en?'Please return later or explore the other recruitment category.':
                '您可以稍后再查看，或前往'+trackTitle(other,false)+'了解其他机会。'}</p></div>
            <Quiet href={'#'+other} straight>{en?'View ':'查看'}{trackTitle(other,en)}</Quiet>
          </div>}
      </div>
    })}
  </section>
}

function Drill({shell,lang}:Props) {
  const en = lang==='en'
  const drill = shell.ruilaiLinks?.drillStory
  if (!drill || !shell.ruilaiLinks?.drill) return null
  const caption = [newsDate(drill.eventDate),en?'Teams assemble for the emergency drill':'应急演练，参演队伍集合']
    .filter(Boolean).join('　 /　 ')
  return <section className="cp-pair cp-field cp-gray pad section">
    <figure className="cp-frame"><img className="shot" loading="lazy" src={ruilaiAsset('R-M13')} alt={caption}/>
      <figcaption className="cp-note">{caption}</figcaption></figure>
    <div className="cp-body">
      <Label a={en?'On site':'现场报道'} b={en?'Teamwork':'团队协作'}/>
      <h2>{drill.title}</h2>
      {drill.summary && <p>{drill.summary}</p>}
      <Quiet href={shell.ruilaiLinks?.drill}>{en?'Read the report':'进入现场报道'}</Quiet>
    </div>
  </section>
}

function Detail({site,lang,selected:job,now,intake,presentation}:Props & {selected:Position;now:number}) {
  const en = lang==='en'
  const {id,jobCode,department,deadline,updatedAt,title} = job
  const label = trackTitle(track(job),en)
  const back = '/sites/'+site.slug+'/careers'+(en?'?lang=en':'')+'#job-'+id
  const status = unavailable(job,now,en)
  const channel = !status && job.canApply && jobWindow(job,now).canApply && intake?.kind==='career' &&
    intake.locale===lang ? intake : undefined
  const note = status ?? (channel?.open ? (en?'Deadline ':'投递截止　')+formatDateStr(deadline,lang) :
    en?'Applications unavailable':'未开放投递')
  const sections = [
    [en?'Responsibilities':'工作内容',job.responsibilities],
    [en?'Qualifications':'适合的能力',[job.education,job.experience].filter(Boolean).join('　/　 '),job.requirements],
    [en?'Salary range':'薪资范围',job.salaryRange],
    [en?'Location and application':'工作地点与申请',job.location,
      job.opensAt && (en?'Applications open ':'投递开始　')+formatDateStr(job.opensAt,lang),
      (en?'Deadline ':'投递截止　')+formatDateStr(deadline,lang)],
  ].filter(([, ...body])=>body.some(Boolean))
  return <>
    <section className="pad cp-roleTop fit" id={'job-'+id}>
      <Paths/><article>
        <Label a={en?'Careers':'人才发展'} b={label}/>
        <h1>{title}<i className="cp-stop"/></h1>
        <div className="row"><span>{department}</span>{note}</div>
      </article>
    </section>
    <section className="cp-role pad section">
      <aside><h2>{en?'Role overview':'岗位介绍'}</h2><p>{[jobCode,job.location].filter(Boolean).join('　 /　 ')}</p>
        <a className="quiet" href={back}>{en?'Back to ':'返回'}{label}<Back/></a>
      </aside>
      <article>
        {sections.map(([heading,...paragraphs],i)=><div className="cp-duty" key={heading}>
          <small>{ordinal(i)}</small>
          <section><h3>{heading}</h3>{paragraphs.map((p,j)=>p && <p key={j}>{p}</p>)}</section>
        </div>)}
        <div className="ui-notice cp-application">
          {channel?.open ? <>
            <PositionApplication key={[site.id,lang,id,updatedAt,channel.version].join(':')} site={site}
              presentation={presentation} job={{id,updatedAt,deadline,jobCode,department,title}} intake={channel}/>
            <noscript>{en?'Enable JavaScript to apply online.':'在线投递需要启用 JavaScript。'}</noscript>
          </> : channel ? <IntakeClosed intake={channel}/> : note}
        </div>
      </article>
    </section>
  </>
}

export function RuilaiCareers(props:Props) {
  const {lang,jobs,selected} = props
  const now = Date.now()
  const scene = selected?'RD38':jobs.some(job=>track(job)==='campus' && !unavailable(job,now,false))?'RD15':'RD58'
  return <div className="rd-corp rd-careers corp" data-rd-view={scene} lang={lang==='en'?'en':'zh-CN'}>
    {selected ? <Detail {...props} selected={selected} now={now}/> :
      <><People en={lang==='en'} shell={props.shell}/><Positions {...props} now={now}/><Drill {...props}/></>}
  </div>
}
