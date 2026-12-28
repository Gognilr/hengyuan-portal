import React from 'react'
import type { GroupServiceData } from '../../../lib/site/group-services'
import { visibleLink } from '../links'
import { Action, Eyebrow, Go, Heading, homeParts, Icon, Photo } from './HomeParts'
import { Wood } from './IndustriesArt'
import { activeSite, Destination, IndustryContacts } from './IndustriesDirectory'
import type { GroupView } from './model'

// GD38 is a hand-off to the assigned business, never a document grant. Use
// the same native confirmation and authorized destination as the unit list.
export function ProductInformation(view:GroupView & {services?:GroupServiceData}) {
  const {page,enterprise,services,preview} = view
  const part = homeParts(view)
  const lead = part('gd38-lead'), photo = part('gd38-photo'), product = part('gd38-product')
  const material = part('gd38-material'), other = part('gd38-other')
  const members = part('gd38-members'), directory = part('gd38-directory')
  const applications = [1,2,3].flatMap(i => {
    const item = part('gd38-application-'+i)
    return item && item.body ? [item] : []
  })
  const unit = services?.unit
  const site = unit && !preview && activeSite(unit)
  const contacts = enterprise?.contacts ?? []
  const assigned = contacts.length === 1 ? contacts[0] : undefined
  const single = assigned?.lines.length === 1 ? assigned.lines[0] : undefined
  const target = single?.href
  const productLink = services?.links.product
  let inquiry = contacts.length ? target : productLink
  const center = target?.match(/^(\/sites\/[a-z0-9-]+)\/services(\?lang=en)?$/)
  if (center) {
    // C04 grants the page, while GD60 separately grants the product panel.
    // Match the same unit and detail as the published contact, not its label.
    const detail = center[1] + '/product-info' + (center[2] ?? '')
    const lines = unit && unit.id === assigned?.id
      ? unit.businesses.filter(line => unit.detail === detail || line.detail === detail) : []
    const line = lines.length === 1 ? lines[0] : undefined
    inquiry = line?.kind === 'product' && line.inquiry === target && productLink === target + '#product'
      ? productLink : undefined
  }
  const next = [part('gd38-overview'),part('gd38-next')]
  return <div className="gd-industries"><div className="r38">
    <section className="hub pad night fit" {...lead?.props}>
      <Wood/>
      <div className="bnr">{page.eyebrow && <Eyebrow field>{page.eyebrow}</Eyebrow>}<h1>{lead?.title || page.title}</h1></div>
      <p data-field="body">{lead?.body || page.description}</p>
    </section>
    {product && <section className="sv-dossier pad ivory">
      {photo?.binding.image && <div {...photo.props}>
        <figure className="industry-figure fit"><Photo image={photo.binding.image} lead/></figure>
        <small>{photo.title}</small>
      </div>}
      <article>
        <div {...product.props}>
          <Eyebrow>HENGYUAN CARBON</Eyebrow><h2>{product.title}</h2>
          {!!applications.length && <p data-field="body">{product.body}</p>}
        </div>
        {!!applications.length && <div className="sv-uses" role="radiogroup" aria-label="用途">
          {applications.map((row,i) => <label key={row.block.key} {...row.props}>
            <input type="radio" name="gd38-use" defaultChecked={!i} value={i}/>
            <span>{row.title}</span>
          </label>)}
        </div>}
        <dl>
          {!!applications.length && <><dt>产品方向</dt><dd className="sv-direction">
            {applications.map(row => <span key={row.block.key}>{row.body}</span>)}
          </dd></>}
          {assigned && <><dt>业务单位</dt><dd>{assigned.title}</dd></>}
          {material && <><dt {...material.props}>{material.title}</dt><dd>{material.body}</dd></>}
        </dl>
        <div className="buttons">
          {site && unit && <button type="button" className="btn" aria-haspopup="dialog" popoverTarget={'gd39-site-'+unit.id}>
            前往{site.title}<Icon/>
          </button>}
          {!preview && inquiry && <a className="link" href={inquiry}>咨询产品<Icon type="arrow"/></a>}
        </div>
      </article>
    </section>}
    {site && unit && <Destination unit={unit} en={false}/>}
    {(!target || preview) && <IndustryContacts {...view}/>}
    {other && <section className="hw pad">
      <div>
        <div {...other.props}><Heading name="OTHER BUSINESS UNITS" title={other.title}/></div>
        <div className="buttons">
          {members && visibleLink(members.binding.action) && <Go className="btn" to={members.binding.action}>
            <span {...members.props}>{members.title}</span><Icon/>
          </Go>}
          {directory && visibleLink(directory.binding.action) && <span {...directory.props}>
            <Action to={directory.binding.action} text={directory.title}/></span>}
        </div>
      </div>
      <div>{[1,2,3].map(i => {
        const row = part('gd38-'+i)
        return row && <article key={i} {...row.props}>
          <small>0{i}</small><h3><Go to={row.binding.action}>{row.title}</Go></h3><p data-field="body">{row.body}</p>
        </article>
      })}</div>
    </section>}
    {next.some(row => visibleLink(row?.binding.action)) && <section className="cross pad flex ivory">
      {next.map((row,i) => row && visibleLink(row.binding.action) && <div key={i} {...row.props}>
        <Eyebrow>{i ? 'EXPLORE NEXT' : 'OVERVIEW'}</Eyebrow>
        <Action to={row.binding.action} text={row.title} diagonal={!!i}/>
      </div>)}
    </section>}
  </div></div>
}
