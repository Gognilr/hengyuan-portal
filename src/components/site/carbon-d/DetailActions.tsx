import React from 'react'

const paths = {
  ne: 'M4 20L20 4M6 4H20V18', right: 'M2 12H21M14 5l7 7-7 7', back: 'M21 12H3m7-7-7 7 7 7',
  down: 'M12 1v21m-7-7 7 7 7-7', close: 'M4 4l16 16M4 20L20 4',
  plus: 'M3 12h18M12 3v18', minus: 'M4 12H20', lens: 'M15.6 15.6L22 22M6 10h8M10 6v8',
  document: 'M4 2h10l6 6v14H4ZM14 2v6h6M8 12h8m-8 4h5', swap: 'M2 8h19l-5-5M22 16H3l5 5',
}

export function Mark({ icon = 'ne' }: { icon?: keyof typeof paths }) {
  return <svg aria-hidden className="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
    {icon === 'lens' && <circle cx="10" cy="10" r="8" />}
    <path d={paths[icon]} />
  </svg>
}

export function Action({ children, href, icon, primary }: {
  children: React.ReactNode; href?: string; icon?: keyof typeof paths; primary?: boolean
}) {
  return href ? <a href={href} className={primary ? 'btn' : 'link'}>{children}<Mark icon={icon}/></a> : null
}
