// The label registry: the checks on a locale's case keys and variants, and the
// lookups over a parsed registry.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  labelCases,
  labels,
  labelVariant,
  labelVariants,
  validateLabelRegistry,
  type LabelRegistry,
  type LabelVariant,
  type LabelType,
} from '../src/index'

const variant = (canonical: string, keys: string[]): LabelVariant => ({
  canonical,
  cases: Object.fromEntries(keys.map((k) => [k, { base: canonical, suffix: '' }])),
})

const oneVariantType = (name: string, canonical: string, keys: string[]): LabelType => ({
  default: name,
  variants: { [name]: variant(canonical, keys) },
})

function registry(keys = ['ine', 'acc']): LabelRegistry {
  return {
    hu: {
      cases: keys,
      definition: oneVariantType('definition', 'definíció', keys),
      theorem: oneVariantType('theorem', 'tétel', keys),
      proof: oneVariantType('proof', 'bizonyítás', keys),
      remark: oneVariantType('remark', 'megjegyzés', keys),
      claim: oneVariantType('statement', 'állítás', keys),
    },
  }
}

// ---------------------------------------------------------------------------
// validateLabelRegistry

test('a well-formed registry has no errors', () => {
  assert.deepEqual(validateLabelRegistry(registry(), ['hu']), [])
})

test('a locale without inflection may declare no cases', () => {
  assert.deepEqual(validateLabelRegistry(registry([]), ['hu']), [])
})

test("a default that is not one of the type's variants is an error", () => {
  const r = registry()
  r.hu.theorem.default = 'lemma'
  assert.deepEqual(validateLabelRegistry(r, ['hu']), [
    "hu.theorem: default 'lemma' is not one of its variants",
  ])
})

test('a variant key that is not kebab-case is an error', () => {
  const r = registry()
  r.hu.theorem.variants.myLemma = variant('lemma', ['ine', 'acc'])
  assert.deepEqual(validateLabelRegistry(r, ['hu']), ['hu.theorem.myLemma: variant key is not kebab-case'])
})

test('a variant may leave out declared cases, or define none', () => {
  const r = registry()
  delete r.hu.theorem.variants.theorem.cases.acc
  r.hu.remark.variants.remark.cases = {}
  assert.deepEqual(validateLabelRegistry(r, ['hu']), [])
})

test('a defined case without a base is an error', () => {
  const r = registry()
  r.hu.theorem.variants.theorem.cases.acc = { base: '', suffix: 't' }
  assert.deepEqual(validateLabelRegistry(r, ['hu']), ["hu.theorem.theorem: case 'acc' has no base"])
})

test('a variant defining an undeclared case is an error', () => {
  const r = registry()
  r.hu.remark.variants.remark.cases.to = { base: 'megjegyzés', suffix: 'hez' }
  assert.deepEqual(validateLabelRegistry(r, ['hu']), [
    "hu.remark.remark: case 'to' is not declared for 'hu'",
  ])
})

test('a canonical word may start with a capital', () => {
  const r = registry()
  r.hu.claim.variants['peano-axiom'] = variant('Peano-axióma', ['ine', 'acc'])
  assert.deepEqual(validateLabelRegistry(r, ['hu']), [])
})

test('a capital after the first letter of a canonical word is an error', () => {
  const r = registry()
  r.hu.proof.variants.proof.canonical = 'biZonyítás'
  r.hu.claim.variants['peano-axiom'] = variant('Peano-Axióma', ['ine', 'acc'])
  assert.deepEqual(validateLabelRegistry(r, ['hu']), [
    "hu.proof.proof: canonical 'biZonyítás' is not lowercase after its first letter",
    "hu.claim.peano-axiom: canonical 'Peano-Axióma' is not lowercase after its first letter",
  ])
})

test('the claim type is checked like an entity type', () => {
  const missingDefault = registry()
  missingDefault.hu.claim.default = 'property'
  assert.deepEqual(validateLabelRegistry(missingDefault, ['hu']), [
    "hu.claim: default 'property' is not one of its variants",
  ])

  const undeclaredCase = registry()
  undeclaredCase.hu.claim.variants.statement.cases.to = { base: 'állítás', suffix: 'hoz' }
  assert.deepEqual(validateLabelRegistry(undeclaredCase, ['hu']), [
    "hu.claim.statement: case 'to' is not declared for 'hu'",
  ])

  const missingType = registry() as Record<string, Partial<LabelRegistry[string]>>
  delete missingType.hu.claim
  assert.deepEqual(validateLabelRegistry(missingType as LabelRegistry, ['hu']), ['hu.claim: missing'])
})

test('a missing type or an unconfigured locale is an error', () => {
  const r = registry() as Record<string, Partial<LabelRegistry[string]>>
  delete r.hu.remark
  assert.deepEqual(validateLabelRegistry(r as LabelRegistry, ['hu', 'en']), [
    "locale 'en' has no labels",
    'hu.remark: missing',
  ])
  assert.deepEqual(validateLabelRegistry(registry(), []), ["'hu' is not a configured locale"])
})

// ---------------------------------------------------------------------------
// Lookups

function withLemma(): LabelRegistry {
  const r = registry()
  r.hu.theorem.variants.lemma = { canonical: 'lemma', cases: { ine: { base: 'lemmá', suffix: 'ban' }, acc: { base: 'lemmá', suffix: 't' } } }
  return r
}

test('a type without a named variant gets its default word, and a named variant its own', () => {
  const r = withLemma()
  assert.equal(labels(r, 'hu', 'theorem').canonical, 'tétel')
  assert.deepEqual(labels(r, 'hu', 'theorem', 'lemma'), {
    canonical: 'lemma',
    cases: { ine: { base: 'lemmá', suffix: 'ban' }, acc: { base: 'lemmá', suffix: 't' } },
  })
  assert.equal(labelVariant(r, 'hu', 'theorem'), 'theorem')
  assert.equal(labelVariant(r, 'hu', 'theorem', 'lemma'), 'lemma')
})

test('a claim gets its default word, or the variant its entity names', () => {
  const r = registry()
  r.hu.claim.variants['ring-axiom'] = variant('gyűrűaxióma', ['ine', 'acc'])
  assert.equal(labels(r, 'hu', 'claim').canonical, 'állítás')
  assert.equal(labels(r, 'hu', 'claim', 'ring-axiom').canonical, 'gyűrűaxióma')
  assert.deepEqual(labelVariants(r, 'hu', 'claim'), ['statement', 'ring-axiom'])
})

test('the cases and variants are read from the registry', () => {
  const r = withLemma()
  assert.deepEqual(labelCases(r, 'hu'), ['ine', 'acc'])
  assert.deepEqual(labelVariants(r, 'hu', 'theorem'), ['theorem', 'lemma'])
})

test('an unknown variant, type or locale throws instead of falling back', () => {
  const r = withLemma()
  assert.throws(() => labels(r, 'hu', 'theorem', 'lema'), /'lema' is not a theorem label in 'hu'\. Known: theorem, lemma/)
  assert.throws(() => labels(r, 'hu', 'chapter'), /'chapter' is not a label type/)
  assert.throws(() => labelCases(r, 'xx'), /No labels for locale 'xx'/)
})
