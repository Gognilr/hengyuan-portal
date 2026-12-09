'use client'

import React, { useMemo, useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, FileText, Search, Clock, Archive } from 'lucide-react'
import { getThemeTokens, resolveMediaUrl, resolveSiteHref } from '@/lib/themes'
import { formatDateStr, type LocaleCode } from '@/lib/format'
import { PriceTrendChart } from './IndustrialCharts'

interface ProductsDirectoryClientProps {
  site: any
  categories: any[]
  products: any[]
  activePrices: any[]
  archivedPrices: any[]
  lang: LocaleCode
}

export function ProductsDirectoryClient({
  site,
  categories,
  products,
  activePrices,
  archivedPrices,
  lang,
}: ProductsDirectoryClientProps) {
  const tokens = getThemeTokens(site.theme)
  const isDark = tokens.isDarkBase
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [keyword, setKeyword] = useState('')
  const [priceTab, setPriceTab] = useState<'active' | 'archived'>('active')

  const filteredProducts = useMemo(() => {
    const q = keyword.trim().toLowerCase()
    return products.filter((p) => {
      const catId = typeof p.category === 'object' && p.category !== null ? p.category.slug : ''
      if (selectedCategory !== 'all' && catId !== selectedCategory) return false
      if (!q) return true
      const hay = [
        p.name,
        p.seriesCode,
        p.subtitle,
        p.summary,
        ...(p.grades || []).map((g: any) => g.gradeCode),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(q)
    })
  }, [products, selectedCategory, keyword])

  const displayedPrices = priceTab === 'active' ? activePrices : archivedPrices
  const showPrices = site.enabledModules?.prices !== false

  return (
    <div
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : '#FFFFFF',
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      {/* 分类筛选与检索条 */}
      <section
        className="border-b"
        style={{
          backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
          borderColor: borderCol,
        }}
      >
        <div className="mx-auto max-w-[1440px] px-6 py-8 lg:px-10">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="px-5 py-2.5 text-[13px] font-semibold tracking-wide border transition-colors"
                style={{
                  backgroundColor:
                    selectedCategory === 'all'
                      ? tokens.primary
                      : isDark
                        ? '#080D17'
                        : '#FFFFFF',
                  borderColor: selectedCategory === 'all' ? tokens.primary : borderCol,
                  color:
                    selectedCategory === 'all'
                      ? '#FFFFFF'
                      : isDark
                        ? '#CBD5E1'
                        : '#334155',
                }}
              >
                {lang === 'en' ? `All Products (${products.length})` : `全部产品 (${products.length})`}
              </button>
              {categories.map((cat) => {
                const active = selectedCategory === cat.slug
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.slug)}
                    className="px-5 py-2.5 text-[13px] font-semibold tracking-wide border transition-colors"
                    style={{
                      backgroundColor: active
                        ? tokens.primary
                        : isDark
                          ? '#080D17'
                          : '#FFFFFF',
                      borderColor: active ? tokens.primary : borderCol,
                      color: active ? '#FFFFFF' : isDark ? '#CBD5E1' : '#334155',
                    }}
                  >
                    {cat.name}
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
                placeholder={
                  lang === 'en'
                    ? 'Filter by product or grade code...'
                    : '按产品名或牌号筛选（如 针状焦 / 顺酐）'
                }
                className="w-full border pl-10 pr-4 py-2.5 text-[13px] outline-none focus:border-[#0052D9]"
                style={{
                  backgroundColor: isDark ? '#080D17' : '#FFFFFF',
                  borderColor: borderCol,
                  color: isDark ? '#F8FAFC' : '#0F172A',
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 产品双列工业画报矩阵 */}
      <section className="py-16 lg:py-24">
        <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
          {filteredProducts.length === 0 ? (
            <div
              className="border py-20 text-center"
              style={{ borderColor: borderCol, color: mutedText }}
            >
              {lang === 'en' ? 'No matching products found.' : '未找到符合筛选条件的产品。'}
            </div>
          ) : (
            <div
              className="grid grid-cols-1 lg:grid-cols-2 border-t border-l"
              style={{ borderColor: borderCol }}
            >
              {filteredProducts.map((prod) => {
                const imgSrc = resolveMediaUrl(prod.image, prod.imageUrl)
                const detailHref = resolveSiteHref(site.slug, `/products/${prod.slug}`, lang)
                const grades: any[] = prod.grades || []
                const specs: any[] = (prod.specMatrix || []).slice(0, 4)

                return (
                  <article
                    key={prod.id}
                    className="group flex flex-col border-r border-b"
                    style={{
                      borderColor: borderCol,
                      backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
                    }}
                  >
                    <Link
                      href={detailHref}
                      className="relative aspect-[16/9] w-full overflow-hidden bg-slate-950 block"
                    >
                      <img
                        src={imgSrc}
                        alt={prod.name}
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#080D17]/85 via-transparent to-transparent" />
                      <div className="absolute left-6 bottom-5 right-6 flex items-center justify-between">
                        <span
                          className="px-2.5 py-1 font-mono text-[11px] font-bold tracking-widest text-white"
                          style={{ backgroundColor: tokens.primary }}
                        >
                          {prod.seriesCode}
                        </span>
                        {prod.standardCode && (
                          <span className="text-[11px] font-mono text-white/85">
                            {prod.standardCode}
                          </span>
                        )}
                      </div>
                    </Link>

                    <div className="flex flex-1 flex-col p-8">
                      <Link href={detailHref}>
                        <h2 className="text-[24px] font-bold transition-colors group-hover:text-[#38BDF8]">
                          {prod.name}
                        </h2>
                      </Link>
                      {prod.subtitle && (
                        <p className="mt-2 text-[14px] font-medium" style={{ color: mutedText }}>
                          {prod.subtitle}
                        </p>
                      )}
                      <p className="mt-4 text-[14px] leading-[1.8]" style={{ color: mutedText }}>
                        {prod.summary}
                      </p>

                      {grades.length > 0 && (
                        <div className="mt-6">
                          <div
                            className="text-[11px] font-semibold uppercase tracking-widest mb-2.5"
                            style={{ color: mutedText }}
                          >
                            {lang === 'en' ? 'AVAILABLE GRADES' : '可选标准牌号'}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {grades.map((g, gIdx) => (
                              <span
                                key={gIdx}
                                className="border px-3 py-1 text-[12px] font-mono font-semibold"
                                style={{
                                  borderColor: borderCol,
                                  backgroundColor: isDark
                                    ? 'rgba(255,255,255,0.03)'
                                    : '#F8FAFC',
                                }}
                              >
                                {g.gradeCode}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {specs.length > 0 && (
                        <div
                          className="mt-6 border-t pt-5 grid grid-cols-2 sm:grid-cols-4 gap-4"
                          style={{ borderColor: borderCol }}
                        >
                          {specs.map((sp, sIdx) => (
                            <div key={sIdx}>
                              <div className="text-[11px] truncate" style={{ color: mutedText }}>
                                {sp.indicator}
                              </div>
                              <div className="mt-1 font-mono text-[14px] font-bold tabular-nums">
                                {sp.gradeValues?.[0]?.value || '—'}{' '}
                                <span className="text-[11px] font-normal" style={{ color: mutedText }}>
                                  {sp.unit}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div
                        className="mt-auto pt-7 flex flex-wrap items-center justify-between gap-4 border-t mt-7"
                        style={{ borderColor: borderCol }}
                      >
                        <a
                          href={`/api/tds/${prod.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 border px-4 py-2 text-[12px] font-semibold transition-colors hover:opacity-80"
                          style={{ borderColor: borderCol }}
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>{lang === 'en' ? 'Download TDS PDF' : '下载 TDS 技术手册'}</span>
                        </a>

                        <Link
                          href={detailHref}
                          className="inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold text-white transition-all hover:brightness-110"
                          style={{ backgroundColor: tokens.primary }}
                        >
                          <span>
                            {lang === 'en' ? 'Compare Grades & Quote' : '多牌号对比与询价'}
                          </span>
                          <ArrowUpRight className="h-4 w-4" />
                        </Link>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </div>
      </section>

      {/* 财报级参考报价中心（行情趋势图 + 当期有效 vs 过期自动归档） */}
      {showPrices && (activePrices.length > 0 || archivedPrices.length > 0) && (
        <section
          id="pricing"
          className="border-t py-20 lg:py-24"
          style={{
            backgroundColor: isDark ? tokens.surfaceDarkAlt : tokens.surfaceLightAlt,
            borderColor: borderCol,
          }}
        >
          <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
              <div>
                <div className="flex items-center gap-3 mb-3">
                  <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                  <span
                    className="text-[12px] font-semibold uppercase tracking-[0.2em]"
                    style={{ color: mutedText }}
                  >
                    {lang === 'en' ? 'PUBLISHED REFERENCE PRICING' : '挂牌指导与参考报价'}
                  </span>
                </div>
                <h2 className="text-[30px] lg:text-[38px] font-bold">
                  {lang === 'en' ? 'Current Quotations & Archive' : '当期参考报价与历史归档'}
                </h2>
                <p className="mt-2 text-[14px]" style={{ color: mutedText }}>
                  {lang === 'en'
                    ? 'Expired quotations automatically move into the historical archive. Actual contract pricing depends on volume and delivery terms.'
                    : '超过有效期的报价系统自动归入历史归档；大宗长协及出口 FOB/CIF 报价请发起在线询价获取精准核价。'}
                </p>
              </div>

              <div className="inline-flex border" style={{ borderColor: borderCol }}>
                <button
                  type="button"
                  onClick={() => setPriceTab('active')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold transition-colors"
                  style={{
                    backgroundColor:
                      priceTab === 'active'
                        ? tokens.primary
                        : isDark
                          ? '#080D17'
                          : '#FFFFFF',
                    color: priceTab === 'active' ? '#FFFFFF' : mutedText,
                  }}
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>
                    {lang === 'en'
                      ? `Active (${activePrices.length})`
                      : `当期有效报价 (${activePrices.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPriceTab('archived')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-semibold border-l transition-colors"
                  style={{
                    borderColor: borderCol,
                    backgroundColor:
                      priceTab === 'archived'
                        ? '#334155'
                        : isDark
                          ? '#080D17'
                          : '#FFFFFF',
                    color: priceTab === 'archived' ? '#FFFFFF' : mutedText,
                  }}
                >
                  <Archive className="h-3.5 w-3.5" />
                  <span>
                    {lang === 'en'
                      ? `Archived (${archivedPrices.length})`
                      : `过期自动归档 (${archivedPrices.length})`}
                  </span>
                </button>
              </div>
            </div>

            {/* 行情级交互价格趋势图 */}
            {activePrices.length > 0 && (
              <PriceTrendChart prices={activePrices} theme={site.theme} lang={lang} />
            )}

            <div
              className="overflow-x-auto border"
              style={{
                borderColor: borderCol,
                backgroundColor: isDark ? '#080D17' : '#FFFFFF',
              }}
            >
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    className="border-b text-[12px] font-semibold uppercase tracking-wider"
                    style={{
                      borderColor: borderCol,
                      backgroundColor: isDark ? '#0D1526' : '#F8FAFC',
                      color: mutedText,
                    }}
                  >
                    <th className="px-6 py-4">{lang === 'en' ? 'Grade / Spec' : '牌号与规格'}</th>
                    <th className="px-6 py-4">{lang === 'en' ? 'Reference Price' : '参考单价'}</th>
                    <th className="px-6 py-4">{lang === 'en' ? 'Trade Terms' : '交货与税费条件'}</th>
                    <th className="px-6 py-4">{lang === 'en' ? 'Valid Until' : '有效期至'}</th>
                    <th className="px-6 py-4">{lang === 'en' ? 'Notes' : '说明'}</th>
                    <th className="px-6 py-4 text-right">{lang === 'en' ? 'Action' : '操作'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-[14px]" style={{ borderColor: borderCol }}>
                  {displayedPrices.map((pr) => (
                    <tr
                      key={pr.id}
                      style={{ borderColor: borderCol }}
                      className="transition-colors hover:bg-[#0052D9]/5"
                    >
                      <td className="px-6 py-5 font-semibold">
                        <div>{pr.gradeName}</div>
                        {pr.isExpired && (
                          <span className="mt-1 inline-block bg-slate-500/20 px-2 py-0.5 text-[10px] font-semibold">
                            {lang === 'en' ? 'EXPIRED ARCHIVED' : '已过有效期 · 自动归档'}
                          </span>
                        )}
                      </td>
                      <td
                        className="px-6 py-5 font-mono text-[18px] font-bold tabular-nums"
                        style={{
                          color:
                            priceTab === 'active'
                              ? isDark
                                ? tokens.accent
                                : tokens.primary
                              : mutedText,
                        }}
                      >
                        {pr.currency === 'USD' ? '$' : '¥'}
                        {Number(pr.price).toLocaleString()}
                        <span className="ml-1 text-[12px] font-normal" style={{ color: mutedText }}>
                          /{pr.unit || (lang === 'en' ? 'MT' : '吨')}
                        </span>
                      </td>
                      <td className="px-6 py-5" style={{ color: mutedText }}>
                        {pr.tradeTerm || '—'}
                      </td>
                      <td
                        className="px-6 py-5 font-mono text-[13px] tabular-nums"
                        style={{ color: mutedText }}
                      >
                        {formatDateStr(pr.validUntil, lang)}
                      </td>
                      <td className="px-6 py-5 text-[13px] max-w-xs" style={{ color: mutedText }}>
                        {pr.note || '—'}
                      </td>
                      <td className="px-6 py-5 text-right">
                        {priceTab === 'active' ? (
                          <a
                            href="#inquiry"
                            onClick={() => {
                              window.dispatchEvent(
                                new CustomEvent('hy-prefill-inquiry', {
                                  detail: { productInterest: pr.gradeName },
                                }),
                              )
                            }}
                            className="inline-flex items-center gap-1 text-[13px] font-semibold hover:underline"
                            style={{ color: isDark ? tokens.accent : tokens.primary }}
                          >
                            <span>{lang === 'en' ? 'Inquire' : '带入询价'}</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <span className="text-[12px]" style={{ color: mutedText }}>
                            {lang === 'en' ? 'Historical' : '历史参考'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {displayedPrices.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center" style={{ color: mutedText }}>
                        {lang === 'en' ? 'No records in this tab.' : '当前分类暂无报价记录。'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
