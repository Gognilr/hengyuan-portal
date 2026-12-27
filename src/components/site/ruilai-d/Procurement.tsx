import React from 'react'
import type { RuilaiChannel } from '../../../lib/site/ruilai-procurement'
import { linkAttributes, visibleLink } from '../links'
import { ordinal, Tag } from './CatalogueParts'
import { Caption } from './Corporate'
import { appendParams, corporateView, type CorporateView } from './CorporateParts'
import { Action, Go, Photo, type HomePart } from './HomeParts'
import type { RuilaiHomeProps } from './model'
import { Icon } from './Icon'
import { Responsibility } from './Responsibility'

function Contact({data,channel,row,supplies}:{
  data:CorporateView;channel?:RuilaiChannel;row:HomePart;supplies:boolean
}) {
  const {t,links,to} = data
  const contact = channel && appendParams(links.contact,{dept:channel.key})
  const destination = channel?.local ?? (contact && channel ? contact+'#'+channel.key : links.contact)
  const label = t('查看联系页','View contacts')
  const external = channel?.external
  const available = channel && (external || destination) ? channel : undefined
  return <section className="pad section tx-split tx-wash" {...row.props}>
    <div className="tx-ttl"><Tag a={t('联系方式','Contact information')}/><h2 className="hd">{row.title}<i/></h2></div>
    <div><div className="tx-supply">
      <Tag a={supplies?t('物资采购对接','Supplies procurement'):t('原料采购对接','Raw material procurement')}
        b={available?.department ?? t('联系方式待确认','Contact details pending confirmation')}/>
      {available ? <p>{available.purpose}</p> : row.body && <p>{row.body}</p>}
      {external && external.startsWith('https://') ?
        <a className="quiet" href={external} target="_blank" rel="noopener noreferrer">
          {t('前往站外渠道','Open external site')} · {new URL(external).hostname}<Icon name="ar"/>
        </a> : <Action link={to(label,destination)} arrow/>}
    </div>
    <p className="tx-tip">{t('本页仅说明供货咨询需要的信息，不代表正在采购或已接受报价。',
      'This page describes supply enquiries. It does not indicate an open procurement or acceptance of a quotation.')}</p></div>
  </section>
}

function Branch({data,supplies,channel,selected}:{
  data:CorporateView;supplies:boolean;channel?:RuilaiChannel;selected:boolean
}) {
  const {part,to,links,t,blocks} = data
  const key = supplies?'rd12-':'rd11-'
  const id = supplies?'supplies':'raw'
  const lead = part(key+'lead')
  if (!lead) return null
  const guide = part(key+'guide'),contact = part(key+'contact'),more = part(key+'more')
  const notes = blocks.flatMap(block=>{
    const note = block.key.startsWith(key+'note-') && part(block.key)
    return note?[note]:[]
  })
  const tabs = [
    {title:part('rd11-lead')?.title,href:links.raw,body:t('向瑞来提供化工原料','Supply chemical raw materials to Ruilai')},
    {title:part('rd12-lead')?.title,href:links.supplies,body:t('提供设备、备件和通用物资','Supply equipment, spares and general supplies')},
    {title:t('产品咨询','Product enquiries'),href:links.inquiry,body:t('向瑞来购买产品或询价','Buy products or request a quotation')},
  ].flatMap(({title,href,body},i)=>{
    const current = i===(supplies?1:0)
    const link = title && to(title,href ?? (current?'#'+id:undefined))
    return link && visibleLink(link) ? [{link,body,current}] : []
  })
  const other = tabs.filter(tab=>!tab.current)
  return <div className="rd-branch" id={id} data-selected={selected || undefined}>
    <section className={'tx-source pad tx-source'+(supplies?1:0)} {...lead.props}>
      <Photo image={lead.binding.image} lead={selected} art={supplies?'R-M17':'R-M12'}/>
      <article><Tag a={t('联系瑞来','Contact Ruilai')} b={t('供应商入口','Suppliers')}/>
        <h1 className="hd">{lead.title}<i/></h1>{lead.body && <p>{lead.body}</p>}</article>
      <div className="tx-sourcecap"><Caption row={lead}/></div>
    </section>
    <nav className="ui-tabs pad" aria-label={t('供应商入口','Suppliers')}>
      {tabs.map(({link,current},i)=><span key={i} className={current?'selected':undefined}>
        <a {...linkAttributes(link)} aria-current={current?'page':undefined}>{link.label}</a>
      </span>)}
    </nav>
    {(guide || notes.length>0) && <section className="pad section tx-guide">
      {guide && <div className="tx-ttl" {...guide.props}>
        <Tag a={t('供货咨询','Supply enquiries')}/><h2 className="hd">{guide.title}<i/></h2>
        {guide.body && <p>{guide.body}</p>}
        {notes.length>0 && <Action link={to(t('整理供货信息','Prepare supply details'),'#'+id+'-notes')} button arrow/>}
      </div>}
      {notes.length>0 && <div className="tx-notes" id={id+'-notes'} tabIndex={-1}>
        {notes.map((note,i)=><article key={note.block.key} {...note.props}>
          <em>{ordinal(i)}</em><div><h3>{note.title}</h3>{note.body && <p>{note.body}</p>}</div>
        </article>)}
      </div>}
    </section>}
    {contact && <Contact data={data} channel={channel} row={contact} supplies={supplies}/>}
    {more && other.length>0 && <section className="pad section tx-split" {...more.props}>
      <div className="tx-ttl"><Tag a={t('相关业务','Related business')}/><h2 className="hd">{more.title}<i/></h2></div>
      <div><div className="ui-rows">{other.map(({link,body},i)=><div key={i}>
        <small>{ordinal(i)}</small><b><Go link={link} className="tx-cover-link"/></b><span>{body}</span><Icon name="ne"/>
      </div>)}</div></div>
    </section>}
  </div>
}

export function RuilaiProcurement(props:RuilaiHomeProps) {
  const data = corporateView(props)
  const procurement = props.preview?undefined:props.procurement
  if (props.scene==='RD17') return <Responsibility data={data} procurement={procurement}/>
  const supplies = data.view==='RD12' && !!data.part('rd12-lead')
  const order = supplies ? ['supplies','raw'] as const : ['raw','supplies'] as const
  return <div className="rd-corp rd-tech tech rd-procurement" data-rd-view={supplies?'RD12':'RD11'} lang={data.en?'en':'zh-CN'}>
    {order.map(key=>{
      const selected = (key==='supplies')===supplies
      if (!selected && (props.preview || !data.links[key])) return null
      return <Branch data={data} key={key} supplies={key==='supplies'} selected={selected}
        channel={procurement?.channels.find(channel=>channel.key===key)}/>
    })}
  </div>
}
