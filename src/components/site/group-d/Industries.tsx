import React from 'react'
import type { PortalLink } from '../../../lib/design/public-model'
import { visibleLink } from '../links'
import { Action, Eyebrow, Go, Heading, homeParts, Icon, itemLink, Photo, type Part } from './HomeParts'
import { Dial, Wood } from './IndustriesArt'
import { activeSite, Destination, IndustryContacts, IndustryDirectory } from './IndustriesDirectory'
import type { GroupView } from './model'

function Picture({part,kind='',caption,lead=false,keepSlot=false}:{
  part?:Part;kind?:string;caption?:Part;lead?:boolean;keepSlot?:boolean
}) {
  const image = part?.binding.image
  const dial = part && kind === 'meter' && !image
  if (!image && !dial && !keepSlot) return null
  return <div className={'industry-figure fit '+kind} {...part?.props}>
    {dial && part ? <Dial id={part.block.key}/> : <Photo image={image} lead={lead}/>}
    {caption && <small {...caption.props}>{caption.title}</small>}
  </div>
}

function businessImage(key:string) {
  return key === 'trade' ? 'globe' : key === 'bags' ? 'loom' : key === 'valves' ? 'meter' : key === 'gaskets' ? 'seal' : ''
}

export function GroupIndustries(view:GroupView) {
  const {scene,page,lang,preview} = view
  const en = lang === 'en'
  const number = Number(scene.slice(2))
  const n = number >= 81 && number <= 84 ? number-76 : number === 79 ? 5 : number === 77 ? 8 : number === 39 ? 26 : number
  const prefix = 'gd'+String(n).padStart(2,'0')+'-'
  const part = homeParts(view)
  const get = (key:string) => part(prefix+key)
  const lead = get('lead')
  const heading = lead?.title || page.title
  const summary = lead?.body || page.description
  const location = get('location')
  const cross = get('cross')
  // The company heading can open GD39 only for one explicitly linked C04
  // unit. Leave the two city links and the domestic product actions intact.
  const city = get('linyi')?.binding.action
  const business = get('carbon')?.binding.action
  const units = n === 5 && !preview && city?.href && !city.disabledReason && business?.href && !business.disabledReason
    ? view.enterprise?.units.filter(unit => unit.detail === city.href &&
      unit.businesses.some(line => line.detail === business.href)) : undefined
  const member = units?.length === 1 && activeSite(units[0]) ? units[0] : undefined
  function link(action?:PortalLink) {
    if (preview && action?.label.trim())
      return {...action,href:'',disabledReason:action.disabledReason || (en ? 'Preview' : '预览')}
    return visibleLink(action) ? action : undefined
  }
  function actions(section?:Part) {
    return (section?.binding.items ?? []).map(item => link(itemLink(item))).filter(visibleLink)
  }
  // Resolve only an unambiguous assignment for this page. Multiple contacts
  // remain separate in the directory projection, never picked by row order.
  const directions = view.enterprise?.contacts.flatMap(unit => unit.lines)
  const assignment = directions?.length === 1 ? directions[0] : undefined
  const contactUnit = assignment && view.enterprise?.contacts.find(unit => unit.lines.includes(assignment))
  const soleContact = n >= 27 && n <= 30 && !!assignment?.href && !!get(n === 30 ? 'strap' : 'brief-main')
  function inquiry(row:Part) {
    if (assignment) return link({href:assignment.href ?? '',label:assignment.contact})
    return link(row.binding.action)
  }
  function banner(name=page.eyebrow) {
    return <div className="bnr">{name && <Eyebrow field>{name}</Eyebrow>}<h1 data-field="title">{heading}</h1></div>
  }
  function hub(plain?:Part) {
    return <section className="hub pad night fit" {...lead?.props}>
      <Wood/>{banner(plain ? 'INDUSTRIES' : page.eyebrow)}
      <p {...plain?.props} data-field="body">{plain?.body || summary}</p>
    </section>
  }
  function poster(kind='') {
    return <section className={'poster fit night pad '+(kind ? 'object' : 'full')} {...lead?.props}>
      {kind && <Wood/>}
      <Picture part={lead} kind={kind} caption={get('caption')} lead/>
      <div className="type">
        {banner()}<p data-field="body">{summary}</p>
        {location && <small className="row" {...location.props}>
          <Icon type="pin"/>
          <Go to={soleContact && contactUnit ? link({href:contactUnit.directory,label:contactUnit.title}) : undefined}>{location.title}</Go>
        </small>}
      </div>
    </section>
  }
  function tabs(selected=0) {
    const row = get('tabs')
    if (!row) return null
    const items = actions(row).map((a,i) => <Go key={i} to={a}><span className="row">{a.label}<Icon type="down"/></span></Go>)
    items.splice(selected,0,<span key="current" aria-current="page" className="row hl">{row.title}<Icon type="down"/></span>)
    return <section className="tabs flex pad ivory" {...row.props}>{items}</section>
  }
  function spread(key:string,kicker:string,style='',kind='',second?:string) {
    const row = get(key)
    if (!row) return null
    const action = (n === 28 && key === 'floor' || n === 30 && key === 'company') ? inquiry(row) : link(row.binding.action)
    const other = second ? get(second) : undefined
    const date = get(key+'-date')
    return <section className={'sheet pad '+style} {...row.props}>
      <div>
        <Picture part={row} kind={kind} caption={get(key+'-caption')}/>
        <article>
          {date ? <div className="title"><div {...date.props}><Eyebrow>{date.title}</Eyebrow></div><h2>{row.title}</h2></div>
            : key === 'carbon' && member ? <div className="title">
              <Eyebrow>{kicker}</Eyebrow>
              <h2><button type="button" className="gd-member" aria-haspopup="dialog"
                popoverTarget={'gd39-site-'+member.id}>{row.title}</button></h2>
            </div> : <Heading name={kicker} title={row.title}/>}
          <p data-field="body">{row.body}</p>
          {other ? <div className="buttons"><Action to={action}/>
            <span {...other.props}><Action to={link(other.binding.action)} text={other.title} diagonal/></span>
          </div> : <Action to={action} diagonal/>}
        </article>
      </div>
    </section>
  }
  function catalog(key:string,kicker:string,rows:string[],plain=false) {
    const heading = get(key)
    const entries = rows.flatMap(key => {
      const row = get(key)
      return row ? [{key,row,category:get(key+'-category')}] : []
    })
    if (!heading || !entries.length) return null
    return <section className="catalog pad" {...heading.props} id={prefix+key}>
      <Heading name={kicker} title={heading.title}/>
      <div className="rows">{entries.map(({key,row,category},i) => {
        const to = n === 30 ? inquiry(row) : link(row.binding.action)
        const kind = businessImage(key)
        return <article key={key} {...row.props}>
          {!plain && (row.binding.image || kind === 'meter') ? <Picture part={row} kind={kind}/> :
            <em>{String(i+1).padStart(2,'0')}</em>}
          <div>{category && <small {...category.props}>{category.title}</small>}
            <h3><Go to={to}>{row.title}</Go></h3>
          </div>
          <p data-field="body">{row.body}</p>
          {to && <i className="circle"><Icon type="arrow"/></i>}
        </article>
      })}</div>
    </section>
  }
  function hops() {
    const section = get('hops')
    const items = actions(section)
    if (!items.length) return null
    return <section className="links pad night" {...section?.props}>
      {items.map((a,i) => <div key={i} className="flex"><span>0{i+1}</span><Go to={a}>{a.label}</Go><Icon/></div>)}
    </section>
  }
  function more() {
    const items = actions(cross)
    if (!items.length) return null
    return <section className="cross pad flex ivory" {...cross?.props}>
      {items.map((a,i) => <div key={i}><Eyebrow>{i ? 'EXPLORE NEXT' : en ? 'BACK TO' : 'OVERVIEW'}</Eyebrow>
        <Action to={a} diagonal={i !== 0}/></div>)}
    </section>
  }
  function intro(kicker:string) {
    const row = get('intro')
    if (!row) return null
    return <section className="statement pad flex" {...row.props}>
      <Heading name={kicker} title={n === 29 ? row.title.replace(/^恒源石化(?=安全阀校验中心)/,'恒源石化\n') : row.title}/>
      <div><p data-field="body">{row.body}</p><Action to={link(row.binding.action)}/></div>
    </section>
  }
  function buttons(primary?:PortalLink,secondary?:Part,owner?:Part) {
    const next = link(secondary?.binding.action)
    if (!primary && !next) return null
    return <div className="buttons">
      {primary && <Go to={primary} className="btn"><span {...owner?.props}>{owner?.title || primary.label}</span><Icon/></Go>}
      {next && secondary && <span {...secondary.props}><Action to={next} text={secondary.title}/></span>}
    </div>
  }
  function brief(kicker:string) {
    const row = get('brief'), primary = get('brief-main')
    if (!row) return null
    const to = primary && (n === 33 ? link(primary.binding.action) : inquiry(primary))
    return <section className="hw pad ivory" {...row.props}>
      <div><Heading name={kicker} title={row.title}/>{buttons(to,get('brief-next'),primary)}</div>
      <div>{['step-1','step-2','step-3'].map((key,i) => {
        const step = get(key)
        return step && <article key={key} {...step.props}><small>0{i+1}</small><h3>{step.title}</h3><p>{step.body}</p></article>
      })}</div>
    </section>
  }
  function strap(kicker:string) {
    const row = get('strap')
    if (!row) return null
    return <section className="strap pad night fit" {...row.props}>
      <Wood/><div><Heading name={kicker} title={row.title}/><p>{row.body}</p></div>
      {buttons(n === 30 ? inquiry(row) : link(row.binding.action),get('inquiry'))}
    </section>
  }
  function panorama(kicker:string) {
    const row = get('pan')
    if (!row) return null
    return <section className="pan fit night" {...row.props}>
      <Photo image={row.binding.image}/>
      <div className="pan-copy"><Eyebrow>{kicker}</Eyebrow><h2>{row.title}</h2><Action to={link(row.binding.action)} diagonal/></div>
    </section>
  }
  function choices(kicker:string,keys:string[],samples=false) {
    const title = get(samples ? 'samples' : 'choices')
    if (!title) return null
    return <section className={(samples ? 'samples' : 'triptych')+' pad ivory'} {...title.props}>
      <Heading name={kicker} title={title.title}/>
      <div>{keys.map(key => {
        const row = get(key)
        if (!row) return null
        const to = link(row.binding.action)
        return <article key={key} {...row.props}><Picture part={row}/>
          <div className="flex"><h3><Go to={to}>{row.title}</Go></h3>{to && <Icon/>}</div>
          <p>{row.body}</p>
        </article>
      })}</div>
      {title.body && <small>{title.body}</small>}
    </section>
  }
  function overview() {
    const linyi = get('linyi'), port = get('port')
    const plain = number === 79 || !linyi?.binding.image && !port?.binding.image
    return <>
      {plain ? hub(get('plain')) : <section className="hubs night fit" {...lead?.props}>
        <Picture part={linyi} lead keepSlot/><Picture part={port} lead keepSlot/>
        <div className="lineage"/>
        <div className="focus">{banner()}<p data-field="body">{summary}</p></div>
        <div className="twins flex pad">
          {[linyi,port].map((row,i) => {
            const to = link(row?.binding.action)
            return <div key={i} {...row?.props}>{row && <>
              <small className="row"><Icon type="pin"/>{row.body}</small>
              <h3><Go to={to}>{row.title}{to && <Icon/>}</Go></h3>
            </>}</div>
          })}
        </div>
      </section>}
      {tabs()}
      {plain ? <section className="noPic pad ivory">
        {[['plain-linyi','plain-park','LINYI'],['plain-port','plain-distribution','PORT DICKSON']].map(([key,extra,kicker],i) => {
          const row = get(key), secondary = get(extra), city = i ? port : linyi
          if (!city) return null
          const first = row || get(i ? 'refining' : 'carbon')
          return <article key={key} {...first?.props}>
            <Heading name={kicker} title={row?.title || city.body}/>
            <div><h3 {...city.props}><Go to={link(city.binding.action)}>{city.title}</Go></h3><p>{first?.body}</p>
              <div className="buttons"><Action to={link(first?.binding.action)}/>
                {secondary && <span {...secondary.props}><Action to={link(secondary.binding.action)} text={secondary.title} diagonal/></span>}
              </div>
            </div>
          </article>
        })}
      </section> : <>
        {spread('carbon','01　/　LINYI','ivory','','park')}
        {member && <Destination unit={member} en={en}/>}
        {spread('refining','02　/　PORT DICKSON','rev night','','refinery')}
      </>}
      {catalog('business','TRADE & SERVICES',['trade','bags','valves','gaskets'],plain)}
      {hops()}
    </>
  }
  function metrics() {
    return <section className="metrics pad night row">
      {['founded','area','scale'].map(key => {
        const row = get(key)
        if (!row) return null
        const [value,...unit] = row.title.split(' ')
        return <article key={key} {...row.props}>
          <b>{value} <sub>{unit.join(' ')}</sub></b><p>{row.body}</p>
        </article>
      })}
    </section>
  }
  function locator() {
    const row = get('locator')
    if (!row) return null
    const plain = number === 77 || !row.binding.image
    const capacity = get('capacity'), spot = get('spot'), place = get('plain'), coast = get('coast')
    return <section className={'locator pad night fit'+(plain ? ' plain' : '')} {...row.props}>
      <Wood/>{!plain && <Photo image={row.binding.image}/>}
      <article>
        <Heading name="HENGYUAN REFINING COMPANY BERHAD" title={row.title}/>
        <p>{row.body}</p>
        {capacity && <div {...capacity.props}><b>{capacity.title}</b><small>{capacity.body}</small></div>}
        <Action to={link(row.binding.action)}/>
      </article>
      {spot && <div className="spot row" {...spot.props}><Icon type="pin"/>{spot.title}</div>}
      {place && <div className="locationText" {...place.props}>
        <Eyebrow>PORT DICKSON</Eyebrow><h3>{place.title}<br/>{place.body}</h3>
        {coast && <p {...coast.props}>{coast.title}</p>}
        <Action to={link(place.binding.action)}/>
      </div>}
    </section>
  }
  function archive() {
    const row = get('archive')
    if (!row) return null
    return <section className="archive pad" {...row.props}>
      <div className="flex"><div><Eyebrow>HISTORICAL DIRECTORY</Eyebrow><h3>{row.title}</h3><p>{row.body}</p></div>
        <Action to={link(row.binding.action)}/></div>
    </section>
  }
  function feature() {
    const row = get('feature'), capacity = get('capacity')
    if (!row) return null
    return <section className="feature night pad" {...row.props}>
      {capacity && <div {...capacity.props}><b>{capacity.title}</b><p>{capacity.body}</p></div>}
      <article><Heading name="AT PORT DICKSON" title={row.title}/><p>{row.body}</p><Action to={link(row.binding.action)}/></article>
    </section>
  }
  function route() {
    const row = get('route'), origin = get('origin')
    if (!row) return null
    return <section className="route pad night" {...row.props}>
      <Heading name="DISTRIBUTION NETWORK" title={row.title}/>
      <article><div {...origin?.props}>
        <svg viewBox="0 0 20 20" className="star" fill="currentColor" aria-hidden="true">
          <path d="M10 0C11 8 12 9 20 10Q11 11 10 20Q9 11 0 10Q9 9 10 0Z"/>
        </svg>
        <h3>{origin?.title}</h3><small>{origin?.body}</small>
      </div>
      <div>{['pipeline','road','sea'].map(key => {
        const mode = get(key)
        return mode && <div key={key} className="row" {...mode.props}><b>{mode.title}</b><Icon type="arrow"/><span>{mode.body}</span></div>
      })}</div></article>
      <p>{row.body}</p>
    </section>
  }
  function sampleIntro() {
    const caption = get('caption'), jump = get('jump')
    return <section className="sampleIntro pad night fit" {...lead?.props}>
      <Wood/><Picture part={lead} lead/>
      <article>{banner()}<p>{summary}</p>
        {jump && get('uses') && <Go to={link({href:'#'+prefix+'uses',label:jump.title})} className="link">
          <span {...jump.props}>{jump.title}</span><Icon type="down"/>
        </Go>}
      </article>
      {caption && lead?.binding.image && <small {...caption.props}>{caption.title}</small>}
    </section>
  }
  function products() {
    return <section className="indexer pad ivory">
      {['carbon','refining','trade','bags','valves','gaskets'].map(key => {
        const row = get(key), unit = get(key+'-category')
        if (!row) return null
        return <article key={key} {...row.props}>
          <Picture part={row} kind={businessImage(key)}/>
          <div>{unit && <small {...unit.props}>{unit.title}</small>}<h3>{row.title}</h3><p>{row.body}</p></div>
          <Action to={link(row.binding.action)}/>
        </article>
      })}
    </section>
  }
  const uses = () => catalog('uses','MATERIALS IN USE',['electrode','nipple','anode'])
  const oil = () => catalog('families','PRODUCT FAMILIES',['road','jet','lpg','chemicals'])
  const news = (key:string,style:string) => {
    const target = link(get(key)?.binding.action)
    if (!target || target.disabledReason && !preview) return null
    return spread(key,'',style)
  }
  function body() {
    switch (n) {
      case 5: return overview()
      case 6: return <>{poster()}{metrics()}{spread('park','LINYI　/　SHANDONG','ivory')}{uses()}
        {spread('research','RESEARCH','rev night')}</>
      case 7: return <>{poster('loom')}{tabs()}{spread('bags','01　/　WOVEN BAGS')}
        {spread('valves','02　/　SAFETY VALVES','rev night','meter')}</>
      case 8: return <>{poster()}{tabs()}{locator()}{oil()}{spread('shipping','DISTRIBUTION','rev night')}
        {spread('people','PEOPLE OF HRC','ivory')}</>
      case 26: return <>{hub()}<IndustryDirectory {...view}/>{archive()}{hops()}</>
      case 27: return <>{poster('globe')}{intro('REGIONAL TRADE')}{brief('TRADE ENQUIRIES')}{panorama('NEGERI SEMBILAN　 /　 MALAYSIA')}</>
      case 28: return <>{poster()}{spread('fabric','TAPE & FABRIC','rev ivory','loom')}{spread('floor','ON THE FLOOR','night')}{brief('PACKAGING BRIEF')}</>
      case 29: return <>{poster('meter')}{intro('SINCE NOVEMBER 2010')}{brief('SERVICE ENQUIRY')}{strap('PACKAGING')}</>
      case 30: return <>{poster('seal')}{spread('company','HENGYUAN JIANCAI','ivory')}
        {catalog('range','PRODUCT RANGE',['metal','compound','custom'])}{strap('BUSINESS ENQUIRIES')}</>
      case 31: return <>{poster()}{intro('FROM CITY TO PARK')}{panorama('ARCHIVE　/　LINYI')}
        {choices('AROUND THE PARK',['production','lab','company'])}{spread('research','RESEARCH IN LINYI','rev')}</>
      case 32: return <>{poster()}{feature()}{spread('refinery','01　/　REFINERY','ivory')}
        {spread('coast','02　/　COAST','rev')}{spread('people','03　/　PEOPLE','night')}</>
      case 33: return <>{poster()}{oil()}{spread('shipping','DISTRIBUTION','rev night')}{brief('FIND A CONTACT')}</>
      case 34: return <>{poster()}{route()}{spread('jetty','AT THE JETTY','ivory')}</>
      case 35: return <>{hub()}{tabs(2)}{news('exchange','ivory')}{news('environment','rev')}
        {choices('FIELD NOTES',['jetty','safety','refinery'])}</>
      case 36: return <>{sampleIntro()}{uses()}{choices('MATERIAL LIBRARY',['electrode-sample','nipple-sample'],true)}
        {spread('research','MATERIALS RESEARCH','rev night')}</>
      case 37: return <>{hub()}{tabs()}{products()}</>
      default: return null
    }
  }
  return <div className="gd-industries">
    <div className={'r'+scene.slice(2)+(en ? ' en' : '')}>
      {body()}{!soleContact && <IndustryContacts {...view}/>}{more()}
    </div>
  </div>
}
