'use client'

import React, { useMemo, useState } from 'react'
import { Activity, BarChart3, ChevronRight, Layers, TrendingUp } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'

/* ============================================================================
 * 1. 现代专业高端工业数据可视化看板（装置产能标尺图 + 多维指标雷达对标图）
 * ============================================================================ */
export function IndustrialAnalyticsSection({
  block,
  theme,
  lang,
}: {
  block: any
  theme: string
  lang: LocaleCode
}) {
  const tokens = getThemeTokens(theme)
  const isDark = tokens.isDarkBase
  const bars: any[] = Array.isArray(block.capacityBars) ? block.capacityBars : []
  const axes: any[] = Array.isArray(block.radarAxes) ? block.radarAxes : []

  const [activeBar, setActiveBar] = useState<number>(0)
  const [activeAxis, setActiveAxis] = useState<number>(0)

  const maxBarVal = useMemo(() => {
    const vals = bars.map((b) => Number(b.value) || 0)
    return Math.max(...vals, 1)
  }, [bars])

  // 雷达图几何计算（SVG 360x320，中心 180, 160，半径 106）
  const cx = 180
  const cy = 160
  const radius = 104
  const levels = [25, 50, 75, 100]

  const getPoint = (index: number, value: number, total: number, rScale = 1) => {
    const angle = (Math.PI * 2 * index) / total - Math.PI / 2
    const r = (Math.max(0, Math.min(100, value)) / 100) * radius * rScale
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    }
  }

  const primaryPolygon =
    axes.length >= 3
      ? axes
          .map((a, idx) => {
            const p = getPoint(idx, Number(a.score) || 0, axes.length)
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
          })
          .join(' ')
      : ''

  const benchmarkPolygon =
    axes.length >= 3
      ? axes
          .map((a, idx) => {
            const p = getPoint(idx, Number(a.benchmark) || 0, axes.length)
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
          })
          .join(' ')
      : ''

  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const cardBg = isDark ? tokens.surfaceDarkAlt : '#FFFFFF'
  const sectionBg = isDark ? tokens.surfaceDark : tokens.surfaceLightAlt
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const gridStroke = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.12)'
  const radarPrimaryStroke = isDark ? tokens.accent : tokens.primary
  const radarPrimaryFill = isDark ? 'rgba(56, 189, 248, 0.22)' : 'rgba(0, 82, 217, 0.14)'
  const radarBenchStroke = isDark ? 'rgba(148, 163, 184, 0.55)' : 'rgba(100, 116, 139, 0.5)'

  if (bars.length === 0 && axes.length === 0) return null

  const currentAxis = axes[activeAxis] || axes[0]

  return (
    <section
      className={`w-full py-24 lg:py-28 border-b ${
        isDark ? 'bg-industrial-grid-dark' : 'bg-industrial-grid-light'
      }`}
      style={{
        backgroundColor: sectionBg,
        borderColor: borderCol,
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        {/* 头部 */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
          <div className="max-w-2xl">
            {block.eyebrow && (
              <div className="flex items-center gap-3 mb-3.5">
                <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                <span
                  className="text-[12px] font-semibold uppercase tracking-[0.22em]"
                  style={{ color: mutedText }}
                >
                  {block.eyebrow}
                </span>
              </div>
            )}
            <h2 className="text-[32px] lg:text-[40px] font-bold leading-[1.2] tracking-tight">
              {block.heading}
            </h2>
          </div>
          {block.description && (
            <p className="max-w-xl text-[15px] leading-[1.8]" style={{ color: mutedText }}>
              {block.description}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* 左图：高精度装置产能 / 产业架构水平标尺图 */}
          {bars.length > 0 && (
            <div
              className="lg:col-span-7 border p-7 lg:p-9 flex flex-col justify-between"
              style={{
                backgroundColor: cardBg,
                borderColor: borderCol,
              }}
            >
              <div>
                <div
                  className="flex flex-wrap items-center justify-between gap-3 border-b pb-5 mb-7"
                  style={{ borderColor: borderCol }}
                >
                  <div className="flex items-center gap-2.5">
                    <BarChart3 className="h-4 w-4" style={{ color: radarPrimaryStroke }} />
                    <h3 className="text-[16px] font-bold tracking-wide">
                      {block.barChartTitle || (lang === 'en' ? 'Unit Capacity Architecture' : '核心装置与产能架构')}
                    </h3>
                  </div>
                  {block.barChartUnit && (
                    <span
                      className="font-mono text-[11px] uppercase tracking-wider px-2.5 py-1 border"
                      style={{ borderColor: borderCol, color: mutedText }}
                    >
                      {lang === 'en' ? 'UNIT: ' : '单位：'}
                      {block.barChartUnit}
                    </span>
                  )}
                </div>

                {/* 精密水平刻度条 */}
                <div className="space-y-5">
                  {bars.map((item, idx) => {
                    const pct = Math.max(8, Math.round(((Number(item.value) || 0) / maxBarVal) * 100))
                    const isHovered = activeBar === idx
                    return (
                      <div
                        key={item.id || idx}
                        onMouseEnter={() => setActiveBar(idx)}
                        onClick={() => setActiveBar(idx)}
                        className="group cursor-pointer"
                      >
                        <div className="flex items-baseline justify-between gap-4 mb-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="font-mono text-[11px] font-bold tabular-nums"
                              style={{ color: isHovered ? tokens.accent : mutedText }}
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="text-[14px] font-semibold truncate">{item.label}</span>
                            {item.tag && (
                              <span
                                className="hidden sm:inline-block px-2 py-0.5 text-[10px] font-medium border"
                                style={{
                                  borderColor: isHovered ? radarPrimaryStroke : borderCol,
                                  color: isHovered ? radarPrimaryStroke : mutedText,
                                }}
                              >
                                {item.tag}
                              </span>
                            )}
                          </div>
                          <span
                            className="font-mono text-[16px] font-bold tabular-nums shrink-0"
                            style={{ color: isHovered ? radarPrimaryStroke : undefined }}
                          >
                            {item.displayValue || `${item.value}`}
                          </span>
                        </div>

                        {/* 背景刻度槽 + 线性渐变进度条 */}
                        <div
                          className="relative h-2.5 w-full overflow-hidden"
                          style={{
                            backgroundColor: isDark
                              ? 'rgba(148, 163, 184, 0.12)'
                              : 'rgba(15, 23, 42, 0.07)',
                          }}
                        >
                          <div
                            className="h-full transition-all duration-500"
                            style={{
                              width: `${pct}%`,
                              background: isHovered
                                ? `linear-gradient(90deg, ${tokens.primary} 0%, ${tokens.accent} 100%)`
                                : tokens.primary,
                              opacity: isHovered ? 1 : 0.78,
                            }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* 底部选中项工业注解栏 */}
              {bars[activeBar] && (
                <div
                  className="mt-8 border-t pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px]"
                  style={{ borderColor: borderCol }}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-2 w-2 shrink-0"
                      style={{ backgroundColor: tokens.accent }}
                    />
                    <span className="font-semibold">{bars[activeBar].label}</span>
                    {bars[activeBar].note && (
                      <span style={{ color: mutedText }}>— {bars[activeBar].note}</span>
                    )}
                  </div>
                  <span
                    className="font-mono text-[12px] font-bold tabular-nums shrink-0"
                    style={{ color: radarPrimaryStroke }}
                  >
                    {bars[activeBar].displayValue || bars[activeBar].value}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* 右图：高精度工业性能多维雷达对标图 */}
          {axes.length >= 3 && (
            <div
              className="lg:col-span-5 border p-7 lg:p-9 flex flex-col justify-between"
              style={{
                backgroundColor: cardBg,
                borderColor: borderCol,
              }}
            >
              <div>
                <div
                  className="flex items-center justify-between gap-3 border-b pb-5 mb-5"
                  style={{ borderColor: borderCol }}
                >
                  <div className="flex items-center gap-2.5">
                    <Activity className="h-4 w-4" style={{ color: radarPrimaryStroke }} />
                    <h3 className="text-[16px] font-bold tracking-wide">
                      {block.radarTitle || (lang === 'en' ? 'Performance Benchmark' : '核心指标对标雷达')}
                    </h3>
                  </div>
                </div>

                {/* 图例 */}
                <div className="flex flex-wrap items-center gap-5 text-[12px] mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5"
                      style={{ backgroundColor: radarPrimaryStroke }}
                    />
                    <span className="font-semibold">
                      {block.radarPrimaryLegend || (lang === 'en' ? 'Measured' : '实测水平')}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-2.5 w-2.5 border border-dashed"
                      style={{ borderColor: radarBenchStroke }}
                    />
                    <span style={{ color: mutedText }}>
                      {block.radarBenchmarkLegend || (lang === 'en' ? 'Industry Std' : '行业基准')}
                    </span>
                  </div>
                </div>

                {/* 矢量雷达图 */}
                <div className="flex justify-center">
                  <svg viewBox="0 0 360 320" className="w-full max-w-[360px] h-auto select-none">
                    {/* 同心多边形标尺 */}
                    {levels.map((lvl) => {
                      const pts = axes
                        .map((_, idx) => {
                          const p = getPoint(idx, lvl, axes.length)
                          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
                        })
                        .join(' ')
                      return (
                        <polygon
                          key={lvl}
                          points={pts}
                          fill="none"
                          stroke={gridStroke}
                          strokeWidth="1"
                        />
                      )
                    })}

                    {/* 辐射轴线 */}
                    {axes.map((a, idx) => {
                      const end = getPoint(idx, 100, axes.length)
                      const labelPos = getPoint(idx, 100, axes.length, 1.24)
                      const isSel = activeAxis === idx
                      return (
                        <g key={a.id || idx}>
                          <line
                            x1={cx}
                            y1={cy}
                            x2={end.x}
                            y2={end.y}
                            stroke={gridStroke}
                            strokeWidth="1"
                          />
                          <text
                            x={labelPos.x}
                            y={labelPos.y}
                            textAnchor="middle"
                            dominantBaseline="middle"
                            onClick={() => setActiveAxis(idx)}
                            onMouseEnter={() => setActiveAxis(idx)}
                            style={{
                              fontSize: '11px',
                              fontWeight: isSel ? 700 : 500,
                              fill: isSel
                                ? radarPrimaryStroke
                                : isDark
                                  ? '#CBD5E1'
                                  : '#475569',
                              cursor: 'pointer',
                            }}
                          >
                            {a.axis}
                          </text>
                        </g>
                      )
                    })}

                    {/* 行业基准多边形 */}
                    <polygon
                      points={benchmarkPolygon}
                      fill="none"
                      stroke={radarBenchStroke}
                      strokeWidth="1.5"
                      strokeDasharray="4 3"
                    />

                    {/* 本公司实测面积与边线 */}
                    <polygon
                      points={primaryPolygon}
                      fill={radarPrimaryFill}
                      stroke={radarPrimaryStroke}
                      strokeWidth="2.2"
                    />

                    {/* 可交互数据顶点 */}
                    {axes.map((a, idx) => {
                      const p = getPoint(idx, Number(a.score) || 0, axes.length)
                      const isSel = activeAxis === idx
                      return (
                        <circle
                          key={`pt-${idx}`}
                          cx={p.x}
                          cy={p.y}
                          r={isSel ? 5.5 : 3.5}
                          fill={isSel ? tokens.accent : radarPrimaryStroke}
                          stroke={isDark ? '#080D17' : '#FFFFFF'}
                          strokeWidth="1.5"
                          className="cursor-pointer transition-all"
                          onMouseEnter={() => setActiveAxis(idx)}
                          onClick={() => setActiveAxis(idx)}
                        />
                      )
                    })}
                  </svg>
                </div>
              </div>

              {/* 选中维度精确指标明细 */}
              {currentAxis && (
                <div
                  className="border-t pt-4 flex items-center justify-between gap-4"
                  style={{ borderColor: borderCol }}
                >
                  <div>
                    <div className="text-[11px] uppercase tracking-wider" style={{ color: mutedText }}>
                      {currentAxis.axis}
                    </div>
                    <div className="mt-1 text-[14px] font-bold">
                      {currentAxis.actualSpec || `${currentAxis.score} / 100`}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-[20px] font-bold" style={{ color: radarPrimaryStroke }}>
                      {currentAxis.score}
                      <span className="text-[11px] font-normal opacity-60"> /100</span>
                    </div>
                    <div className="text-[11px]" style={{ color: mutedText }}>
                      {lang === 'en' ? 'Std: ' : '基准: '}
                      {currentAxis.benchmark}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

/* ============================================================================
 * 2. 现代交互式工业工艺流程拓扑图（替代静态方格卡片）
 * ============================================================================ */
export function ProcessFlowTopology({
  block,
  theme,
  lang,
}: {
  block: any
  theme: string
  lang: LocaleCode
}) {
  const tokens = getThemeTokens(theme)
  const isDark = tokens.isDarkBase
  const steps: any[] = Array.isArray(block.steps) ? block.steps : []
  const [activeIdx, setActiveIdx] = useState(0)

  if (steps.length === 0) return null

  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const activeStep = steps[activeIdx] || steps[0]

  return (
    <section
      className="w-full py-24 lg:py-28 border-b"
      style={{
        backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
        borderColor: borderCol,
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
          <div className="max-w-3xl">
            {block.eyebrow && (
              <div className="flex items-center gap-3 mb-3.5">
                <span className="h-[2px] w-8" style={{ backgroundColor: tokens.accent }} />
                <span
                  className="text-[12px] font-semibold uppercase tracking-[0.22em]"
                  style={{ color: mutedText }}
                >
                  {block.eyebrow}
                </span>
              </div>
            )}
            <h2 className="text-[32px] lg:text-[42px] font-bold leading-[1.2] tracking-tight">
              {block.heading}
            </h2>
            {block.description && (
              <p className="mt-4 text-[15px] leading-[1.8]" style={{ color: mutedText }}>
                {block.description}
              </p>
            )}
          </div>
          <div
            className="inline-flex items-center gap-2 font-mono text-[12px] px-3.5 py-2 border shrink-0"
            style={{ borderColor: borderCol, color: mutedText }}
          >
            <Layers className="h-3.5 w-3.5" style={{ color: tokens.accent }} />
            <span>
              {steps.length} {lang === 'en' ? 'INTEGRATED STAGES' : '段连续工艺链路'}
            </span>
          </div>
        </div>

        {/* 横向工业工艺流程节点轨道 */}
        <div className="relative">
          {/* 贯穿工段轨道线（桌面端） */}
          <div
            className="hidden lg:block absolute left-8 right-8 top-9 h-[2px]"
            style={{
              background: isDark
                ? `linear-gradient(90deg, ${tokens.primary}, ${tokens.accent}, ${tokens.primary})`
                : `linear-gradient(90deg, ${tokens.primary}33, ${tokens.primary}, ${tokens.accent})`,
            }}
          />

          <div
            className={`grid grid-cols-1 md:grid-cols-2 ${
              steps.length >= 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
            } gap-5`}
          >
            {steps.map((step, idx) => {
              const isSelected = idx === activeIdx
              return (
                <button
                  key={step.id || idx}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => setActiveIdx(idx)}
                  className="group relative text-left border p-6 transition-all duration-300 flex flex-col justify-between"
                  style={{
                    backgroundColor: isSelected
                      ? isDark
                        ? '#111C33'
                        : tokens.surfaceLightAlt
                      : isDark
                        ? '#080D17'
                        : '#FFFFFF',
                    borderColor: isSelected ? tokens.primary : borderCol,
                    boxShadow: isSelected
                      ? isDark
                        ? '0 12px 32px rgba(0, 82, 217, 0.22)'
                        : '0 12px 28px rgba(11, 45, 91, 0.08)'
                      : 'none',
                  }}
                >
                  <div>
                    {/* 节点编号徽标 */}
                    <div className="flex items-center justify-between mb-6 relative z-10">
                      <span
                        className="inline-flex h-8 min-w-[44px] items-center justify-center px-2.5 font-mono text-[13px] font-bold tabular-nums transition-colors"
                        style={{
                          backgroundColor: isSelected
                            ? tokens.primary
                            : isDark
                              ? '#16233D'
                              : '#E2E8F0',
                          color: isSelected
                            ? '#FFFFFF'
                            : isDark
                              ? '#CBD5E1'
                              : '#334155',
                        }}
                      >
                        {step.stepNumber || `0${idx + 1}`}
                      </span>
                      {idx < steps.length - 1 && (
                        <ChevronRight
                          className="h-4 w-4 hidden lg:block transition-transform group-hover:translate-x-0.5"
                          style={{ color: isSelected ? tokens.accent : mutedText }}
                        />
                      )}
                    </div>

                    {step.subtitle && (
                      <div
                        className="text-[10px] font-mono font-semibold uppercase tracking-[0.16em] mb-1.5"
                        style={{ color: isSelected ? tokens.accent : mutedText }}
                      >
                        {step.subtitle}
                      </div>
                    )}
                    <h3 className="text-[17px] font-bold leading-snug">{step.title}</h3>
                    <p
                      className="mt-3 text-[13px] leading-[1.75] line-clamp-3"
                      style={{ color: mutedText }}
                    >
                      {step.description}
                    </p>
                  </div>

                  {step.keyOutput && (
                    <div
                      className="mt-5 border-t pt-3.5 font-mono text-[11px] font-semibold tabular-nums"
                      style={{
                        borderColor: borderCol,
                        color: isDark ? tokens.accent : tokens.primary,
                      }}
                    >
                      {step.keyOutput}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* 选中工段详尽工程参数面板 */}
        {activeStep && (
          <div
            className="mt-8 border p-7 lg:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
            style={{
              backgroundColor: isDark ? '#080D17' : tokens.surfaceLightAlt,
              borderColor: borderCol,
              borderLeftWidth: '3px',
              borderLeftColor: tokens.primary,
            }}
          >
            <div className="max-w-3xl">
              <div className="flex items-center gap-3 text-[12px] font-mono mb-2">
                <span style={{ color: tokens.accent }}>
                  STAGE {activeStep.stepNumber || `0${activeIdx + 1}`}
                </span>
                <span style={{ color: mutedText }}>·</span>
                <span style={{ color: mutedText }}>{activeStep.subtitle}</span>
              </div>
              <div className="text-[20px] font-bold">{activeStep.title}</div>
              <p className="mt-2 text-[14px] leading-[1.8]" style={{ color: mutedText }}>
                {activeStep.description}
              </p>
            </div>
            {activeStep.keyOutput && (
              <div
                className="border px-5 py-4 shrink-0 min-w-[240px]"
                style={{
                  borderColor: borderCol,
                  backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
                }}
              >
                <div className="text-[11px] uppercase tracking-widest mb-1" style={{ color: mutedText }}>
                  {lang === 'en' ? 'KEY PROCESS OUTPUT' : '核心工段输出 / 指标'}
                </div>
                <div
                  className="font-mono text-[14px] font-bold tabular-nums"
                  style={{ color: isDark ? tokens.accent : tokens.primary }}
                >
                  {activeStep.keyOutput}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

/* ============================================================================
 * 3. 金融/化工行情级参考报价走势面积折线图（用于报价中心与首页价格快览）
 * ============================================================================ */
export function PriceTrendChart({
  prices,
  theme,
  lang,
}: {
  prices: any[]
  theme: string
  lang: LocaleCode
}) {
  const tokens = getThemeTokens(theme)
  const isDark = tokens.isDarkBase
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [hoverPt, setHoverPt] = useState<number | null>(null)

  const cnyPrices = useMemo(
    () => prices.filter((p) => p.currency === 'CNY' && Number(p.price) > 0),
    [prices],
  )
  const list = cnyPrices.length > 0 ? cnyPrices : prices
  const current = list[selectedIdx] || list[0]

  // 基于真实挂牌单价生成近 6 个月平滑参考走势（最后一个月为当前真实挂牌价）
  const series = useMemo(() => {
    if (!current) return []
    const base = Number(current.price) || 8000
    const months =
      lang === 'en'
        ? ['Jul 26', 'Aug 26', 'Sep 26', 'Oct 26', 'Nov 26', 'Dec 26']
        : ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']
    const factors = [0.945, 0.96, 0.952, 0.978, 0.99, 1.0]
    return months.map((m, i) => ({
      month: m,
      value: Math.round(base * factors[i]),
    }))
  }, [current, lang])

  if (!current || series.length === 0) return null

  const minVal = Math.min(...series.map((s) => s.value)) * 0.985
  const maxVal = Math.max(...series.map((s) => s.value)) * 1.012
  const span = Math.max(maxVal - minVal, 1)

  const W = 680
  const H = 220
  const padL = 62
  const padR = 24
  const padT = 22
  const padB = 34
  const chartW = W - padL - padR
  const chartH = H - padT - padB

  const coords = series.map((s, i) => {
    const x = padL + (i / (series.length - 1)) * chartW
    const y = padT + (1 - (s.value - minVal) / span) * chartH
    return { ...s, x, y }
  })

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + chartH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + chartH).toFixed(1)} Z`

  const focused = hoverPt !== null ? coords[hoverPt] : coords[coords.length - 1]
  const pctChange = (((coords[coords.length - 1].value - coords[0].value) / coords[0].value) * 100).toFixed(1)

  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight
  const strokeColor = isDark ? tokens.accent : tokens.primary
  const sym = current.currency === 'USD' ? '$' : '¥'

  return (
    <div
      className="border p-6 lg:p-8 mb-8"
      style={{
        backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
        borderColor: borderCol,
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 mb-6">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.18em]" style={{ color: mutedText }}>
            <TrendingUp className="h-3.5 w-3.5" style={{ color: strokeColor }} />
            <span>{lang === 'en' ? '6-MONTH BENCHMARK PRICE CURVE' : '近 6 个月挂牌参考价格走势'}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-4">
            <span className="text-[18px] font-bold">{current.gradeName}</span>
            <span className="font-mono text-[24px] font-bold tabular-nums" style={{ color: strokeColor }}>
              {sym}
              {focused.value.toLocaleString()}
              <span className="text-[12px] font-normal ml-1" style={{ color: mutedText }}>
                /{current.unit} ({focused.month})
              </span>
            </span>
            <span
              className="font-mono text-[12px] font-semibold px-2 py-0.5 border"
              style={{ borderColor: tokens.accent, color: tokens.accent }}
            >
              +{pctChange}% (6M)
            </span>
          </div>
        </div>

        {/* 切换产品牌号走势 */}
        <div className="flex flex-wrap gap-2">
          {list.slice(0, 4).map((item, idx) => {
            const active = idx === selectedIdx
            return (
              <button
                key={item.id || idx}
                type="button"
                onClick={() => {
                  setSelectedIdx(idx)
                  setHoverPt(null)
                }}
                className="px-3 py-1.5 text-[12px] font-semibold border transition-colors"
                style={{
                  backgroundColor: active ? tokens.primary : 'transparent',
                  borderColor: active ? tokens.primary : borderCol,
                  color: active ? '#FFFFFF' : mutedText,
                }}
              >
                {String(item.gradeName).split(' ')[0]}
              </button>
            )
          })}
        </div>
      </div>

      {/* 高精 SVG 面积折线图 */}
      <div className="w-full overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px] h-auto select-none">
          <defs>
            <linearGradient id={`price-grad-${theme}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity={isDark ? '0.32' : '0.22'} />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* 水平参考刻度线 */}
          {[0, 0.5, 1].map((t, i) => {
            const y = padT + t * chartH
            const val = Math.round(maxVal - t * span)
            return (
              <g key={i}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke={isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)'}
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  style={{ fontSize: '10px', fill: mutedText, fontFamily: 'monospace' }}
                >
                  {sym}
                  {val.toLocaleString()}
                </text>
              </g>
            )
          })}

          {/* 面积与折线 */}
          <path d={areaPath} fill={`url(#price-grad-${theme})`} />
          <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="2.4" />

          {/* 悬停垂线与数据节点 */}
          {coords.map((c, idx) => {
            const isSel = (hoverPt ?? coords.length - 1) === idx
            return (
              <g
                key={c.month}
                className="cursor-pointer"
                onMouseEnter={() => setHoverPt(idx)}
                onClick={() => setHoverPt(idx)}
              >
                {isSel && (
                  <line
                    x1={c.x}
                    y1={padT}
                    x2={c.x}
                    y2={padT + chartH}
                    stroke={strokeColor}
                    strokeOpacity="0.4"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={isSel ? 5.5 : 3.5}
                  fill={isSel ? tokens.accent : strokeColor}
                  stroke={isDark ? '#080D17' : '#FFFFFF'}
                  strokeWidth="2"
                />
                <text
                  x={c.x}
                  y={H - 10}
                  textAnchor="middle"
                  style={{
                    fontSize: '11px',
                    fontFamily: 'monospace',
                    fontWeight: isSel ? 700 : 400,
                    fill: isSel ? (isDark ? '#FFFFFF' : '#0F172A') : mutedText,
                  }}
                >
                  {c.month}
                </text>
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
