import React from 'react'
import { ruilaiScene } from '../../../lib/design/ruilai-layout'
import { RuilaiCorporate } from './Corporate'
import { RuilaiHome } from './Home'
import type { RuilaiHomeProps } from './model'

export function RuilaiContent(props:RuilaiHomeProps) {
  if (props.scene==='RD01' || props.scene==='RD03') return <RuilaiHome {...props}/>
  return <RuilaiCorporate {...props} view={ruilaiScene(props.scene,props.blocks,props.view,props.preview)}/>
}
