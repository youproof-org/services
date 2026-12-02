// node make-intended-changes.mjs <base layer1 dump> <dry-run.json> <out.json>
// Writes the intended changes of the claim noun migration for `layer1-diff.mjs claim-nouns`.
// The dry run of scripts/migrate-claim-labels.mjs (content repo) names each place and writes
// its renders symbolically; the base dump supplies the text as it renders today. Every
// `after` here is an expectation the diff checks against the candidate's real renders.
import fs from 'node:fs'
const [baseFile, dryRunFile, outFile] = process.argv.slice(2)
const base = JSON.parse(fs.readFileSync(baseFile, 'utf8'))
const dry = JSON.parse(fs.readFileSync(dryRunFile, 'utf8'))
const fail = (why) => { throw new Error(why) }

const rel = (f) => f.replace(/^content\//, '')
const withoutEmptyText = (o) => ({ ...o, segments: o.segments.filter((s) => s.kind === 'link' || s.text !== '') })
const markedOf = (o) => o.segments.map((s) => (s.kind === 'link' ? `[${s.text}]` : s.text)).join('')
const occurrence = (file, n) => {
  const o = base.refs[`ref ${file}#${n}`]
  if (!o) fail(`${file}#${n}: no such occurrence in the base`)
  return withoutEmptyText(o)
}
const collapse = (s) => s.replace(/\s+/g, ' ')

// A file's text cut at its occurrences: text[0], occ 0, text[1], …, text[n].
function pieces(file) {
  const f = base.files[file] ?? fail(`${file}: not in the base`)
  const text = f.marked.join('\n¶\n')
  const texts = []
  let at = 0
  for (let i = 0; i < f.occurrences; i++) {
    const m = occurrence(file, i).segments.map((s) => (s.kind === 'link' ? `⟦${s.text}⟧` : s.text)).join('')
    const k = text.indexOf(m, at)
    if (k === -1) fail(`${file}#${i}: occurrence not found in the text`)
    texts.push(text.slice(at, k))
    at = k + m.length
  }
  texts.push(text.slice(at))
  return texts
}

// The edit the dry run makes to its symbolic rendering, applied to the concrete one.
function applySymbolicEdit(concrete, before, after, where) {
  let p = 0
  while (p < before.length && before[p] === after[p]) p++
  let eb = before.length, ea = after.length
  while (eb > p && ea > p && before[eb - 1] === after[ea - 1]) { eb--; ea-- }
  // Widen to whole words, so the edit names the noun it replaces.
  while (p > 0 && /[\p{L}-]/u.test(before[p - 1])) p--
  while (eb < before.length && /[\p{L}]/u.test(before[eb]) && /[\p{L}]/u.test(after[ea])) { eb++; ea++ }
  const oldMid = before.slice(p, eb), newMid = after.slice(p, ea), suffix = before.slice(eb)
  if (suffix.includes('⟨')) fail(`${where}: the edit is not at the end of the rendering`)
  if (!concrete.endsWith(oldMid + suffix)) fail(`${where}: '${concrete}' does not end with '${oldMid + suffix}'`)
  return concrete.slice(0, concrete.length - oldMid.length - suffix.length) + newMid + suffix
}

const references = []
const addReference = (kind, row, extra = {}) => {
  const [file, n] = rel(row.reference).split('#')
  const occ = occurrence(file, Number(n))
  const before = markedOf(occ)
  const after = applySymbolicEdit(before, row.before, row.after, row.reference)
  if (before === after) fail(`${row.reference}: no change`)
  references.push({ kind, file, position: Number(n), targets: occ.targets, before, after, ...extra })
}
for (const m of dry.minority) addReference('noun', m, { change: m.change })
for (const m of dry.boundaryMoves) addReference('boundary', m, { template: m.to })
for (const m of dry.swaps) addReference('template swap', m, { row: 9, template: m.to })

// Text edits the manual review made around the minority references. Each lies in the text
// between two references, so it is matched there.
const textEdits = [
  { file: 'knowledge-base/absztrakt-algebra/csoportelmelet/proofs/reszcsoportok-es-normalosztok-kepe-es-teljes-inverz-kepe-bizonyitas.yaml', before: 'feltételeit fogjuk ellenőrizni', after: 'tulajdonságait fogjuk ellenőrizni', reason: 'the theorem\'s claims are now called properties' },
  { file: 'knowledge-base/absztrakt-algebra/csoportelmelet/proofs/reszcsoportok-es-normalosztok-kepe-es-teljes-inverz-kepe-bizonyitas.yaml', before: 'Teljesül mindhárom feltétel', after: 'Teljesül mindhárom tulajdonság', reason: 'the theorem\'s claims are now called properties' },
  { file: 'knowledge-base/szamrendszerek/termeszetes-szamok/proofs/peano-szamossag-bizonyitas.yaml', before: 'A $0$-tól a ', after: 'A $0$-tól ', reason: 'removes the article doubled before the reference, which writes its own' },
]
for (const e of textEdits) {
  const hits = pieces(e.file).map(collapse).filter((t) => t.includes(e.before))
  if (hits.length !== 1 || hits[0].split(e.before).length !== 2) fail(`${e.file}: '${e.before}' is not in exactly one place of the text between references`)
}

// Chain places: the base text from the place's first occurrence to its last, and what the one
// list item renders. Symbols in the dry run's renders take their values from the base span.
const tokensOf = (s) => {
  const out = []
  let depth = 0, start = -1
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '⟨') { if (depth++ === 0) start = i }
    else if (s[i] === '⟩' && --depth === 0) out.push([start, i + 1])
  }
  return out
}
function span(file, first, count) {
  const texts = pieces(file)
  let s = ''
  for (let i = first; i < first + count; i++) {
    if (i > first) s += texts[i]
    s += markedOf(occurrence(file, i))
  }
  return collapse(s).replace(/[⟦]/g, '[').replace(/[⟧]/g, ']')
}
function concretize(symbolicBefore, concreteBefore, symbolic, where) {
  const toks = tokensOf(symbolicBefore)
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  let re = '^', at = 0
  for (const [a, b] of toks) { re += esc(symbolicBefore.slice(at, a)) + '(.+?)'; at = b }
  re += esc(symbolicBefore.slice(at)) + '$'
  const m = concreteBefore.match(new RegExp(re, 'u')) ?? fail(`${where}: the dry run's before does not match the base '${concreteBefore}'`)
  const values = new Map(toks.map(([a, b], i) => [symbolicBefore.slice(a, b), m[i + 1]]))
  let out = '', from = 0
  for (const [a, b] of tokensOf(symbolic)) {
    const v = values.get(symbolic.slice(a, b)) ?? fail(`${where}: ${symbolic.slice(a, b)} has no value in the base`)
    out += symbolic.slice(from, a) + v
    from = b
  }
  return out + symbolic.slice(from)
}
const ROWS = {
  'abszolutertek-euklideszi-norma-bizonyitas.yaml': [1, 2],
  '05-kongruenciak.yaml': [3],
  'csoportelem-rendjere-vonatkozo-osszefuggesek-bizonyitas.yaml': [4],
  'normalosztok-es-csoporthomomorfizmusok-bizonyitas.yaml': [5],
  '08-de-hogy-jon-ide-a-kriptografia.yaml': [6],
}
const KEEPS_TEXT = new Set([3, 6])
const places = []
const seenInFile = new Map()
// The dry run gives a place's item in the file as converted so far, so an earlier place in the
// same file that merged k items into one moves it k - 1 back from the base position.
const mergedBefore = new Map()
for (const p of dry.places) {
  const name = p.file.split('/').pop()
  const k = seenInFile.get(name) ?? 0
  seenInFile.set(name, k + 1)
  const row = ROWS[name]?.[k] ?? fail(`${p.file}: not a plan row`)
  const count = p.before.split('[').length - 1
  const position = p.item[0] + (mergedBefore.get(p.file) ?? 0)
  mergedBefore.set(p.file, (mergedBefore.get(p.file) ?? 0) + count - 1)
  const targets = Array.from({ length: count }, (_, i) => occurrence(p.file, position + i).targets[0])
  const before = span(p.file, position, targets.length)
  const after = KEEPS_TEXT.has(row) ? before : concretize(p.before, before, p.renders, `row ${row}`)
  if (!KEEPS_TEXT.has(row) && after === before) fail(`row ${row}: the text does not change`)
  if (KEEPS_TEXT.has(row) && concretize(p.before, before, p.renders, `row ${row}`) !== before) fail(`row ${row}: the dry run renders other text`)
  places.push({ row, file: p.file, template: p.template, firstPosition: position, targets, before, after, keepsText: KEEPS_TEXT.has(row), reorders: !!p.reorders, change: p.change ?? null })
}
places.sort((a, b) => a.row - b.row)

const claimLabels = dry.entities.map((e) => ({ entity: e.entity, variant: e.claimLabel }))

fs.writeFileSync(outFile, JSON.stringify({ references, textEdits, places, claimLabels }, null, 1) + '\n')
console.log(`${references.length} references (${dry.minority.length} noun, ${dry.boundaryMoves.length} boundary, ${dry.swaps.length} swap), ${textEdits.length} text edits, ${places.length} places, ${claimLabels.length} claim labels`)
