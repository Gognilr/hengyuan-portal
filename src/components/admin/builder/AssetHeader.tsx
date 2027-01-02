'use client'

import React from 'react'
import { SymbolIcon } from '../AdminBrand'
import { PageHeader } from '../ui/PageHeader'
import { useBusinessNavigation } from './BusinessNavigation'
import type { SiteContext } from './contracts'
import h from './news-media.module.css'

const assets = {
  images:'本站图片',
  footage:'相册与视频',
  documents:'资料与 PDF',
}
type Tab = keyof typeof assets

export function AssetHeader({site,active,backLabel,onBack,openLibrary,disabled,children}:{
  site:SiteContext; active:Tab; backLabel:string; onBack:()=>void; disabled?:boolean
  openLibrary?:(tab:'footage'|'documents')=>void; children?:React.ReactNode
}) {
  const navigation = useBusinessNavigation()
  const available = (key:Tab) => key === active || (navigation ? navigation.actions.has(key) :
    openLibrary && key !== 'images' && site.permissions[key])
  function open(key:Tab) {
    if (key === active || disabled) return
    if (navigation) navigation.open(key)
    else if (key !== 'images') openLibrary?.(key)
  }
  return <PageHeader title="图片与视频" actions={<>
    {!navigation && <button type="button" disabled={disabled} onClick={onBack}>
      <SymbolIcon name="arrow_back"/>{backLabel}
    </button>}
    {children}
  </>}>
    <nav aria-label="资产分类" className={h.tabs}>
      {(Object.keys(assets) as Tab[]).filter(available).map(key=>
        <button key={key} type="button" aria-current={key===active?'page':undefined}
          disabled={disabled} onClick={()=>open(key)}>{assets[key]}</button>)}
    </nav>
  </PageHeader>
}
