import type { BuilderAccess, BuilderRequest, Issue, PageFields, PageSnapshot, ReadPage } from './contracts'
import { accessLost, api, failure, isObject, isRevision, issuesOf, savedRevision } from './transport'
import { changesBetween, differences, same, type Selection } from './merge'
import { validOrdinarySlug } from '../../../lib/site/routes'

type Entry = { fields: PageFields; selection?: string }
type Flight = { command: BuilderRequest; snapshot: PageFields; confirmEnglish?: boolean }
type Phase = 'clean' | 'dirty' | 'saving' | 'retry' | 'rejected' | 'conflict' | 'reading' | 'denied'
type Store = Entry & {
  base: PageSnapshot
  phase: Phase
  message: string
  issues: Issue[]
  latest?: PageSnapshot
  canUndo: boolean
  canRedo: boolean
}

function entry(state: Store): Entry { return { fields: state.fields, selection: state.selection } }

/** One instance per login / site / page / locale. No transcript or token is persisted. */
export class DraftQueue {
  private model: Store
  private readonly listeners = new Set<() => void>()
  private undoList: Entry[] = []
  private redoList: Entry[] = []
  private last?: { key: string; at: number }
  private timer?: ReturnType<typeof setTimeout>
  private request?: AbortController
  private uncertain?: Flight
  private saving?: Promise<boolean>
  private composing = false
  private live = false
  private paused = false

  constructor(
    page: PageSnapshot,
    private readonly owner: BuilderAccess,
    private readonly readLatest: ReadPage,
    private readonly newKey: () => string,
  ) {
    this.model = { base: page, fields: page.fields, phase: 'clean', message: '', issues: [], canUndo: false, canRedo: false }
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => { this.listeners.delete(cb) }
  }
  current = () => this.model
  activate() {
    this.live = true
    return () => {
      this.live = false
      clearTimeout(this.timer)
      this.request?.abort()
    }
  }
  private set(values: Partial<Store>) {
    this.model = { ...this.model, ...values, canUndo: this.undoList.length > 0, canRedo: this.redoList.length > 0 }
    this.listeners.forEach(notify => notify())
  }
  private deny() {
    this.uncertain = undefined
    clearTimeout(this.timer)
    this.set({ phase: 'denied', latest: undefined, issues: [] })
    this.owner.session.onAccessLost()
  }
  private schedule() {
    clearTimeout(this.timer)
    if (this.live && !this.paused && !this.composing && this.model.phase === 'dirty') {
      this.timer = setTimeout(() => { void this.save() }, 2000)
    }
  }
  compose(active: boolean) { this.composing = active; this.schedule() }
  pause(active: boolean) { this.paused = active; this.schedule() }
  select(selection?: string) { this.set({ selection }) }
  private change(next: Entry) {
    const phase = this.model.phase
    const dirty = !same(next.fields, this.model.base.fields)
    const locked = phase === 'saving' || phase === 'retry'
    this.set({ ...next, ...(!locked ? { phase: dirty ? 'dirty' : 'clean', issues: [], message: '' } : {}) })
    this.schedule()
  }
  editable() { return this.live && !['conflict', 'reading', 'denied'].includes(this.model.phase) }
  edit(fields: PageFields, selection?: string, coalesce?: string) {
    if (!this.editable() || same(fields, this.model.fields)) return
    const now = Date.now()
    if (!coalesce || this.last?.key !== coalesce || now - this.last.at >= 1000) {
      this.undoList = [...this.undoList.slice(-49), entry(this.model)]
    }
    this.last = coalesce ? { key: coalesce, at: now } : undefined
    this.redoList = []
    this.change({ fields, selection })
  }
  history(direction: 'undo' | 'redo') {
    if (!this.editable()) return
    const [from, to] = direction === 'undo' ? [this.undoList, this.redoList] : [this.redoList, this.undoList]
    const next = from.pop()
    if (!next) return
    to.push(entry(this.model))
    this.last = undefined
    this.change(next)
  }

  /** Wait for the current write first. An uncertain request always replays the
   * same frozen input with the same key, even if edits continued meanwhile. */
  async save(confirmEnglish = false): Promise<boolean> {
    clearTimeout(this.timer)
    if (!this.live || this.composing || !this.editable()) return false
    if (this.saving) {
      const pending = this.saving
      if (!await pending || !this.live) return false
      return this.save(confirmEnglish)
    }
    const { base, fields } = this.model
    const changes = changesBetween(base.fields, fields)
    if (confirmEnglish) {
      if (!base.englishReviewRequired || base.locale !== 'en' || !fields.title.trim() || this.uncertain) return false
      changes.title = fields.title
    }
    if (!this.uncertain && !Object.keys(changes).length) {
      if (this.model.phase !== 'clean') this.set({ phase: 'clean', message: '', issues: [] })
      return true
    }
    if (!this.uncertain && changes.slug !== undefined && !validOrdinarySlug(changes.slug)) {
      this.set({ phase: 'rejected', message: '路径格式有误或属于保留入口。原路径已保留，请修改后保存。',
        issues: [{ code: 'RESERVED_PATH', severity: 'error', path: '/slug', message: '请换用可用的普通页面路径。' }] })
      return false
    }
    if (changes.layout && !base.editableLayout) {
      this.set({ phase: 'rejected', message: '该页含不能无损改写的历史内容，本次未修改布局。' })
      return false
    }
    // Missing translations are displayed as blank inputs, not synthesized
    // replacements. Preserve row identities and defer layout writes until
    // the editor has actually filled every previously absent manual label.
    if (!this.uncertain && changes.layout) {
      const missing = fields.layout.flatMap((block, i) => block.blockType === 'contentList' && block.source === 'manual'
        ? (block.items ?? []).flatMap((item, j) => item.label == null ? [{
            code: 'MISSING_REQUIRED_TEXT', severity: 'error' as const, message: '请填写第 ' + (j + 1) + ' 条手工链接的文字。',
            path: '/layout/' + i + '/items/' + j + '/label',
          }] : []) : [])
      if (missing.length) {
        this.set({ phase: 'rejected', message: '还缺少当前语言的链接文字，输入已保留。', issues: missing })
        return false
      }
    }
    const task: Flight = this.uncertain ?? {
      snapshot: fields, confirmEnglish,
      command: { method: 'PATCH', path: api + '/pages/' + base.id + '/draft',
        body: { locale: base.locale, requestId: this.newKey(), baseRevision: base.revision, changes, ...(confirmEnglish ? { confirmEnglishTitle: true } : {}) } },
    }
    const sending = this.write(task)
    this.saving = sending
    try { return await sending && this.current().phase === 'clean' }
    finally { if (this.saving === sending) this.saving = undefined }
  }

  private async write(task: Flight) {
    this.last = undefined
    const { base } = this.model
    const request = new AbortController()
    this.request = request
    this.set({ phase: 'saving', message: '', issues: [] })
    try {
      const reply = await this.owner.request(task.command, request.signal)
      if (!this.live || request.signal.aborted) return false
      if (accessLost(reply.status)) { this.deny(); return false }
      const version = savedRevision(reply, base.revision)
      const issues = issuesOf(reply.body) ?? []
      if (version) {
        this.uncertain = undefined
        const newer = !same(this.model.fields, task.snapshot)
        this.set({
          base: { ...base, revision: version, fields: task.snapshot,
            englishReviewRequired: task.confirmEnglish ? false : base.englishReviewRequired },
          phase: newer ? 'dirty' : 'clean', issues: newer ? [] : issues,
          message: newer ? '上一版已保存，仍有新输入。' : '',
        })
        this.schedule()
        return true
      }
      if (reply.status === 409 && isObject(reply.body) && reply.body.code === 'STALE') {
        this.uncertain = undefined
        this.set({ phase: 'conflict', message: failure(reply), issues })
        return false
      }
      if (reply.status >= 400 && reply.status < 500) {
        this.uncertain = undefined
        this.set({ phase: 'rejected', message: failure(reply), issues })
        return false
      }
      this.uncertain = task
      this.set({ phase: 'retry', message: failure(reply), issues })
    } catch {
      if (this.live && !request.signal.aborted) {
        this.uncertain = task
        this.set({ phase: 'retry', message: failure() })
      }
    }
    return false
  }

  async reloadConflict() {
    if (!this.live || this.model.phase !== 'conflict') return
    const { base } = this.model
    const request = new AbortController()
    this.request = request
    this.set({ phase: 'reading', message: '正在重新读取此页…' })
    try {
      const page = await this.readLatest({ siteId: base.siteId, pageId: base.id, locale: base.locale }, request.signal)
      if (!this.live || request.signal.aborted) return
      if (page === 'denied' || page.siteId !== base.siteId || page.id !== base.id || page.locale !== base.locale) {
        this.deny(); return
      }
      if (!isRevision(page.revision) || page.revision <= base.revision) throw new Error('Stale snapshot')
      this.set({ phase: 'conflict', latest: page, message: '请选择各项要保留的内容。' })
    } catch {
      if (this.live && !request.signal.aborted) this.set({ phase: 'conflict', message: '最新版本读取失败，本地输入未丢失。请重试。' })
    }
  }
  resolve(picks: Record<string, Selection> | 'latest') {
    const { base, latest, fields } = this.model
    if (!latest || this.model.phase !== 'conflict') return false
    const merged = structuredClone(latest.fields)
    if (picks !== 'latest') {
      for (const row of differences(base.fields, fields, latest.fields)) {
        const chosen = picks[row.key] ?? row.initial
        if (!chosen) return false
        row.write(merged, chosen)
      }
    }
    if (!latest.editableLayout && !same(merged.layout, latest.fields.layout)) return false
    this.last = undefined
    this.undoList = []
    this.redoList = []
    this.set({ base: latest, latest: undefined, phase: 'clean', issues: [], message: '' })
    this.change({ fields: merged, selection: merged.layout.find(b => b.blockKey === this.model.selection)?.blockKey })
    return true
  }
}
