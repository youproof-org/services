// node --test term-forms-4b.test.mjs
// Runs `layer1-diff.mjs term-forms-4b` on small synthetic dumps and content data.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { intendedChanges4b } from '../../centralize-term-forms/make-intended-changes-4b.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const KONGRUENCIA = 'definitions.kongruencia.terms.congruence'
const HALMAZ = 'definitions.halmaz.terms.set'
const MARADEKOSZTALY = 'theorems.maradekosztalyok.terms.residue-class'
const GENERALT = 'theorems.generalt-ideal.terms.generated-ideal'
const IDEAL = 'definitions.ideal.terms.ideal'
const FILE = 'knowledge-base/t.yaml'
const SOURCE = 'theorems.t'

const link = (text, target = KONGRUENCIA) => ({ kind: 'link', text, target, href: `/hu/${target}`, kbHref: `/hu/kb/${target}` })
const ref = (...segments) => {
  const parts = segments.map((s) => (typeof s === 'string' ? { kind: 'text', text: s } : s))
  return { targets: [...new Set(parts.filter((s) => s.kind === 'link').map((s) => s.target))], segments: parts }
}
// A reference that starts a sentence, which the dump's shown text capitalizes as the site does.
const opening = (r) => ({ ...r, opensSentence: true })
const TERM_ENTRIES = {
  glossaryOrder: ['kongruencia | t | congruence'],
  'glossaryRows /hu/t#congruence': [{ name: 'kongruencia' }],
  'termPanelTitle theorem:t congruence': ['kongruencia'],
  'definedTerm theorem:t congruence': [{ name: 'kongruencia', alternateName: null }],
}

// parts: body text as strings, references as ref(...); one block per file.
function dump(parts, owners = {}) {
  const refs = {}
  let marked = '', shown = '', n = 0
  for (const part of parts) {
    if (typeof part === 'string') { marked += part; shown += part; continue }
    const { opensSentence, ...occurrence } = part
    refs[`ref ${FILE}#${n++}`] = occurrence
    const text = occurrence.segments.map((s) => (s.kind === 'link' ? `⟦${s.text}⟧` : s.text)).join('')
    marked += text
    shown += opensSentence ? text.replace(/^([\s⟦]*)(\S)/u, (_, lead, ch) => lead + ch.toUpperCase()) : text
  }
  const file = { owner: `theorems:${SOURCE}`, occurrences: n, declared: [], unused: [], reused: [], inOrder: true, marked: [marked], shown: [shown] }
  return { refs, files: { [FILE]: file }, owners: { ...TERM_ENTRIES, ...owners }, problems: [], registry: {} }
}

function run(base, cand, { fixes = [], variants = {}, editManifest } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'term-forms-4b-'))
  fs.writeFileSync(path.join(dir, 'migrate-term-forms.fixes.yaml'), JSON.stringify(fixes))
  fs.writeFileSync(path.join(dir, 'migrate-term-forms.variants.yaml'), JSON.stringify(variants))
  const { changes, problems } = intendedChanges4b(dir)
  assert.deepEqual(problems, [])
  editManifest?.(changes)
  const files = Object.fromEntries(['base', 'cand', 'manifest'].map((k) => [k, path.join(dir, `${k}.json`)]))
  fs.writeFileSync(files.base, JSON.stringify(base))
  fs.writeFileSync(files.cand, JSON.stringify(cand))
  fs.writeFileSync(files.manifest, JSON.stringify(changes))
  const reportFile = path.join(dir, 'report.json')
  const result = spawnSync(process.execPath, [path.join(here, 'layer1-diff.mjs'), files.base, files.cand, 'term-forms-4b', files.manifest, reportFile], {
    env: { ...process.env, CONTENT_SCRIPTS: dir },
    encoding: 'utf8',
  })
  const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'))
  fs.rmSync(dir, { recursive: true })
  return { passed: result.status === 0, intended: report.intended.map((x) => x.what), unexpected: report.unexpected.map((x) => x.what), report }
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

const fix = (reference, written, fixed) => ({ file: `content/${FILE}`, reference, written, fix: fixed })
const variantRows = (target, rows) => ({ [target]: { default: 'v', variants: { v: { canonical: 'v' } }, review: rows } })

test('identical dumps pass', () => {
  const d = dump(['A ', ref(link('kongruencia')), ' teljesül.'])
  assertPasses(run(d, d))
})

test('a link that shrinks to the base, with the ending after it, is a boundary move', () => {
  const base = dump(['Nézzük a ', ref(link('kongruenciát')), ' most.'])
  const cand = dump(['Nézzük a ', ref(link('kongruenciá'), 't'), ' most.'])
  assertPasses(run(base, cand), 'link boundary moves: the ending follows the link')
})

test('a link that shrinks by a whole word is not a boundary move', () => {
  const base = dump(['Az ', ref(link('egész számok')), ' halmaza.'])
  const cand = dump(['Az ', ref(link('egész'), ' számok'), ' halmaza.'])
  assertFails(run(base, cand), 'link boundary changes outside the rules')
})

test('a link that grows fails', () => {
  const base = dump(['A ', ref(link('kongruenciá'), 't'), ' most.'])
  const cand = dump(['A ', ref(link('kongruenciát')), ' most.'])
  assertFails(run(base, cand), 'link boundary changes outside the rules')
})

test('an unlisted text change fails', () => {
  const base = dump(['A ', ref(link('kongruencia')), ' teljesül.'])
  const cand = dump(['A ', ref(link('kongruencia')), ' teljesült.'])
  assertFails(run(base, cand), 'page text differs outside the listed fixes')
})

test('a listed typo fix that spans the link and the letters after the token passes', () => {
  const base = dump(['Vegyük a ', ref(link('halmaz', HALMAZ)), 'ot most.'])
  const cand = dump(['Vegyük a ', ref(link('halmaz', HALMAZ), 't'), ' most.'])
  assertPasses(run(base, cand, { fixes: [fix(0, 'halmazot', 'halmazt')] }), 'listed typo fix')
})

test('a listed typo fix the candidate does not make fails', () => {
  const base = dump(['Vegyük a ', ref(link('halmaz', HALMAZ)), 'ot most.'])
  assertFails(run(base, base, { fixes: [fix(0, 'halmazot', 'halmazt')] }), 'listed fix not produced', 'intended entry not produced')
})

test('a typo fix whose written word is not at its reference fails', () => {
  const base = dump(['Vegyük a ', ref(link('halmaz', HALMAZ)), 'ok most.'])
  const cand = dump(['Vegyük a ', ref(link('halmaz', HALMAZ), 't'), ' most.'])
  assertFails(run(base, cand, { fixes: [fix(0, 'halmazot', 'halmazt')] }), 'fix written is not at its reference in the base')
})

test('a link text fix from the variants file applies to every reference with that text', () => {
  const variants = variantRows(KONGRUENCIA, { kongurenciát: { variant: 'v', refs: 2, fix: 'kongruenciát' } })
  const base = dump([ref(link('kongurenciát')), ' és ', ref(link('kongurenciát')), '.'])
  const cand = dump([ref(link('kongruenciá'), 't'), ' és ', ref(link('kongruenciá'), 't'), '.'])
  const r = run(base, cand, { variants })
  assertPasses(r, 'listed typo fix')
  assert.equal(r.intended.filter((x) => x === 'listed typo fix').length, 2)
})

test('a link text fix with a refs count the base does not have fails', () => {
  const variants = variantRows(KONGRUENCIA, { kongurenciát: { variant: 'v', refs: 3, fix: 'kongruenciát' } })
  const base = dump([ref(link('kongurenciát')), '.'])
  const cand = dump([ref(link('kongruenciá'), 't'), '.'])
  assertFails(run(base, cand, { variants }), 'intended entry not produced')
})

test('a parameter that moves out before the link passes', () => {
  const variants = variantRows(MARADEKOSZTALY, { 'modulo $p$ maradékosztályban': { variant: 'v', refs: 1, math: 'parameter', outside: 'modulo $p$' } })
  const base = dump(['Az ', ref(link('modulo $p$ maradékosztályban', MARADEKOSZTALY)), ' van.'])
  const cand = dump(['Az modulo $p$ ', ref(link('maradékosztály', MARADEKOSZTALY), 'ban'), ' van.'])
  assertPasses(run(base, cand, { variants }), 'parameter moves out of the link')
})

test('a parameter that moves out after the link and its ending passes', () => {
  const variants = variantRows(KONGRUENCIA, { 'kongruensek modulo $m$': { variant: 'v', refs: 1, math: 'parameter', outside: 'modulo $m$' } })
  const base = dump(['Ezek ', ref(link('kongruensek modulo $m$')), '.'])
  const cand = dump(['Ezek ', ref(link('kongruens'), 'ek'), ' modulo $m$.'])
  assertPasses(run(base, cand, { variants }), 'parameter moves out of the link')
})

test('a listed parameter that stays in the link fails', () => {
  const variants = variantRows(MARADEKOSZTALY, { 'modulo $p$ maradékosztály': { variant: 'v', refs: 1, math: 'parameter', outside: 'modulo $p$' } })
  const base = dump(['A ', ref(link('modulo $p$ maradékosztály', MARADEKOSZTALY)), '.'])
  assertFails(run(base, base, { variants }), 'listed parameter move not produced', 'intended entry not produced')
})

test('a parameter cut at the wrong place fails', () => {
  const variants = variantRows(MARADEKOSZTALY, { 'modulo $p$ maradékosztály': { variant: 'v', refs: 1, math: 'parameter', outside: 'modulo $p$' } })
  const base = dump(['A ', ref(link('modulo $p$ maradékosztály', MARADEKOSZTALY)), '.'])
  const cand = dump(['A modulo ', ref(link('$p$ maradékosztály', MARADEKOSZTALY)), '.'])
  assertFails(run(base, cand, { variants }), 'listed parameter move renders otherwise')
})

test('a parameter move on a row the variants file does not list fails', () => {
  const base = dump(['A ', ref(link('modulo $p$ maradékosztály', MARADEKOSZTALY)), '.'])
  const cand = dump(['A modulo $p$ ', ref(link('maradékosztály', MARADEKOSZTALY)), '.'])
  assertFails(run(base, cand), 'link boundary changes outside the rules')
})

const SPLIT = { file: `content/${FILE}`, reference: 0, written: 'generált $I$ ideál', split: '[0] $I$ [1]', references: [{ target: GENERALT, variant: 'generalt' }, { target: IDEAL }] }
const splitBacklinks = { [`backlinks definitions.ideal *`]: [{ fqn: SOURCE, title: 't', count: 1, children: [] }], [`backlinks definitions.ideal ${IDEAL}`]: [{ fqn: SOURCE, title: 't', count: 1, children: [] }] }

test('a reference split into two links passes, with the backlinks of its new target', () => {
  const base = dump(['A ', ref(link('generált $I$ ideál', GENERALT)), ' elemei.'])
  const cand = dump(['A ', ref(link('generált', GENERALT)), ' $I$ ', ref(link('ideál', IDEAL)), ' elemei.'], splitBacklinks)
  assertPasses(run(base, cand, { fixes: [SPLIT] }), 'reference split into two', 'backlinks follow a split reference')
})

test('a split whose links do not keep to the pattern fails', () => {
  const base = dump(['A ', ref(link('generált $I$ ideál', GENERALT)), ' elemei.'])
  const cand = dump(['A ', ref(link('generált $I$', GENERALT)), ' ', ref(link('ideál', IDEAL)), ' elemei.'], splitBacklinks)
  assertFails(run(base, cand, { fixes: [SPLIT] }), 'split links do not follow the pattern')
})

test('a split with a wrong target fails', () => {
  const base = dump(['A ', ref(link('generált $I$ ideál', GENERALT)), ' elemei.'])
  const cand = dump(['A ', ref(link('generált', GENERALT)), ' $I$ ', ref(link('ideál', HALMAZ)), ' elemei.'])
  assertFails(run(base, cand, { fixes: [SPLIT] }), 'split references have other targets')
})

test('a split adds its new target to the reference panels and the structured data citations', () => {
  const owners = (panels, citations) => ({
    'referencePanels theorem:t': panels,
    'structuredData theorem:t': { '@graph': [{ '@type': 'WebPage', description: 'A generált $I$ ideál elemei.' }, { '@type': 'CreativeWork', citation: citations.map((h) => ({ '@id': `https://youproof.org${h}` })) }] },
  })
  const base = dump(['A ', ref(link('generált $I$ ideál', GENERALT)), ' elemei.'], owners([`/hu/${GENERALT}`], [`/hu/${GENERALT}`]))
  const cand = dump(['A ', ref(link('generált', GENERALT)), ' $I$ ', ref(link('ideál', IDEAL)), ' elemei.'], {
    ...splitBacklinks,
    ...owners([`/hu/${GENERALT}`, `/hu/${IDEAL}`], [`/hu/${GENERALT}`, `/hu/${IDEAL}`]),
  })
  assertPasses(run(base, cand, { fixes: [SPLIT] }), 'reference panels gain a split reference\'s new target', 'structured data follows a typo fix or a split reference')
})

test('a reference panel that a split does not explain fails', () => {
  const base = dump(['A ', ref(link('generált $I$ ideál', GENERALT)), ' elemei.'], { 'referencePanels theorem:t': [`/hu/${GENERALT}`] })
  const cand = dump(['A ', ref(link('generált', GENERALT)), ' $I$ ', ref(link('ideál', IDEAL)), ' elemei.'], {
    ...splitBacklinks,
    'referencePanels theorem:t': [`/hu/${GENERALT}`, `/hu/${HALMAZ}`],
  })
  assertFails(run(base, cand, { fixes: [SPLIT] }), 'entry differs')
})

test('a split the candidate does not make fails', () => {
  const base = dump(['A ', ref(link('generált $I$ ideál', GENERALT)), ' elemei.'])
  assertFails(run(base, base, { fixes: [SPLIT] }), 'occurrence count is not the base count plus the splits', 'intended entry not produced')
})

test('an article that moves into the reference passes', () => {
  const base = dump(['Tekintsük az ', ref(link('ideál', IDEAL)), 't.'])
  const cand = dump(['Tekintsük ', ref('az ', link('ideál', IDEAL), 't'), '.'])
  assertPasses(run(base, cand), 'article moves into the reference')
})

test('other text that moves into the reference fails', () => {
  const base = dump(['Tekintsük az ', ref(link('ideál', IDEAL)), '.'])
  const cand = dump(['Tekintsük', ref(' az ', link('ideál', IDEAL)), '.'])
  assertFails(run(base, cand), 'the text a reference renders before its link changes')
})

test('a term panel title that differs fails', () => {
  const d = dump(['A ', ref(link('kongruencia')), '.'])
  const cand = dump(['A ', ref(link('kongruencia')), '.'], { 'termPanelTitle theorem:t congruence': ['kongurencia'] })
  assertFails(run(d, cand), 'term panel title differs')
})

test('a structured data description follows a typo fix', () => {
  const sd = (description) => ({ 'structuredData theorem:t': { '@graph': [{ '@type': 'WebPage', description }, { '@type': 'CreativeWork' }] } })
  const base = dump(['Vegyük a ', ref(link('halmaz', HALMAZ)), 'ot most.'], sd('Vegyük a halmazot most.'))
  const cand = dump(['Vegyük a ', ref(link('halmaz', HALMAZ), 't'), ' most.'], sd('Vegyük a halmazt most.'))
  assertPasses(run(base, cand, { fixes: [fix(0, 'halmazot', 'halmazt')] }), 'structured data follows a typo fix or a split reference')
})

test('a structured data description that changes without a fix fails', () => {
  const sd = (description) => ({ 'structuredData theorem:t': { '@graph': [{ '@type': 'WebPage', description }] } })
  const base = dump(['A ', ref(link('kongruencia')), '.'], sd('A kongruencia.'))
  const cand = dump(['A ', ref(link('kongruencia')), '.'], sd('A kongurencia.'))
  assertFails(run(base, cand), 'entry differs')
})

test('an intended-changes file that is not what the content data generates fails', () => {
  const d = dump(['Vegyük a ', ref(link('halmaz', HALMAZ)), 'ot most.'])
  const r = run(d, d, { editManifest: (changes) => changes.fixes.push({ file: FILE, reference: 0, written: 'halmazot', fix: 'halmazt' }) })
  assertFails(r, 'the intended changes are not what make-intended-changes-4b.mjs writes from CONTENT_SCRIPTS')
})

test('the generator rejects an entry that is still to decide', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'term-forms-4b-'))
  fs.writeFileSync(path.join(dir, 'migrate-term-forms.fixes.yaml'), JSON.stringify([{ ...fix(0, 'halmazot', 'halmazt'), todo: 'check' }]))
  fs.writeFileSync(path.join(dir, 'migrate-term-forms.variants.yaml'), '{}')
  const { problems } = intendedChanges4b(dir)
  fs.rmSync(dir, { recursive: true })
  assert.equal(problems.length, 1)
})

const article = (reference, written, fixed) => ({ file: `content/${FILE}`, reference, written, article: fixed })
const OSSZEADAS = 'definitions.osszeadas.terms.addition'

test('a capital article that moves into a reference starting the sentence passes', () => {
  const base = dump(['A ', ref(link('kongruencia')), ' teljesül.'])
  const cand = dump([opening(ref('a ', link('kongruencia'))), ' teljesül.'])
  assertPasses(run(base, cand), 'article moves into the reference')
})

test('a capital article that moves into a reference starting no sentence fails', () => {
  const base = dump(['***Tétel:*** A ', ref(link('kongruencia')), ' teljesül.'])
  const cand = dump(['***Tétel:*** ', ref('a ', link('kongruencia')), ' teljesül.'])
  assertFails(run(base, cand), 'page text differs outside the listed fixes')
})

test('a listed article fix passes', () => {
  const base = dump(['tartja a ', ref(link('összeadás', OSSZEADAS)), 't.'])
  const cand = dump(['tartja ', ref('az ', link('összeadás', OSSZEADAS), 't'), '.'])
  assertPasses(run(base, cand, { fixes: [article(0, 'a összeadást', 'az')] }), 'listed article fix')
})

test('a listed article that the candidate capitalizes at a sentence start passes', () => {
  const base = dump(['az ', ref(link('egység')), ' kiszámítása'])
  const cand = dump([opening(ref('az ', link('egység'))), ' kiszámítása'])
  assertPasses(run(base, cand, { fixes: [article(0, 'az egység', 'az')] }), 'listed article fix')
})

test('a listed article fix the candidate does not make fails', () => {
  const base = dump(['tartja a ', ref(link('összeadás', OSSZEADAS)), 't.'])
  const cand = dump(['tartja ', ref('a ', link('összeadás', OSSZEADAS), 't'), '.'])
  assertFails(run(base, cand, { fixes: [article(0, 'a összeadást', 'az')] }), 'intended entry not produced')
})

test('an article kept in the text lists no change', () => {
  const d = dump(['így az ', ref(link('reflexív')), '.'])
  const r = run(d, d, { fixes: [article(0, 'az reflexív', 'text')] })
  assertPasses(r)
  assert.deepEqual(r.report.intended, [])
})

test('the generator rejects an article entry whose written does not start with the article', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'term-forms-4b-'))
  fs.writeFileSync(path.join(dir, 'migrate-term-forms.fixes.yaml'), JSON.stringify([article(0, 'összeadást', 'az')]))
  fs.writeFileSync(path.join(dir, 'migrate-term-forms.variants.yaml'), '{}')
  const { problems } = intendedChanges4b(dir)
  fs.rmSync(dir, { recursive: true })
  assert.equal(problems.length, 1)
})

const HATVANY = 'definitions.hatvany.terms.power'
const derivedVariants = { [HATVANY]: { default: 'hatvany', variants: { hatvany: { canonical: 'hatvány' }, hatvanyozas: { canonical: 'hatványozás' } }, exact: { hatvány: { variant: 'hatvany', refs: 2, derived: ['hatvanyozas'] } } } }

test('a link that grows over the letters after it to a derived variant passes', () => {
  const base = dump(['A ', ref(link('hatvány', HATVANY)), 'ozás és a ', ref(link('hatvány', HATVANY)), 'a.'])
  const cand = dump(['A ', ref(link('hatványozás', HATVANY)), ' és a ', ref(link('hatvány', HATVANY)), 'a.'])
  assertPasses(run(base, cand, { variants: derivedVariants }), 'link grows over the letters after it to a variant word')
})

test('a link that grows to a word no variant has fails', () => {
  const base = dump(['A ', ref(link('hatvány', HATVANY)), 'ozó.'])
  const cand = dump(['A ', ref(link('hatványozó', HATVANY)), '.'])
  assertFails(run(base, cand, { variants: derivedVariants }), 'link boundary changes outside the rules', 'intended entry not produced')
})

test('a link that grows to its own variant word passes for every reference of the row', () => {
  const variants = { [KONGRUENCIA]: { default: 'v', variants: { v: { canonical: 'v' }, megoldasszamra: { canonical: 'megoldásszámra' } }, review: { '[megoldásszám]ra': { variant: 'megoldasszamra', refs: 1 } } } }
  const base = dump(['Ez a ', ref(link('megoldásszám'), 'ra'), ' vonatkozik.'])
  const cand = dump(['Ez a ', ref(link('megoldásszámra')), ' vonatkozik.'])
  assertPasses(run(base, cand, { variants }), 'link grows over the letters after it to a variant word')
})

test('a split adds its new target to the reference panel titles', () => {
  const titles = (targets) => ({ 'referencePanelTitles theorem:t': targets.map((t) => ({ target: `/hu/kb/${t}`, fqn: t, title: t })) })
  const base = dump(['A ', ref(link('generált $I$ ideál', GENERALT)), ' elemei.'], titles([GENERALT]))
  const cand = dump(['A ', ref(link('generált', GENERALT)), ' $I$ ', ref(link('ideál', IDEAL)), ' elemei.'], { ...splitBacklinks, ...titles([GENERALT, IDEAL]) })
  assertPasses(run(base, cand, { fixes: [SPLIT] }), 'reference panels gain a split reference\'s new target')
})
