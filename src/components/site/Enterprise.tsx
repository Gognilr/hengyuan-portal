import React, { type ReactNode } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import { publishedEnterprise, type PublicEnterprise, type PublicProfile } from '../../lib/builder/enterprise-public'
import { EnterpriseUnits } from './EnterpriseUnits'
import s from './Enterprise.module.css'

function Principles({values}:{values:string[]}) {
  return <span className={s.principles} data-count={values.length}>
    {values.map((word,index) => <span key={index}>{word}</span>)}
  </span>
}

function Profile({entry}:{entry:PublicProfile}) {
  const {id,type,image,title,body,principles,period} = entry
  const picture = image && <img loading="lazy" src={image.src} alt={image.alt} />
  if (type === 'culture' && principles) return <article className={s.culture} id={'profile-' + id}>
    <header>
      <small lang="en">OUR VALUES</small>
      <h2><Principles values={principles} /></h2>
      <p>{title}</p>
      {picture}
    </header>
    <div className="hyb-wrap"><p className={s.copy}>{body}</p></div>
  </article>
  return <article className={s.profile + ' hyb-wrap'} id={'profile-' + id} data-kind={type}>
    {period && <strong>{period}</strong>}
    <h2>{title}</h2>
    <p>{body}</p>
    {picture}
  </article>
}

// Only public routes call this loader. The server passes a single approved
// policy into the lead slot without copying it into the page editor's fields.
export async function enterpriseContent({siteId,pageId,locale,supplement}:{
  siteId:string | number; pageId:string | number; locale:'zh' | 'en'
  supplement?:PublicEnterprise|null
}):Promise<{policy:ReactNode;content:ReactNode}> {
  const data = supplement === undefined ?
    await publishedEnterprise(await getPayload({config}),Number(siteId),Number(pageId),locale) : supplement
  if (!data) return {policy:null,content:null}
  return {
    policy:data.policy ? <Principles values={data.policy} /> : null,
    content:<>
      {data.profiles.map(entry => <Profile key={entry.id} entry={entry} />)}
      {data.contacts.map(contact => <section key={contact.id} className={s.contacts + ' hyb-wrap'}>
        <h2><a href={contact.directory}>{contact.title}</a></h2>
        {contact.lines.map((line,index) => <div key={index}>
          <strong>{line.name}</strong>
          {line.href ? <a href={line.href}>{line.contact}</a> : <span>{line.contact}</span>}
        </div>)}
      </section>)}
      {!!data.units.length && <EnterpriseUnits units={data.units} locale={locale} styles={s} />}
    </>,
  }
}
