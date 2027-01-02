import React from 'react'
import { ruilaiRooms } from '../../../lib/design/ruilai-corporate'
import type { BlockBinding } from '../../../lib/design/public-model'
import { visibleLink } from '../links'
import { field } from '../operation-paths'
import { ruilaiAsset } from './assets'
import { ordinal } from './CatalogueParts'
import { appendParams, Back, Label, lines, Paths, type CorporateView, type ViewProps } from './CorporateParts'
import { Action, Go, Photo } from './HomeParts'
import { Icon } from './Icon'
import { TourOverlay } from './TourOverlay'

type Stop = {
  key:string;anchor:string;title:string;body:string;reading?:{title:string;href:string}
  image?:BlockBinding['image'];assignedImage?:boolean
}

// Never use a stop index to identify an image, a product or a reading. A
// reordered room keeps its own content. Unknown stops still work in text.
function stops(data:CorporateView,plant=false) {
  const rooms = ruilaiRooms(data.lang)
  const source:readonly Stop[] = !data.preview ? (data.points ?? []) : data.page.special?.length && !plant
    ? data.page.special.map((item,i)=>({...item,key:item.key || 'draft-'+i,anchor:'tour-stop-draft-'+i,
      reading:item.links.length?{title:item.links[0],href:''}:undefined}))
    : rooms.map(room=>({key:room.key,title:room.title,body:room.intro,anchor:'tour-stop-'+room.key}))
  return source.map(point=>{
    // Legacy studio stops got generated keys. Only the original room text
    // may recover their still, never the position or a shared display name.
    const room = rooms.find(item=>item.key===point.key) ??
      (point.key.startsWith('p-') ? rooms.find(item=>item.intro===point.body) : undefined)
    const row = room && !plant ? data.part(room.key) : undefined
    const [subject,heading] = lines(row?.body)
    const art = room && ruilaiAsset(room.asset)
    const still = plant && art && room ? {src:art,alt:room.alt} : row?.binding.image
    const image = point.assignedImage || point.image ? point.image : still
    const model = room?.asset==='R-M01' && !!art && image?.src===art
    return {...point,room,row,image,model,subject,heading}
  })
}

function address(data:CorporateView,stop?:string,mode?:string) {
  return appendParams(data.links.tour,{stop,mode})
}

export function TourCards({data}:ViewProps) {
  const lead = data.part('rd31-tour')
  const rows = stops(data,true)
  if (!lead || !rows.length || (!data.preview && !data.links.tour)) return null
  return <section className="cp-showcase pad section cp-gray" {...lead.props}>
    <div className="flex">
      <h2>{lead.title}<i className="cp-stop"/></h2>
      <Action link={data.to(data.t('只看文字','Text only'),address(data,rows[0].key,'text'))} arrow/>
    </div>
    {rows.length===3 && lead.body && <p>{lead.body}</p>}
    <div className="cp-windows">{rows.map((row,i)=><article key={row.key}>
      {row.image && <div className={'fit'+(row.model?' cp-desk-model':'')}><Photo image={row.image} slot={false}/></div>}
      <div className="row"><small>{ordinal(i)}</small>
        <h3><Go link={data.to(row.title,address(data,row.key))} className="rd-full"/></h3><Icon name="ne"/>
      </div>
    </article>)}</div>
  </section>
}

function further(data:CorporateView,point:ReturnType<typeof stops>[number]) {
  const {to,t,links} = data
  const result = point.reading ? [to(point.reading.title,point.reading.href)] : []
  if (point.room?.key==='rd19-welcome') result.push(
    to(t('瑞来历程','History'),links.culture),to(t('顺酐项目纪实','Site archive'),links.project))
  if (point.room?.key==='rd32-lead') result.push(
    to(t('顺酐产品档案','Maleic anhydride profile'),links.maleic),
    to(t('风电叶片中的复合材料','Composites in wind turbine blades'),links.wind))
  if (point.room?.key==='rd33-lead') result.push(
    to(t('技术资料中心','Documents'),links.resources),
    to(t('安全技术说明书','Safety data'),appendParams(links.resources,{type:'msds'})))
  return result.filter(visibleLink).filter((item,i,all)=>!item.href || all.findIndex(r=>r.href===item.href)===i)
}

export function Tour({data}:ViewProps) {
  const {part,sp,to,t,preview,links,view,en} = data
  const lead = part('rd19-lead'),text = part('rd59-lead')
  const rows = stops(data)
  const requested = field(sp.stop),mode = field(sp.mode)
  const designStop = view==='RD33' ? 'rd33-lead' : view!=='RD19' || en ? 'rd32-lead' : undefined
  const index = Math.max(0,rows.findIndex(point=>preview ? point.room?.key===designStop : point.key===requested))
  const point = rows[index]
  if (!point || !lead) return null
  const {title,key,anchor,image,subject,heading,model,row} = point
  const txt = mode==='text' || (preview && view==='RD59') || (!image && !point.assignedImage)
  const failed = (preview && view==='RD77') || (point.assignedImage && !image)
  const info = part(failed?'rd77-lead':'rd76-lead')
  const defaultRoom = ruilaiRooms(data.lang).find(item=>item.key==='rd32-lead')
  const selected = address(data,key)
  const textOnly = address(data,key,'text')
  const close = t('关闭','Close')
  const next = rows[index+1],previous = rows[index-1]
  const reading = further(data,point)
  const caption = image?.alt
  const count = String(rows.length).padStart(2,'0')
  const modeLabel = txt?t('恢复图文','Show pictures'):text?.title || t('文字路线','Text only')
  const location = t('线上展厅','Virtual stop')
  const natural = point.room?.key==='rd33-lead'
  return <div className={'rd-tour'+(en?' r83':'')+(txt?' r59':'')} data-tour-stop={key}>
    <section className="pad cp-tbar flex" {...lead.props}>
      <div><Label a={t('生产基地','Production site')} b={lead.title}/></div>
      <div className="row">
        {(!txt || image) && <Go className="row" link={to(modeLabel,txt?selected:textOnly)}>
          {txt?<svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <circle cx="12" cy="12" r="3"/><path d="M1 12Q12-5 23 12Q12 29 1 12Z"/>
          </svg>:<Icon name="doc"/>}{modeLabel}
        </Go>}
      </div>
    </section>
    <div id={anchor} tabIndex={-1}/>
    {txt ? <section className="pad cp-text" {...text?.props}><h2>{text?.title || t('文字路线','Text only')}</h2>
      {rows.length===3 && text?.body && <p>{text.body}</p>}
    </section> : <section className={'pad cp-stage fit '+(model?'cp-deskview':'cp-onblack')} {...row?.props}>
      {model?<><Paths/><div className="cp-pmodel"><Photo image={image} lead/></div></>:
        <><Photo image={image} lead/><div className="cp-dim bleed"/></>}
      <div className="flex cp-cap"><small>{location}　{ordinal(index)} <em>/</em> {count}</small>
        {image && <TourOverlay preview={preview} label={t('放大','Enlarge')} close={close} zoom
          href={address(data,key,'zoom')} back={selected} open={!preview && mode==='zoom'}><Photo image={image} slot={false}/></TourOverlay>}
      </div>
      <article><h1>{title}<i className="cp-stop"/></h1>{subject && <span>{subject}</span>}</article>
      <div className="flex cp-basebar"><span>{caption}</span>
        {info && <TourOverlay preview={preview} label={t('360° 全景说明','360° availability')} close={close}
          href={address(data,key,'panorama')} back={selected}
          open={preview ? view==='RD76' || view==='RD77' : mode==='panorama'}>
          <div className="flex" {...info.props}><Label a={data.site.shortName || data.site.name} b={lead.title}/></div>
          <h2>{info.title}</h2>
          <p>{failed ? defaultRoom ? info.body.replace(defaultRoom.title,()=>title) : info.body :
            rows.length===3 ? info.body : t('这里暂时没有可公开的全景影像。','No panorama is currently available.')}</p>
          <div className="cp-where row">
            {image && <Photo image={image} slot={false}/>}
            <span><small>{t('当前浏览位置','Current stop')}</small><b>{ordinal(index)}　{title}</b></span>
          </div>
          <div className="buttons">
            <Action link={to(failed?t('返回'+title,'Return to '+title):t('继续图文导览','Continue the tour'),
              selected && selected+'#'+anchor)} button arrow/>
            {failed?<Go className="quiet" link={to(t('重试','Retry'),address(data,key,'panorama'))}>
              {t('重试','Retry')}<svg className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M21 10a9 9 0 1 0 0 6M21 3v7h-7"/>
              </svg>
            </Go>:<Go className="quiet" link={to(modeLabel,textOnly)}>{modeLabel}<Icon name="doc"/></Go>}
          </div>
        </TourOverlay>}
      </div>
    </section>}
    <section className="pad cp-route" id="tour-index"><div>{rows.map((stop,i)=>{
      const link = to(stop.title,address(data,stop.key,txt?'text':undefined))
      return <div className={'row'+(i===index?' cp-current':'')} key={stop.key}>
        {!txt && stop.image && <div className={'cp-still'+(stop.model?' render':'')}><Photo image={stop.image} slot={false}/></div>}
        <article><small>{ordinal(i)}</small><b aria-current={i===index?'step':undefined}>
          {link ? <Go className="rd-full" link={link}/> : stop.title}</b></article>{i===index && <i/>}
      </div>
    })}</div></section>
    <section className="pad cp-tourbody section">
      <div>{txt ? <><Label a={location} b={ordinal(index)+' / '+count}/><h1>{title}<i className="cp-stop"/></h1></>:
        heading && <h2>{heading}<i className="cp-stop"/></h2>}
        {lines(point.body).map((line,i)=><p key={i}>{line}</p>)}
        <div className="cp-step buttons">
          {next ? <Action link={to(t('下一站','Next stop'),address(data,next.key,txt?'text':undefined))} button arrow/>:
            natural && <Action link={to(t('查阅资料','Documents'),links.resources)} button/>}
          <Go className="quiet" link={to(previous?t('上一站','Previous stop'):t('退出导览','Exit tour'),
            previous?address(data,previous.key,txt?'text':undefined):links.plant ?? links.home)}>
            {previous?t('上一站','Previous stop'):t('退出导览','Exit tour')}<Back/>
          </Go>
        </div>
      </div>
      {!!reading.length && <aside><h3>{t('延伸阅读','Further reading')}</h3>
        {reading.map((item,i)=><Go key={i} link={item} className="flex">{item.label}<Icon name="ne"/></Go>)}
      </aside>}
    </section>
    <div className="pad"><div className="flex cp-exit">
      <Go link={to(t('返回生产基地','Back to site overview'),links.plant)} className="row">
        <Back/>{t('返回生产基地','Back to site overview')}
      </Go>
      {lead.body && <small>{lead.body}</small>}
    </div></div>
  </div>
}
