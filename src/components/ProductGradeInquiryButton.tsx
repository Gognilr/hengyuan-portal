'use client'

import React from 'react'
import { ArrowDownRight } from 'lucide-react'

export function ProductGradeInquiryButton({
  productInterest,
  label,
  primaryColor,
  variant = 'solid',
}: {
  productInterest: string
  label: string
  primaryColor: string
  variant?: 'solid' | 'outline'
}) {
  const handleClick = () => {
    window.dispatchEvent(
      new CustomEvent('hy-prefill-inquiry', {
        detail: { productInterest },
      }),
    )
    const target = document.getElementById('inquiry')
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-1.5 text-[12px] font-semibold tracking-wider transition-all ${
        variant === 'solid'
          ? 'px-5 py-3 text-white hover:brightness-110'
          : 'border px-3 py-1.5 hover:opacity-80'
      }`}
      style={
        variant === 'solid'
          ? { backgroundColor: primaryColor }
          : { borderColor: primaryColor, color: primaryColor }
      }
    >
      <span>{label}</span>
      <ArrowDownRight className="h-3.5 w-3.5" />
    </button>
  )
}
