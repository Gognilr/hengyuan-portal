'use client'

import React, { useRef, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { DataTable } from '../ui/DataTable'
import { MasterDetail } from '../ui/MasterDetail'
import { StatusBadge } from '../ui/StatusBadge'
import { deskTitles } from '../../../lib/builder/workbench-contract'
import { protectedContact, type ContactEntry, type IntakePosition, type IntakeRoute, type IntakeSettings } from '../../../lib/intake/contract'
import { serviceKeys, serviceLabel } from '../../../lib/site/service-channels'
import { language, type Locale } from './contracts'
import { ContactFields, RouteFields } from './IntakeFields'
import { contactIssue, modeLabels, newContact, newRoute, routeIssue } from './intake-view'
import { requestKey } from './transport'
import { Notice } from './ui'
import s from './studio.module.css'
import a from './management.module.css'
import i from './intake.module.css'

type Row = {
  key: string; title: string; direction: string; detail: string; state: string
  position?: IntakePosition; route?: IntakeRoute; contact?: ContactEntry; issue?: string
}

function channelRows(settings: IntakeSettings, locale: Locale): Row[] {
  const positions = new Map(settings.positions.filter(row => row.locale === locale).map(row => [row.placement, row]))
  const routes = new Map(settings.routes.filter(row => row.locale === locale).map(row => [row.placement, row]))
  return [...new Set([...positions.keys(), ...routes.keys()])].map(key => {
    const position = positions.get(key)
    const route = routes.get(key)
    const recipient = position?.recipients.find(row => row.id === route?.recipientId)
    const issue = route && routeIssue(route, settings)
    return {
      key, title: position?.label || '原位置 · ' + key, position, route, issue,
      direction: !position ? '已停用' : position.kind === 'form' ? '其他表单' : deskTitles[position.kind],
      detail: route?.mode === 'open' ? recipient?.name ?? '收件人待核对' : route?.purpose || '不收件',
      state: !position ? '不可用' : issue ? '待核对' : modeLabels[route?.mode ?? 'info'],
    }
  })
}

function contactRows(settings: IntakeSettings, locale: Locale): Row[] {
  const entries = new Map(settings.contacts.filter(row => row.locale === locale).map(row => [row.key, row]))
  const other = new Map(settings.contacts.filter(row => row.locale !== locale).map(row => [row.key, row]))
  const keys = new Set(settings.contacts.filter(row => row.locale === locale || settings.bilingual).map(row => row.key))
  return [...keys].map(key => {
    const contact = entries.get(key), translation = other.get(key)
    const issue = contact && contactIssue(contact)
    return {
      key, title: (contact ?? translation)?.department || '待填部门', contact, issue,
      direction: contact?.hours || '—', detail: contact?.purpose || '—',
      state: !contact ? language(locale) + '待补' : contact.verified ? '已核准' : '待核对',
    }
  })
}

type Props = {
  settings: IntakeSettings; view: 'contacts' | 'routes'; locked: boolean
  focus?: { placement:string; locale:Locale }
  change: (value: IntakeSettings) => void
}

export function IntakeTable({ settings, view, locked, change, focus }: Props) {
  const [locale, setLocale] = useState<Locale>(focus?.locale ?? 'zh')
  const [keyword, search] = useState('')
  const [service, setService] = useState('')
  const [selected, select] = useState<string | undefined>(focus?.placement)
  const detail = useRef<HTMLHeadingElement>(null)
  const contacts = view === 'contacts'
  const available = serviceKeys.filter(key => !protectedContact(key) && !settings.contacts.some(c => c.key === key))
  const nextService = available.find(k => k === service)
  const enabled = locale === 'zh' || settings.bilingual
  const languages: Locale[] = settings.bilingual || settings[view].some(row => row.locale === 'en') ? ['zh', 'en'] : ['zh']
  const all = contacts ? contactRows(settings, locale) : channelRows(settings, locale)
  const rows = all.filter(row => [row.title, row.direction, row.detail, row.state].join(' ')
    .toLowerCase().includes(keyword.trim().toLowerCase()))
  const located = all.find(row => row.key === selected)
  const missing = focus && selected === focus.placement && locale === focus.locale && !located
  const current = missing ? undefined : located ?? rows[0]
  const full = settings[view].length >= 100
  const stored = current?.contact || current?.route
  const columns = contacts ? ['部门', '服务时间', '业务分工', '状态'] : ['受理位置', '用途', '收件人或说明', '状态']

  function choose(key: string) {
    select(key)
    detail.current?.focus()
  }
  function saveContact(next: ContactEntry) {
    const entries = settings.contacts
    const prior = entries.find(item => item.locale === next.locale && item.key === next.key)
    if (!prior && full) return
    change({ ...settings, contacts: prior ? entries.map(item => item === prior ? next : item) : [...entries, next] })
    select(next.key)
  }
  function saveRoute(next: IntakeRoute) {
    const routes = settings.routes
    const prior = routes.find(item => item.locale === next.locale && item.placement === next.placement)
    if (!prior && full) return
    change({ ...settings, routes: prior ? routes.map(item => item === prior ? next : item) : [...routes, next] })
    select(next.placement)
  }
  function remove() {
    if (current?.contact) change({ ...settings, contacts: settings.contacts.filter(row => row !== current.contact) })
    if (current?.route) change({ ...settings, routes: settings.routes.filter(row => row !== current.route) })
  }
  return <>
    <div className={s.split}>
      <div className={a.tabs} role="group" aria-label="维护语言">{languages.map(lang =>
        <button key={lang} type="button" aria-pressed={lang === locale} onClick={() => {
          setLocale(lang); search('')
        }}>{language(lang)}</button>)}</div>
      <small>共 {settings[view].length} 条设置 · 每个位置的中英文分别核对</small>
    </div>
    {!enabled && <Notice tone="warning">英文已停用，原有设置仍保留。重新启用前请核对。</Notice>}
    {full && <Notice>已达 100 条上限，移除不用的设置后可继续新增。</Notice>}
    <MasterDetail balanced>
      <section className={a.panel}>
        <header className={a.head}>
          <h2>{contacts ? '部门联系卡' : '渠道表'}　{rows.length}</h2>
          <div className={s.row}>
            <label className={i.search}><SymbolIcon name="search"/>
              <input type="search" value={keyword} aria-label={contacts ? '搜索部门' : '搜索位置或收件人'}
                placeholder={contacts ? '搜索部门' : '搜索位置或收件人'}
                onChange={event => { search(event.target.value); select(undefined) }} /></label>
            {contacts && <label>联系用途
              <select value={nextService ?? ''} disabled={locked || full || !enabled}
                onChange={event => setService(event.target.value)}>
                <option value="">其他部门</option>
                {available.map(key => <option key={key} value={key}>{serviceLabel(key,'zh')}</option>)}
              </select>
            </label>}
            {contacts && <button type="button" disabled={locked || full || !enabled} onClick={() => {
              const key = nextService ?? requestKey()
              setService('')
              search('')
              saveContact(newContact(key, locale))
              choose(key)
            }}><SymbolIcon name="add"/>新增部门</button>}
          </div>
        </header>
        <div className={i.list}>
          <DataTable label={contacts ? '部门联系卡' : '渠道表'} columns={[...columns, '操作']}
            empty={!rows.length ? keyword ? '没有匹配的结果。' : contacts ? '暂无部门联系卡。' :
              '当前语言暂无可受理位置。请先启用对应模块，发布联系页受理入口或启用自定义表单。' : undefined}>
            {rows.map(row => <tr key={row.key} aria-selected={row.key === current?.key}>
              <td><strong>{row.title}</strong></td><td>{row.direction}</td><td>{row.detail}</td>
              <td><StatusBadge tone={row.issue || contacts && !row.contact?.verified ? 'warning' :
                row.contact?.verified || row.route?.approved && row.route.mode === 'open' ? 'verified' : 'neutral'}>
                {row.state}</StatusBadge></td>
              <td><button className={s.action} type="button" aria-label={'维护' + row.title}
                onClick={() => choose(row.key)}>{contacts && !row.contact ? '补译' : '维护'}</button></td>
            </tr>)}
          </DataTable>
        </div>
        <div className={a.body}><small>{contacts ? '公开联系方式与后台收件人分别维护。' :
          '首页仅作引导。未指定收件人或告知未核准时仅展示说明。'}</small></div>
      </section>
      <aside className={a.panel}>
        <header className={a.head}><h2 tabIndex={-1} ref={detail}>{contacts ? '联系方式' : '受理规则'} · {language(locale)}</h2></header>
        {current ? <fieldset disabled={locked || !stored && full}>
          <div className={a.body}>
            <div className={a.summary}><strong>{current.title}</strong>
              {contacts ? <small>{serviceKeys.filter(k => k === current.key).map(k => serviceLabel(k,'zh') + ' · ')}
                {!current.contact ? '另一语言的部门名称仅供补译参考。' : current.state}</small>
                : <small>{current.direction} · {current.state}</small>}
            </div>
            {contacts
              ? <ContactFields row={current.contact ?? newContact(current.key, locale)} configure={settings.configure} change={saveContact} />
              : <RouteFields row={current.route ?? newRoute(current.key, locale)} position={current.position}
                change={saveRoute} selfService={settings.selfService} enabled={enabled} />}
            {current.issue && <Notice tone="warning">{current.issue}</Notice>}
            {stored && <button className={s.danger} type="button" onClick={remove}>
              <SymbolIcon name="delete"/>移除本条{language(locale)}设置</button>}
          </div>
        </fieldset> : <p className={a.body}>{missing ? '原受理位置已变化，请返回重新检查。' :
          '请先选择' + (contacts ? '部门' : '受理位置') + '。'}</p>}
      </aside>
    </MasterDetail>
  </>
}
