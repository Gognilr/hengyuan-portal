// Shared by the edge filter and the server. A build-time public URL must
// never turn on the simulator in a differently configured deployment.
const loopback = new Set(['localhost','127.0.0.1','[::1]'])

function appURL() {
  const raw:unknown = Reflect.get(process.env,'NEXT_PUBLIC_APP_URL')
  if (typeof raw !== 'string' || !raw) return null
  try {
    const url = new URL(raw)
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password &&
      !url.search && !url.hash && url.pathname === '/' ? url : null
  } catch { return null }
}

export function localDomainMode():boolean {
  const profile = process.env.PORTAL_PROFILE
  if (process.env.PORTAL_DOMAIN_SIMULATION !== '1' || (profile !== 'development' && profile !== 'demo')) return false
  const app = appURL()
  return !!app && loopback.has(app.hostname)
}

export function managedDomains() {
  return process.env.PORTAL_BUILDER_V1 === '1' && !!process.env.PORTAL_INGRESS_DIR && !localDomainMode()
}

export function domainsEnabled() {
  return localDomainMode() || managedDomains()
}

// Only Host selects the entrance. Never trust Forwarded, X-Forwarded-Host,
// a query parameter or an address copied from a website's display fields.
export function domainEntrance(raw:string|null) {
  if (!raw || raw.length > 259) return null
  const parts = /^(\[::1\]|[a-z0-9.-]+)(?::([1-9]\d{0,4}))?$/i.exec(raw)
  if (!parts || Number(parts[2]) > 65535) return null
  const host = parts[1].toLowerCase()
  const app = appURL()
  const production = (process.env.PORTAL_PROFILE ?? (process.env.NODE_ENV === 'production' ? 'production' : 'development')) === 'production'
  if (app && host === app.hostname && (parts[2] || (app.protocol === 'https:' ? '443' : '80')) ===
      (app.port || (app.protocol === 'https:' ? '443' : '80'))) return {kind:'platform'} as const
  if (!production && loopback.has(host)) return {kind:'platform'} as const
  if (managedDomains() && host.length<=253 && host.includes('.') && host!==app?.hostname &&
      (!parts[2] || parts[2]==='443') && host.split('.').every(x=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)) &&
      !/\.\d+$/.test(host)) return {kind:'domain',host} as const
  if (!localDomainMode() || host.length > 253 || !/\.(?:test|invalid)$/.test(host) ||
      !host.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null
  return {kind:'domain',host} as const
}

export const domainPageHeader = 'x-hy-domain-page'
