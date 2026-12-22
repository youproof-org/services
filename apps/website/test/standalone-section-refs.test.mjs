// References to a section of a standalone item (`articles.{a}.sections.{s}`, and the
// same under `newsletters`, `pages` and `landings`): the
// FQN grammar allows them, so the graph has to resolve them to an anchor on the
// item's own page, and the template context has to know the section's number.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { buildContext } from '@youproof.org/display-templates'
import { indexContent } from '@youproof.org/content-model'

import * as graphModule from '../lib/content/graph.ts'
import { contentOutline } from '../lib/content/outline.ts'
import { sectionAnchorId } from '../lib/content/urls.ts'
import * as labelsModule from '../lib/i18n/labels.ts'

import { narrative, raw, ref } from './support/raw-graph.mjs'

const { buildGraphFromRaw } = graphModule.default ?? graphModule
const { LABEL_REGISTRY } = labelsModule.default ?? labelsModule

const section = (name) => ({ name, slug: name, title: `Szakasz ${name}`, body: [], references: [] })

/** Each standalone kind: its FQN container and the page its sections' links land on. */
const KINDS = [
  { kind: 'article', an: 'an article', container: 'articles', url: '/hu/cikkek/cel' },
  { kind: 'newsletter', an: 'a newsletter', container: 'newsletters', url: '/hu/hirek/cel' },
  { kind: 'page', an: 'a page', container: 'pages', url: '/hu/cel' },
  { kind: 'landing', an: 'a landing', container: 'landings', url: '/hu/landing/cel' },
]

const standalone = (kind, name, { published = true, sections = [], references = [], prologue = [] } = {}) => ({
  kind,
  name,
  slug: name,
  locale: 'hu',
  title: `Elem ${name}`,
  publishedAt: published ? '2020-01-01 00:00:00' : undefined,
  abstract: [],
  prologue,
  sections,
  epilogue: [],
  references,
})

/** The one link segment of the source article's only reference. */
const linkOf = (g) => g.articles.get('articles.forras').references[0].segments.find((s) => s.kind === 'link')

/**
 * A graph with a target item of `kind` holding two sections, and a source of
 * `sourceKind` citing `fqn`. The source is an article by default, because a page
 * may reference only pages and URLs, not even a page's section.
 */
function graphCiting({ kind }, fqn, { published = true, sourceKind = 'article' } = {}) {
  const data = raw()
  data.standalones.push(
    standalone(kind, 'cel', { published, sections: [section('elso'), section('masodik')] }),
    standalone(sourceKind, 'forras', { references: [ref('[itt]', fqn)], prologue: [narrative('Lásd [0].')] }),
  )
  return buildGraphFromRaw(data)
}

for (const k of KINDS) {
  test(`a reference to a section of ${k.an} links to its anchor on the ${k.kind}'s page`, () => {
    const g = graphCiting(k, `${k.container}.cel.sections.masodik`)
    const anchor = sectionAnchorId({ slug: 'masodik', locale: 'hu' })
    assert.equal(linkOf(g).href, `${k.url}#${anchor}`)
  })

  test(`a reference to a section the ${k.kind} does not have stops the build`, () => {
    assert.throws(
      () => graphCiting(k, `${k.container}.cel.sections.nincs`),
      new RegExp(`Cannot resolve section reference '${k.container}\\.cel\\.sections\\.nincs' - no such section`),
    )
  })

  test(`a reference into an unpublished ${k.kind} warns and still links to its page`, (t) => {
    const warnings = []
    t.mock.method(console, 'warn', (message) => warnings.push(message))
    const g = graphCiting(k, `${k.container}.cel.sections.elso`, { published: false })
    assert.ok(linkOf(g).href.startsWith(`${k.url}#`), linkOf(g).href)
    const expected = new RegExp(`${k.container}\\.cel\\.sections\\.elso.*unpublished ${k.kind}`)
    assert.ok(warnings.some((w) => expected.test(w)), warnings.join('\n'))
  })

  test(`a template reads ${k.an} section's number within its ${k.kind} and its title`, () => {
    const g = graphCiting(k, `${k.container}.cel.sections.elso`)
    const content = indexContent(contentOutline(g))
    const ctx = buildContext(ref('x', `${k.container}.cel.sections.masodik`).targets[0], content, LABEL_REGISTRY)
    assert.deepEqual(ctx?.target, { index: '2.', name: 'masodik', title: 'Szakasz masodik', type: 'section' })
  })
}

test("a page may not reference a section, not even one of a page", () => {
  assert.throws(
    () => graphCiting({ kind: 'page' }, 'pages.cel.sections.elso', { sourceKind: 'page' }),
    /Reference \[0\] in page "forras" targets 'section', which a page may not reference \(allowed: external, page\)/,
  )
})
