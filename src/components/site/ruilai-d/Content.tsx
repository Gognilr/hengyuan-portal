import React from 'react'
import { ruilaiScene } from '../../../lib/design/ruilai-layout'
import { RuilaiCorporate } from './Corporate'
import { RuilaiHome } from './Home'
import { RuilaiContact } from './Contact'
import { RuilaiProcurement } from './Procurement'
import type { RuilaiHomeProps } from './model'

export function RuilaiContent(props:RuilaiHomeProps) {
  if (props.scene==='RD01' || props.scene==='RD03') return <RuilaiHome {...props}/>
  const view = ruilaiScene(props.scene,props.blocks,props.view,props.preview)
  if (props.scene==='RD11' || props.scene==='RD17') return <RuilaiProcurement {...props} view={view}/>
  if (props.scene==='RD18' || props.scene==='RD95') {
    const enabled = props.preview || !!props.links.inquiry && props.site.enabledModules?.inquiries===true
    return <RuilaiContact {...props} view={view==='RD39' && !enabled ? 'RD18' : view}/>
  }
  return <RuilaiCorporate {...props} view={view}/>
}
