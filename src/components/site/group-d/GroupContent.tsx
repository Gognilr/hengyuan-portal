import React from 'react'
import type { PortalPageProps } from '../../../lib/design/public-model'
import type { PlannedBlock } from '../../../lib/design/registry'
import { groupLayout } from '../../../lib/design/group-layout'
import './group.css'
import { CorporateIndex } from './Navigation'
import { GroupCorporate } from './Corporate'
import { GroupHome } from './Home'
import { GroupIndustries } from './Industries'
import { JournalPreview } from './Journal'
import { GroupServices, type GroupServiceData } from './Services'

export function groupContent(props:PortalPageProps,blocks:PlannedBlock[],services?:GroupServiceData) {
  const {site,page,lang} = props
  const home = page.pageRole === 'home'
  const selection = page.group
  if (site.identity?.key !== 'group' || !selection) return
  const template = groupLayout(blocks,home,lang)
  if (!template || selection.scene !== template.scene) return
  const keys = new Set<string>(template.sections.map(section => section.key))
  const view = {...props, ...selection,blocks:blocks.filter(block => keys.has(block.key)),
    page:home ? {...page,eyebrow:template.eyebrow} : page,policy:selection.enterprise?.policy}
  const industry = /^GD(?:0[5-8]|2[6-9]|3[0-7]|8[1-4])$/.test(template.scene)
  const journal = ['GD13','GD59','GD89'].includes(template.scene)
  const service = ['GD14','GD38','GD60','GD70','GD90'].includes(template.scene)
  return {
    content:<div className={lang === 'en' ? 'gd-site en' : 'gd-site'} data-group-design={template.scene}>
      {home ? <GroupHome {...view}/> : template.scene === 'GD69' ? <CorporateIndex {...view}/> :
        journal ? <JournalPreview {...view}/> : service ? <GroupServices {...view} services={services}/> :
        industry ? <GroupIndustries {...view}/> : <GroupCorporate {...view}/>}
    </div>,
    remaining:blocks.filter(block => !keys.has(block.key) &&
      !(home && lang === 'en' && /^(?:gd(?:18|19|20)-still|gd-alt-[0-3])$/.test(block.key))),
  }
}
