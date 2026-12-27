import React from 'react'
import { carbonScene } from '../../../lib/design/carbon-layout'
import { CarbonCorporate } from './Corporate'
import { CarbonHome } from './Home'
import { CarbonServices, type CarbonServiceData } from './Services'
import type { CarbonHomeProps } from './model'

export function CarbonContent({services,view,...props}:CarbonHomeProps & {services?:CarbonServiceData;view?:unknown}) {
  if (props.page.pageRole==='home') return <CarbonHome {...props}/>
  const service = ['CD32','CD68','CD71'].includes(props.scene)
  const scene = carbonScene(props.scene,props.blocks,!service || props.preview ? view : undefined)
  return service ? <CarbonServices {...props} scene={scene} services={services}/> :
    <CarbonCorporate {...props} scene={scene}/>
}
