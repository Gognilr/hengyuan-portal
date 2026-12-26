'use client'

import React, { useState } from 'react'
import { ArrowRight, Link2 } from 'lucide-react'
import { language, type Locale, type SiteContext } from './contracts'
import { isObject } from './transport'
import c from './candidate-comparison.module.css'
import n from './navigation-review.module.css'
import s from './studio.module.css'

type Item = { id:string; position:string; label:Record<Locale,string>; hidden:boolean; href:string }
export type CheckedNavigation = {
  affectedLocales: Locale[]
  navigationChanges: { path:string; label:string; before:string; after:string }[]
  navigation: { current:Item[]; draft:Item[] }
}

function completeMenu(items: unknown): items is Item[] {
  if (!Array.isArray(items) || items.length > 108) return false
  const ids = new Set<string>()
  let root = 0, child = 0
  for (const item of items) {
    if (!isObject(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
        typeof item.position !== 'string' || typeof item.href !== 'string' || typeof item.hidden !== 'boolean' ||
        !isObject(item.label) || typeof item.label.zh !== 'string' || typeof item.label.en !== 'string') return false
    ids.add(item.id)
    if (item.position === String(root + 1) && root < 12) { root++; child = 0 }
    else if (root && child < 8 && item.position === root + '.' + (child + 1)) child++
    else return false
  }
  return true
}

export function readNavigationComparison(body:Record<string,unknown>, locales:Locale[]): CheckedNavigation | undefined {
  const { navigation,navigationChanges,affectedLocales } = body
  if (!isObject(navigation) || !completeMenu(navigation.current) || !completeMenu(navigation.draft) ||
      !Array.isArray(affectedLocales) || affectedLocales.length !== locales.length ||
      !affectedLocales.every((lang,index) => lang === locales[index]) ||
      !Array.isArray(navigationChanges) || !navigationChanges.every(item => isObject(item) &&
        typeof item.path === 'string' && item.path.startsWith('/navigation/') && typeof item.label === 'string' &&
        typeof item.before === 'string' && typeof item.after === 'string')) return
  return { navigation:{ current:navigation.current, draft:navigation.draft }, navigationChanges, affectedLocales }
}

function MenuVersion({ items,locale }: { items:Item[]; locale:Locale }) {
  const hidden = new Set(items.filter(item => item.hidden).map(item => item.position))
  return <div className={n.menu}>
    {!items.length && <span>菜单为空</span>}
    {items.map(item => {
      const nested = item.position.includes('.')
      const status = item.hidden ? '隐藏' : hidden.has(item.position.split('.')[0]) ? '上级隐藏' : '可见'
      return <div key={item.id} data-nested={nested} data-hidden={status !== '可见'}>
        <b>{item.position}　{item.label[locale] || '待补' + language(locale)}</b>
        <small>{status} · {item.href || '原地址不可用'}</small>
      </div>
    })}
  </div>
}

export function NavigationComparison({ site, checked, revisions, confirmed, confirm, busy }: {
  site:SiteContext; checked:CheckedNavigation; revisions?:Record<string,number>
  confirmed:Locale[]; confirm:(locale:Locale,accepted:boolean)=>void; busy:boolean
}) {
  const [locale,setLocale] = useState<Locale>('zh')
  const { navigation,navigationChanges,affectedLocales } = checked
  const dependencyNames:Record<string,string> = { site:'本站', page:'页面', links:'本站链接', destination:'互链网站' }
  return <section className={c.compare} aria-label="导航发布对比">
    <header className={c.heading}>
      <div><h2>网站导航</h2><span className={c.count}>{navigationChanges.length} 处修改</span></div>
      <div className={c.switcher} role="group" aria-label="核对菜单语言">
        {affectedLocales.map(lang => <button type="button" key={lang} aria-pressed={locale === lang}
          onClick={() => setLocale(lang)}>{language(lang)}</button>)}
      </div>
    </header>
    <div className={c.pair}>
      <section><div className={c.caption}><b>当前公开</b></div><MenuVersion items={navigation.current} locale={locale} /></section>
      <section data-version="draft"><div className={c.caption}><b>本次草稿<span className={c.version}>v{site.revision}</span></b></div>
        <MenuVersion items={navigation.draft} locale={locale} /></section>
    </div>
    {revisions && <label className={s.check + ' ' + n.accept}>
      <input type="checkbox" checked={confirmed.includes(locale)} disabled={busy}
        onChange={event => confirm(locale,event.target.checked)} />
      我已核对{language(locale)}菜单的位置、文字、显示状态与去向
    </label>}
    <div className={c.matrix} role="table" aria-label="导航逐字段对比">
      {navigationChanges.map(({path,label,before,after},index) =>
        <div key={path + index} className={c.record} role="row">
          <div role="rowheader"><Link2 size={17} aria-hidden="true" />{label}</div>
          <span role="cell" aria-label={'当前公开，' + before}>{before}</span>
          <ArrowRight size={16} aria-hidden="true" />
          <strong role="cell" aria-label={'本次草稿，' + after}>{after}</strong>
        </div>)}
    </div>
    {revisions && <details className={n.versions}>
      <summary>查看本次检查的版本</summary>
      {Object.entries(revisions).filter(([key]) => !key.startsWith('confirmation/')).map(([key,revision]) => {
        const [kind,id] = key.split('/')
        return <div key={key}>{kind === 'navigation' ? '导航候选 ' + id :
          dependencyNames[kind] + ' ' + id + ' · v' + revision}</div>
      })}
      {navigation.draft.map(item => <div key={item.id}>菜单 {item.position} · {item.id}</div>)}
    </details>}
  </section>
}
