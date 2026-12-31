import assert from 'node:assert/strict'
import test from 'node:test'
import { gateway, routeIdentity, validateDesired } from './gateway.mjs'

const entry = {
  id: 'a'.repeat(32), generation: 'one', mode: 'managed', live: false, renew: true,
  host: 'site.example.org', primary: 'site.example.org', slug: 'site',
}
const plan = { revision: 'first', entries: [entry] }
const options = { ca: 'https://ca.example.org/directory', upstream: 'app:3000' }

test('an expired lease, duplicate or invalid domain, and invalid upload path fail closed', () => {
  const now = Date.now()
  assert.deepEqual(validateDesired(plan, now, now), plan)
  assert.throws(() => validateDesired(plan, now - 120000, now))
  assert.throws(() => validateDesired({ ...plan, entries: [entry, entry] }, now, now))
  for (const change of [
    { host: '127.0.0.1' }, { host: 'site.example.org:8080' }, { host: '*.example.org' },
    { slug: '../site' }, { primary: '/other' }, { mode: 'upload', certId: '../key' },
  ]) assert.throws(() => validateDesired({ ...plan, entries: [{ ...entry, ...change }] }, now, now))
  assert.deepEqual(gateway([], options).apps, {})
})

test('only individually approved hosts issue certificates and only verified routes send traffic', () => {
  const placeholder = { ...entry, open: false, automate: true }
  const live = { ...placeholder, open: true }
  const alias = { ...live, host: 'alias.example.org', automate: false, file: { base: '/managed/site', fingerprint256: 'A' } }
  assert.notEqual(routeIdentity(placeholder), routeIdentity(live))
  const pending = gateway([placeholder], options)
  assert.equal(pending.apps.http.servers.https.routes[0].handle.at(-1).status_code, 404)
  assert.equal(JSON.stringify(pending).includes(options.upstream), false)
  const { tls, http } = gateway([live, alias], options).apps
  assert.deepEqual(tls.certificates.automate, [entry.host])
  assert.equal(tls.certificates.load_files[0].certificate, '/managed/site.crt')
  assert.equal(http.servers.https.strict_sni_host, true)
  assert.equal(http.servers.https.routes[0].handle.at(-1).upstreams[0].dial, 'app:3000')
  assert.equal(http.servers.http.routes[0].handle[0].status_code, 308)
  assert.deepEqual(http.servers.https.routes[1].handle.at(-1).headers.Location, ['https://site.example.org{http.request.uri}'])
  assert.equal(http.servers.https.routes.at(-1).handle[0].status_code, 404)
})
