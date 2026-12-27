import React from 'react'
import type { PortalSite, PortalLink } from '../../../lib/design/public-model'
import { linkAttributes, visibleLink } from '../links'
import { Icon } from './Icon'
import { Back, Label, Paths } from './CorporateParts'

// RD57 is a language state, not a publication of the sample issue.
export function RuilaiUnavailable({site,back}:{site:PortalSite;back?:PortalLink}) {
  const news = site.ruilaiLinks?.news
  const original = visibleLink(back)
  return <section className="pad cp-noen fit">
    <Paths/><article>
      <Label a={site.shortName || site.name} b="English"/>
      <h1 className="hd">English edition<br/>unavailable<i/></h1>
      <p>This page is not available in English yet.</p>
      {original && <div className="cp-original flex">
        <div><small>Chinese edition</small><h3 lang="zh-CN">{back.label}</h3></div><Icon name="doc"/>
      </div>}
      <div className="buttons">
        {original && <a className="cta red" {...linkAttributes(back)} lang="zh-CN">打开中文<Icon name="ar"/></a>}
        {news && <a className="quiet" href={news}>Back to News<Back/></a>}
      </div>
    </article>
  </section>
}
