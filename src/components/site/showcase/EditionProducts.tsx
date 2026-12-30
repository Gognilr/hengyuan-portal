import React from 'react'
import type {PortalSite,PortalMenu} from '../../../lib/design/public-model'
import {productShowcase} from '../../../lib/site/product-showcase'
import type {SearchParams} from '../operation-paths'
import {field} from '../operation-paths'
import {Catalogue} from './Catalogue'
import './editorial.css'

type Owner=Parameters<typeof productShowcase>[0]
export async function EditionProducts({owner,site,sp,slug,title}:{owner:Owner;site:PortalSite;sp:SearchParams;slug?:string;title:string}){
  const {records,categories}=await productShowcase(owner,'zh')
  const path='/sites/'+owner.slug+'/products'
  const menu=site.navigation??[]
  const catalogue=menu.find(r=>r.href===path&&!r.disabledReason&&!r.approvedExternal)
  const links=catalogue?.children??[]
  const local=(r:PortalMenu)=>!r.disabledReason&&!r.approvedExternal&&r.href.startsWith('/sites/'+owner.slug+'/')
  const contact=menu.find(r=>r.contact&&local(r))??menu.flatMap(r=>r.children??[]).find(r=>r.contact&&local(r))
  // Product data may contain technical keys, revisions and record IDs.
  // Only public catalogue fields and resolved visitor URLs belong in the browser.
  return <Catalogue path={path} home={site.home} title={catalogue?.label||title} groups={categories}
    products={records.map(({name,slug,href,image,category,summary,seriesCode})=>({name,slug,href,category,summary,seriesCode,
      image:image&&{src:image.src,alt:image.alt}}))}
    contact={contact&&(contact.href+(slug?'?product='+encodeURIComponent(slug):'')+'#inquiry')} links={links.filter(r=>local(r)&&r.href!==path&&!r.href.startsWith(path+'?')).map(({href,label})=>({href,label}))}
    initial={{slug,category:field(sp.category),q:site.enabledModules?.search?field(sp.q):'',size:field(sp.size)}}
    search={!!site.enabledModules?.search}/>
}
