// References to a section of a standalone item (`articles.{a}.sections.{s}`): the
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

const article = (name, { published = true, sections = [], references = [], prologue = [] } = {}) => ({
  kind: 'article',
  name,
  slug: name,
  locale: 'hu',
  title: `Cikk ${name}`,
  publishedAt: published ? '2020-01-01 00:00:00' : undefined,
  abstract: [],
  prologue,
  sections,
  epilogue: [],
  references,
})

/** The one link segment of the source article's only reference. */
const linkOf = (g) => g.articles.get('articles.forras').references[0].segments.find((s) => s.kind === 'link')

/** A graph with a target article holding two sections and a source article citing `fqn`. */
function graphCiting(fqn, { published = true } = {}) {
  const data = raw()
  data.standalones.push(
    article('cel', { published, sections: [section('elso'), section('masodik')] }),
    article('forras', { references: [ref('[itt]', fqn)], prologue: [narrative('Lásd [0].')] }),
  )
  return buildGraphFromRaw(data)
}

test('a reference to a section of an article links to its anchor on the article page', () => {
  const g = graphCiting('articles.cel.sections.masodik')
  const link = linkOf(g)
  const anchor = sectionAnchorId({ slug: 'masodik', locale: 'hu' })
  assert.equal(link.href, `/hu/cikkek/cel#${anchor}`)
})

test('a reference to a section the article does not have stops the build', () => {
  assert.throws(
    () => graphCiting('articles.cel.sections.nincs'),
    /Cannot resolve section reference 'articles\.cel\.sections\.nincs' - no such section/,
  )
})

test('a reference into an unpublished article warns and still links to its page', (t) => {
  const warnings = []
  t.mock.method(console, 'warn', (message) => warnings.push(message))
  const g = graphCiting('articles.cel.sections.elso', { published: false })
  const link = linkOf(g)
  assert.match(link.href, /^\/hu\/cikkek\/cel#/)
  assert.ok(warnings.some((w) => /articles\.cel\.sections\.elso.*unpublished article/.test(w)), warnings.join('\n'))
})

test("a template reads an article section's number within its article and its title", () => {
  const g = graphCiting('articles.cel.sections.elso')
  const content = indexContent(contentOutline(g))
  const ctx = buildContext(ref('x', 'articles.cel.sections.masodik').targets[0], content, LABEL_REGISTRY)
  assert.deepEqual(ctx?.target, { index: '2.', name: 'masodik', title: 'Szakasz masodik', type: 'section' })
})
