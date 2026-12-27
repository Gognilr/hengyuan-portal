import React from 'react'
import type { Locale } from '../../../lib/design/public-model'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import type { PublicJournalIssue } from '../../../lib/site/journal'
import { ordinal } from './CatalogueParts'
import { Label } from './CorporateParts'
import { Photo } from './HomeParts'
import { Icon } from './Icon'
import { NewsHeading } from './NewsParts'

type Chapter = {title:string;label?:string;href?:string}

export function issueNumber(issue:PublicJournalIssue,lang:Locale) {
  const en = lang==='en'
  if (issue.number && issue.year) return issue.year+(en?' · No. ':' 年第 ')+issue.number+(en?'':' 期')
  return issue.total ? (en?'Issue ':'总第 ')+issue.total+(en?'':' 期') : ''
}

function contents(issue:PublicJournalIssue):Chapter[] {
  const reports = issue.reports ?? []
  const names = new Set(issue.contents)
  // Contents are plain text. Only an unambiguous, still-published report
  // relationship can supply a chapter link, never a URL typed into the list.
  const chapters = (issue.contents ?? []).map(title=>{
    const related = reports.filter(report=>report.title===title)
    const report = related.length===1 ? related[0] : undefined
    return {title,href:report?.href,label:report?.date}
  })
  return [...chapters,...reports.filter(report=>!names.has(report.title)).map(report=>({
    title:report.title,href:report.href,label:report.date,
  }))]
}

function Edition({issue,lang,sample}:{issue:PublicJournalIssue;lang:Locale;sample?:Chapter[]}) {
  const en = lang==='en'
  const chapters = sample ?? contents(issue)
  const serial = sample ? '内部样刊' : issueNumber(issue,lang)
  const index = 'issue-'+(sample?'sample':issue.href.split('?')[0].split('/').pop())
  return <>
    <section className="cp-pair pad section cp-mag">
      {issue.cover && <article><div className="cp-edition">
        <div className={'cp-book'+(sample?'':' cp-original-cover')}>
          {sample && <div className="row"><b>瑞来</b><small>内部样刊<br/>ISSUE 01</small></div>}
          <Photo image={issue.cover} slot={false}/>
          {sample && <div className="cp-pub"><em>01</em><strong>{issue.title}</strong></div>}
        </div>
      </div></article>}
      <article><div className="cp-body">
        <Label a={issue.journal || (en?'Publications':'文化刊物')} b={serial}/>
        <h2>{sample ? issue.title : <a href={issue.href}>{issue.title}</a>}</h2>
        {issue.summary && <p>{issue.summary}</p>}
        {sample && <div className="ui-notice">本期为排版示例，刊名和期次均为虚构，未对外发行。</div>}
        {chapters.length>0 && <a href={'#'+index} className="quiet">{en?'Contents':'预览目录'}<Icon name="down"/></a>}
      </div></article>
    </section>
    {chapters.length>0 && <section className="pad section cp-gray cp-chapters" id={index} tabIndex={-1}>
      <h2>{en?'Contents':'本期目录'}<i className="cp-stop"/></h2>
      <section className="cp-index">{chapters.map(({title,label,href},i)=>
        <div key={i}>
          <small>{ordinal(i)}</small>
          <h3>{href?<a href={href} className="rd-full">{title}</a>:title}</h3>
          {label && <span>{label}</span>}{(href || sample) && <Icon name="ne"/>}
        </div>)}</section>
    </section>}
  </>
}

export function NewsIssues({issues,lang}:{issues:PublicJournalIssue[];lang:Locale}) {
  return <>{issues.map(issue=><Edition key={issue.href} issue={issue} lang={lang}/>)}</>
}

// A separate studio-only entry. The public loader cannot select a sample by
// query, total issue number, missing cover or a missing translation.
export function RuilaiSampleIssue() {
  const src = ruilaiAsset('R-M17')
  return <div className="rd-site" lang="zh-CN"><div className="rd-corp rd-news" data-scene="RD35">
    <NewsHeading path="" filters={{tab:'publications',year:'',q:''}} search={false} preview years={[]} lang="zh"/>
    <Edition lang="zh" issue={{year:null,number:null,title:'临邑现场',href:'',originals:[],
      summary:'从厂区航拍到装置近景，用三组镜头回看瑞来顺酐项目。',
      cover:src ? {src,alt:'顺酐项目资料图'} : null}}
      sample={[{title:'从高空看临邑化工园区',label:'厂区影像'},{title:'首批顺酐从这里出发',label:'项目纪实'},
        {title:'同一场演练的五个镜头',label:'现场图集'}]}/>
  </div></div>
}
