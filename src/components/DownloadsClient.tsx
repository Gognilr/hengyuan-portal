'use client'

import React, { useMemo, useState } from 'react'
import { Download, FileText, Search } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import { formatDateStr, type LocaleCode } from '@/lib/format'

const DOC_CATS: Record<string, { zh: string; en: string }> = {
  tds: { zh: '产品技术手册 TDS', en: 'Technical Datasheets (TDS)' },
  msds: { zh: '安全说明书 MSDS/SDS', en: 'Safety Datasheets (MSDS)' },
  esg: { zh: 'ESG 与年度报告', en: 'ESG & Annual Reports' },
  brochure: { zh: '企业画册与产品目录', en: 'Brochures & Catalogs' },
  compliance: { zh: '合规政策与招采制度', en: 'Compliance & Policies' },
}

export function DownloadsClient({
  site,
  documents,
  lang,
}: {
  site: any
  documents: any[]
  lang: LocaleCode
}) {
  const tokens = getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const [cat, setCat] = useState('all')
  const [keyword, setKeyword] = useState('')
  const [counts, setCounts] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {}
    for (const d of documents) map[String(d.id)] = Number(d.downloadCount) || 0
    return map
  })

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return documents.filter((d) => {
      if (cat !== 'all' && d.category !== cat) return false
      if (!q) return true
      return [d.title, d.docCode, d.summary].filter(Boolean).join(' ').toLowerCase().includes(q)
    })
  }, [documents, cat, keyword])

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
                color: cat === 'all' ? '#FFFFFF' : mutedText,
              }}
            >
              {lang === 'en' ? `All (${documents.length})` : `全部资料 (${documents.length})`}
            </button>
            {Object.entries(DOC_CATS).map(([key, label]) => {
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
                    color: active ? '#FFFFFF' : mutedText,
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
            const dlCount = counts[String(doc.id)] ?? Number(doc.downloadCount ?? 0)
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
                      style={{ backgroundColor: tokens.primary }}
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
                        <span>{doc.fileSizeLabel || 'PDF'}</span>
                        <span>
                          {lang === 'en' ? 'Updated: ' : '发布：'}
                          {formatDateStr(doc.publishedAt, lang)}
                        </span>
                        <span className="tabular-nums">
                          {lang === 'en' ? `Downloads: ${dlCount}` : `累计下载：${dlCount} 次`}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-3 flex lg:justify-end">
                  <a
                    href={`/api/documents/${doc.id}/download`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      setCounts((prev) => ({
                        ...prev,
                        [String(doc.id)]: (prev[String(doc.id)] || 0) + 1,
                      }))
                    }
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold text-white hover:brightness-110 transition-all"
                    style={{ backgroundColor: tokens.primary }}
                  >
                    <Download className="h-4 w-4" />
                    <span>{lang === 'en' ? 'Download PDF' : '下载查阅 PDF'}</span>
                  </a>
                </div>
              </div>
            )
          })}

          {filtered.length === 0 && (
            <div className="py-16 text-center" style={{ color: mutedText }}>
              {lang === 'en' ? 'No matching documents found.' : '未检索到匹配资料。'}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
