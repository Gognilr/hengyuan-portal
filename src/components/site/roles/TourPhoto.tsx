'use client'

import React, { useRef, useState } from 'react'
import Image from 'next/image'
import type { TourPoint } from '../../../lib/site/tour-stops'

// A point is always an ordinary text destination. The image is optional
// and no viewer, external script or remote photo is requested.
export function TourPhoto({point,en}:{point:TourPoint;en:boolean}) {
  const [failed,setFailed] = useState(false)
  const [attempt,retry] = useState(0)
  const details = useRef<HTMLDetailsElement>(null)
  const image = point.image
  if (!image || !image.src.startsWith('/api/media/file/')) return null
  function close() {
    if (details.current) details.current.open = false
    document.getElementById(point.anchor)?.focus()
  }
  return <details ref={details} className="hyr-point-image">
    <summary>{en ? 'View photo' : '查看图文'} · {point.title}</summary>
    {failed ? <div role="status">
      <p>{en ? 'Photo unavailable. Your position is preserved.' : '图片暂时无法打开，已保留当前点位。'}</p>
      <button type="button" onClick={() => {retry(n => n+1);setFailed(false)}}>{en ? 'Retry' : '重试'}</button>
    </div> : <Image key={attempt} src={image.src} alt={image.alt} width={1200} height={690}
      unoptimized onError={() => setFailed(true)} />}
    <a href={'#'+point.anchor} onClick={close}>{en ? 'Return to ' : '返回'}{point.title}</a>
  </details>
}
