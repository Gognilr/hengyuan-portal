import type { BuilderAccess, BuilderRequest, Issue, PageFields, PageSnapshot, ReadPage } from './contracts'
import { accessLost, api, failure, isObject, isRevision, issuesOf, savedRevision } from './transport'
import { changesBetween, differences, same, type Selection } from './merge'
import { validOrdinarySlug } from '../../../lib/site/routes'
import { DraftRows, localRows } from './draft-rows'
import { validFeatureProjection } from '../../../lib/builder/feature-contract'

type Entry = { fields: PageFields; selection?: string }
type Flight = { command: BuilderRequest; snapshot: PageFields; confirmEnglish?: boolean; requestId: string; layout: boolean }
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
async function withTimeout<T>(request: AbortController, operation: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(Error('Timed out')); request.abort() }, 30000)
  })
  try { return await Promise.race([operation, expired]) }
  finally { clearTimeout(timer) }
}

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
  private rows = new DraftRows()

  constructor(
    page: PageSnapshot,
    private readonly owner: BuilderAccess,
    private readonly readLatest: ReadPage,
    private readonly newKey: () => string,
  ) {
    const fields = localRows(page.fields)
    this.model = { base: { ...page, fields }, fields, phase: 'clean', message: '', issues: page.imageIssues ?? [], canUndo: false, canRedo: false }
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb)
    return () => { this.listeners.delete(cb) }
  }
  current = () => this.model
  activate() {
    this.live = true
    const original = this.model
    let active = true
    if (original.phase === 'clean' && !original.canUndo && !original.canRedo) {
      void this.owner.session.draftRedo?.read(original.base).then(fields => {
        if (!active || !this.live || !fields || !this.editable() || this.model.base !== original.base ||
            this.model.phase !== 'clean' || this.undoList.length || this.redoList.length) return
        this.redoList.push({ fields })
        this.set({ message: '可以重做上次撤销的删除。' })
      })
    }
    return () => {
      active = false
      this.live = false
      clearTimeout(this.timer)
      this.request?.abort()
      this.request = undefined
    }
  }
  private set(values: Partial<Store>) {
    this.model = { ...this.model, ...values, canUndo: this.undoList.length > 0, canRedo: this.redoList.length > 0 }
    this.listeners.forEach(notify => notify())
  }
  private deny() {
    this.owner.session.draftRedo?.forget()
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
    this.owner.session.draftRedo?.forget()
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
    this.change({ fields: localRows(fields, this.model.fields), selection })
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
    if (!this.uncertain && changes.layout && !base.editableLayout) {
      this.set({ phase: 'rejected', message: '该页含不能无损改写的历史内容，本次未修改布局。' })
      return false
    }
    // Missing translations are displayed as blank inputs, not synthesized
    // replacements. Preserve row identities and defer layout writes until
    // the editor has actually filled every previously absent manual label.
    if (!this.uncertain && changes.layout) {
      const missing = fields.layout.flatMap((block, i) => block.blockType === 'contentList' && block.source === 'manual'
        ? (block.items ?? []).flatMap((item, j) => !item.label?.trim() ? [{
            code: 'MISSING_REQUIRED_TEXT', severity: 'error' as const, message: '请填写第 ' + (j + 1) + ' 条手工链接的文字。',
            path: '/layout/' + i + '/items/' + j + '/label',
          }] : []) : [])
      if (missing.length) {
        this.set({ phase: 'rejected', message: '还缺少当前语言的链接文字，输入已保留。', issues: missing })
        return false
      }
    }
    if (!this.uncertain && !fields.title.trim()) {
      this.set({ phase: 'rejected', message: '请填写当前语言的标题，输入已保留。',
        issues: [{ code: 'MISSING_TRANSLATION', severity: 'error', path: '/title', message: '请填写页面标题。' }] })
      return false
    }
    const wire: Record<string, unknown> = { ...changes }
    if (!this.uncertain && changes.layout) wire.layout = this.rows.prepare(base.fields, changes.layout)
    if (!this.uncertain && changes.pageHero) {
      // Undo of the first edit is an explicit clear. An omitted group member
      // means "keep the saved text" in the draft API.
      wire.pageHero = Object.fromEntries((['eyebrow','summary'] as const)
        .filter(k => base.fields.pageHero?.[k] !== fields.pageHero?.[k])
        .map(k => [k, fields.pageHero?.[k] ?? null]))
    }
    const requestId = this.uncertain?.requestId ?? this.newKey()
    const task: Flight = this.uncertain ?? {
      requestId, layout: !!changes.layout,
      snapshot: fields, confirmEnglish,
      command: { method: 'PATCH', path: api + '/pages/' + base.id + '/draft',
        body: { locale: base.locale, requestId, baseRevision: base.revision, changes: wire,
          ...(changes.layout && base.imageBasis && {imageBasis:base.imageBasis}), ...(confirmEnglish ? { confirmEnglishTitle: true } : {}) } },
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
      const reply = await withTimeout(request, this.owner.request(task.command, request.signal))
      if (!this.live || request.signal.aborted || this.request !== request || this.model.base !== base) return false
      if (accessLost(reply.status)) { this.deny(); return false }
      const version = savedRevision(reply, base.revision)
      const issues = issuesOf(reply.body) ?? []
      if (version === base.revision + 1) {
        const imageBasis = task.layout && isObject(reply.body) ? reply.body.imageBasis : base.imageBasis
        if (base.imageBasis && (typeof imageBasis !== 'string' || !/^[a-f0-9]{64}$/.test(imageBasis))) throw Error('Missing image revision')
        const rebind = task.layout ? this.rows.accept(reply.body, task.requestId, base.fields, task.snapshot) : undefined
        const committed = rebind ? rebind(task.snapshot) : task.snapshot
        const current = rebind ? rebind(this.model.fields) : this.model.fields
        if (rebind) {
          const update = (row: Entry): Entry => ({ ...row, fields: rebind(row.fields) })
          this.undoList = this.undoList.map(update)
          this.redoList = this.redoList.map(update)
        }
        this.uncertain = undefined
        const newer = !same(current, committed)
        this.set({
          fields: current, base: { ...base, revision: version, fields: committed, assistUndo: undefined,
            ...(typeof imageBasis === 'string' && {imageBasis}),
            englishReviewRequired: !task.confirmEnglish && (base.englishReviewRequired ||
              (base.englishSourceTitle !== undefined && base.fields.title !== committed.title)) },
          phase: newer ? 'dirty' : 'clean', issues: newer ? [] : issues,
          message: newer ? '上一版已保存，仍有新输入。' : '',
        })
        if (!newer) void this.owner.session.draftRedo?.remember(this.model.base, this.redoList.at(-1)?.fields)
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
        if (!same(this.model.fields, task.snapshot)) {
          this.set({ phase: same(this.model.fields, base.fields) ? 'clean' : 'dirty', issues: [], message: '' })
          this.schedule()
          return false
        }
        this.set({ phase: 'rejected', message: failure(reply), issues })
        return false
      }
      this.uncertain = task
      this.set({ phase: 'retry', message: failure(reply), issues })
    } catch {
      if (this.live && this.request === request && this.model.base === base) {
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
      const page = await withTimeout(request,
        this.readLatest({ siteId: base.siteId, pageId: base.id, locale: base.locale }, request.signal))
      if (!this.live || request.signal.aborted || this.request !== request || this.model.base !== base) return
      if (page === 'denied' || page.siteId !== base.siteId || page.id !== base.id || page.locale !== base.locale) {
        this.deny(); return
      }
      // A changed licence or original can invalidate confirmation without
      // changing the page. Reloading that same page must still permit repair.
      if (!isRevision(page.revision) || page.revision < base.revision) throw new Error('Stale snapshot')
      this.set({ phase: 'conflict', latest: { ...page, fields: localRows(page.fields, base.fields) }, message: '请选择各项要保留的内容。' })
    } catch {
      if (this.live && this.request === request && this.model.base === base) {
        this.set({ phase: 'conflict', message: '最新版本读取失败，本地输入未丢失。请重试。' })
      }
    }
  }
  resolve(picks: Record<string, Selection> | 'latest') {
    const { base, latest, fields } = this.model
    if (!this.live || !latest || this.model.phase !== 'conflict') return false
    const merged = structuredClone(latest.fields)
    if (picks !== 'latest') {
      for (const row of differences(base.fields, fields, latest.fields)) {
        const chosen = picks[row.key] ?? row.initial
        if (!chosen) return false
        row.write(merged, chosen)
      }
    }
    if ((!base.editableLayout || !latest.editableLayout) && !same(merged.layout, latest.fields.layout)) return false
    if (!validFeatureProjection(merged, latest.featureChoices)) return false
    this.owner.session.draftRedo?.forget()
    this.last = undefined
    this.undoList = []
    this.redoList = []
    const dirty = !same(merged, latest.fields)
    if (dirty) this.undoList.push({ fields: latest.fields, selection: undefined })
    this.set({ base: latest, latest: undefined, fields: merged, phase: dirty ? 'dirty' : 'clean',
      issues: latest.imageIssues ?? [], message: '', selection: merged.layout.find(b => b.blockKey === this.model.selection)?.blockKey })
    this.schedule()
    return true
  }
}
