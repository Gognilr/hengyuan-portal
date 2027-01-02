import React from 'react'

export function AdminIcon() {
  return <svg width="34" height="28" viewBox="0 0 36 28" fill="none" aria-hidden="true">
    <path fill="var(--qy-accent)" d="M9.2 5.8 12 11l-4.9 8.4h15.4l2.8 4.8H2.7c-1.8 0-2.7-1.9-1.8-3.4zM20.2 0l2.9 5-6.2 10.7h-5.7z" />
    <path fill="var(--qy-signal)" d="m25.2 8.7 9.4 16.1h-5.8l-6.5-11.1z" />
  </svg>
}

export function AdminLogo() {
  return <span className="qy-logo"><AdminIcon />千屿</span>
}

export function SymbolIcon({ name, filled = false }: { name: string; filled?: boolean }) {
  return <span className="qy-symbol" data-filled={filled} aria-hidden="true">{name}</span>
}
