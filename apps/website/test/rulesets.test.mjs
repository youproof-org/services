// The rulesets as the loader reads them from content/rulesets, the file named in
// every failure, and the graph build binding them for the() in reference templates
// and figure self-references. The reader's checks and the rules themselves are
// tested in packages/display-templates.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import * as loaderModule from '../lib/content/loader.ts'
import * as graphModule from '../lib/content/graph.ts'
import { FIXTURE_RULESETS_DIR, raw, single, tpl } from './support/raw-graph.mjs'

const { loadRulesetCollections, loadRuleset, rulesetsDir, ContentFormatError } = loaderModule.default ?? loaderModule
const { buildGraphFromRaw, loadRawGraphData } = graphModule.default ?? graphModule

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rulesets-'))
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** A content directory whose `rulesets` folder holds `files`, file name to YAML text. */
function contentDir(files) {
  const dir = fs.mkdtempSync(path.join(tmp, 'content-'))
  if (files !== undefined) {
    fs.mkdirSync(rulesetsDir(dir), { recursive: true })
    for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(rulesetsDir(dir), name), text)
  }
  return dir
}

const FIXTURE = fs.readFileSync(path.join(FIXTURE_RULESETS_DIR, 'definite-articles.hu.yaml'), 'utf-8')

/** Asserts loading `files` fails, naming `file`, with `problem` in the message. */
function rejects(files, file, problem) {
  assert.throws(
    () => loadRulesetCollections(contentDir(files)),
    (err) => {
      assert.ok(err instanceof ContentFormatError, `expected a ContentFormatError, got ${err}`)
      assert.ok(err.message.includes(`${file} — `), err.message)
      assert.ok(err.message.includes(problem), `'${problem}' not in:\n${err.message}`)
      return true
    },
  )
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

test('a missing rulesets folder holds no rulesets, and each file is keyed by its locale and name', () => {
  assert.deepEqual(loadRulesetCollections(contentDir()), { hu: {} })
  const { hu } = loadRulesetCollections(contentDir({ 'definite-articles.hu.yaml': FIXTURE, '.DS_Store': '' }))
  assert.deepEqual(Object.keys(hu), ['definite-articles'])
  assert.equal(hu['definite-articles'].locale, 'hu')
  assert.deepEqual(hu['definite-articles'].rules[0], { if: 'regex', params: ['^(1|1\\d{3}|5\\d*)(?!\\d)'], then: 'az' })
})

test('a bad ruleset file fails the load, naming the file and every problem in it', () => {
  rejects(
    { 'definite-articles.hu.yaml': '- { if: always, then: a }\n- { if: regex, params: ["^(a"], then: az }\n' },
    'definite-articles.hu.yaml',
    "rule 2: it comes after an 'always' rule, which must be the last.",
  )
  rejects({ 'definite-articles.hu.yaml': 'if: always\n' }, 'definite-articles.hu.yaml', 'the file must be a list of rules.')
  rejects({ 'definite-articles.hu.yaml': '- { if: always, then: a, else: b }\n' }, 'definite-articles.hu.yaml', "unknown key 'else'")
})

test('a file not named {ruleset-name}.{locale}.yaml, or for a locale that is not configured, fails the load', () => {
  rejects({ 'definite-articles.yaml': FIXTURE }, 'definite-articles.yaml', 'a ruleset file is named {ruleset-name}.{locale}.yaml')
  rejects({ 'README.md': 'x' }, 'README.md', 'a ruleset file is named')
  rejects({ 'definite-articles.xx.yaml': FIXTURE }, 'definite-articles.xx.yaml', "'xx' is not a configured locale. Configured: hu")
})

test('the raw graph carries each locale\'s rulesets, and a bad file stops the load', async () => {
  const saved = process.env.CONTENT_DIR
  try {
    process.env.CONTENT_DIR = contentDir({ 'definite-articles.hu.yaml': FIXTURE })
    assert.deepEqual(Object.keys((await loadRawGraphData()).rulesets.hu), ['definite-articles'])

    process.env.CONTENT_DIR = contentDir({ 'definite-articles.hu.yaml': '[]\n' })
    await assert.rejects(loadRawGraphData(), /definite-articles\.hu\.yaml — the ruleset has no rules\./)
  } finally {
    if (saved === undefined) delete process.env.CONTENT_DIR
    else process.env.CONTENT_DIR = saved
  }
})

test('the fixture reads as the content repo writes it', () => {
  assert.equal(loadRuleset(path.join(FIXTURE_RULESETS_DIR, 'definite-articles.hu.yaml')).rules.length, 4)
})

// ---------------------------------------------------------------------------
// The graph build
// ---------------------------------------------------------------------------

const THE_INDEX = single(['theorem'], '{the(target.index)} [{target.index} tétel]')
const THE_TITLE = single(['theorem'], '{the(target.title)} [{target.index}]')

function renderedText(graph) {
  const [ref] = graph.definitions.get('definitions.def-egy').references
  return ref.segments.map((s) => (s.kind === 'link' ? `[${s.text}]` : s.text)).join('')
}

test('a reference template calling the() renders the article of its locale\'s ruleset', () => {
  const graph = buildGraphFromRaw(raw({ references: [tpl('the-index', 'theorems.tetel-egy')], displayTemplates: { 'the-index': THE_INDEX } }))
  assert.equal(renderedText(graph), 'az [1.2. tétel]')
})

test('a collection calling the() in a locale without definite-articles stops the build, even unused', () => {
  const data = raw({ displayTemplates: { 'the-index': THE_INDEX } })
  data.rulesets = { hu: {} }
  assert.throws(
    () => buildGraphFromRaw(data),
    (err) =>
      err instanceof ContentFormatError &&
      err.message ===
        "display-templates.hu.yaml — template 'the-index': the() needs the 'definite-articles' ruleset, and 'hu' has none: add definite-articles.hu.yaml",
  )
})

test('a string no rule matches stops the build, naming the reference, the string, the ruleset and the template', () => {
  const data = raw({ references: [tpl('the-title', 'theorems.tetel-egy')], displayTemplates: { 'the-title': THE_TITLE } })
  data.theorems[0].title = '(Első) tétel'
  assert.throws(
    () => buildGraphFromRaw(data),
    /^Error: Reference \[0\] in definition "def-egy": no rule of the 'definite-articles' ruleset for 'hu' matches '\(Első\) tétel' in template 'the-title'/,
  )
})

test('a figure self-reference resolves the() with the rulesets of its chapter\'s locale', () => {
  const figure = () => ({ type: 'figure', src: 'a.png', selfReference: { display: '{the(target.index)} [{target.index} ábra]' } })
  const data = raw()
  const chapter = data.books[0].parts[0].chapters[0]
  chapter.prologue = [figure()]
  const [built] = [...buildGraphFromRaw(data).chapters.values()]
  assert.equal(built.prologue[0].selfReference.display, 'az [1.1. ábra]')

  const without = raw()
  without.books[0].parts[0].chapters[0].prologue = [figure()]
  without.rulesets = { hu: {} }
  assert.throws(() => buildGraphFromRaw(without), /the\(\) needs the 'definite-articles' ruleset, and 'hu' has none/)
})
