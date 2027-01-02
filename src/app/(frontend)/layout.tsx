import React from 'react'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import './globals.css'
import '@/components/site/builder-primitives/primitives.css'
import '@/components/site/portal.css'
import '@/components/site/footer-channels.css'
import '@/components/site/shell.css'
import '@/components/site/brand-shell.css'

export const metadata: Metadata = {
  title: '企业门户',
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const lang = (await headers()).get('x-hy-page-language') === 'en' ? 'en' : 'zh-CN'
  return (
    <html lang={lang} translate={lang === 'en' ? 'no' : undefined}>
      {lang === 'en' && <head><meta name="google" content="notranslate" /></head>}
      <body className="min-h-screen antialiased bg-[#080D17] text-slate-900 selection:bg-[#0052D9]/20 selection:text-[#0052D9]">
        {children}
      </body>
    </html>
  )
}
