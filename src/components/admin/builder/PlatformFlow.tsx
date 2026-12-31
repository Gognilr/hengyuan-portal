'use client'

import React, { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Building2, Check, ChevronRight, Globe, ListChecks, Server, Users } from 'lucide-react'
import { moduleCatalog } from '../../../lib/site/module-catalog'
import { profileFields, profileKeys } from '../../../lib/builder/settings-contract'
import type { IngressView } from '../../../lib/ingress/contract'
import type { BuilderAccess } from './contracts'
import { language } from './contracts'
import { AccessChanged, readEffectiveSettings, readManagedSettings } from './reader'
import { SiteFrame } from './SiteCenter'
import { taskSiteName, type SiteAction, type WorkbenchSite, type WorkbenchView } from './workbench-view'
import type { OpenNative, OpenWork } from './workbench-actions'
import { LifecycleCenter } from './LifecycleCenter'
import { SiteManagement } from './SiteManagement'
import { StudioFrame } from './StudioHeader'
import { continuitySections, continuityTitles } from './continuity-view'
import { Certificate, DomainBinding, IngressNotice, Launch, Row, SharedCertificate, stamp, useIngress } from './IngressControls'
import m from './platform-flow.module.css'

type SiteProps = BuilderAccess & {
  site: WorkbenchSite; view:WorkbenchView; actions:Map<string,SiteAction>; open:OpenWork; refresh:()=>void
  step?:number; go:(id:string,step:number)=>void; platform:(section:number)=>void
}
type PlatformProps = BuilderAccess & {
  section:number; setSection:(section:number)=>void; tools?:React.ReactNode; openNative?:OpenNative
  onRefresh:()=>void; onCreate?:(id:string)=>void; viewSites:(id:string)=>void; showSite:(id:string,step:number)=>void
}
const sections = ['组织与权限','共用入口','系统服务','任务与审计']
const icons = [Users,Globe,Server,ListChecks]
const steps = ['网站准备','域名接入','SSL 证书','上线检查','运行维护']

function Events({events,showSite}: {events:IngressView['events'];showSite?:PlatformProps['showSite']}) {
  return events.length ? events.map(({at,actor,action,host,siteId},index) =>
    <div className={m.line} key={index}>
      <div><strong>{action}</strong><small>{host}　{actor}　{stamp(at)}</small></div>
      {siteId && showSite && <button type="button" onClick={()=>showSite(String(siteId),4)}>查看网站</button>}
    </div>) : <div className={m.line}>暂无入口变更记录。</div>
}

export function PlatformSettings(props:PlatformProps) {
  const {session,request,tools,openNative,setSection,showSite}=props
  const p=session.platform
  const edge=useIngress({session,request},undefined,!!p?.lifecycle)
  const data=edge.data
  const access=[p?.lifecycle || p?.accounts,p?.lifecycle,true,p?.lifecycle]
  const section=access[props.section]?props.section:access.indexOf(true)
  const services=data?.services
  const native=(path:string)=>openNative?openNative(path):window.location.assign(path)
  return <div className={m.root}>
    <div className={m.heading}><h1>平台设置</h1></div>
    <div className={m.platform}>
      <nav className={m.groups} aria-label="平台设置分组">
        {sections.map((title,index)=>{
          const Icon=icons[index]
          return access[index] && <button type="button" key={title} aria-current={section===index?'page':undefined}
            onClick={()=>setSection(index)}><Icon size={17}/>{title}</button>
        })}
      </nav>
      <div className={m.stack}>
        {section!==0 && p?.lifecycle && <IngressNotice edge={edge}/>}
        {section===0 && <section className={m.panel}>
          {p?.lifecycle && <LifecycleCenter {...props}/>}
          {p?.accounts && <div className={m.line}><div><strong>账号与授权</strong>
            <small>{p.superAdmin ? '你可以管理全部网站，直接编辑、发布和分配权限。' : '按网站和工作职责维护账号授权。'}</small></div>
            <button type="button" onClick={()=>native('/admin?native=1#account-access')}>管理账号</button></div>}
        </section>}
        {section===1 && data && <fieldset className={m.form} disabled={edge.busy}>
          <SharedCertificate edge={edge} data={data} manage/>
        </fieldset>}
        {section===2 && <section className={m.panel}>
          {services && <>
            <Row title="运行环境">{services.platform} · Node.js {services.node}</Row>
            <Row title="内容服务">Payload CMS {services.payload} · Next.js {services.next}</Row>
            <Row title="文件存储">{services.storage}{services.availableBytes !== null && '　可用 '+(services.availableBytes/1073741824).toFixed(1)+' GiB'}</Row>
            <Row title="邮件服务">{services.mailConfigured?'已配置':'未配置外发服务'}</Row>
          </>}
          {data && <Row title="独立网关">{data.enabled ? data.gatewayOnline?'在线':'离线' : '未启用'}
            <small>{data.targets.join('、')}</small></Row>}
          <div className={m.line}><strong>高级工具</strong>
            <div className={m.buttons}>{tools}<button type="button" onClick={()=>native('/admin?native=1')}>原生后台</button></div>
          </div>
        </section>}
        {section===3 && data && <>
          <section className={m.panel}><div className={m.line}><h2>证书任务</h2><span>{data.tasks.length} 项</span></div>
            {data.tasks.length===0 && <div className={m.line}>暂无独立证书任务。</div>}
            {data.tasks.map(task=><div className={m.line} key={task.host}><div><strong>{task.host}</strong>
              <small>{task.status?.error || (task.renew?'自动续期 · 下次计划 '+stamp(task.status?.nextRenewal):'人工换证')}</small></div>
              <button type="button" onClick={()=>showSite(String(task.siteId),2)}>证书管理</button>
            </div>)}
          </section>
          <section className={m.panel}><div className={m.line}><h2>入口操作审计</h2></div>
            <Events events={data.events} showSite={showSite}/>
          </section>
        </>}
      </div>
    </div>
  </div>
}

function SiteProfile({site,request,session,edit,go,view,actions}:SiteProps & {edit:()=>void}) {
  const [settings,setSettings]=useState<Awaited<ReturnType<typeof readEffectiveSettings>>>()
  const [problem,setProblem]=useState(false)
  const [retry,setRetry]=useState(0)
  useEffect(()=>{
    const ctrl=new AbortController()
    setProblem(false)
    readEffectiveSettings(request,site.id,ctrl.signal).then(value=>{
      if (!ctrl.signal.aborted) setSettings(value)
    }).catch(error=>{
      if(ctrl.signal.aborted)return
      if(error instanceof AccessChanged)session.onAccessLost()
      else setProblem(true)
    })
    return ()=>ctrl.abort()
  },[site.id,request,session,retry])
  const current=settings?.current
  const shortcuts=view.shortcuts(site)
  return <section className={m.panel}>
    <div className={m.line}><h2>网站基本信息</h2>
      {site.management?.configure && <button type="button" onClick={edit}>修改站点设置</button>}</div>
    <Row title="所属企业">{site.enterpriseName || '尚未归属'}</Row>
    <Row title="站点路径">/sites/{site.slug}</Row>
    <Row title="语言">{site.locales.map(language).join(' / ')}</Row>
    {problem ? <div className={m.line}>读取生效配置失败。<button type="button" onClick={()=>setRetry(retry+1)}>重试</button></div> :
      settings ? current ? <details>
        <summary>查看已生效的配置</summary>
        {site.locales.map(locale=><React.Fragment key={locale}>
          {profileKeys.map(key=>current.profile[locale][key] && <Row key={key} title={language(locale)+' · '+profileFields[key][0]}>
            {current.profile[locale][key]}</Row>)}
        </React.Fragment>)}
        <Row title="已启用模块">{Object.entries(current.modules).filter(([,yes])=>yes).map(([name])=>
          moduleCatalog[name as keyof typeof moduleCatalog]?.[0] || name).join('、') || '无'}</Row>
      </details> : <div className={m.line}>网站尚未发布。</div> : <div className={m.line}>正在读取生效配置…</div>}
    {(shortcuts.length>0 || !site.overviewOnly) && <div className={m.line}><strong>页面与内容</strong>
      <div className={m.buttons}>
        {shortcuts.map(item=><button type="button" key={item.key} onClick={item.run}>{item.label}</button>)}
        {['appearance','navigation'].map(key=>{
          const item=actions.get(key)
          return item && <button type="button" key={item.key} onClick={item.run}>{item.label}</button>
        })}
        <button type="button" onClick={()=>view.more(site)}>更多操作</button>
      </div></div>}
    <div className={m.end}><span>使用共用路径时无需申请独立域名。</span>
      <button type="button" className={m.primary} onClick={()=>go(site.id,1)}>接入域名 <ArrowRight size={15}/></button></div>
  </section>
}

function ManagedSettings({site,session,request,view,go,platform,filing,refresh}:SiteProps & {filing:boolean}) {
  const [source,setSource]=useState<Awaited<ReturnType<typeof readManagedSettings>>>()
  const [failed,setFailed]=useState(false)
  const [retry,setRetry]=useState(0)
  useEffect(()=>{
    setFailed(false)
    const ctrl=new AbortController()
    readManagedSettings(request,site.id,ctrl.signal).then(result=>{
      if(!ctrl.signal.aborted)setSource(result)
    }).catch(error=>{
      if(ctrl.signal.aborted)return
      if(error instanceof AccessChanged)session.onAccessLost()
      else setFailed(true)
    })
    return ()=>ctrl.abort()
  },[site.id,request,session,retry])
  const back=()=>{go(site.id,filing?3:0);refresh()}
  if(!source)return <SiteFrame view={view}><div className={m.root}><div className={m.line}>
    {failed?<><span>暂时无法读取站点设置。</span><button type="button" onClick={()=>setRetry(n=>n+1)}>重试</button></>:'正在读取站点设置…'}
    <button type="button" onClick={back}>返回网站管理</button></div></div></SiteFrame>
  return <StudioFrame navigation={{account:session.account,roleLabel:session.roleLabel,overview:view.home,
    platform:view.platform?()=>platform(0):undefined,area:'overview'}}>
    <SiteManagement {...source} initial={source.settings} session={session} request={request} startFiling={filing}
      returnLabel="返回网站管理" onBack={back} onDomains={()=>go(site.id,1)}
      onReload={()=>{setSource(undefined); setRetry(n=>n+1)}}/>
  </StudioFrame>
}

export function SiteFlow(props:SiteProps) {
  const {site,view,session,platform,actions,open,go,refresh}=props
  const edge=useIngress(props,site.id)
  const data=edge.data
  const [editor,setEditor]=useState<'profile'|'filing'>()
  const [domain,setDomain]=useState('')
  const [tab,setTab]=useState(0)
  const binding=data?.bindings.find(row=>row.id===domain) ?? data?.bindings.find(row=>row.route==='primary') ?? data?.bindings[0]
  const live=binding?.status?.live
  const step=props.step ?? (live ? 4 : 0)
  const next=(value:number)=>{setEditor(undefined);setTab(0);go(site.id,value)}
  const sites=view.data.sites.filter(row=>row.management?.read)
  const status=[site.published?'已建站':'筹备中',!binding?'待绑定':binding.verifiedAt&&!binding.dnsError?'已核验':'待核验',
    binding?.deployed ? binding.status?.ready?'已部署':'待核对':binding?.mode?'待部署':'待配置',live?'已切换':'未切换',site.state==='paused'?'已暂停':site.published?'运行中':'筹备中']
  const maintenance=['运行状态',...(session.platform?.lifecycle?['站点管理']:[]),'变更记录']
  const operation=maintenance[tab]
  if(editor)return <ManagedSettings {...props} filing={editor==='filing'} go={(_,step)=>next(step)}/>
  return <SiteFrame view={view}><div className={m.root}>
    <div className={m.heading}>
      <div className={m.site}><Building2 size={20}/>
        <select aria-label="切换网站" value={site.id} onChange={e=>go(e.target.value,step)}>
          {sites.map(row=><option value={row.id} key={row.id}>{taskSiteName(row,sites)}</option>)}
        </select>
        <span>{site.enterpriseName}</span>
      </div>
      <button type="button" className={m.link} onClick={view.home}><ArrowLeft size={15}/>全部网站</button>
    </div>
    <nav aria-label="网站管理流程" className={m.rail}>
      {steps.map((title,index)=><React.Fragment key={title}>
        {index>0 && <ChevronRight size={16}/>}
        <button type="button" aria-current={step===index?'step':undefined} onClick={()=>next(index)}>
          <b>{!index && site.published?<Check size={16}/>:index+1}</b>
          <span><strong>{title}</strong><small>{status[index]}</small></span>
        </button>
      </React.Fragment>)}
    </nav>
    {step===0 ? <SiteProfile {...props} edit={()=>setEditor('profile')}/> : <>
      <IngressNotice edge={edge}/>
      {data && <fieldset className={m.form} disabled={edge.busy}>
        {step!==4 && data.bindings.length>0 && <div className={m.picker}>
          <label>管理域名<select aria-label="管理域名" value={binding?.id} onChange={event=>setDomain(event.target.value)}>
            {data.bindings.map(row=><option key={row.id} value={row.id}>{row.host} · {row.route==='primary'?'主域名':row.route==='alias'?'别名':'未切换'}</option>)}
          </select></label>
        </div>}
        {step===1 && <DomainBinding edge={edge} data={data} binding={binding} go={next} choose={setDomain}/>}
        {step===2 && <>
          <SharedCertificate edge={edge} data={data} platform={session.platform?.lifecycle ? ()=>platform(1) : undefined}/>
          <Certificate key={binding?.id || 'unbound'} edge={edge} data={data} binding={binding} go={next}/>
        </>}
        {step===3 && <>
          <section className={m.panel}><div className={m.line}><div><strong>{site.name}</strong><small>
            {site.state==='active' && site.published?'已有开放版本':'网站尚未开放，请先核对发布状态'}</small></div>
            <div className={m.buttons}>
              {site.management?.configure && <button type="button" onClick={async()=>{
                if(!data.privateCA && binding?.verifiedAt && binding.route!=='alias' &&
                  !await edge.submit({action:'filing',id:binding.id}))return
                setEditor('filing')
              }}>核对备案与版权</button>}
              {['visit','discovery','releases'].map(k=>{
                const action=actions.get(k)
                return action && <button type="button" key={k} onClick={action.run}>{action.label}</button>
              })}
            </div>
          </div></section>
          <Launch edge={edge} data={data} binding={binding} go={next}/>
        </>}
      </fieldset>}
      {step===4 && <section className={m.panel}>
        <div className={m.tabs}>{maintenance.map((title,index)=><button type="button" key={title}
          aria-pressed={tab===index} onClick={()=>setTab(index)}>{title}</button>)}</div>
        {operation==='站点管理'? <LifecycleCenter {...props} siteId={site.id} onRefresh={refresh}/> :
          operation==='变更记录'? data && <Events events={data.events}/> : <>
            <Row title="共用路径">/sites/{site.slug}　·　{status[4]}</Row>
            {data?.bindings.map(row=><div className={m.line} key={row.id}>
              <div><strong>{row.host}</strong><small>{row.status?.error || (row.status?.live?'已开放':'尚未切换')}　·　
                {!row.deployed ? row.mode?'待部署':'未申请' : row.renew?'自动续期':'人工换证'}　{stamp(row.status?.expiresAt)}</small></div>
              <button type="button" onClick={()=>{setDomain(row.id);next(2)}}>证书管理</button></div>)}
            {data && !data.bindings.length && <div className={m.line}>尚无独立域名。<button type="button" onClick={()=>next(1)}>接入域名</button></div>}
            <div className={m.buttons}>
              {['quality','runAudit','incident','releaseAudit','exchange','offboard'].map(key=>{
                const item=actions.get(key)
                return item && <button key={key} type="button" onClick={item.run}>{item.label}</button>
              })}
              {site.studio && site.permissions.configure && continuitySections.map(section=>session.platform?.[section] &&
                <button type="button" key={section} onClick={()=>open(site.id,{kind:'continuity',section})}>{continuityTitles[section]}</button>)}
            </div>
          </>}
      </section>}
    </>}
  </div></SiteFrame>
}
