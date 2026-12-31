import React, { type ReactNode } from 'react'
import type { Locale, PortalMenu, PortalSite } from '../../../lib/design/public-model'
import type { DesignV1 } from '../../../lib/design/resolve'
import { ruilaiAsset } from '../../../lib/design/ruilai-assets'
import { Logo } from '../builder-primitives/enhancements'
import { OfficialAccounts, PartnerLinks } from '../FooterChannels'
import { contactLines, FilingArea } from '../FooterDetails'
import { isImagePath, isPublicPath, linkAttributes, visibleLink } from '../links'
import { validSearchScope } from '../search-model'
import { SiteSearch } from '../SiteSearch'
import { palette } from '../surface'
import { MenuPanel, MenuSearch, MenuTrigger } from './HomeMenu'
import { Icon, Threads } from './Icon'
import type { RuilaiLinks } from './model'

type Props = {site:PortalSite;lang:Locale}
type Group = {title:PortalMenu;items:readonly PortalMenu[];kind?:string}
type Item = [string|undefined,string,string]

function usable(item:PortalMenu) {
  if (!item.label.trim()) return false
  if (item.approvedExternal && !item.disabledReason) {
    if (!/^https?:\/\//i.test(item.href)) return false
    try {
      const url = new URL(item.href)
      return !url.username && !url.password && !url.port && url.href === item.href
    } catch { return false }
  }
  return visibleLink(item)
}

function MenuLink({item,children,className}:{item:PortalMenu;children?:ReactNode;className?:string}) {
  if (!usable(item)) return null
  if (item.approvedExternal && !item.disabledReason) {
    return <a className={className} href={item.href} rel="noopener noreferrer" referrerPolicy="no-referrer">
      {children ?? item.label}</a>
  }
  return <a className={className} {...linkAttributes(item)}
    aria-current={item.current ? 'page' : undefined}>{children ?? item.label}</a>
}

function markLink(site:PortalSite):PortalMenu {
  return {href:site.home,label:site.name,disabledReason:site.homeDisabledReason}
}

function Mark({site,footer=false}:{site:PortalSite;footer?:boolean}) {
  const image = footer ? site.identity?.footer : site.identity?.header
  const link = markLink(site)
  const contents = <span className="rd-lockup" data-background={image?.background} data-combined={image?.combined}>
    {image && isImagePath(image.src) && <Logo key={image.src} src={image.src} alt=""
      width={image.width} height={image.height}/>}
    <strong>{site.shortName || site.name}</strong>
  </span>
  return visibleLink(link) ? <a className="logo" {...linkAttributes(link,true)}>{contents}</a>
    : <span className="logo">{contents}</span>
}

function navigation({site,lang}:Props) {
  const en = lang === 'en'
  const links:RuilaiLinks = site.ruilaiLinks ?? {home:''}
  const t = (zh:string,english:string) => en ? english : zh
  const items = (...list:Item[]):PortalMenu[] => list.flatMap(([href,zh,english]) =>
    isPublicPath(href) ? [{href,label:t(zh,english)}] : [])
  const groups:Group[] = []
  function add(kind:string,head:Item,...list:Item[]) {
    const title = items(head)[0]
    const children = items(...list)
    if (title || children.length) groups.push({kind,title:title ?? {label:t(head[1],head[2]),href:''},items:children})
  }
  add('about',[links.about,'走进瑞来','About us'],
    [links.about,'企业简介','Profile'],[links.culture,'历程与文化','History and culture'],
    [links.plant,'生产基地','Our site'],[links.tour,'基地导览','Site tour'],
    [links.responsibility,'社会责任','Responsibility'],[links.careers,'人才发展','Careers'])
  add('products',[links.products,'化工产品','Products'],
    [links.maleic,'顺酐','Maleic anhydride'],[links.solid,'固酐','Solid maleic anhydride'],
    [links.isobutane,'异丁烷','Isobutane'],[links.propane,'丙烷','Propane'],[links.c5,'碳五','C5'],
    [links.prices,'产品价格','Pricing'])
  add('applications',[links.applications,'材料应用','Applications'],
    [links.applications,'应用查找','Applications'],[links.wind,'风电叶片','Wind blades'],
    [links.yacht,'船艇制造','Boatbuilding'],[links.coating,'防护涂料','Protective coatings'],
    [links.selection,'材料选型','Material selection'])
  add('technology',[links.research,'技术与质量','Technology'],
    [links.research,'技术专题','Technology'],[links.quality,'质量管理','Quality'],
    [links.specifications,'规格与单位','Specifications and units'],[links.resources,'资料中心','Library'],
    [links.resources && links.resources.replace(/#.*/,'')+(links.resources.includes('?')?'&':'?')+'type=msds','安全资料','Safety information'])
  add('news',[links.news,'新闻中心','News'],
    [links.news,'瑞来动态','News'],[links.disclosure,'信息公开','Disclosures'],[links.media,'媒体图库','Media'],
    [links.publications,'刊物','Publications'],[links.videos,'视频专区','Videos'])
  add('contact',[links.contact,'联系瑞来','Contact us'],
    [links.inquiry?.includes('view=RD39') ? links.contact : links.inquiry,'产品咨询','Products'],
    [links.raw,'原料采购','Feedstock'],[links.supplies,'物资采购','Supplies'],
    [links.careers,'人才招聘','Careers'],
    [links.inquiry?.includes('view=RD39') ? links.inquiry : undefined,'咨询清单','Enquiry checklist'])

  // Published navigation owns its order, amended labels, approved external
  // destinations and children. Never reconstruct a URL from a displayed name.
  const configured = site.navigation?.filter(row => (!site.home || row.href !== site.home) &&
    (usable(row) || row.children?.some(usable)))
  const ordered:Group[] = []
  const used = new Set<Group>()
  for (const row of configured ?? []) {
    const match = groups.find(group => !used.has(group) && (
      row.contact && group.kind === 'contact' ||
      row.href && row.href === group.title.href ||
      !row.approvedExternal && row.label === group.title.label))
    if (match) used.add(match)
    const children = row.children?.filter(usable)
    ordered.push({title:row,kind:match?.kind ?? (row.contact ? 'contact' : undefined),
      items:children?.length ? children : match?.items ?? []})
  }
  if (!configured?.length) ordered.push(...groups)
  const alternate = site.enabledModules?.bilingual === true && visibleLink(site.alternate) ? site.alternate : undefined
  const search = site.enabledModules?.search === true && links.search && validSearchScope(site.searchScope)
    ? site.searchScope : undefined
  return {en,links,t,groups:ordered,alternate,search,items}
}
type Navigation = ReturnType<typeof navigation>

function MapContents({nav}:{nav:Navigation}) {
  const {groups,t,links,search,alternate} = nav
  return <>
    <div className="sv-mapgrid">
      {groups.map(({title,items},index)=><article key={index} data-group={index}>
        <h3>{usable(title) ? <MenuLink item={title}>{title.label}<Icon name="ne"/></MenuLink> : title.label}</h3>
        {items.map((item,k)=><MenuLink key={k} item={item}>
          {item.label}{item.href && item.href===links.solid && <i/>}
        </MenuLink>)}
      </article>)}
    </div>
    {(search || alternate) && <div className="sv-menu-b flex">
      {search && <MenuSearch label={t('站内搜索','Search this site')}/>}
      {alternate && <MenuLink item={alternate} className="rd-locale">{t('English','中文')}　<Icon name="ne"/></MenuLink>}
    </div>}
  </>
}

function Header({site,lang,nav,homeApplications}:Props & {nav:Navigation;homeApplications?:boolean}) {
  const {t,en,groups,links,alternate,search} = nav
  const contact = groups.find(group=>group.kind==='contact')?.title
  const title = t('网站导航','Navigation')
  const peek = ruilaiAsset('R-M12')
  return <>
    <header className="rd-hd pad" id="rd-top">
      <Mark site={site}/>
      <nav aria-label={title}>
        {groups.map(({kind,title:item,items},index)=>{
          if (kind === 'contact') return null
          const active = item.current || items.some(child=>child.current)
          const app = homeApplications && kind === 'applications'
          return <span key={index} className={active ? 'rd-current' : undefined} data-kind={kind}>
            {app ? <a href="#rd-applications">{item.label}</a> : items.length ?
              <MenuTrigger group={index}>{item.label}</MenuTrigger> : <MenuLink item={item}/>}
          </span>
        })}
      </nav>
      <div className="rd-tools">
        {search && <SiteSearch scope={search} lang={lang} ruilai={{
          home:links.home,products:links.products,prices:links.prices,resources:links.resources,specifications:links.specifications,
          raw:links.raw,supplies:links.supplies,inquiry:links.inquiry,contact:links.contact,procurement:links.procurement,
          maleic:links.maleic,maleicIdentity:links.maleicIdentity,solid:links.solid,culture:links.culture,
        }}/>}
        {alternate && <MenuLink className="lang desk" item={alternate}>{en?'中文':'EN'}</MenuLink>}
        {contact && <MenuLink className="ask desk" item={contact}>{t('联系我们','Contact us')} <Icon name="ne"/></MenuLink>}
        {(!!groups.length || alternate) && <MenuTrigger label={title}><Icon name="menu"/></MenuTrigger>}
        {links.sitemap && <MenuLink className="rd-map-fallback" item={{label:title,href:links.sitemap}}>
          <Icon name="menu"/><span>{title}</span></MenuLink>}
      </div>
    </header>
    {(!!groups.length || alternate) && <MenuPanel title={title} close={t('关闭','Close')} peek={peek}>
      <MapContents nav={nav}/>
    </MenuPanel>}
  </>
}

export function RuilaiMap(props:Props) {
  const nav = navigation(props)
  return <>
    <section className="pad ui-lead fit"><Threads/><article>
      <div className="tag row"><i/><b>{props.site.shortName || props.site.name}</b>
        <em>/</em>{nav.t('浏览索引','Index')}</div>
      <h1 className="hd">{nav.t('网站地图','Site map')}<i/></h1>
    </article></section>
    <section className="pad sv-map"><MapContents nav={nav}/></section>
  </>
}

function Footer({site,lang,nav}:Props & {nav:Navigation}) {
  const {t,items,links} = nav
  const published = (site.footerLinks ?? []).flatMap(item=>[item,...(item.children ?? [])]).filter(usable)
  const entries = items([links.inquiry,'产品咨询','Products'],[links.raw,'原料采购','Feedstock'],
    [links.supplies,'物资采购','Supplies'])
  const utility = items([links.careers,'人才招聘','Careers'],[links.responsibility,'安全环保','HSE'],
    [links.disclosure,'信息公开','Disclosures'],[links.contact,'联系方式','Contact'])
  const privacy = items([links.privacy,'隐私政策','Privacy'],[links.sitemap,'网站地图','Site map'])
  const channels = site.channels
  const details = contactLines(site.contact)
  return <footer className="rd-ft" id="site-footer" tabIndex={-1}>
    {(!!entries.length || links.contact || details.hasActions) && <div className="contact pad flex">
      <div><h2>{links.contact ? <MenuLink item={{href:links.contact,label:t('联系瑞来','Contact us')}}/> : t('联系瑞来','Contact us')}</h2>
        <div className="row">{entries.length ? entries.map(item=>
          <MenuLink key={item.href} item={item}>{item.label} <Icon name="ne"/></MenuLink>) : details.actions}</div>
      </div>
      <strong lang="en">RUILAI<i>.</i></strong>
    </div>}
    <div className="base pad">
      <div className="flex">
        <Mark site={site} footer/>
        <div className="row">{utility.map(item=><MenuLink key={item.href} item={item}/>)}</div>
        <a className="circle up" href="#rd-top" aria-label={t('返回顶部','Top')}><Icon name="ar"/></a>
      </div>
      {(entries.length>0 || site.contact?.address || site.contact?.hours || !details.hasActions) && details.address}
      {!!channels?.footer.length && <OfficialAccounts lang={lang} placement="footer" accounts={channels.footer}/>}
      {!!channels?.groups.length && <PartnerLinks lang={lang} groups={channels.groups} brand="ruilai"/>}
      <div className="legal flex">
        <span>{site.footerText || '© '+site.name}</span>
        <span className="desk">{privacy.map(item=>
          <MenuLink key={item.href} item={published.find(link=>link.href===item.href) ?? item}/>)}</span>
        <FilingArea lang={lang} registration={site.registration} filingPending={site.filingPending}/>
      </div>
    </div>
  </footer>
}

export function RuilaiFrame({site,lang,design,children,homeApplications}:Props & {
  design:DesignV1;children:ReactNode;homeApplications?:boolean
}) {
  const nav = navigation({site,lang})
  return <div className="hyb-frame hyp-portal" lang={lang==='zh'?'zh-CN':'en'} data-theme={design.theme}
    data-brand="ruilai" data-density={design.shell.density} style={palette(design.surfaces[design.tone])}>
    <div className="rd-site">
      <a className="hyb-skip" href="#hyb-main">{nav.t('跳至正文','Skip to content')}</a>
      <Header site={site} lang={lang} nav={nav} homeApplications={homeApplications}/>
      <main id="hyb-main" tabIndex={-1}>{children}</main>
      <Footer site={site} lang={lang} nav={nav}/>
    </div>
  </div>
}
