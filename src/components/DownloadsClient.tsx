'use client'

import { documentLink } from '@/lib/trust/document-policy'
import { sharedDownload } from '@/lib/builder/sharing-contract'
import React, { useEffect, useMemo, useState } from 'react'
import { Download, FileText, Search } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import { formatDateStr, type LocaleCode } from '@/lib/format'

const DOC_CATS: Record<string, { zh: string; en: string }> = {
  tds: { zh: '产品技术手册 TDS', en: 'Technical Datasheets (TDS)' },
  msds: { zh: '安全说明书 MSDS/SDS', en: 'Safety Datasheets (MSDS)' },
  batch: { zh:'批次证明', en:'Batch certificates' },
  journal: { zh:'期刊', en:'Publications' },
  esg: { zh: 'ESG 与年度报告', en: 'ESG & Annual Reports' },
  brochure: { zh: '企业画册与产品目录', en: 'Brochures & Catalogs' },
  compliance: { zh: '合规政策与招采制度', en: 'Compliance & Policies' },
}

export function DownloadsClient({
  site,
  documents,
  lang,
  presentation,
}: {
  site: any
  documents: any[]
  lang: LocaleCode
  presentation?: ModulePresentation
}) {
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const [cat, setCat] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [clock,setClock] = useState<number>()
  useEffect(() => {
    let timer:ReturnType<typeof setTimeout> | undefined
    const update = () => {
      clearTimeout(timer)
      const now = Date.now()
      setClock(now)
      let next = Infinity
      for (const doc of documents) {
        const end = Date.parse(doc.expiresAt ?? '')
        if (end > now && end < next) next = end
      }
      if (Number.isFinite(next)) timer = setTimeout(update,Math.min(next-now,2_147_483_647))
    }
    const reopen = (event:PageTransitionEvent) => { if (event.persisted) window.location.reload() }
    update()
    window.addEventListener('pageshow',reopen)
    return () => { clearTimeout(timer); window.removeEventListener('pageshow',reopen) }
  },[documents])
  const current = useMemo(() => documents.filter(doc =>
    !doc.expiresAt || clock === undefined || Date.parse(doc.expiresAt) > clock),[documents,clock])
  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return current.filter((d) => {
      if (cat !== 'all' && d.category !== cat) return false
      if (!q) return true
      return [d.title, d.docCode, d.summary, d.version, d.sourceName, ...d.targets].filter(Boolean).join(' ').toLowerCase().includes(q)
    })
  }, [current, cat, keyword])

  return (
    <section
      className="py-16 lg:py-24"
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        {/* 筛选条 */}
        <div
          className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 border-b pb-6 mb-10"
          style={{ borderColor: borderCol }}
        >
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCat('all')}
              className="px-4 py-2 text-[13px] font-semibold border transition-colors"
              style={{
                backgroundColor: cat === 'all' ? tokens.primary : 'transparent',
                borderColor: cat === 'all' ? tokens.primary : borderCol,
                color: cat === 'all' ? presentation?.onAction ?? '#FFFFFF' : mutedText,
              }}
            >
              {lang === 'en' ? `All (${current.length})` : `全部资料 (${current.length})`}
            </button>
            {Object.entries(DOC_CATS).filter(([key]) => current.some(doc => doc.category === key)).map(([key, label]) => {
              const active = cat === key
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCat(key)}
                  className="px-4 py-2 text-[13px] font-semibold border transition-colors"
                  style={{
                    backgroundColor: active ? tokens.primary : 'transparent',
                    borderColor: active ? tokens.primary : borderCol,
                    color: active ? presentation?.onAction ?? '#FFFFFF' : mutedText,
                  }}
                >
                  {lang === 'en' ? label.en : label.zh}
                </button>
              )
            })}
          </div>

          <div className="relative w-full lg:w-80">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4"
              style={{ color: mutedText }}
            />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={lang === 'en' ? 'Search document title or code...' : '检索文档名称或编号...'}
              className="w-full border bg-transparent pl-10 pr-4 py-2.5 text-[13px] outline-none focus:border-[#0052D9]"
              style={{ borderColor: borderCol }}
            />
          </div>
        </div>

        {/* 资料表 */}
        <div
          className="divide-y border-t border-b"
          style={{ borderColor: borderCol }}
        >
          {filtered.map((doc) => {
            const catLabel = DOC_CATS[doc.category] || DOC_CATS.tds

            return (
              <div
                key={doc.id}
                style={{ borderColor: borderCol }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-5 py-6 items-center hover:bg-[#0052D9]/5 px-2 lg:px-4 transition-colors"
              >
                <div className="lg:col-span-3 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span
                      className="px-2.5 py-0.5 text-[11px] font-semibold text-white"
                      style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                    >
                      {lang === 'en' ? catLabel.en : catLabel.zh}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: mutedText }}>
                      {doc.version}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] font-semibold" style={{ color: mutedText }}>
                    {doc.docCode}
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="flex items-start gap-3">
                    <FileText
                      className="h-5 w-5 shrink-0 mt-0.5"
                      style={{ color: isDark ? tokens.accent : tokens.primary }}
                    />
                    <div>
                      <h3 className="text-[17px] font-bold leading-snug">{doc.title}</h3>
                      {doc.summary && (
                        <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: mutedText }}>
                          {doc.summary}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-4 text-[11px] font-mono" style={{ color: mutedText }}>
                        {doc.available && <span>PDF</span>}
                        <span>{doc.languageTag === 'zh-en' ? '中文 / English' : doc.languageTag === 'zh' ? '中文' : 'English'}</span>
                        {doc.targets.length > 0 && <span>{doc.targets.join(' · ')}</span>}
                        {doc.sourceName && <span>{lang === 'en' ? 'Source: ' : '来源　'}{doc.sourceName}</span>}
                        <span>
                          {lang === 'en' ? 'Updated: ' : '发布：'}
                          {formatDateStr(doc.publishedAt, lang)}
                        </span>

                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-3 flex lg:justify-end">
                  {doc.available
                    ? <a href={doc.shareId ? sharedDownload(site.slug,doc.shareId,doc.shareVersion,lang) :
                        documentLink(site.slug,doc.id,doc.version,lang,doc.target)}
                        className="inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4">
                      <Download aria-hidden="true" size={16} />{lang === 'en' ? 'Download original PDF' : '下载核准 PDF 原件'}
                    </a>
                    : <span role="note" className="text-sm">{lang === 'en' ? 'Approved original unavailable' : '暂无核准原件'}</span>}
                </div>
              </div>
            )
          })}

          {filtered.length === 0 && (
            <div className="py-16 text-center" style={{ color: mutedText }}>
              {presentation && !current.length
                ? (lang === 'en' ? 'No documents are available in this language.' : '当前语言暂无可查资料。')
                : (lang === 'en' ? 'No matching documents found.' : '未检索到匹配资料。')}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
