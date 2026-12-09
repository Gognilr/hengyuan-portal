import React from 'react'

export function AdminLogo() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '12px',
        padding: '8px 0 16px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
        }}
      >
        <div
          style={{
            width: '44px',
            height: '44px',
            background: 'linear-gradient(135deg, #0B2D5B 0%, #0052D9 100%)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontWeight: 700,
            fontSize: '18px',
            letterSpacing: '0.08em',
            borderRadius: '2px',
            boxShadow: '0 8px 24px rgba(0, 82, 217, 0.25)',
          }}
        >
          HY
        </div>
        <div style={{ textAlign: 'left' }}>
          <div
            style={{
              fontSize: '20px',
              fontWeight: 700,
              letterSpacing: '0.04em',
              color: 'var(--theme-elevation-900)',
              lineHeight: 1.2,
            }}
          >
            恒源多站门户总控台
          </div>
          <div
            style={{
              fontSize: '11px',
              letterSpacing: '0.16em',
              textTransform: 'uppercase',
              color: 'var(--theme-elevation-500)',
              marginTop: '3px',
            }}
          >
            HENGYUAN ENTERPRISE CMS · V2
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
        background: 'linear-gradient(135deg, #0B2D5B 0%, #0052D9 100%)',
        color: '#FFFFFF',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        fontSize: '12px',
        letterSpacing: '0.06em',
        borderRadius: '2px',
      }}
    >
      HY
    </div>
  )
}
