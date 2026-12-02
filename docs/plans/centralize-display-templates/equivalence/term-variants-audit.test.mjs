// node --test term-variants-audit.test.mjs
// Runs `layer1-diff.mjs term-variants-audit` on small synthetic dumps and audit data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { intendedChangesAudit } from '../../centralize-term-forms/make-intended-changes-audit.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const AXIOMS = 'definitions.gyuru.terms.ring-axioms'
const MIDDLE = 'definitions.alap.remarks.alap-megjegyzes.terms.law-of-excluded-middle'
const FILE = 'knowledge-base/t.yaml'

const link = (text, target = AXIOMS) => ({ kind: 'link', text, target, href: `/hu/${target}`, kbHref: `/hu/kb/${target}` })
const ref = (...segments) => {
  const parts = segments.map((s) => (typeof s === 'string' ? { kind: 'text', text: s } : s))
  return { targets: [...new Set(parts.filter((s) => s.kind === 'link').map((s) => s.target))], segments: parts }
}
const termEntries = (word) => ({
  glossaryOrder: [`${word} | gyuru | ring-axioms`, 'zárt | gyuru | closed'],
  'glossaryRows /hu/gyuru#ring-axioms': [{ name: word, canonical: word, isCanonical: true, termKey: 'ring-axioms' }],
  'termPanelTitle definition:gyuru ring-axioms': [word],
  'definedTerm definition:gyuru ring-axioms': [{ name: word, alternateName: null }],
})

function dump(parts, owners = {}) {
  const refs = {}
  let marked = '', n = 0
  for (const part of parts) {
    if (typeof part === 'string') { marked += part; continue }
    refs[`ref ${FILE}#${n++}`] = part
    marked += part.segments.map((s) => (s.kind === 'link' ? `⟦${s.text}⟧` : s.text)).join('')
  }
  const file = { owner: 'theorems:theorems.t', occurrences: n, declared: [], unused: [], reused: [], inOrder: true, marked: [marked], shown: [marked] }
  return { refs, files: { [FILE]: file }, owners: { ...termEntries('gyűrűaxiómák'), ...owners }, problems: [], registry: {} }
}

// The review and answers of a term whose plural default and cut-off stem merge into the lemma.
const AXIOMS_REVIEW = {
  file: 'content/knowledge-base/gyuru/definitions/gyuru.yaml',
  term: 'ring-axioms',
  variants: { gyuruaxiomak: { word: 'gyűrűaxiómák', default: true }, gyuruaxiom: { word: 'gyűrűaxióm', cases: { poss: 'gyűrűaxióm + a' } } },
  proposal: { default: 'gyuruaxioma', variants: { gyuruaxioma: { canonical: 'gyűrűaxióma', merges: ['gyuruaxiomak', 'gyuruaxiom'], cases: { pl: { base: 'gyűrűaxiómá', suffix: 'k' } } } } },
  references: [{ file: `content/${FILE}`, reference: 1, display: 'term-label-poss', variant: 'gyuruaxiom', to: { display: 'term-label' } }],
}
const MIDDLE_REVIEW = {
  file: 'content/knowledge-base/alap/remarks/alap-megjegyzes.yaml',
  term: 'law-of-excluded-middle',
  variants: { elv: { word: 'kizárt harmadik elve', default: true }, elvenek: { word: '"kizárt harmadik elvének"' } },
  proposal: { variants: {} },
  references: [],
}
const answer = (a, proposal) => ({ answer: a, ...(proposal ? { proposal } : {}) })
const MIDDLE_ANSWER = answer('change', { wrap: '"', article: 'a', variants: { elv: { canonical: 'kizárt harmadik elve', word: { elvenek: 'dat' }, cases: { dat: { base: 'kizárt harmadik elvé', suffix: 'nek' } } } } })

function run(base, cand, { flagged = [AXIOMS_REVIEW], terms = { 'definitions.gyuru.terms.ring-axioms': answer('accept') }, decisions = {}, editManifest } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'term-variants-audit-'))
  fs.writeFileSync(path.join(dir, 'audit-term-variants.review.yaml'), JSON.stringify({ flagged, dismissed: [] }))
  fs.writeFileSync(path.join(dir, 'audit-term-variants.answers.json'), JSON.stringify({ decisions: { 'link-base': 'lemma', ...decisions }, terms }))
  const { changes, problems } = intendedChangesAudit(dir)
  assert.deepEqual(problems, [])
  editManifest?.(changes)
  const files = Object.fromEntries(['base', 'cand', 'manifest'].map((k) => [k, path.join(dir, `${k}.json`)]))
  fs.writeFileSync(files.base, JSON.stringify(base))
  fs.writeFileSync(files.cand, JSON.stringify(cand))
  fs.writeFileSync(files.manifest, JSON.stringify(changes))
  const reportFile = path.join(dir, 'report.json')
  const result = spawnSync(process.execPath, [path.join(here, 'layer1-diff.mjs'), files.base, files.cand, 'term-variants-audit', files.manifest, reportFile], {
    env: { ...process.env, CONTENT_SCRIPTS: dir },
    encoding: 'utf8',
  })
  const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
  fs.rmSync(dir, { recursive: true })
  return { passed: result.status === 0, intended: report.intended.map((x) => x.what), unexpected: report.unexpected.map((x) => x.what), changes, report }
}
const assertPasses = (r, ...intended) => {
  assert.deepEqual(r.unexpected, [])
  assert.ok(r.passed)
  for (const what of intended) assert.ok(r.intended.includes(what), `expected intended '${what}', got ${JSON.stringify(r.intended)}`)
}
const assertFails = (r, ...unexpected) => {
  assert.ok(!r.passed)
  for (const what of unexpected) assert.ok(r.unexpected.includes(what), `expected unexpected '${what}', got ${JSON.stringify(r.unexpected)}`)
}

const axiomsBase = (owners) => dump(['Teljesülnek a ', ref(link('gyűrűaxiómák')), ', és minden ', ref(link('gyűrűaxióm'), 'a'), ' igaz.'], owners)
const axiomsCand = (owners = termEntries('gyűrűaxióma')) => dump(['Teljesülnek a ', ref(link('gyűrűaxiómá'), 'k'), ', és minden ', ref(link('gyűrűaxióma')), ' igaz.'], owners)

test('the generator lists the new headword and the link that grows out of a cut-off stem', () => {
  const { changes } = run(axiomsBase(), axiomsCand())
  assert.deepEqual(changes.headwords, [{ term: 'definitions.gyuru.terms.ring-axioms', before: 'gyűrűaxiómák', after: 'gyűrűaxióma' }])
  assert.deepEqual(changes.linkGrowths, [{ target: 'definitions.gyuru.terms.ring-axioms', linkText: '[gyűrűaxióm]a', words: ['gyűrűaxióma'], refs: 1 }])
})

test('an accepted merge passes: shorter links, a link that covers the cut-off word, and the new headword', () => {
  assertPasses(run(axiomsBase(), axiomsCand()),
    'link boundary moves: the ending follows the link', 'link grows over the letters after it to a variant word', 'a merge changes a word the glossary shows')
})

test('a glossary word the answers do not change fails', () => {
  assertFails(run(axiomsBase(), axiomsCand({ ...termEntries('gyűrűaxióma'), 'termPanelTitle definition:gyuru ring-axioms': ['gyűrűaxiómá'] })), 'term panel title differs')
})

test('a listed headword the candidate does not show fails', () => {
  assertFails(run(axiomsBase(), axiomsCand(termEntries('gyűrűaxiómák'))), 'intended entry not produced')
})

test('a rejected term lists nothing, so its changes fail', () => {
  const r = run(axiomsBase(), axiomsCand(), { terms: { 'definitions.gyuru.terms.ring-axioms': answer('reject') } })
  assert.deepEqual(r.changes.headwords, [])
  assertFails(r, 'link boundary changes outside the rules', 'term panel title differs')
})

test('a manifest that is not what the generator writes fails', () => {
  assertFails(run(axiomsBase(), axiomsCand(), { editManifest: (c) => c.headwords.pop() }), 'the intended changes are not what make-intended-changes-audit.mjs writes from CONTENT_SCRIPTS')
})

const middleRun = (base, cand) => run(dump(base), dump(cand), { flagged: [MIDDLE_REVIEW], terms: { 'remarks.alap-megjegyzes.terms.law-of-excluded-middle': MIDDLE_ANSWER } })

test('quotes that move out of the link into the text pass, with the article the reference rendered', () => {
  assertPasses(middleRun(
    ['szereplő ', ref(link('"kizárt harmadik elvének"', MIDDLE)), '. Ami ellentmond ', ref('a ', link('"kizárt harmadik elvének"', MIDDLE)), '.'],
    ['szereplő "', ref(link('kizárt harmadik elvé', MIDDLE), 'nek'), '". Ami ellentmond a "', ref(link('kizárt harmadik elvé', MIDDLE), 'nek'), '".'],
  ), 'quotes move out of the link into the text', 'the article moves out of the reference with the quotes')
})

test('a quoted reference of a listed term that keeps its quotes in the link fails', () => {
  assertFails(middleRun(
    ['szereplő ', ref(link('"kizárt harmadik elvének"', MIDDLE)), '. Lásd ', ref(link('"kizárt harmadik elvének"', MIDDLE)), '.'],
    ['szereplő "', ref(link('kizárt harmadik elvé', MIDDLE), 'nek'), '". Lásd ', ref(link('"kizárt harmadik elvé', MIDDLE), 'nek"'), '.'],
  ), 'listed quote move renders otherwise', 'intended entry not produced')
})

test('quotes that leave the page text fail', () => {
  assertFails(middleRun(
    ['szereplő ', ref(link('"kizárt harmadik elvének"', MIDDLE)), '.'],
    ['szereplő ', ref(link('kizárt harmadik elvé', MIDDLE), 'nek'), '.'],
  ), 'page text differs outside the listed fixes')
})

test('a fix the review chose is listed, and one it left is not', () => {
  const review = { ...AXIOMS_REVIEW, fixes: [{ variant: 'gyuruaxiomak', case: 'del', written: 'gyűrűaxiómákról', fix: 'gyűrűaxiómákról', references: [`content/${FILE}#3`] }] }
  const chosen = run(axiomsBase(), axiomsCand(), { flagged: [review], decisions: { 'fix-definitions.gyuru.terms.ring-axioms-gyuruaxiomak-del': 'fix' } })
  assert.deepEqual(chosen.changes.fixes, [{ file: FILE, reference: 3, written: 'gyűrűaxiómákról', fix: 'gyűrűaxiómákról' }])
  const left = run(axiomsBase(), axiomsCand(), { flagged: [review], decisions: { 'fix-definitions.gyuru.terms.ring-axioms-gyuruaxiomak-del': 'keep' } })
  assert.deepEqual(left.changes.fixes, [])
})
