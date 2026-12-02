// Rulesets: the reader's checks on a parsed ruleset file, first-match application,
// and the Hungarian definite articles that the() reads from them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import yaml from 'js-yaml'

import {
  applyRuleset,
  checkCollectionRulesets,
  readRuleset,
  resolveTemplate,
  RulesetError,
  rulesetFileName,
  type DisplayTemplateCollection,
} from '../src/index'
import { HU_RULESETS, hu } from './hu-rulesets'

const errorsOf = (raw: unknown) => readRuleset(raw, 'definite-articles', 'hu').errors

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

test('a valid file reads to its rules in file order', () => {
  const raw = yaml.load(
    "- { if: starts-with, params: ['$f$', '$I$'], then: az }\n- { if: regex, params: ['^\\d'], then: a }\n- { if: always, then: the }\n",
  )
  assert.deepEqual(readRuleset(raw, 'definite-articles', 'hu'), {
    ruleset: {
      name: 'definite-articles',
      locale: 'hu',
      rules: [
        { if: 'starts-with', params: ['$f$', '$I$'], then: 'az' },
        { if: 'regex', params: ['^\\d'], then: 'a' },
        { if: 'always', then: 'the' },
      ],
    },
    errors: [],
  })
})

test('a file that is not a non-empty list of rules is an error', () => {
  assert.deepEqual(errorsOf(undefined), ['the file must be a list of rules.'])
  assert.deepEqual(errorsOf({ if: 'always', then: 'a' }), ['the file must be a list of rules.'])
  assert.deepEqual(errorsOf([]), ['the ruleset has no rules.'])
  assert.deepEqual(errorsOf(['always']), ['rule 1: a rule must map if, then, params.'])
  assert.deepEqual(readRuleset([{ if: 'always', then: 'a' }], 'Definite', 'hu').errors, [
    "the ruleset name 'Definite' is not kebab-case.",
  ])
})

test('an unknown key, a missing if or then, and an unknown condition are errors, each naming its rule', () => {
  assert.deepEqual(errorsOf([{ if: 'always', then: 'a', else: 'b' }]), [
    "rule 1: unknown key 'else'. Known: if, then, params.",
  ])
  assert.deepEqual(errorsOf([{ if: 'regex', params: ['^a'], then: 'az' }, { then: 'a' }]), ["rule 2: no 'if'."])
  assert.deepEqual(errorsOf([{ if: 'always' }]), ["rule 1: no 'then'."])
  assert.deepEqual(errorsOf([{ if: 'always', then: '' }]), ["rule 1: 'then' must be non-empty text."])
  assert.deepEqual(errorsOf([{ if: 'ends-with', params: ['a'], then: 'a' }]), [
    "rule 1: 'ends-with' is not a condition. Known: starts-with, regex, always.",
  ])
})

test('params that do not fit the condition are errors', () => {
  assert.deepEqual(errorsOf([{ if: 'starts-with', then: 'az' }]), [
    "rule 1: 'starts-with' takes 'params' with one or more non-empty prefixes.",
  ])
  assert.deepEqual(errorsOf([{ if: 'starts-with', params: [], then: 'az' }]), [
    "rule 1: 'starts-with' takes one or more prefixes.",
  ])
  assert.deepEqual(errorsOf([{ if: 'starts-with', params: ['a', ''], then: 'az' }]), [
    "rule 1: 'starts-with' takes 'params' with one or more non-empty prefixes.",
  ])
  assert.deepEqual(errorsOf([{ if: 'starts-with', params: 'a', then: 'az' }]), [
    "rule 1: 'starts-with' takes 'params' with one or more non-empty prefixes.",
  ])
  assert.deepEqual(errorsOf([{ if: 'regex', params: ['^a', '^e'], then: 'az' }]), ["rule 1: 'regex' takes one pattern, not 2."])
  assert.deepEqual(errorsOf([{ if: 'regex', params: [1], then: 'az' }]), ["rule 1: 'regex' takes 'params' with one pattern."])
  assert.deepEqual(errorsOf([{ if: 'always', params: [], then: 'a' }]), ["rule 1: 'always' takes no params."])
})

test('a pattern that does not compile as a Unicode regex is an error', () => {
  const [error] = errorsOf([{ if: 'regex', params: ['^(a'], then: 'az' }])
  assert.match(error, /^rule 1: pattern '\^\(a' doesn't compile: /)
  assert.match(errorsOf([{ if: 'regex', params: ['^\\p{Letter'], then: 'a' }])[0], /doesn't compile/)
})

test('a rule after an always rule is an error', () => {
  assert.deepEqual(errorsOf([{ if: 'always', then: 'the' }, { if: 'regex', params: ['^a'], then: 'an' }]), [
    "rule 2: it comes after an 'always' rule, which must be the last.",
  ])
})

test('every problem in the file is reported at once, and no ruleset comes back', () => {
  const result = readRuleset([{ if: 'regex', then: 'a' }, { if: 'always', then: 'a', params: ['x'] }], 'definite-articles', 'hu')
  assert.equal(result.ruleset, undefined)
  assert.deepEqual(result.errors, ["rule 1: 'regex' takes 'params' with one pattern.", "rule 2: 'always' takes no params."])
})

test('a ruleset file name gives its ruleset name and locale', () => {
  assert.deepEqual(rulesetFileName('definite-articles.hu.yaml'), { name: 'definite-articles', locale: 'hu' })
  assert.equal(rulesetFileName('definite-articles.yaml'), undefined)
  assert.equal(rulesetFileName('Definite.hu.yaml'), undefined)
  assert.equal(rulesetFileName('definite-articles.hu.yml'), undefined)
})

// ---------------------------------------------------------------------------
// Applying
// ---------------------------------------------------------------------------

function ruleset(rules: unknown[]) {
  const { ruleset, errors } = readRuleset(rules, 'test', 'xx')
  assert.deepEqual(errors, [])
  return ruleset!
}

test('the first matching rule wins', () => {
  const rules = ruleset([
    { if: 'starts-with', params: ['ab'], then: 'first' },
    { if: 'starts-with', params: ['a'], then: 'second' },
    { if: 'always', then: 'last' },
  ])
  assert.equal(applyRuleset(rules, 'abc'), 'first')
  assert.equal(applyRuleset(rules, 'ac'), 'second')
  assert.equal(applyRuleset(rules, 'x'), 'last')
  assert.equal(applyRuleset(rules, ''), 'last')
})

test('starts-with and regex ignore case, and a pattern is read as Unicode', () => {
  const rules = ruleset([
    { if: 'starts-with', params: ['e', 'ő'], then: 'vowel' },
    { if: 'regex', params: ['^\\p{L}'], then: 'letter' },
  ])
  assert.equal(applyRuleset(rules, 'Euler-féle függvény'), 'vowel')
  assert.equal(applyRuleset(rules, 'Ősfüggvény'), 'vowel')
  assert.equal(applyRuleset(rules, 'Ñu'), 'letter')
  const regex = ruleset([{ if: 'regex', params: ['^gy'], then: 'gy' }])
  assert.equal(applyRuleset(regex, 'Gyűrű'), 'gy')
})

test('a string no rule matches is an error naming the string, the ruleset and the template', () => {
  const rules = ruleset([{ if: 'regex', params: ['^\\p{L}'], then: 'a' }])
  assert.throws(
    () => applyRuleset(rules, '$f$ szerinti kongruencia', 'the-term-label'),
    (err) =>
      err instanceof RulesetError &&
      err.message === "no rule of the 'test' ruleset for 'xx' matches '$f$ szerinti kongruencia' in template 'the-term-label': add a rule to test.xx.yaml",
  )
  assert.throws(() => applyRuleset(rules, '(x)'), /matches '\(x\)': add a rule/)
})

// ---------------------------------------------------------------------------
// the() and the Hungarian definite articles
// ---------------------------------------------------------------------------

const article = (text: string) => resolveTemplate('{the(target.index)}', { target: { index: text } }, hu())

/** The code the number rules replace: `az` for a leading 1, 5 or 50, else `a`. */
const formerArticle = (n: number) => ([1, 5, 50].includes(n) ? 'az' : 'a')

/** Whether n is spoken starting with a vowel: egy, ezer..., and every number written with a leading 5, öt.... */
const spokenWithVowel = (n: number) => n === 1 || (n >= 1000 && n <= 1999) || String(n).startsWith('5')

test('a leading number gets the article of its spoken form', () => {
  for (let n = 0; n < 100000; n++) {
    for (const index of [`${n}`, `${n}.`, `${n}.2.`]) {
      assert.equal(article(index), spokenWithVowel(n) ? 'az' : 'a', index)
    }
  }
})

test('the number rules agree with the code they replace except where that code was wrong', () => {
  const corrected = (n: number) => spokenWithVowel(n) !== (formerArticle(n) === 'az')
  for (let n = 0; n < 100000; n++) {
    if (!corrected(n)) assert.equal(article(`${n}.`), formerArticle(n), `${n}.`)
  }
  assert.deepEqual([51, 59, 500, 599, 1000, 1999, 5000, 5999, 50000, 59999].map((n) => article(`${n}.`)), Array(10).fill('az'))
})

test('a word gets az before a vowel and a before any other letter, in either case', () => {
  assert.deepEqual(
    ['egységelem', 'Euler-féle függvény', 'ős', 'Ünnep', 'művelet', 'Carmichael-szám', 'oszthatóság', 'kongruencia'].map(article),
    ['az', 'az', 'az', 'az', 'a', 'a', 'az', 'a'],
  )
})

test('the Hungarian ruleset has no catch-all: a symbol or punctuation no rule covers fails', () => {
  assert.throws(() => article('$f$ szerinti kongruencia'), RulesetError)
  assert.throws(() => article(''), /matches '' in template 'test'/)
})

test('the() in a locale without a definite-articles ruleset fails', () => {
  assert.throws(
    () => resolveTemplate("{the('egy')}", {}, { template: 'the-x', locale: 'en', rulesets: {} }),
    (err) =>
      err instanceof RulesetError &&
      err.message === "template 'the-x': the() needs the 'definite-articles' ruleset, and 'en' has none: add definite-articles.en.yaml",
  )
  const english = { 'definite-articles': ruleset([{ if: 'always', then: 'the' }]) }
  assert.equal(resolveTemplate("{the('egy')}", {}, { template: 'the-x', locale: 'en', rulesets: english }), 'the')
})

test('a collection whose templates call the() needs the definite-articles ruleset of its locale', () => {
  const collection: DisplayTemplateCollection = {
    plain: { kind: 'single', name: 'plain', targets: ['chapter'], template: '[{target.index}]' },
    'the-index': { kind: 'single', name: 'the-index', targets: ['chapter'], template: '{the(target.index)} [{target.index}]' },
    'the-chapters': {
      kind: 'list',
      name: 'the-chapters',
      targets: ['chapter'],
      list: {
        count: { min: 2 },
        order: 'sorted',
        item: { first: '[{target.index}]', middle: '[{target.index}]', last: "{capital(the('x'))} [{target.index}]", separator: ', ', lastSeparator: ' és ' },
        before: '',
        after: '',
      },
    },
  }
  assert.deepEqual(checkCollectionRulesets(collection, 'hu', HU_RULESETS), [])
  const missing = [
    "template 'the-index': the() needs the 'definite-articles' ruleset, and 'en' has none: add definite-articles.en.yaml",
    "template 'the-chapters': the() needs the 'definite-articles' ruleset, and 'en' has none: add definite-articles.en.yaml",
  ]
  assert.deepEqual(checkCollectionRulesets(collection, 'en', undefined), missing)
  assert.deepEqual(checkCollectionRulesets(collection, 'en', {}), missing)
})
