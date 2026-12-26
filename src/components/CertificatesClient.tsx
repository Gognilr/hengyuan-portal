'use client'

import React, { useMemo, useState } from 'react'
import { Award, CheckCircle2, Clock, Search, ShieldCheck } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { ModulePresentation } from '@/lib/design/module-presentation'
import type { LocaleCode } from '@/lib/format'
import type { PublicCertificate } from '@/lib/trust/certificate'

const CERT_CATS: Record<string, { zh: string; en: string }> = {
  system: { zh: '国际/国家体系认证', en: 'ISO / System Certifications' },
  license: { zh: '安全生产与行政许可', en: 'Safety & Licenses' },
  patent: { zh: '核心发明与工艺专利', en: 'Core Patents' },
  honor: { zh: '国家级/省级荣誉', en: 'Honors & Rankings' },
}

export function CertificatesClient({
  site,
  certificates,
  lang,
  presentation,
}: {
  site: any
  certificates: PublicCertificate[]
  lang: LocaleCode
  presentation?: ModulePresentation
}) {
  const tokens = presentation ?? getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const [cat, setCat] = useState('all')
  const [keyword, setKeyword] = useState('')

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return certificates.filter((c) => {
      if (cat !== 'all' && c.category !== cat) return false
      if (!q) return true
      return [c.title, c.certCode, c.holder, c.issuer, c.scope].join(' ').toLowerCase().includes(q)
    })
  }, [certificates, cat, keyword])

  return (
    <section
      className="py-16 lg:py-24"
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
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
              {lang === 'en' ? `All (${certificates.length})` : '全部公开资料 (' + certificates.length + ')'}
            </button>
            {Object.entries(CERT_CATS).map(([key, label]) => {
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
              placeholder={lang === 'en' ? 'Search number, holder or name' : '按编号、获证主体或名称查找'}
              aria-label={lang === 'en' ? 'Search certificates' : '搜索资质与荣誉'}
              className="w-full border bg-transparent pl-10 pr-4 py-2.5 text-[13px] outline-none focus:border-[#0052D9]"
              style={{ borderColor: borderCol }}
            />
          </div>
        </div>

        <div
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 border-t border-l"
          style={{ borderColor: borderCol }}
        >
          {!filtered.length && <p role="status">
            {certificates.length
              ? (lang === 'en' ? 'No certificates match your filters.' : '暂无符合筛选条件的证书。')
              : (lang === 'en' ? 'No certificates are available in this language.' : '当前语言暂无可查证书。')}
          </p>}
          {filtered.map((cert) => {
            const catMeta = CERT_CATS[cert.category] || CERT_CATS.system
            return (
              <div
                key={cert.id}
                className="flex min-w-0 flex-col justify-between border-r border-b p-7 lg:p-8 [overflow-wrap:anywhere]"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-3 mb-5">
                    <span
                      className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 border"
                      style={{ borderColor: borderCol, color: isDark ? tokens.accent : tokens.primary }}
                    >
                      {cert.category === 'honor' ? (
                        <Award className="h-3.5 w-3.5" />
                      ) : (
                        <ShieldCheck className="h-3.5 w-3.5" />
                      )}
                      <span>{lang === 'en' ? catMeta.en : catMeta.zh}</span>
                    </span>

                    {cert.term === 'honor' || cert.term === 'historical' ? (
                      <span className="text-[11px] font-semibold" style={{ color: mutedText }}>
                        {cert.term === 'honor' ? (lang === 'en' ? 'Past honor' : '历史荣誉')
                          : (lang === 'en' ? 'Expired · Historical record' : '已到期 · 历史记录')}
                      </span>
                    ) : cert.term === 'expiring' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-500">
                        <Clock className="h-3.5 w-3.5" />
                        {lang === 'en' ? 'Expires within 30 days' : '30 日内到期'}
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] font-semibold"
                        style={{ color: isDark ? tokens.accent : tokens.primary }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {lang === 'en' ? 'Valid' : '现行有效'}
                      </span>
                    )}
                  </div>

                  <div
                    className="inline-block mb-3 font-mono text-[12px] font-bold px-2.5 py-1 text-white"
                    style={{ backgroundColor: tokens.primary, color: presentation?.onAction }}
                  >
                    {cert.certCode}
                  </div>

                  <h3 className="text-[18px] font-bold leading-snug">{cert.title}</h3>
                  {cert.scope && (
                    <p className="mt-3 text-[13px] leading-[1.8]" style={{ color: mutedText }}>
                      {cert.scope}
                    </p>
                  )}
                </div>

                <div
                  className="mt-6 border-t pt-4 space-y-1.5 text-[12px]"
                  style={{ borderColor: borderCol, color: mutedText }}
                >
                  <div>{lang === 'en' ? 'Holder: ' : '获证主体：'}{cert.holder}</div>
                  <div>
                    {lang === 'en' ? 'Issuer: ' : '颁发机构：'}
                    <strong style={{ color: isDark ? '#E2E8F0' : '#1E293B' }}>{cert.issuer}</strong>
                  </div>
                  <div className="font-mono tabular-nums">
                    {cert.category === 'honor' ? (lang === 'en' ? 'Awarded: ' : '获奖日期：')
                      : (lang === 'en' ? 'Validity: ' : '有效期：')}
                    {cert.issuedAt}
                    {cert.category !== 'honor' && ' — ' + (cert.validUntil || (lang === 'en' ? 'Long-term' : '长期有效'))}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
