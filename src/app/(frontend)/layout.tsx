import React from 'react'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import './globals.css'

export async function generateMetadata(): Promise<Metadata> {
  const en = (await headers()).get('x-hy-page-language') === 'en'
  return {
    title: en ? 'Hengyuan | Company directory' : '恒源集团｜成员企业官网',
    description: en
      ? 'Browse Hengyuan company websites for products, news, procurement notices and contact details.'
      : '访问恒源集团各成员企业官网，查阅产品资料、企业动态、招采公告和联系方式。',
  }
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
