import React from 'react'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: '恒源多站门户平台 v2 · 现代能源化工与碳材料数字集群',
  description:
    '基于 Payload CMS 3 + Next.js 15 构建的企业级多站门户平台，统一托管恒源集团、恒源碳材、瑞来新材等成员企业双语独立官网。',
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const lang = (await headers()).get('x-hy-page-language') === 'en' ? 'en' : 'zh-CN'
  return (
    <html lang={lang}>
      <body className="min-h-screen antialiased bg-[#080D17] text-slate-900 selection:bg-[#0052D9]/20 selection:text-[#0052D9]">
        {children}
      </body>
    </html>
  )
}
