import assert from 'node:assert/strict'
import test from 'node:test'
import type { PayloadRequest } from 'payload'
import { guardSite } from '../../src/lib/builder/hooks'
import * as hooks from '../../src/lib/builder/store'
import { moduleKeys } from '../../src/lib/site/context'

// Payload can retain a collection hook while Next reloads the command route.
// Resolve the same source under a different module URL to exercise both copies.
const route: typeof hooks = await import(new URL('../../src/lib/builder/store.ts?command',import.meta.url).href)

function fixture() {
  const tx = { all:async () => [] }
  const adapter = { sessions:{}, drizzle:{ transaction:async (run:(db:object) => Promise<unknown>) => run(tx) } }
  const req = { payload:{ db:adapter }, user:{id:1,role:'super_admin'} } as unknown as PayloadRequest
  return {req,tx,adapter}
}

async function createDraft(req:PayloadRequest) {
  const data = {
    slug:'studio-check',designVersion:'v1',themeVersion:1,primaryLocale:'zh',
    enabledModules:Object.fromEntries(moduleKeys.map(key => [key,false])),
    siteStatus:'staging',_status:'draft',
  }
  return guardSite({req,data,operation:'create',context:{},
    collection:{slug:'sites'} as Parameters<typeof guardSite>[0]['collection']})
}

test('a cached site hook recognizes only the active transaction of the reloaded command route',async () => {
  assert.notEqual(route.withBuilderTransaction,hooks.withBuilderTransaction)
  const {req,tx} = fixture()
  const other = fixture()
  await route.withBuilderTransaction(req,async current => {
    const draft = await createDraft(current)
    assert.equal(draft.listed,false)
    assert.equal(await hooks.isBuilderTransaction(current),true)
    await assert.rejects(createDraft({...current,user:null}),{status:403})
    const id = String(current.transactionID)
    const foreign = {...other.req,transactionID:id}
    Object.assign(other.adapter.sessions,{[id]:{db:tx}})
    assert.equal(await hooks.isBuilderTransaction(foreign),false)
    await assert.rejects(createDraft(foreign),{status:403})
  })
  assert.equal(await hooks.isBuilderTransaction(req),false)
  await assert.rejects(createDraft(req),{status:403})
})

test('rollback closes the hook session, including when a driver reuses a handle',async () => {
  const {req,adapter,tx} = fixture()
  await assert.rejects(route.withBuilderTransaction(req,async current => {
    assert.equal(await hooks.isBuilderTransaction(current),true)
    throw new Error('roll back')
  }),/roll back/)
  assert.deepEqual(adapter.sessions,{})
  Object.assign(adapter.sessions,{ordinary:{db:tx}})
  assert.equal(await hooks.isBuilderTransaction({...req,transactionID:'ordinary'}),false)
})
