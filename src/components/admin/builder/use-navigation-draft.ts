import { useState } from 'react'
import type { Issue } from './contracts'
import type { SiteSettingsProps } from './SiteSettings'
import { same } from './merge'
import { reconcileMenu, retryKind } from './navigation-reconcile'
import type { SiteInputs } from './site-translation'
import { chinese, draftRows, needsEnglish, positions, rebind, rowProblem, saveMenu, type MenuAttempt, type MenuEntry } from './navigation-draft'
import { AccessChanged, siteBookFrom, type SiteBook } from './reader'
import { api, failure, isObject, issuesOf, savedRevision } from './transport'
import { useLeaveWarning, useOperation } from './ui'

export function useNavigationDraft(props: SiteSettingsProps) {
  const [book,setBook] = useState<SiteBook>(props)
  const [base,setBase] = useState(() => draftRows(props.navigation ?? []))
  const [rows,setRows] = useState(base)
  const [pending,setPending] = useState<MenuAttempt>()
  const [retry,setRetry] = useState<ReturnType<typeof retryKind>>()
  const [comparison,setComparison] = useState<ReturnType<typeof reconcileMenu>>()
  const [stale,setStale] = useState(false)
  const [notice,setNotice] = useState<{ text:string; success?:boolean }>()
  const [issues,setIssues] = useState<Issue[]>([])
  const { run,busy,denied } = useOperation(props)
  const { site,navigation,navigationChoices } = book
  const choices = navigationChoices ?? []
  const bilingual = site.locales.includes('en')
  const shared = !same(chinese(rows),chinese(base))
  const translated = bilingual && needsEnglish(rows,base)
  const dirty = shared || translated
  const locked = !navigation || !navigationChoices || busy || stale || !!pending || site.state === 'paused'
  const invalid = rows.find(row => rowProblem(row,base,choices))
  useLeaveWarning(!denied && (dirty || !!pending || busy))
  function update(next: MenuEntry[]) {
    if (locked) return
    setNotice(undefined)
    setIssues([])
    setRows(next)
  }

  async function compare() {
    if (busy || !stale) return
    const locale = bilingual ? 'en' : 'zh'
    const read = await run({ method:'GET',path:api + '/sites/' + site.id + '/pages/' + locale },false,15000)
    if (!read) return
    let fresh: SiteBook
    try {
      fresh = siteBookFrom(read.body, site.id, locale)
    } catch (error) {
      if (error instanceof AccessChanged) return props.session.onAccessLost()
      setNotice({ text:'无法读取最新菜单。原输入仍保留，请稍后再次比较。' })
      return
    }
    if (!fresh.site.permissions.configure) return props.session.onAccessLost()
    const review = read.status === 200 ? reconcileMenu(book, base, rows, fresh) : undefined
    setComparison(review)
    setNotice(review ? undefined : { text:'版本、菜单结构或去向不符，无法安全套用。请先复制需要保留的输入，再重新载入。' })
  }

  function accept(values: SiteInputs) {
    if (!comparison || busy) return
    setBook(comparison.latest)
    setBase(comparison.next)
    setRows(comparison.apply(values))
    setComparison(undefined)
    setStale(false)
    setIssues([])
    setNotice({ success:true, text:'已按最新版本整理本地输入，尚未保存。' })
  }

  async function save(selected?: string) {
    if (busy || stale || !dirty || (pending ? !pending.revision && !retry : locked || invalid)) return
    let previous = base
    let input = rows
    let revision = site.revision
    let step: MenuAttempt = pending ?? saveMenu(site.id,revision,shared ? 'zh' : 'en',input,previous)
    let current = selected
    setNotice(undefined)
    setRetry(undefined)
    setIssues([])
    // Never retry a successful PATCH when just the subsequent read was lost.
    for (;;) {
      const lang = step.locale === 'zh' ? '中文及共享结构' : '英文文字'
      setPending(step)
      if (!step.revision) {
        const reply = await run(step.command,false,20000)
        if (!reply) return
        const saved = savedRevision(reply,revision)
        if (saved !== revision + 1) {
          setIssues(issuesOf(reply.body) ?? [])
          if (reply.status === 409) {
            setPending(undefined)
            setStale(true)
            return
          }
          const reason = retryKind(reply.status)
          if (reason) setRetry(reason)
          else {
            if ([400,422].includes(reply.status) && isObject(reply.body) && typeof reply.body.code === 'string') setPending(undefined)
            setNotice({ text:lang + '尚未确认保存。' + failure(reply) + ' 本页输入已保留。' })
          }
          return
        }
        step = { ...step, revision:saved }
        setPending(step)
      }
      revision = step.revision!
      const read = await run({ method:'GET', path:api + '/sites/' + site.id + '/pages/zh' },false,15000)
      if (!read) return
      const retry = () => setNotice({ text:lang + '已返回草稿 v' + revision + '，请重新读取核对，无需再次提交。' })
      if (read.status !== 200) return retry()
      let fresh: SiteBook
      try { fresh = siteBookFrom(read.body,site.id,'zh') }
      catch (error) {
        if (error instanceof AccessChanged) return props.session.onAccessLost()
        return retry()
      }
      if (!fresh.site.permissions.configure) return props.session.onAccessLost()
      const next = fresh.navigation && draftRows(fresh.navigation)
      const rebound = next && rebind(previous,input,next,step.locale)
      if (!next || !rebound || !fresh.navigationChoices || fresh.site.revision !== revision ||
          !same(site.locales,fresh.site.locales) || fresh.site.state !== site.state) {
        setPending(undefined)
        setStale(true)
        setNotice({ text:lang + '已返回草稿 v' + revision + '，但版本、菜单或目标与预期不一致。已停止后续写入，请核对本地输入后重新载入。' })
        return
      }
      const index = positions(input).findIndex(({ row }) => row.key === current)
      current = rebound[index]?.key
      setBook(fresh)
      setBase(next)
      setRows(rebound)
      setPending(undefined)
      if (step.locale === 'en' || !bilingual || !needsEnglish(rebound,next)) {
        setNotice({ success:true, text:'已保存导航草稿 v' + revision + '，访客菜单尚未改变。' })
        return current
      }
      if (pending?.revision) {
        setNotice({ text:'已核对中文导航草稿 v' + revision + '。英文输入仍保留，尚未保存，请核对后再保存。' })
        return current
      }
      input = rebound
      previous = next
      step = saveMenu(site.id,revision,'en',input,previous)
    }
  }
  return { book,base,rows,update,choices,invalid,bilingual,shared,translated,dirty,locked,stale,
    save,pending,busy,denied,notice,issues,retry,comparison,compare,accept }
}
