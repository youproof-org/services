import { test } from 'node:test'
import assert from 'node:assert/strict'

import { readTermMap, TERM_MIGRATION_SCRIPT } from '../src/index'

const scope = { locale: 'hu', cases: ['acc', 'ins', 'pl'] }

function congruence(): Record<string, unknown> {
  return {
    slug: 'egesz-szamok-kozotti-kongruencia',
    display: '[egész számok közötti kongruenciá]nak',
    default: 'egesz-szamok-kozotti-kongruencia',
    variants: {
      'egesz-szamok-kozotti-kongruencia': {
        canonical: 'egész számok közötti kongruencia',
        cases: { acc: { base: 'egész számok közötti kongruenciá', suffix: 't' } },
      },
      kongruencia: {
        canonical: 'kongruencia',
        synonym: true,
        cases: {
          acc: { base: 'kongruenciá', suffix: 't' },
          ins: { base: 'kongruenciá', suffix: 'val' },
        },
      },
      kongruens: { canonical: 'kongruens' },
      'modulo-m-kongruencia': { canonical: 'modulo $m$ kongruencia', synonym: true },
    },
  }
}

const errorsOf = (term: Record<string, unknown>): string[] =>
  readTermMap({ 'congruence-of-integers': term }, scope).errors

test('a term reads with its variants and the canonical word and synonyms derived from them', () => {
  const { terms, errors } = readTermMap({ 'congruence-of-integers': congruence() }, scope)
  assert.deepEqual(errors, [])
  assert.deepEqual(terms, {
    'congruence-of-integers': {
      display: '[egész számok közötti kongruenciá]nak',
      slug: 'egesz-szamok-kozotti-kongruencia',
      default: 'egesz-szamok-kozotti-kongruencia',
      variants: congruence().variants,
      canonical: 'egész számok közötti kongruencia',
      synonyms: ['kongruencia', 'modulo $m$ kongruencia'],
    },
  })
})

test('a term without synonyms or slug reads with an empty synonym list and no slug', () => {
  const { terms, errors } = readTermMap(
    { unit: { display: '[egységelem]', default: 'egysegelem', variants: { egysegelem: { canonical: 'egységelem' } } } },
    scope,
  )
  assert.deepEqual(errors, [])
  assert.deepEqual(terms, {
    unit: {
      display: '[egységelem]',
      default: 'egysegelem',
      variants: { egysegelem: { canonical: 'egységelem' } },
      canonical: 'egységelem',
      synonyms: [],
    },
  })
})

test('a variant marked synonym: false is not a synonym', () => {
  const term = congruence()
  ;(term.variants as Record<string, Record<string, unknown>>).kongruencia.synonym = false
  assert.deepEqual(readTermMap({ t: term }, scope).terms?.t.synonyms, ['modulo $m$ kongruencia'])
})

test('a file without terms has no term map and no errors', () => {
  assert.deepEqual(readTermMap(undefined, scope), { terms: undefined, errors: [] })
  assert.deepEqual(readTermMap(null, scope), { terms: undefined, errors: [] })
})

test('terms that are not a mapping are an error', () => {
  assert.deepEqual(readTermMap(['a'], scope).errors, ["'terms' must be a mapping of term keys to terms"])
})

test('the old shape with canonical and synonyms on the term names the migration script', () => {
  const old = { slug: 'carmichael-szam', display: '[Carmichael-szám]', canonical: 'Carmichael-szám', synonyms: ['univerzális álprím'] }
  const errors = errorsOf(old)
  assert.equal(errors.length, 1)
  assert.match(errors[0], /^terms\.congruence-of-integers: 'canonical' and 'synonyms' on a term are no longer supported\./)
  assert.ok(errors[0].includes(TERM_MIGRATION_SCRIPT))

  const synonymsOnly = { ...congruence(), synonyms: ['kongruencia'] }
  assert.match(errorsOf(synonymsOnly)[0], /'canonical' and 'synonyms' on a term are no longer supported/)
})

test('a term without default or variants is an error', () => {
  const noDefault = congruence()
  delete noDefault.default
  assert.deepEqual(errorsOf(noDefault), ["terms.congruence-of-integers: no 'default' variant"])

  const noVariants = congruence()
  delete noVariants.variants
  assert.deepEqual(errorsOf(noVariants), ["terms.congruence-of-integers: no 'variants'"])

  assert.deepEqual(errorsOf({ display: 'x' }), [
    "terms.congruence-of-integers: no 'default' variant",
    "terms.congruence-of-integers: no 'variants'",
  ])
})

test('a default that is not one of the variants is an error', () => {
  assert.deepEqual(errorsOf({ ...congruence(), default: 'kongurencia' }), [
    "terms.congruence-of-integers: default 'kongurencia' is not one of its variants",
  ])
})

test('a variant key that is not kebab-case is an error', () => {
  const term = congruence()
  ;(term.variants as Record<string, unknown>).Kongruens_szam = { canonical: 'kongruens szám' }
  assert.deepEqual(errorsOf(term), [
    'terms.congruence-of-integers.variants.Kongruens_szam: variant key is not kebab-case',
  ])
})

test('a variant without a canonical word is an error', () => {
  const term = congruence()
  ;(term.variants as Record<string, unknown>).kongruens = { cases: { pl: { base: 'kongruens', suffix: 'ek' } } }
  assert.deepEqual(errorsOf(term), ['terms.congruence-of-integers.variants.kongruens: no canonical word'])
})

test('a case key the locale does not declare is an error', () => {
  const term = congruence()
  ;(term.variants as Record<string, unknown>).kongruens = { canonical: 'kongruens', cases: { 'pl-acc': { base: 'kongruens', suffix: 'eket' } } }
  assert.deepEqual(errorsOf(term), [
    "terms.congruence-of-integers.variants.kongruens: case 'pl-acc' is not declared for 'hu'",
  ])
})

test('a case without a base is an error', () => {
  const term = congruence()
  ;(term.variants as Record<string, unknown>).kongruens = {
    canonical: 'kongruens',
    cases: { pl: { suffix: 'ek' }, acc: { base: '', suffix: 't' } },
  }
  assert.deepEqual(errorsOf(term), [
    "terms.congruence-of-integers.variants.kongruens: case 'pl' has no base",
    "terms.congruence-of-integers.variants.kongruens: case 'acc' has no base",
  ])
})

test('two variants with the same canonical word are an error', () => {
  const term = congruence()
  ;(term.variants as Record<string, unknown>)['kongruencia-2'] = { canonical: 'kongruencia' }
  assert.deepEqual(errorsOf(term), [
    "terms.congruence-of-integers: variants 'kongruencia' and 'kongruencia-2' have the same canonical word 'kongruencia'",
  ])
})

test('every problem in the map is reported at once, and a term with one is left out', () => {
  const broken = congruence()
  broken.default = 'nincs'
  const { terms, errors } = readTermMap({ ok: congruence(), broken, old: { display: 'x', canonical: 'x' } }, scope)
  assert.deepEqual(Object.keys(terms ?? {}), ['ok'])
  assert.equal(errors.length, 2)
  assert.match(errors[0], /^terms\.broken: default 'nincs'/)
  assert.match(errors[1], /^terms\.old: 'canonical' and 'synonyms'/)
})
