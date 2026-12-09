'use client'

import React, { useState } from 'react'
import { Building2, Globe2, MapPin, Phone, Ship } from 'lucide-react'
import { getThemeTokens } from '@/lib/themes'
import type { LocaleCode } from '@/lib/format'

const NODE_TYPE_LABELS: Record<string, { zh: string; en: string }> = {
  base: { zh: '核心制造基地 / 总部', en: 'Core Plant / HQ' },
  overseas: { zh: '海外上市炼油基地', en: 'Overseas Listed Refinery' },
  port: { zh: '出口海港 / 物流枢纽', en: 'Export Port Hub' },
  office: { zh: '区域技术与营销中心', en: 'Regional Tech & Sales' },
}

export function GlobalFootprintMap({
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
  const locations: any[] = Array.isArray(block.locations) ? block.locations : []
  const [activeIdx, setActiveIdx] = useState(0)

  if (locations.length === 0) return null

  const activeLoc = locations[activeIdx] || locations[0]
  const hubLoc = locations[0]
  const borderCol = isDark ? tokens.borderDark : tokens.borderLight
  const mutedText = isDark ? tokens.mutedOnDark : tokens.mutedOnLight

  return (
    <section
      className="w-full py-24 lg:py-28 border-b"
      style={{
        backgroundColor: isDark ? tokens.surfaceDark : tokens.surfaceLightAlt,
        borderColor: borderCol,
        color: isDark ? '#F8FAFC' : '#0F172A',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-6 lg:px-10">
        {/* 标题头 */}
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
            <h2 className="text-[32px] lg:text-[42px] font-bold leading-[1.2] tracking-tight">
              {block.heading}
            </h2>
          </div>
          {block.description && (
            <p className="max-w-xl text-[15px] leading-[1.8]" style={{ color: mutedText }}>
              {block.description}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* 左侧：高精度矢量产业布局交互地图（亚太 / 中国-马来西亚海丝走廊） */}
          <div
            className="lg:col-span-7 relative border overflow-hidden min-h-[420px] flex flex-col justify-between"
            style={{
              backgroundColor: '#070E1C',
              borderColor: borderCol,
              color: '#F8FAFC',
            }}
          >
            {/* 顶部图例角标 */}
            <div className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-white/10 text-[11px] font-mono text-slate-300">
              <span className="inline-flex items-center gap-2">
                <Globe2 className="h-3.5 w-3.5" style={{ color: tokens.accent }} />
                <span>
                  {lang === 'en'
                    ? 'ASIA-PACIFIC INDUSTRIAL & LOGISTICS CORRIDOR'
                    : '亚太及全国生产基地与物流协同网络'}
                </span>
              </span>
              <span className="tabular-nums text-slate-400">
                {locations.length} {lang === 'en' ? 'NODES' : '个核心节点'}
              </span>
            </div>

            {/* 矢量地理网格与航线弧线 SVG */}
            <div className="relative flex-1 w-full">
              <svg
                viewBox="0 0 800 460"
                className="w-full h-full min-h-[340px] select-none"
                preserveAspectRatio="xMidYMid slice"
              >
                <defs>
                  <radialGradient id={`map-glow-${theme}`} cx="58%" cy="40%" r="55%">
                    <stop offset="0%" stopColor={tokens.primary} stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#070E1C" stopOpacity="0" />
                  </radialGradient>
                </defs>

                <rect width="800" height="460" fill="#070E1C" />
                <rect width="800" height="460" fill={`url(#map-glow-${theme})`} />

                {/* 经纬精密刻度网格 */}
                {[80, 160, 240, 320, 400, 480, 560, 640, 720].map((x) => (
                  <line
                    key={`gx-${x}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={460}
                    stroke="rgba(148,163,184,0.08)"
                    strokeWidth="1"
                  />
                ))}
                {[75, 150, 225, 300, 375].map((y) => (
                  <line
                    key={`gy-${y}`}
                    x1={0}
                    y1={y}
                    x2={800}
                    y2={y}
                    stroke="rgba(148,163,184,0.08)"
                    strokeWidth="1"
                  />
                ))}

                {/* 抽象现代几何大洲轮廓（中国华北-华东-华南 + 东南亚马来半岛轮廓） */}
                <path
                  d="M 190 95 L 340 65 L 470 72 L 560 110 L 580 155 L 550 185 L 575 235 L 520 278 L 430 286 L 355 268 L 285 245 L 210 210 L 175 155 Z"
                  fill="rgba(30, 58, 138, 0.24)"
                  stroke="rgba(148, 163, 184, 0.28)"
                  strokeWidth="1.2"
                />
                {/* 马来半岛与海丝节点抽象轮廓 */}
                <path
                  d="M 358 310 L 395 316 L 418 355 L 404 398 L 380 412 L 355 390 L 348 345 Z"
                  fill="rgba(30, 58, 138, 0.24)"
                  stroke="rgba(148, 163, 184, 0.28)"
                  strokeWidth="1.2"
                />
                {/* 日本/东亚海外市场抽象轮廓 */}
                <path
                  d="M 655 115 L 690 135 L 675 182 L 642 175 Z"
                  fill="rgba(30, 58, 138, 0.18)"
                  stroke="rgba(148, 163, 184, 0.22)"
                  strokeWidth="1"
                />

                {/* 总部到各基地的矢量协同弧线 */}
                {hubLoc &&
                  locations.slice(1).map((loc, idx) => {
                    const x1 = (Number(hubLoc.coordX) || 58) * 8
                    const y1 = (Number(hubLoc.coordY) || 34) * 4.6
                    const x2 = (Number(loc.coordX) || 50) * 8
                    const y2 = (Number(loc.coordY) || 60) * 4.6
                    const midX = (x1 + x2) / 2 + (x2 < x1 ? -35 : 35)
                    const midY = (y1 + y2) / 2 - 22
                    const isActiveArc = activeIdx === idx + 1
                    return (
                      <path
                        key={`arc-${idx}`}
                        d={`M ${x1} ${y1} Q ${midX} ${midY} ${x2} ${y2}`}
                        fill="none"
                        stroke={isActiveArc ? tokens.accent : 'rgba(56, 189, 248, 0.35)'}
                        strokeWidth={isActiveArc ? 2.2 : 1.2}
                        strokeDasharray={isActiveArc ? 'none' : '5 4'}
                      />
                    )
                  })}

                {/* 交互式基地坐标光点 */}
                {locations.map((loc, idx) => {
                  const x = (Number(loc.coordX) || 55) * 8
                  const y = (Number(loc.coordY) || 40) * 4.6
                  const isSel = idx === activeIdx
                  const color =
                    loc.nodeType === 'overseas'
                      ? '#B8893A'
                      : loc.nodeType === 'port'
                        ? '#38BDF8'
                        : tokens.primary

                  return (
                    <g
                      key={loc.id || idx}
                      className="cursor-pointer"
                      onClick={() => setActiveIdx(idx)}
                      onMouseEnter={() => setActiveIdx(idx)}
                    >
                      {isSel && (
                        <circle
                          cx={x}
                          cy={y}
                          r={18}
                          fill={color}
                          fillOpacity="0.22"
                          stroke={color}
                          strokeWidth="1.2"
                        />
                      )}
                      <circle
                        cx={x}
                        cy={y}
                        r={isSel ? 7 : 5}
                        fill={isSel ? '#FFFFFF' : color}
                        stroke={color}
                        strokeWidth="2.5"
                      />
                      <text
                        x={x + 12}
                        y={y + 4}
                        style={{
                          fontSize: isSel ? '12px' : '11px',
                          fontWeight: isSel ? 700 : 500,
                          fill: isSel ? '#FFFFFF' : '#CBD5E1',
                        }}
                      >
                        {loc.code} · {loc.region}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>

            {/* 底部快捷节点切换条 */}
            <div className="relative z-10 flex flex-wrap gap-2 px-6 py-4 border-t border-white/10 bg-black/30">
              {locations.map((loc, idx) => {
                const isSel = idx === activeIdx
                return (
                  <button
                    key={loc.id || idx}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className="px-3 py-1.5 text-[12px] font-semibold border transition-colors"
                    style={{
                      backgroundColor: isSel ? tokens.primary : 'transparent',
                      borderColor: isSel ? tokens.primary : 'rgba(255,255,255,0.18)',
                      color: isSel ? '#FFFFFF' : '#CBD5E1',
                    }}
                  >
                    {loc.code} · {loc.region}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 右侧：当前选中基地详情卡 + 全部节点列表 */}
          <div
            className="lg:col-span-5 border p-7 lg:p-9 flex flex-col justify-between"
            style={{
              backgroundColor: isDark ? tokens.surfaceDarkAlt : '#FFFFFF',
              borderColor: borderCol,
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <span
                  className="px-3 py-1 text-[11px] font-semibold text-white"
                  style={{
                    backgroundColor:
                      activeLoc.nodeType === 'overseas' ? '#B8893A' : tokens.primary,
                  }}
                >
                  {lang === 'en'
                    ? NODE_TYPE_LABELS[activeLoc.nodeType]?.en || 'Facility'
                    : NODE_TYPE_LABELS[activeLoc.nodeType]?.zh || '核心基地'}
                </span>
                <span className="font-mono text-[12px] font-bold" style={{ color: tokens.accent }}>
                  {activeLoc.code}
                </span>
              </div>

              <h3 className="text-[24px] font-bold leading-snug">{activeLoc.name}</h3>
              <div className="mt-2 flex items-center gap-2 text-[13px]" style={{ color: mutedText }}>
                {activeLoc.nodeType === 'port' ? (
                  <Ship className="h-4 w-4" style={{ color: tokens.accent }} />
                ) : (
                  <Building2 className="h-4 w-4" style={{ color: tokens.accent }} />
                )}
                <span>{activeLoc.region}</span>
              </div>

              {activeLoc.capacityTag && (
                <div
                  className="mt-5 border-l-2 pl-4 py-1 font-mono text-[14px] font-bold tabular-nums"
                  style={{
                    borderColor: tokens.accent,
                    color: isDark ? tokens.accent : tokens.primary,
                  }}
                >
                  {activeLoc.capacityTag}
                </div>
              )}

              {activeLoc.description && (
                <p
                  className="mt-5 text-[14px] leading-[1.85]"
                  style={{ color: isDark ? '#CBD5E1' : '#334155' }}
                >
                  {activeLoc.description}
                </p>
              )}

              <div
                className="mt-6 border-t pt-5 space-y-3 text-[13px]"
                style={{ borderColor: borderCol, color: mutedText }}
              >
                {activeLoc.address && (
                  <div className="flex items-start gap-2.5">
                    <MapPin className="h-4 w-4 shrink-0 mt-0.5" style={{ color: tokens.accent }} />
                    <span>{activeLoc.address}</span>
                  </div>
                )}
                {activeLoc.phone && (
                  <div className="flex items-center gap-2.5">
                    <Phone className="h-4 w-4 shrink-0" style={{ color: tokens.accent }} />
                    <span className="font-mono tabular-nums">{activeLoc.phone}</span>
                  </div>
                )}
              </div>
            </div>

            {/* 底部全节点切换索引 */}
            <div
              className="mt-8 border-t pt-5 grid grid-cols-2 gap-2.5"
              style={{ borderColor: borderCol }}
            >
              {locations.map((loc, idx) => {
                const isSel = idx === activeIdx
                return (
                  <button
                    key={loc.id || idx}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className="text-left border px-3.5 py-2.5 transition-colors"
                    style={{
                      borderColor: isSel ? tokens.primary : borderCol,
                      backgroundColor: isSel
                        ? isDark
                          ? 'rgba(0, 82, 217, 0.16)'
                          : 'rgba(11, 45, 91, 0.05)'
                        : 'transparent',
                    }}
                  >
                    <div className="font-mono text-[10px] font-bold" style={{ color: tokens.accent }}>
                      {loc.code}
                    </div>
                    <div className="text-[13px] font-semibold truncate mt-0.5">{loc.region}</div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
