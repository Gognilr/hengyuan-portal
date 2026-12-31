import { createHash } from 'node:crypto'
import { isIP } from 'node:net'

const name = value => typeof value === 'string' && value.length <= 253 && !isIP(value) &&
  value.includes('.') && value.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
const id = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value)

// Only the host and certificate IDs cross the file / proxy configuration boundary.
// Neither file names nor upstream destinations are accepted from an operator.
export function validateDesired(plan, mtime, now = Date.now()) {
  if (!(mtime > now - 120_000 && mtime < now + 5_000) ||
      typeof plan?.revision !== 'string' || !Array.isArray(plan.entries)) throw Error('网关配置已失效')
  const ids = new Set(), hosts = new Set()
  for (const e of plan.entries) {
    if (!id(e?.id) || ids.has(e.id) || !name(e.host) || hosts.has(e.host) || !name(e.primary) ||
        typeof e.slug !== 'string' || e.slug.length > 48 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(e.slug) ||
        typeof e.generation !== 'string' || !e.generation || typeof e.renew !== 'boolean' ||
        typeof e.live !== 'boolean' || !['managed', 'upload'].includes(e.mode) ||
        (e.mode === 'upload' && !id(e.certId))) throw Error('网关配置无效')
    ids.add(e.id)
    hosts.add(e.host)
  }
  return plan
}

export function routeIdentity(e) {
  return createHash('sha256').update(JSON.stringify([e.id, e.generation, e.host, e.slug, e.primary, e.open])).digest('hex')
}

const respond = (status_code, headers = {}) => ({
  handler: 'static_response', status_code, headers: { 'Cache-Control': ['no-store'], ...headers },
})
const redirect = host => respond(308, { Location: ['https://' + host + '{http.request.uri}'] })
const route = (host, handle) => ({ match: [{ host: [host] }], handle, terminal: true })
const deny = { handle: [respond(404)] }

function proxy(e, dial) {
  return {
    handler: 'reverse_proxy', upstreams: [{ dial }],
    headers: {
      request: {
        set: { Host: [e.host], 'X-Forwarded-Host': [e.host], 'X-Forwarded-Proto': ['https'] },
        delete: ['Authorization', 'Cookie', 'Forwarded', 'X-Hy-Page-Redirect'],
      },
      response: { delete: ['Set-Cookie'] },
    },
  }
}

// Caddy serves challenges before user routes. Only names in "automate"
// can issue certificates, never names discovered on arbitrary HTTP requests.
export function gateway(entries, options) {
  const config = {
    admin: { listen: '127.0.0.1:2019', config: { persist: false } },
    logging: { logs: { default: { exclude: ['admin.api'] } } },
    apps: {},
  }
  if (!entries.length) return config
  const { ca, root, email, upstream } = options
  const issuer = { module: 'acme', ca, email, trusted_roots_pem_files: root ? [root] : undefined }
  const automate = entries.filter(e => e.automate).map(e => e.host)
  const load_files = [], policies = [], http = [], https = []
  for (const e of entries) {
    const policy = { match: { sni: [e.host] } }
    if (e.file) {
      const tag = e.file.fingerprint256
      if (!load_files.some(file => file.tags[0] === tag)) {
        load_files.push({ certificate: e.file.base + '.crt', key: e.file.base + '.key', tags: [tag] })
      }
      policy.certificate_selection = { all_tags: [tag] }
    }
    policies.push(policy)
    http.push(route(e.host, [redirect(e.host)]))
    const handler = !e.open ? respond(404) : e.host !== e.primary ? redirect(e.primary) : proxy(e, upstream)
    https.push(route(e.host, [
      { handler: 'headers', response: { set: { 'X-Portal-Route': [routeIdentity(e)] } } },
      handler,
    ]))
  }
  config.apps.tls = {
    certificates: { automate, load_files },
    automation: {
      policies: automate.length ? [{ subjects: automate, issuers: [issuer], renewal_window_ratio: 1 / 3 }] : [],
      renew_interval: root ? '10s' : '10m',
    },
  }
  config.apps.http = {
    servers: {
      http: { listen: [':80'], automatic_https: { disable: true }, routes: [...http, deny] },
      https: {
        listen: [':443'], automatic_https: { disable: true }, strict_sni_host: true,
        tls_connection_policies: policies, routes: [...https, deny],
      },
    },
  }
  return config
}
