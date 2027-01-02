import React, { type ReactNode } from 'react'
import type { Post } from '../../../payload-types'
import type { Locale } from '../../../lib/design/public-model'
import { bulletinPolicy, bulletinWindow } from '../../../lib/site/bulletins'
import type { readIndustryNotice } from '../../../lib/site/industry-read'
import { disclosureCopy, ruilaiDisclosureOrigin, type DisclosureStep } from '../../../lib/site/ruilai-procurement-disclosure'
import { isPublicPath } from '../links'
import { Back } from './CorporateParts'

export function DisclosureDates({steps}:{steps:readonly DisclosureStep[]}) {
  if (!steps.length) return null
  return <div className="cp-dates">{steps.map(({date,stage,description},i)=><div key={i}>
    <span>{date}</span><div><h4>{stage}</h4><p>{description}</p></div>
  </div>)}</div>
}

export function disclosureStage(post:Post,lang:Locale) {
  if (post.category!=='disclosure' || bulletinWindow(post,lang)?.archived!==false) return
  if (lang==='zh' && ruilaiDisclosureOrigin(post)) {
    const stage = disclosureCopy(post.content ?? '').steps.at(-1)?.stage
    if (stage) return stage
  }
  if (post.procurementStage==='compliance') return lang==='en'?'Environmental / compliance disclosure':'环评 / 合规信息披露'
}

type Props = {
  post:Post
  lang:Locale
  notice:Awaited<ReturnType<typeof readIndustryNotice>> | null
  backHref:string
  chapterHref?:string
  children?:ReactNode
}

export function RuilaiDisclosureBody({post,lang,notice,backHref,chapterHref,children}:Props) {
  const window = bulletinWindow(post,lang)
  if (post.category!=='disclosure' || !window || (notice && notice.kind!=='disclosure') ||
      (post.bulletin!=null && (!notice || !!notice.archived!==window.archived))) return null
  const en = lang==='en'
  const archived = window.archived || notice?.archived
  const policy = bulletinPolicy(post.bulletin)
  const original = !en && !archived && ruilaiDisclosureOrigin(post)
  const content = archived?'':post.content ?? ''
  const {steps,heading,paragraphs} = original ? disclosureCopy(content) :
    {steps:[],heading:undefined,paragraphs:content.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)}
  const archive = isPublicPath(backHref) && new URL(backHref,'https://local.invalid').searchParams.get('tab')==='disclosure'
    ? backHref : notice?.indexHref
  const href = original && isPublicPath(chapterHref) ? chapterHref : archive
  return <>
    {archived && <p>{en?'Archived':'已归档'}</p>}
    {steps.length>0 && <><h2>{heading}</h2><DisclosureDates steps={steps}/></>}
    {paragraphs.map((line,i)=>{
      if (heading && i===0 && line.length<=16 && !/[。！？]$/u.test(line)) return <h2 key={i}>{line}</h2>
      if (heading && i>1 && i===paragraphs.length-1) return <div key={i} className="ui-notice">{line}</div>
      return <p key={i}>{line}</p>
    })}
    {!archived && (notice?.noticeCode || notice?.deadline.state==='provided' || policy?.until) &&
      <div className="ui-notice">
        {notice?.noticeCode && <div>{en?'Notice reference':'公告编号'}　{notice.noticeCode}</div>}
        {notice?.deadline.state==='provided' && <div>{en?'Deadline':'截止时间'}　<time dateTime={notice.deadline.value}>
          {notice.deadline.value}</time></div>}
        {policy?.until && <div>{en?'Public until':'公示至'}　<time dateTime={policy.until}>{policy.until}</time></div>}
      </div>}
    {!archived && notice?.correction && <p>{en?'Correction':'更正说明'}　{notice.correction}</p>}
    {notice?.changes?.map(change=>isPublicPath(change.href) && <p key={change.href}>
      <a href={change.href}>{change.original?(en?'Original':'原文'):(en?'Correction':'更正公告')}　{change.title}</a>
    </p>)}
    {!archived && window.files && children}
    {isPublicPath(href) && <a className="quiet" href={href}>
      {en?'Back to disclosures':original?'返回环境公示目录':'返回公示目录'}<Back/>
    </a>}
  </>
}
