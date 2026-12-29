import React, { type CSSProperties } from 'react'
import { record } from '../../../lib/design/text'
import { motionOptions } from '../../../lib/motion/options'
import { visibleLink } from '../links'
import { needlePosters } from './assets'
import { Action, Go, Icon, Photo, type HomePart, type HomeView } from './HomeParts'

// The six outlines are the original inline wordmark in the R14 D composition.
function CarbonWord() {
  return <svg className="word" viewBox="0 0 1300 220" fill="none" aria-hidden="true">
    <g fill="currentColor" fillRule="evenodd">
      <path d="M206 62L183 72C170 42 143 24 108 24C60 24 27 60 27 110C27 160 60 196 108 196C144 196 172 177 184 145L207 154C190 196 154 219 108 219C45 219 0 173 0 110C0 47 45 1 108 1C153 1 189 23 206 62Z"/>
      <path d="M205 215L296 5H325L416 215H387L364 162H256L233 215ZM265 140H355L310 32Z"/>
      <path d="M435 215V5H535C582 5 610 28 610 68C610 102 588 124 554 130L618 215H585L524 132H461V215ZM461 110H534C566 110 584 96 584 69C584 42 566 28 534 28H461Z"/>
      <path d="M643 215V5H744Q818 5 818 58Q818 92 784 104Q827 116 827 155Q827 215 747 215ZM669 95H744Q792 95 792 60Q792 27 744 27H669ZM669 193H749Q800 193 800 155Q800 117 749 117H669Z"/>
      <path d="M1069 110A111 109 0 1 1 847 110A111 109 0 1 1 1069 110ZM1042 110A84 86 0 1 0 874 110A84 86 0 1 0 1042 110Z"/>
      <path d="M1096 215V5H1123L1274 177V5H1300V215H1274L1122 43V215Z"/>
    </g>
  </svg>
}

function Index({view}:{view:HomeView}) {
  const {part,t,to,links} = view
  const uses = (['electrode','nipple','anode'] as const).flatMap(key => {
    const row = part('cd-' + key)
    return row ? [{row,link:to(row.title,links[key],row.binding.action)}] : []
  })
  if (!uses.length) return null
  const label = t('应用索引','Select by use')
  return <div className="selector pad" role="group" aria-label={label}>
    <div className="key desk"><span>{label}</span><em>Applications</em></div>
    {uses.map(({row,link}) => <article key={row.block.key} className="row" {...row.props}>
      <Photo image={row.binding.image}/>
      <div>{row.body && <small>{row.body}</small>}<strong><Go link={link}>{row.title}</Go></strong></div>
      {visibleLink(link) && <Icon/>}
    </article>)}
  </div>
}

type Cover = {slot:'needle'|'plant'|'institute'; number:string; route:string; row:HomePart; id:string}

function Lead({cover,view,plain}:{cover:Cover;view:HomeView;plain?:boolean}) {
  const {links,t,to,page} = view
  const {slot,row} = cover
  const plant = slot === 'plant'
  const first = slot === 'needle'
    ? to(t('按用途选材','Select by use'),links.uses,row.binding.action)
    : plant ? to(t('沿工序参观','Explore the process'),links.tour ?? links.plant,row.binding.action)
      : to(t('走进研究院','Visit the institute'),links.institute ?? links.research,row.binding.action)
  const next = slot === 'needle'
    ? to(t('产品目录','Product index'),links.products)
    : plant ? to(t('了解恒源','About Hengyuan'),links.about) : to(t('质量与检测','Quality and testing'),links.quality)
  return <article className="lead pad">
    <div className="route" lang="en">{cover.route}</div>
    <h1>{row.title || page.title}</h1>
    {row.body && <p>{row.body}</p>}
    {(first || next) && <div className="buttons">
      <Action link={first} icon={plain ? 'down' : 'go'} button/><Action link={next}/>
    </div>}
  </article>
}

function Rock({row,lead,alternate,scene}:{row:HomePart;lead?:boolean;alternate?:boolean;scene?:string}) {
  return <>
    <CarbonWord/>
    <div className="rock"><Photo image={row.binding.image} lead={lead} art={alternate ? 'C-M04' : 'C-M07'} slot={!alternate}
      renditions={lead && scene === 'CD01' && row.block.key === 'cd01-lead' ? needlePosters : undefined}/></div>
  </>
}

function Needle({view,cover,active,more}:{view:HomeView;cover:Cover;active:boolean;more:boolean}) {
  const {t} = view
  const content = <>
    <b><Icon type="plus"/></b><i/>
    <span>{t('针状焦意象','Coke study')}<small>{t('AI 视觉示意','AI illustration')}</small></span>
  </>
  return <section className="hero white fit needle" {...cover.row.props} id={cover.id} tabIndex={-1}
    data-opening={active || undefined} data-scene={view.en ? 'CD34' : 'CD01'}>
    <Rock row={cover.row} lead={active} scene={view.scene}/><div className="shadow bleed"/>
    <Lead cover={cover} view={view} plain/>
    {more ? <a className="originPin" href="#cd-scenes"
      aria-label={t('针状焦意象，AI 视觉示意。切换首页场景','Coke study, AI illustration. Choose a scene')}>{content}</a>
      : <div className="originPin">{content}</div>}
    <Index view={view}/>
  </section>
}

function Scene({cover,all,view,active,needle}:{cover:Cover;all:Cover[];view:HomeView;active:boolean;needle?:Cover}) {
  const {row,slot} = cover
  const {t} = view
  const primary = slot === 'needle'
  const plant = slot === 'plant'
  const label = t('针状焦意象 · AI 示意','Coke study · AI illustration')
  const controls = [needle?.row.block,row.block]
  const disabled = controls.some(block => {
    const value = block?.fields.motion
    return !block?.motion && (typeof value === 'string' || record(value)?.key != null)
  })
  const mobile = controls.map(block => block?.motion?.mobile)
  const mode = mobile.includes('off') ? 'off' : mobile.includes('reduce') ? 'reduce' : 'inherit'
  const wipe = plant && !disabled && !!needle?.row.binding.image && !!row.binding.image
  return <section className={'hero white fit alternate ' + slot} {...(primary ? {} : row.props)}
    id={primary ? 'cd-scenes' : cover.id} data-scene={primary ? 'CD44' : plant ? 'CD03' : 'CD04'}
    data-opening={active || undefined} data-mobile={mode} tabIndex={-1}
    style={wipe ? {'--cd-period':motionOptions.strata.duration + 'ms'} as CSSProperties : undefined}>
    <figure className={primary ? 'altphoto prime' : 'altphoto'} data-scene={plant ? 'CD46' : undefined}>
      {primary ? <Rock row={row} alternate/> : <Photo image={row.binding.image} lead={active}/>}
      {wipe && needle && <div className="splitwipe" aria-hidden="true" data-scene="CD45">
        <Photo image={needle.row.binding.image} art="C-M04" slot={false}/>
      </div>}
    </figure>
    <div className="veils bleed"/>
    <Lead cover={cover} view={view}/>
    {all.length > 1 && <div className="selector sceneNav pad" role="group" aria-label={t('首页场景','Home scenes')}>
      {all.map(item => <a href={'#' + item.id} key={item.slot} className={item === cover ? 'cur' : undefined}
        aria-current={item === cover ? 'true' : undefined}>
        <i>{item.number}</i><span>{item.row.title}</span>{item === cover && <Icon type="arrow"/>}
      </a>)}
    </div>}
    {primary && <div className="staticAlt origin">{label}</div>}
    {wipe && <div className="staticAlt during">{label}</div>}
    {plant && <div className="staticAlt reduced" data-scene="CD47">{t('减少动态 · 静态画面','Reduced motion · Still image')}</div>}
  </section>
}

// Native fragment targets keep every scene usable by keyboard and without
// scripting. The storyboard is a user-triggered wipe, never autoplay footage.
export function HomeHero({view}:{view:HomeView}) {
  const covers:Cover[] = []
  function add(slot:Cover['slot'],key:string,number:string,route:string) {
    const row = view.part(key)
    if (row) covers.push({slot,number,route,row,id:row.props.id ?? 'cd-' + slot})
  }
  add('needle','cd01-lead','01',view.t('Petroleum Needle Coke','Hengyuan Carbon Materials'))
  add('plant','cd03-lead','02','Production Base')
  add('institute','cd04-lead','03','Research Institute')
  const needle = covers.find(item => item.slot === 'needle')
  const opening = covers.reduce<Cover|undefined>((first,row) =>
    !first || row.row.block.index < first.row.block.index ? row : first,undefined)
  if (!opening) return <h1 className="pad">{view.page.title}</h1>
  return <div className="covers fit" data-lead>
    {needle && <Needle view={view} cover={needle} active={opening === needle} more={covers.length > 1}/>}
    {covers.map(cover => cover === needle && covers.length === 1 ? null :
      <Scene key={cover.slot} cover={cover} all={covers} view={view}
        active={cover !== needle && cover === opening} needle={needle}/>)}
  </div>
}
