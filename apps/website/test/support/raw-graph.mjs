// Shared raw-graph fixture for the content-model tests.
//
// Everything is driven through `buildGraphFromRaw` with a hand-built raw graph, so
// the tests assert real graph invariants rather than facts about a fixture on disk.
// Lives here rather than in one test file because both the knowledge-base tests and
// the identifier-rule tests need the same starting point.
import { fileURLToPath } from 'node:url'

import { readTermMap } from '@youproof.org/content-model'

import { RAW_GRAPH_VERSION } from '../../lib/content/graph.ts'
import { loadRuleset, toRefTarget } from '../../lib/content/loader.ts'
import { labelCases } from '../../lib/i18n/labels.ts'

/** The content repo's `content/rulesets`, as the tests need it: a copy in test/fixtures/rulesets. */
export const FIXTURE_RULESETS_DIR = fileURLToPath(new URL('../fixtures/rulesets', import.meta.url))

/** The Hungarian rulesets every `the()` in a fixture template reads. */
export const HU_RULESETS = {
  'definite-articles': loadRuleset(`${FIXTURE_RULESETS_DIR}/definite-articles.hu.yaml`),
}

const targetsOf = (fqns) => fqns.map((fqn) => toRefTarget(fqn, `test ref '${fqn}'`))

/**
 * Build a reference item the way the loader does, so a fixture cannot drift from
 * the parser. `ref` is a literal `text` item:
 * `ref('az [állítás]', 'definitions.def-egy.claims.def-claim')`.
 */
export const ref = (text, fqn) => ({ text, targets: targetsOf([fqn]), segments: [] })

/** A `display` item, naming a template of the collection: `tpl('the-chapters', fqnA, fqnB)`. */
export const tpl = (display, ...fqns) => ({ display, targets: targetsOf(fqns), segments: [] })

/** A collection template with one form for a single target. */
export const single = (targets, template) => ({ kind: 'single', name: '', targets, template })

/**
 * A `terms` map as the loader reads it from the YAML, with `canonical` and
 * `synonyms` derived from the variants, so a fixture is written in the authored
 * shape and cannot drift from the reader.
 */
export function termMap(authored, locale = 'hu') {
  const { terms, errors } = readTermMap(authored, { locale, cases: labelCases(locale) })
  if (errors.length > 0) throw new Error(errors.join('\n'))
  return terms
}

/** An authored term with one variant, its default, keyed by `variant`. */
export const oneWordTerm = (display, canonical, variant, extra = {}) => ({
  display,
  default: variant,
  variants: { [variant]: { canonical } },
  ...extra,
})

export const NS = '/proba'
export const hu = { locale: 'hu', namespace: NS }

export const narrative = (content) => ({ type: 'narrative', content })
export const claim = (name, slug, content = 'Állítás.') => ({ type: 'claim', name, slug, content })
export const embed = (fqn) => {
  const t = toRefTarget(fqn, `test embed '${fqn}'`)
  return { type: 'embed', target: { type: t.type, name: t.name, fqn: t.fqn } }
}

/**
 * A raw graph with one chapter/section embedding a definition, a theorem, its
 * proof, and a remark on the definition. `published` controls whether the chapter
 * is published, which is what gates page existence on a deployed build.
 */
export function raw({ published = true, references = [], extraDefinitions = [], terms, displayTemplates = {} } = {}) {
  return {
    version: RAW_GRAPH_VERSION,
    episodeOrder: ['konyv'],
    definitions: [
      {
        ...hu,
        name: 'def-egy',
        slug: 'def-egy',
        title: 'Első definíció',
        terms: termMap(terms ?? { 'first-term': oneWordTerm('[első]', 'első fogalom', 'elso-fogalom', { slug: 'elso-fogalom' }) }),
        body: [narrative('Törzs [[first-term]].'), claim('def-claim', 'def-allitas')],
        references,
        remarkSlugs: ['rem-egy'],
      },
      ...extraDefinitions,
    ],
    theorems: [
      {
        ...hu,
        name: 'tetel-egy',
        slug: 'tetel-egy',
        title: 'Első tétel',
        body: [narrative('Tétel.')],
        references: [],
        proofSlugs: ['biz-egy'],
        remarkSlugs: [],
      },
    ],
    proofs: [
      {
        ...hu,
        name: 'biz-egy',
        body: [narrative('Bizonyítás.')],
        references: [],
        remarkSlugs: [],
      },
    ],
    remarks: [
      { ...hu, name: 'rem-egy', body: [narrative('Megjegyzés.')], references: [] },
    ],
    books: [
      {
        name: 'konyv',
        slug: 'konyv',
        locale: 'hu',
        title: 'Könyv',
        abstract: [],
        parts: [
          {
            name: 'resz',
            slug: 'resz',
            locale: 'hu',
            title: 'Rész',
            chapters: [
              {
                name: 'fejezet',
                slug: 'fejezet',
                locale: 'hu',
                title: 'Fejezet',
                publishedAt: published ? '2020-01-01 00:00:00' : undefined,
                abstract: [],
                prologue: [],
                epilogue: [],
                references: [],
                sections: [
                  {
                    name: 'szakasz',
                    slug: 'szakasz',
                    locale: 'hu',
                    title: 'Szakasz',
                    references: [],
                    body: [
                      embed('definitions.def-egy'),
                      embed('theorems.tetel-egy'),
                      embed('theorems.tetel-egy.proofs.biz-egy'),
                      embed('definitions.def-egy.remarks.rem-egy'),
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    standalones: [],
    displayTemplates: { hu: displayTemplates },
    rulesets: { hu: HU_RULESETS },
  }
}

export { RAW_GRAPH_VERSION }
