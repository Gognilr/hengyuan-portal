import React from 'react'

function QianyuMark({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 104 104"
      fill="none"
      aria-hidden="true"
      style={{ flex: 'none', display: 'block' }}
    >
      <path fill="#0b745c" d="M3 55V40Q3 27 15 22L63 5Q69 3 67 9L57 37 8 57Q3 59 3 55Z" />
      <path fill="#149c7e" d="M70 42 98 32 97 60Q96 77 82 82L51 94Z" />
      <path fill="#27bd96" d="M3 68 53 48 35 98Q33 103 29 99L5 78Q2 75 3 68Z" />
      <circle fill="#df891f" cx="86" cy="15" r="10.5" />
    </svg>
  )
}

export function AdminLogo() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        gap: '10px',
        padding: '4px 0 12px',
        width: '100%',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
        }}
      >
        <div
          style={{
            width: '44px',
            height: '44px',
            background: '#101d1a',
            borderRadius: '10px',
            display: 'grid',
            placeItems: 'center',
            boxShadow: '0 4px 14px rgba(16, 29, 26, 0.16)',
            padding: '8px',
          }}
        >
          <QianyuMark size={28} />
        </div>
        <div style={{ textAlign: 'left' }}>
          <div
            style={{
              fontSize: '19px',
              fontWeight: 600,
              letterSpacing: '-0.01em',
              color: 'var(--qy-ink, #161f1d)',
              lineHeight: 1.25,
            }}
          >
            恒源多站门户总控台
          </div>
          <div
            style={{
              fontSize: '12px',
              color: 'var(--qy-muted, #64706d)',
              marginTop: '2px',
            }}
          >
            千屿多站建站与运营工作台
          </div>
        </div>
      </div>
    </div>
  )
}

export function AdminIcon() {
  return (
    <div
      style={{
        width: '28px',
        height: '28px',
        background: '#101d1a',
        borderRadius: '7px',
        display: 'grid',
        placeItems: 'center',
        padding: '4px',
      }}
    >
      <QianyuMark size={20} />
    </div>
  )
}
