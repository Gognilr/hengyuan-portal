'use client'

import React, { useState } from 'react'
import type { ImageView, Locale } from '@/lib/design/public-model'

// The server supplies only an approved rendition. An expired request must not
// substitute a nearby particle size, a different product or a static fallback.
export function DetailPhoto({ image, lang, retry, zoom }: {
  image: ImageView; lang: Locale; retry: string; zoom?: boolean
}) {
  const [failed,setFailed] = useState(false)
  const en = lang === 'en'
  if (failed) return <span className="cd-photo-error" role="status">
    {en ? 'Sample photograph unavailable.' : '样品照片暂时无法加载。'}
    {zoom && <a href={retry}>{en ? 'Reload' : '重新加载'}</a>}
  </span>
  return <img className="shot" src={image.src} alt={image.alt} width={image.width} height={image.height}
    onError={() => setFailed(true)}/>
}
