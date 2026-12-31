import { X509Certificate } from 'node:crypto'
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises'
import { request } from 'node:https'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createSecureContext, getCACertificates } from 'node:tls'
import { gateway, routeIdentity, validateDesired } from './gateway.mjs'

const env = process.env
const directory = env.PORTAL_INGRESS_DIR || '/ingress'
const statusPath = join(directory, 'status.json')
const options = {
  upstream: env.PORTAL_INGRESS_UPSTREAM || 'app:3000',
  ca: env.PORTAL_ACME_CA || 'https://acme-v02.api.letsencrypt.org/directory',
  root: env.PORTAL_ACME_ROOT || undefined,
  email: env.PORTAL_ACME_EMAIL || undefined,
}
const ca = new URL(options.ca)
if (ca.protocol !== 'https:') throw Error('ACME 必须使用 HTTPS')
const trusted = options.root ? [...getCACertificates('default'), await readFile(options.root, 'utf8')] : undefined
// CertMagic stores one directory per ACME endpoint. Stopping renewal leaves
// the last issued certificate pinned as a file, without copying its key.
const issuerKey = (ca.host + ca.pathname).toLowerCase().replaceAll(/[:/]/g, '-').replace(/-+$/, '')
const certBase = host => join('/data/caddy/certificates', issuerKey, host, host)
const windowStart = x => x.validToDate.getTime() - (x.validToDate - x.validFromDate) / 3

async function fileCertificate(base, host) {
  const cert = await readFile(base + '.crt')
  const leaf = new X509Certificate(cert)
  if (leaf.ca || !leaf.checkHost(host, { subject: 'never' }) ||
      leaf.validFromDate > Date.now() || leaf.validToDate <= Date.now()) throw Error('证书不适用')
  createSecureContext({ cert, key: await readFile(base + '.key') })
  return { base, leaf, fingerprint256: leaf.fingerprint256 }
}

async function planEntry(e, last) {
  const managed = await fileCertificate(certBase(e.host), e.host).catch(() => null)
  const entry = { ...e, open: false }
  if (e.mode === 'upload' && !(last?.converted && last.certId === e.certId)) {
    const upload = await fileCertificate(join(directory, 'certs', e.certId), e.host).catch(() => null)
    // If the controller was offline for the entire renewal window, resume
    // an already authorized plan even though the original upload has expired.
    if (!upload) {
      if (!e.renew || !e.issued) throw Error('上传证书无效')
      return { ...entry, converted: true, automate: true }
    }
    if (!e.renew || Date.now() < windowStart(upload.leaf)) {
      return { ...entry, file: upload, automate: false }
    }
    // Keep serving the working upload during the first automatic ACME order.
    if (!managed || (managed.fingerprint256 !== upload.fingerprint256 && managed.leaf.validToDate <= upload.leaf.validToDate)) {
      return { ...entry, file: upload, automate: true }
    }
  }
  if (!e.renew && !managed && (e.issued || (last?.generation === e.generation && last.fingerprint))) {
    throw Error('单次签发证书不可用')
  }
  return { ...entry, converted: e.mode === 'upload', file: e.renew ? null : managed, automate: e.renew || !managed }
}

// A real HTTPS request checks the configured SNI host and complete trust
// chain. The route digest distinguishes the placeholder, redirect and site.
async function probe(e, last) {
  const expected = e.file || await fileCertificate(certBase(e.host), e.host)
  const path = '/sites/' + e.slug
  const response = await new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1', servername: e.host, headers: { Host: e.host }, path, method: 'HEAD',
      ca: trusted, rejectUnauthorized: true, agent: false, signal: AbortSignal.timeout(5500),
    }, res => {
      const peer = res.socket.getPeerX509Certificate()
      res.resume()
      resolve({ code: res.statusCode, headers: res.headers, peer })
    })
    req.on('error', reject)
    req.end()
  })
  const { code, headers, peer } = response
  // CertMagic persists a renewal before replacing its in-memory leaf. Keep
  // the previous trusted leaf usable during that gap. Report only what was
  // actually observed on the wire, never the future certificate on disk.
  const replacing = e.renew && e.automate && last?.generation === e.generation &&
    last.fingerprint === peer?.fingerprint256
  if (!peer || (!replacing && expected.fingerprint256 !== peer.fingerprint256) ||
      headers['x-portal-route'] !== routeIdentity(e)) {
    throw Error('入口尚未应用')
  }
  const live = e.open && (e.host === e.primary ? code >= 200 && code < 300 :
    code === 308 && headers.location === 'https://' + e.primary + path)
  return { leaf: peer, live }
}

function observed(e, last, result) {
  const { leaf, live } = result
  const fingerprint = leaf.fingerprint256
  const renewed = e.renew && e.automate && !e.file && last?.renew &&
    last.fingerprint && last.fingerprint !== fingerprint && Date.parse(last.expiresAt) < leaf.validToDate
  const base = {
    id: e.id, generation: e.generation, certId: e.certId, converted: e.converted, renew: e.renew, automate: e.automate,
    ready: true, live, issuer: leaf.issuer, fingerprint, expiresAt: leaf.validToDate.toISOString(),
    renewals: (last?.renewals || 0) + (renewed ? 1 : 0),
    renewedAt: renewed ? new Date().toISOString() : last?.renewedAt,
    nextRenewal: e.renew ? new Date(windowStart(leaf)).toISOString() : undefined,
  }
  if (e.live && !live) base.error = e.host === e.primary ? '站点入口未通过核验' : '等待主站入口核验'
  else if (e.renew && windowStart(leaf) < Date.now() - 60_000) base.error = '已进入续期窗口，等待自动重试'
  return base
}

function failed(e, last, error) {
  // Retain the last verified observation solely for comparison after a retry.
  const { renewedAt, renewals, fingerprint, expiresAt, converted, certId, renew, automate } = last || {}
  return { id: e.id, generation: e.generation, ready: false, live: false, error,
    renewedAt, renewals, fingerprint, expiresAt, converted, certId, renew, automate }
}

async function apply(entries, force = false) {
  const headers = { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:2019' }
  if (force) headers['Cache-Control'] = 'must-revalidate'
  const response = await fetch('http://127.0.0.1:2019/load', {
    method: 'POST', headers,
    body: JSON.stringify(gateway(entries, options)), signal: AbortSignal.timeout(10_000),
  })
  await response.body?.cancel()
  if (!response.ok) throw Error('网关未接受配置')
}

async function reconcile(plan, history) {
  const state = new Map(), entries = []
  for (const e of plan.entries) {
    const last = history.get(e.id)
    try {
      entries.push(await planEntry(e, last))
    } catch {
      state.set(e.id, failed(e, last, e.mode === 'upload' ?
        '请核对上传的证书、私钥、主机和有效期' : '单次签发的证书不可用，请重新申请或开启续期'))
    }
  }
  const openVerified = () => {
    const canOpen = e => e.live && state.get(e.id)?.ready
    const primary = new Map(entries.filter(e => e.primary === e.host && canOpen(e)).map(e => [e.host, e.slug]))
    for (const e of entries) e.open = Boolean(canOpen(e) && primary.get(e.primary) === e.slug)
  }
  for (const e of entries) {
    const last = history.get(e.id)
    if (last?.generation === e.generation) state.set(e.id, last)
  }
  openVerified()
  // Caddy /load is idempotent. Unchanged polls preserve in-flight ACME
  // orders while an independently restarted gateway is reprovisioned.
  for (let pass = 0; pass < 2; pass++) {
    await apply(entries)
    // Caddy drops the old managed cache record when the new configuration
    // starts. A certificate now pinned by file may have the exact same hash.
    // Re-read the files after that handover so this never depends on a later
    // unrelated config change or leaves the host without a usable cert.
    if (pass === 0 && entries.some(e => {
      const last = history.get(e.id)
      return e.file && !e.automate && (last?.automate || last?.renew && !e.renew ||
        e.mode === 'managed' && !last?.fingerprint)
    })) await apply(entries, true)
    await Promise.all(entries.map(async e => {
      const last = history.get(e.id)
      try {
        state.set(e.id, observed(e, last, await probe(e, last)))
      } catch {
        state.set(e.id, failed(e, last, e.automate ?
          '等待 ACME 签发或入口核验，请检查解析、端口及签发服务' : '入口证书链、指纹或主机核验未通过'))
      }
    }))
    const before = entries.map(e => e.open)
    openVerified()
    if (entries.every((e, i) => before[i] === e.open)) break
    if (pass === 1) await apply(entries)
  }
  return plan.entries.map(e => state.get(e.id))
}

async function desired() {
  const file = await open(join(directory, 'desired.json'), 'r')
  try {
    return validateDesired(JSON.parse(await file.readFile('utf8')), (await file.stat()).mtimeMs)
  } finally { await file.close() }
}

await mkdir(directory, { recursive: true, mode: 0o700 })
let previous = await readFile(statusPath, 'utf8').then(JSON.parse).catch(() => null)
while (true) {
  const plan = await desired().catch(() => ({ revision: '', entries: [] }))
  const history = new Map((previous?.entries || []).map(e => [e.id, e]))
  let entries
  try {
    entries = await reconcile(plan, history)
  } catch {
    // If a replacement cannot be loaded, a withdrawn route must not stay
    // live under the old configuration. Do not expose provider diagnostics.
    const revoked = [...history].some(([id, last]) => !plan.entries.some(e =>
      e.id === id && e.generation === last.generation && (!last.live || e.live) && (!last.renew || e.renew)))
    if (revoked || !plan.entries.length) await apply([]).catch(() => {})
    entries = plan.entries.map(e => failed(e, history.get(e.id), '网关配置未应用，请检查网关服务和证书文件'))
    console.error('网关配置未应用，稍后重试')
  }
  previous = { revision: plan.revision, checkedAt: Date.now(), entries }
  await writeFile(statusPath + '.tmp', JSON.stringify(previous), { mode: 0o600 })
  await rename(statusPath + '.tmp', statusPath)
  await delay(3000)
}
