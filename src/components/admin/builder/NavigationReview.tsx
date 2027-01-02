'use client'

import React, { useId, useState } from 'react'
import { SymbolIcon } from '../AdminBrand'
import { PageHeader } from '../ui/PageHeader'
import { RecoveryBanner } from '../ui/RecoveryBanner'
import { StatusBadge } from '../ui/StatusBadge'
import { changed, type Reconciliation, type SiteInputs } from './site-translation'
import n from './navigation.module.css'

export function navigationKeys(event: React.KeyboardEvent, save: () => void, leave: () => void) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
      event.target instanceof Element && event.target.closest('dialog')) return
  if (event.key === 'Escape') {
    event.preventDefault()
    if (!event.repeat) leave()
  } else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 's') {
    event.preventDefault()
    if (!event.repeat) save()
  }
}

export function NavigationHeader({ active, pages, menu, translation, save, preview, children }: {
  active: 'pages' | 'menu' | 'translation'
  pages: () => void
  menu: () => void
  translation?: () => void
  save?: () => void
  preview?: () => void
  children?: React.ReactNode
}) {
  return <PageHeader title="页面与导航" actions={<>
    {children}
    <button type="button" className={n.button} disabled={!preview} onClick={preview}>
      <SymbolIcon name="visibility" />预览导航</button>
    <button type="button" className={n.primary} disabled={!save} onClick={save}>保存导航草稿</button>
  </>}>
    <nav className={n.tabs} aria-label="页面与导航视图">
      <button type="button" aria-current={active === 'pages' ? 'page' : undefined} onClick={pages}>页面列表</button>
      <button type="button" aria-current={active === 'menu' ? 'page' : undefined} onClick={menu}>导航菜单树</button>
      {translation && <button type="button" aria-current={active === 'translation' ? 'page' : undefined}
        onClick={translation}>站点双语与术语</button>}
    </nav>
  </PageHeader>
}

export function NavigationConflict({ busy, compare, discard }: {
  busy: boolean; compare: () => void; discard: () => void
}) {
  return <div className={n.recovery} inert={busy} aria-busy={busy}>
    <strong><SymbolIcon name="warning" />版本冲突 (409)</strong>
    <RecoveryBanner kind="conflict" compare={compare} discardAndReload={discard} />
  </div>
}

type TreeEntry = {
  key: string; parent?: string; position: string; name: string; href: string
  hidden?: boolean; active?: boolean; conflict?: boolean
  select?: () => void; more?: () => void; move?: (step: -1 | 1) => void
}
export function NavigationTree({ entries, locked, add, children }: {
  entries: TreeEntry[]; locked: boolean; add?: () => void; children?: React.ReactNode
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const count = entries.filter(entry => !entry.parent).length
  return <section aria-label="共享导航菜单树" className={n.panel}>
    <div className={n.heading}>
      <h2>共享导航菜单树 ({count})</h2>
      <button type="button" className={n.button} disabled={locked || !add} onClick={add}>
        <SymbolIcon name="add" />新增一级入口</button>
    </div>
    <ol className={n.tree}>
      {entries.map(({ key, parent, position, name, href, hidden, active, select, move, more, conflict }) => {
        if (parent && collapsed[parent]) return null
        const expandable = entries.some(item => item.parent === key)
        const group = entries.filter(item => item.parent === parent)
        const title = name || '未命名'
        return <li key={key} data-active={active} data-nested={!!parent} data-hidden={hidden}>
          {expandable ? <button type="button" className={n.icon} aria-label={(collapsed[key] ? '展开' : '收起') + title}
            aria-expanded={!collapsed[key]} onClick={() => setCollapsed(last => ({ ...last, [key]: !last[key] }))}>
            <SymbolIcon name={collapsed[key] ? 'chevron_right' : 'expand_more'} />
          </button> : parent ? <span className={n.elbow} /> : <SymbolIcon name="drag_indicator" />}
          <button type="button" className={n.label} disabled={!select} onClick={select}
            aria-current={active ? 'true' : undefined} title={title + ' · ' + href}
            aria-keyshortcuts={move && !locked ? 'Alt+ArrowUp Alt+ArrowDown' : undefined}
            onKeyDown={event => {
              if (locked || !move || !event.altKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 ||
                  !['ArrowUp', 'ArrowDown'].includes(event.key)) return
              event.preventDefault()
              move(event.key === 'ArrowUp' ? -1 : 1)
            }}>
            <span>{position.padStart(2, '0')} {title} · {href}</span>
          </button>
          {conflict ? <StatusBadge tone="warning">英文冲突</StatusBadge> : <>
            {hidden && <StatusBadge tone="neutral">已隐藏</StatusBadge>}
            {move && <>
              <button type="button" className={n.icon} aria-label={'上移' + title}
                disabled={locked || group[0].key === key} onClick={() => move(-1)}><SymbolIcon name="expand_less" /></button>
              <button type="button" className={n.icon} aria-label={'下移' + title}
                disabled={locked || group.at(-1)?.key === key} onClick={() => move(1)}><SymbolIcon name="expand_more" /></button>
            </>}
          </>}
          {more && <button type="button" className={n.icon} onClick={more} aria-label={title + '的更多操作'}>
            <SymbolIcon name="more_horiz" /></button>}
        </li>
      })}
    </ol>
    {children}
  </section>
}

export function CompareText({ revision, comparison, accept, discard, busy }: {
  revision: number; comparison: Reconciliation; accept: (draft: SiteInputs) => void
  discard: () => void; busy: boolean
}) {
  const [choices, setChoices] = useState<Record<string, 'mine' | 'latest'>>({})
  const [inputs, setInputs] = useState<SiteInputs>({})
  const id = useId()
  const conflicts = comparison.changes.filter(row => row.conflict).sort((a, b) => b.original.level - a.original.level)
  const kept = comparison.changes.filter(row => !row.conflict && changed(row.original, row.mine))
  const unresolved = conflicts.some(row => !choices[row.original.path])
  const latestRevision = comparison.latest.revision
  function choose(path: string, choice: 'mine' | 'latest', term?: string) {
    setChoices(current => ({ ...current, [path]: choice }))
    if (term !== undefined) setInputs(current => ({ ...current, [path]: term }))
  }
  function apply() {
    if (unresolved || busy) return
    const draft = { ...comparison.draft }
    for (const { original: { path }, mine } of conflicts) {
      if (choices[path] === 'mine') draft[path] = inputs[path] ?? mine
    }
    accept(draft)
  }
  return <section className={n.panel + ' ' + n.compare} aria-label="核对英文草稿冲突">
    <div className={n.intro}>
      <h2>核对英文草稿冲突 · v{revision} → v{latestRevision}</h2>
      <small>未冲突的本地输入自动保留。{conflicts.length ? '以下 ' + conflicts.length + ' 处冲突请逐项选择。' : '无需逐项选择。'}</small>
    </div>
    <div className={n.comparisons}>
      {conflicts.map(({ original, latest, mine }) => {
        const { path } = original
        const name = id + path
        const choice = choices[path]
        return <fieldset key={path} data-conflict-path={path} tabIndex={-1}>
          <legend>{latest.label} · {latest.zh || '中文未填写'}</legend>
          <small>中文原文　{original.zh || '未填'}{original.zh !== latest.zh && ' → ' + (latest.zh || '未填')}
            <span>原英文 v{revision}　<b lang="en">{original.en || '未填'}</b></span></small>
          <label className={n.option} data-checked={choice === 'latest'}>
            <input type="radio" name={name} checked={choice === 'latest'} onChange={() => choose(path, 'latest')} />
            采用最新英文 v{latestRevision}<b lang="en">{latest.en || '未填'}</b>
          </label>
          <div className={n.option} data-checked={choice === 'mine'}>
            <label><input type="radio" name={name} checked={choice === 'mine'} onChange={() => choose(path, 'mine')} />
              保留本人输入</label>
            <input type="text" readOnly lang="en" aria-label={original.label + ' · 本人输入'} value={inputs[path] ?? mine}
              onClick={() => choose(path, 'mine')} />
            {latest.suggestion && <button type="button" className={n.term} onClick={() => choose(path, 'mine', latest.suggestion)}>
              采用本站术语 · {latest.suggestion}</button>}
          </div>
        </fieldset>
      })}
      {kept.length > 0 && <details className={n.kept}>
        <summary>已保留 {kept.length} 项未冲突的本地输入</summary>
        {kept.map(({ original: { path, label }, mine }) => <label key={path}>{label}
          <input readOnly lang="en" value={mine} data-translation-field={path} /></label>)}
      </details>}
    </div>
    <div className={n.resolve}>
      <button type="button" className={n.button} disabled={busy} onClick={discard}>放弃本地输入并重载</button>
      <button type="button" className={n.primary} disabled={busy || unresolved} onClick={apply}>整理输入，暂不保存</button>
    </div>
  </section>
}
