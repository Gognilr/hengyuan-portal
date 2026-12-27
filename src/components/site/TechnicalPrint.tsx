'use client'

import React from 'react'
import { Printer } from 'lucide-react'
import type { Locale } from '../../lib/design/public-model'

export function TechnicalPrint({ lang }: { lang: Locale }) {
  return <button type="button" onClick={() => window.print()}>
    <Printer size={16} aria-hidden />{lang === 'en' ? 'Print' : '打印'}
  </button>
}
