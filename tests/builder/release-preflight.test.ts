import assert from 'node:assert/strict'
import test from 'node:test'
import { englishMenuFields, releaseConfirmation } from '../../src/components/admin/builder/release-preflight'
import type { ReleaseField } from '../../src/lib/builder/publication-contract'

const warning = {severity:'warning',code:'NEEDS_REVIEW',message:'请核对字段',path:'/pages/0/title'} as const

test('P12 requires an explicit acknowledgement of warnings even for a single-language release', () => {
  assert.equal(releaseConfirmation('page',[],['zh'],[],false).blocked,false)
  const pending = releaseConfirmation('page',[warning],['zh'],[],false)
  assert.deepEqual(pending.warnings,[warning])
  assert.ok(pending.acknowledge && pending.blocked)
  assert.equal(releaseConfirmation('page',[warning],['zh'],[],true).blocked,false)
  const missing = {...warning,severity:'error',code:'MISSING_TRANSLATION'} as const
  assert.ok(releaseConfirmation('navigation',[missing],['zh','en'],['zh','en'],true).blocked)
})

test('P12 keeps each affected language gate in addition to the bilingual checkbox', () => {
  for (const scope of ['first','page','navigation','appearance','footer'] as const) {
    const review = releaseConfirmation(scope,[],['zh','en'],['zh','en'],false)
    assert.ok(review.reviewLanguages && review.acknowledge && review.blocked)
    assert.ok(releaseConfirmation(scope,[],['zh','en'],['en'],true).blocked)
    assert.ok(releaseConfirmation(scope,[],['zh','en'],['zh'],true).blocked)
    assert.equal(releaseConfirmation(scope,[],['zh','en'],['en','zh'],true).blocked,false)
  }
  assert.ok(releaseConfirmation('navigation',[],['zh'],[],false).blocked)
  assert.equal(releaseConfirmation('navigation',[],['zh'],['zh'],false).blocked,false)
})

test('P12 only links editable English navigation differences, retaining nested row positions', () => {
  const field = (suffix:string):ReleaseField => ({
    path:'/site/1/en/navigation/' + suffix,kind:'site',id:'1',locale:'en',label:'菜单',before:'Home',after:'Overview',
  })
  const edited = [field('0/label/en'),field('1/children/2/description/en'),field('2/badge/en')]
  const others = [field('removed/1/label/en'),field('1/label/zh'),field('1/href'),field('0/label/en/extra')]
  assert.deepEqual(englishMenuFields([...edited,...others]),edited)
})
