import React, { type ReactNode } from 'react'
import type { Locale, PortalMenu, PortalSite } from '../../../lib/design/public-model'
import type { DesignV1 } from '../../../lib/design/resolve'
import { palette } from '../surface'
import { isImagePath, linkAttributes, validLink, visibleLink } from '../links'
import { Logo } from '../builder-primitives/enhancements'
import { FilingArea, contactLines } from '../FooterDetails'
import { PartnerLinks, OfficialAccounts } from '../FooterChannels'
import { SiteSearch } from '../SiteSearch'
import { validSearchScope } from '../search-model'
import { carbonAsset } from './assets'
import { branchHref } from './ServiceParts'
import type { CarbonLinks } from './model'

import { Icon } from './Icon'

type Props = {site:PortalSite;lang:Locale}
const number = (i:number) => String(i+1).padStart(2,'0')
function MenuLink({item,children,className}:{item:PortalMenu;children?:ReactNode;className?:string}) {
  if (item.approvedExternal && !item.disabledReason && /^https?:\/\//i.test(item.href)) {
    try {
      const url = new URL(item.href)
      if (!url.username && !url.password && !url.port && url.href===item.href) {
        return <a className={className} href={item.href} rel="noopener noreferrer" referrerPolicy="no-referrer">{children ?? item.label}</a>
      }
    } catch { return null }
  }
  return visibleLink(item) ? <a className={className} {...linkAttributes(item)}
    aria-current={item.current ? 'page' : undefined}>{children ?? item.label}</a> : null
}

function Mark({site,footer=false}:{site:PortalSite;footer?:boolean}) {
  const image = footer ? site.identity?.footer : site.identity?.header
  const name = site.shortName || site.name
  const mark = <>{image && isImagePath(image.src) && <Logo key={image.src} src={image.src}
    width={image.width} height={image.height} alt=""/>}<strong>{name}</strong></>
  return site.home ? <a className="logo" {...linkAttributes({label:site.name,href:site.home,disabledReason:site.homeDisabledReason},true)}
    data-background={image?.background} data-combined={image?.combined}>{mark}</a> : <span className="logo">{mark}</span>
}

function groupLinks(en:boolean,links:CarbonLinks,nav:readonly PortalMenu[]) {
  const t = (zh:string,english:string)=>en ? english : zh
  const items = (...list:[string|undefined,string][]) => list.flatMap(([href,label])=>href ? [{label,href}] : [])
  const groups = [
    {label:t('产品与选型','Products'),items:items([links.products,t('产品中心','Product centre')],
      [links.uses,t('按用途选材','Select by use')],[links.compare,t('技术指标对照','Compare specifications')],
      [links.downloads,t('样品与资料','Samples and resources')])},
    {label:t('行业应用','Applications'),items:items([links.applications,t('应用领域','Applications')],
      [links.electrode,t('电极本体','Electrode body')],[links.nipple,t('螺纹接头','Threaded nipple')],[links.anode,t('负极焦','Anode coke')])},
    {label:t('技术与研发','Technology'),items:items([links.institute,t('高端碳材料研究院','Research institute')],
      [links.quality,t('质量与检测','Quality and testing')],[links.downloads,t('资料与资质','Resources')],
      [links.methods,t('检验方法','Test methods')])},
    {label:t('走进恒源','About'),items:items([links.about,t('公司简介','Profile')],[links.plant,t('生产基地','Production base')],
      [links.certificates,t('资质与荣誉','Credentials')],[links.responsibility,t('安全环保与责任','Responsibility')],
      [links.careers,t('人才招聘','Careers')],[links.procurement,t('采购与合作','Procurement and cooperation')])},
    {label:t('新闻中心','News'),items:items([links.news,t('企业新闻','Company news')],
      [links.disclosure,t('环境公示','Environmental notices')],[links.tenders,t('采购公告','Tender notices')])},
  ]
  const result:{label:string;items:PortalMenu[];active?:boolean}[] = []
  const seen = new Set<string>()
  for (const row of nav) {
    if (row.contact && !row.children?.length) continue
    const found = groups.find(g=>g.label===row.label || g.items[0]?.href===row.href)
    if (found) seen.add(found.label)
    const rows = [row,...(row.children ?? []),...(found?.items ?? [])]
    const unique = rows.filter((r,i)=>!r.href || rows.findIndex(other=>other.href===r.href)===i)
    result.push({label:row.label,items:unique,active:row.current || row.children?.some(item=>item.current)})
  }
  for (const group of groups) {
    if (!group.items.length || seen.has(group.label)) continue
    if (group===groups[0] && links.products) result.unshift(group)
    else if (group!==groups[0]) result.push(group)
  }
  return result
}

export function CarbonSearchControl({site,lang,inline=false}:{site:PortalSite;lang:Locale;inline?:boolean}) {
  const scope = site.searchScope
  return site.enabledModules?.search===true && validSearchScope(scope) && site.carbonLinks?.search
    ? <SiteSearch scope={scope} lang={lang} carbon={site.carbonLinks} inline={inline}/> : null
}

function Header({site,lang}:Props) {
  const en = lang==='en'
  const links:CarbonLinks = site.carbonLinks ?? {home:''}
  const groups = groupLinks(en,links,site.navigation ?? [])
  const alternate = site.enabledModules?.bilingual===true && visibleLink(site.alternate) ? site.alternate : undefined
  const close = en ? 'Close navigation' : '关闭导航'
  const contact = site.navigation?.find(i=>i.contact && !i.children?.length) ??
    (links.contact ? {href:links.contact,label:en?'Contact':'联系我们'} : undefined)
  const language = alternate && <MenuLink item={alternate}>{en?'中文':'EN'}</MenuLink>
  const panel = (index:number)=>'carbon-menu-'+index
  return <>
    <header className="hdx pad" id="carbon-top">
      <Mark site={site}/>
      <nav aria-label={en?'Navigation':'主导航'}>{groups.map((g,i)=>
        <span key={i} className={g.active?'on':''}>
          {g.items.length===1 && g.items[0].href!==links.products ? <MenuLink item={g.items[0]}>{g.label}</MenuLink> :
            <button type="button" popoverTarget={panel(i)}>{g.label}</button>}
        </span>)}</nav>
      <div className="hx">
        <CarbonSearchControl site={site} lang={lang}/>
        {language && <span className="desk">{language}</span>}
        {contact && <b className="desk"><MenuLink item={contact}>{contact.label} <Icon name="go"/></MenuLink></b>}
        {(groups.length>0 || language || contact) && <button type="button" className="baricon" popoverTarget={panel(0)}
          aria-label={en?'Navigation':'展开导航'}><Icon name="menu"/></button>}
      </div>
    </header>
    {(groups.length ? groups : [{label:en?'Navigation':'导航',items:[]}]).map((group,i)=>{
      const products = links.products && group.items.some(item=>item.href===links.products)
      return <div key={i} id={panel(i)} popover="auto" className="cd-navigation" aria-label={group.label}>
        <section className="menuopen pad">
          <div className="flex"><div className="route">Explore Hengyuan</div>
            <button type="button" popoverTarget={panel(i)} popoverTargetAction="hide" className="circle" aria-label={close}>
              <Icon name="close"/></button></div>
          <h1>{group.label}</h1>
          <div className="navbox">
            <div className="pathlist">{group.items.map((item,n)=><MenuLink key={n} item={item} className="flex">
              <em>{number(n)}</em><span>{item.label}</span><Icon name="go"/></MenuLink>)}</div>
            {products && <><div>{links.categories?.map(c=><span key={c.slug}>
              <a href={c.href}>{c.label}</a><Icon name="go"/></span>)}</div>
              <article className="white fit"><figure><img className="shot" src={carbonAsset('C-M04')} alt=""/></figure>
                <div><h3>{en?'Petroleum needle coke':'油系针状焦'}</h3>
                  <a className="link" href={links.products}>{en?'Product catalogue':'进入产品目录'}</a></div>
                <small>{en?'AI illustration':'AI 示意'}</small></article></>}
          </div>
          {groups.map((item,n)=>n!==i && <button className="moremenu flex" type="button" key={n} popoverTarget={panel(n)}>
            {item.label}<Icon name="more"/></button>)}
          {contact && <MenuLink item={contact} className="moremenu flex"/>}
          {alternate && <div className="moremenu">{language}</div>}
        </section>
      </div>
    })}
  </>
}

export function SiteIndex({site,lang}:Props) {
  const en = lang==='en'
  const links:CarbonLinks = site.carbonLinks ?? {home:''}
  const groups = groupLinks(en,links,site.navigation ?? [])
  const contact = [[links.contact,en?'Contact us':'企业联系'],[links.sales,en?'Business enquiries':'业务咨询'],
    [links.privacy,en?'Privacy notice':'隐私说明']].flatMap(([href,label])=>href && label ? [{href,label}] : [])
  if (contact.length) groups.push({label:en?'Contact':'联系与服务',items:contact})
  return <div className="cd-resources"><div className="tech">
    <section className="pad xt-sec xt-top xt-maphead xt-tint">
      <article><div className="route">Site Index</div><h1>{en?'Site map':'网站地图'}</h1></article>
      <CarbonSearchControl site={site} lang={lang} inline/>
    </section>
    <section className="pad xt-sec xt-sitemap">{groups.map((group,i)=>{
      const categories = links.products && group.items.some(item=>item.href===links.products) ? links.categories : []
      return <article key={i}><div className="row"><em>{number(i)}</em><h2>{group.label}</h2></div>
        <div className="xt-navitems">{[...group.items,...(categories ?? [])].map((item,k)=>
          <MenuLink key={k} item={item}><span>{item.label}<Icon name="go"/></span></MenuLink>)}</div>
      </article>
    })}</section>
  </div></div>
}

export function CarbonMissing({site,lang,back}:Props & {back?:PortalMenu}) {
  const en = lang==='en'
  const links:CarbonLinks = site.carbonLinks ?? {home:''}
  const home = {href:site.home,label:en?'Home':'返回首页',disabledReason:site.homeDisabledReason}
  const products = {href:links.products ?? '',label:en?'Catalogue':'产品目录'}
  const catalogue = site.enabledModules?.products===true && validLink(products)
  const scope = site.searchScope
  const search = site.enabledModules?.search===true && validSearchScope(scope) && !!links.search
  const items:PortalMenu[] = []
  if (validLink(back)) items.push(back)
  if (links.sitemap && (validLink(home) || !links.sitemap.includes('tab=sitemap'))) {
    items.push({href:links.sitemap,label:en?'Site map':'网站地图',description:en?'Browse all sections':'浏览各栏目入口'})
  }
  if (links.contact) items.push({href:links.contact,label:en?'Contact':'企业联系',
    description:en?'Find the right department':'查找对应业务部门'})
  const routes:PortalMenu[] = items.filter(validLink)
  return <div className="cd-resources cd-missing"><div className="tech">
    <section className="pad xt-sec xt-top xt-dark white"><article>
      <div className="route">Page not found</div><h1>{en?'Page not found':'页面已失效'}</h1>
      <p>{en?'This link may have changed or the content may have been withdrawn.':'当前链接可能已变更或内容已撤回。'}
        {catalogue && (en?' Return to the catalogue':'请返回产品目录')}
        {search && <span className="cd-search-advice">{catalogue
          ? en?' or search again by product, application or test method':'，或尝试按品名、用途与检验方法重新搜索'
          : en?' Search this site.':'请尝试重新搜索。'}</span>}
        {catalogue && (en?'.':'。')}
      </p>
      {(validLink(home) || catalogue) && <div className="xt-act">
        {validLink(home) && <MenuLink item={home} className="btn">{home.label} <Icon name="go"/></MenuLink>}
        {catalogue && <MenuLink item={products} className="cd-catalogue-link">
          <span className="link">{products.label} <Icon name="go"/></span></MenuLink>}
      </div>}
    </article><aside className="xt-error" aria-label="404">4<div className="plate">
      <img src={carbonAsset('C-M14')} alt=""/></div>4</aside></section>
    {(search || routes.length>0) && <section className="pad xt-sec xt-split xt-try"><article className="xt-title"><div className="route">Find a page</div>
      <h2>{en?'Find a page':'重新查找'}</h2></article><article>
      {search && <div className="cd-retry-search">
        <SiteSearch scope={scope} lang={lang} carbon={catalogue ? links : {...links,products:undefined}} inline carbonMissing/>
        <span className="circle" aria-hidden="true"><Icon name="next"/></span>
      </div>}
      {routes.length>0 && <div className="xt-rows">{routes.map((item,i)=>
        <MenuLink key={i} item={item}><article>
          <em>{number(i)}</em><div><h3>{item.label}</h3>{item.description && <p>{item.description}</p>}</div>
          <Icon name="go"/>
        </article></MenuLink>)}</div>}
    </article></section>}
  </div></div>
}

function Footer({site,lang}:Props) {
  const en = lang==='en'
  const links:CarbonLinks = site.carbonLinks ?? {home:''}
  const nav = (site.footerLinks ?? []).flatMap(row=>[row,...(row.children ?? [])])
  const contact = contactLines(site.contact)
  const items = (...list:[string|undefined,string][]):PortalMenu[] => list.flatMap(([href,label])=>
    href ? [nav.find(row=>row.href===href) ?? {href,label}] : [])
  const entries = items([links.sales,en?'Products':'产品咨询'],
    [branchHref({site,links},'raw'),en?'Raw materials':'原料采购'],
    [branchHref({site,links},'supplies'),en?'Supplies':'物资采购'])
  const utility = items([links.about,en?'About us':'企业介绍'],[links.downloads,en?'Documents':'技术资料'],
    [links.careers,en?'Careers':'人才招聘'],[links.disclosure,en?'Notices':'公示公告'])
  const privacy = nav.find(row=>/\/privacy(?:[?#]|$)/.test(row.href)) ??
    (links.privacy ? {href:links.privacy,label:en?'Privacy notice':'隐私说明'} : undefined)
  const channels = site.channels
  return <footer className="ftx pad" id="site-footer" tabIndex={-1}>
    {(!!entries.length || (contact.hasActions && !site.contact?.address && !site.contact?.hours)) && <div className="white flex fc">
      <h2>{en?'Get in touch':'与恒源联系'}</h2>
      <div className="row">{entries.length ? entries.map((item,i)=><MenuLink item={item} key={i} className="link">
        {item.label}<Icon name="go"/></MenuLink>) : contact.actions}</div></div>}
    <div className="fx flex"><Mark site={site} footer/>
      <div className="row">{utility.map((item,i)=><MenuLink key={i} item={item}/>)}</div>
      <a className="circle" href="#carbon-top" aria-label={en?'Top':'返回顶部'}><Icon name="next"/></a>
    </div>
    {(entries.length > 0 || site.contact?.address || site.contact?.hours || !contact.hasActions) && contact.address}
    {!!channels?.footer.length && <OfficialAccounts lang={lang} placement="footer" accounts={channels.footer}/>}
    {!!channels?.groups.length && <PartnerLinks lang={lang} groups={channels.groups} brand="carbon"/>}
    <div className="legal flex">{site.footerText && <span>{site.footerText}</span>}
      <span>{privacy && <MenuLink item={privacy}/>} {links.sitemap && <a href={links.sitemap}>{en?'Site map':'网站地图'}</a>}</span>
      <FilingArea lang={lang} registration={site.registration} filingPending={site.filingPending}/>
    </div>
  </footer>
}

export function CarbonFrame({site,lang,design,children}:Props & {design:DesignV1;children:ReactNode}) {
  return <div className="hyb-frame hyp-portal" lang={lang==='zh'?'zh-CN':'en'} data-theme={design.theme}
    data-brand="carbon" data-density={design.shell.density} style={palette(design.surfaces[design.tone])}>
    <div className="carbon-d">
      <a className="hyb-skip" href="#hyb-main">{lang==='zh'?'跳至正文':'Skip to content'}</a>
      <Header site={site} lang={lang}/>
      <main id="hyb-main" tabIndex={-1}>{children}</main>
      <Footer site={site} lang={lang}/>
    </div>
  </div>
}
