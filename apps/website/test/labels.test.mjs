// The shipped label registry, through the accessors every label in the site
// reads. The registry checks and the lookups themselves are tested in
// packages/content-model.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import * as labelsModule from '../lib/i18n/labels.ts'

const {
  labels,
  labelCases,
  labelVariants,
  LABEL_TYPES,
} = labelsModule.default ?? labelsModule

test('a type without a named variant gets its default word', () => {
  assert.equal(labels('hu', 'definition').canonical, 'definíció')
  assert.equal(labels('hu', 'theorem').canonical, 'tétel')
  assert.equal(labels('hu', 'proof').canonical, 'bizonyítás')
  assert.equal(labels('hu', 'remark').canonical, 'megjegyzés')
})

test('a named variant gets its own word and stem', () => {
  const lemma = labels('hu', 'theorem', 'lemma')
  assert.equal(lemma.canonical, 'lemma')
  assert.deepEqual(lemma.cases.ine, { base: 'lemmá', suffix: 'ban' })
  assert.equal(labels('hu', 'theorem', 'corollary').canonical, 'következmény')
})

test('an unknown variant throws instead of falling back to the default', () => {
  assert.throws(() => labels('hu', 'theorem', 'lema'), /'lema' is not a theorem label in 'hu'/)
  assert.throws(() => labels('hu', 'definition', 'lemma'), /not a definition label/)
})

test('an unknown type or locale throws', () => {
  assert.throws(() => labels('hu', 'chapter'), /'chapter' is not a label type/)
  assert.throws(() => labels('xx', 'theorem'), /No labels for locale 'xx'/)
})

test('every variant in a locale defines only cases the locale declares', () => {
  const cases = labelCases('hu')
  for (const type of LABEL_TYPES) {
    for (const variant of labelVariants('hu', type)) {
      for (const key of Object.keys(labels('hu', type, variant).cases ?? {})) {
        assert.ok(cases.includes(key), `${type}.${variant}: case '${key}'`)
      }
    }
  }
})

test('the theorem variants are the three words the content uses', () => {
  assert.deepEqual([...labelVariants('hu', 'theorem')].sort(), ['corollary', 'lemma', 'theorem'])
})

test('a claim gets the word its entity names, and statement by default', () => {
  assert.equal(labels('hu', 'claim').canonical, 'állítás')
  const ringAxiom = labels('hu', 'claim', 'ring-axiom')
  assert.equal(ringAxiom.canonical, 'gyűrűaxióma')
  assert.deepEqual(ringAxiom.cases.acc, { base: 'gyűrűaxiómá', suffix: 't' })
  assert.equal(labels('hu', 'claim', 'peano-axiom').canonical, 'Peano-axióma')
  assert.deepEqual([...labelVariants('hu', 'claim')].sort(), [
    'condition', 'group-axiom', 'order-axiom', 'peano-axiom', 'property', 'ring-axiom', 'statement',
  ])
})

test('the shipped registry passes', () => {
  // Importing the module already ran the check; a failure would have thrown above.
  assert.ok(labelCases('hu').length > 0)
})
