// node layer1-diff.mjs <base.json> <cand.json> step4|step4a|claim-nouns|term-forms-4a|term-forms-4b|term-variants-audit [manifest.json] [report.json]
// step4:  every occurrence, every file's text and every other entry identical; backlink counts
//         checked by rule. A pre-cleanup base also shows the removed and retargeted references.
// step4a: differences exactly the manifest's places; backlinks identical.
// claim-nouns: differences exactly the entries of docs/plans/claim-noun-registry/intended-changes.json
//         (references, text edits, chain places, claim panel titles by rule); backlinks identical;
//         an entry the candidate doesn't show fails too.
// term-forms-4a: everything identical, including every term's glossary rows, term panel title
//         and DefinedTerm name and alternateName; the intended-changes file must be empty.
// term-forms-4b: CONTENT_SCRIPTS=<content checkout>/scripts. Page text, as the site capitalizes it,
//         identical except the listed typo and article fixes; link boundaries, moved parameters,
//         links that grow to a variant word and split references checked by rule; the
//         intended-changes file must be what make-intended-changes-4b.mjs writes from CONTENT_SCRIPTS.
// term-variants-audit: the term-forms-4b rules, with the intended changes of
//         make-intended-changes-audit.mjs; a listed headword may change in the glossary, the term
//         panel, the DefinedTerm and the reference panel titles, and a listed term's quotes may
//         move out of its links into the text, with the article its reference rendered.
import fs from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
const [baseFile, candFile, mode, manifestFile, reportFile] = process.argv.slice(2)
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const base = read(baseFile), cand = read(candFile)
const claimNouns = mode === 'claim-nouns' ? read(manifestFile) : null
const termForms4a = mode === 'term-forms-4a'
const termForms4aListed = termForms4a ? read(manifestFile) : null
const termVariantsAudit = mode === 'term-variants-audit'
const termForms4b = mode === 'term-forms-4b' || termVariantsAudit
const termForms = termForms4a || termForms4b
const termForms4bListed = termForms4b ? read(manifestFile) : null
const manifest = claimNouns || termForms ? [] : manifestFile && manifestFile !== '-' ? read(manifestFile) : []
const report = { intended: [], unexpected: [], info: [] }
const unexpected = (what, detail) => report.unexpected.push({ what, ...detail })
const intended = (what, detail) => report.intended.push({ what, ...detail })
if (termForms4a) {
  if (!Array.isArray(termForms4aListed)) unexpected('term-forms-4a intended changes are not a list', { file: manifestFile })
  else for (const entry of termForms4aListed) unexpected('term-forms-4a lists an intended change, and step 4a allows none', { entry })
}
if (termForms4b) {
  if (!process.env.CONTENT_SCRIPTS) unexpected(`${mode} needs CONTENT_SCRIPTS, the content checkout's scripts folder`, {})
  else {
    const generator = termVariantsAudit ? 'make-intended-changes-audit.mjs' : 'make-intended-changes-4b.mjs'
    const module = await import(`../../centralize-term-forms/${generator}`)
    const { changes, problems } = (termVariantsAudit ? module.intendedChangesAudit : module.intendedChanges4b)(process.env.CONTENT_SCRIPTS)
    for (const p of problems) unexpected('content data problem', { detail: p })
    if (!isDeepStrictEqual(changes, termForms4bListed)) unexpected(`the intended changes are not what ${generator} writes from CONTENT_SCRIPTS`, { file: manifestFile })
  }
}
const tf4b = { fixes: [], linkTextFixes: [], splits: [], parameters: [], articles: [], linkGrowths: [], headwords: [], quoteMoves: [], ...termForms4bListed }
// term-forms-4b: per entry id, how many places the candidate shows it at, and how many the base has.
const produced4b = new Map(), found4b = new Map()
const bump4b = (counts, id) => counts.set(id, (counts.get(id) ?? 0) + 1)
const fixesByFile = new Map(), splitHrefsByFile = new Map()
let splitLists
// The letters a case template puts after the link: no space, no math.
const WORD_ENDING = /^[\p{L}\p{M}-]+$/u
const isEnding = (s) => s === '' || WORD_ENDING.test(s)
const unbracket = (s) => s.replace(/[[\]]/g, '')
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const itemText = (o) => (o.segments.length === 1 && o.segments[0].kind === 'link' ? o.segments[0].text : markedOf(o))
const fixId = (f) => `fix ${f.file}#${f.reference}`
const articleId = (a) => `article ${a.file}#${a.reference}`
const lowerHu = (s) => s.toLocaleLowerCase('hu')
const LENGTHENED = { a: 'á', e: 'é' }
const isWordOrLengthened = (link, word) => {
  const l = lowerHu(link), w = lowerHu(word)
  return l === w || (LENGTHENED[w.slice(-1)] !== undefined && l === w.slice(0, -1) + LENGTHENED[w.slice(-1)])
}
// `s` stands at `pos` of `text`, its first letter in either case, as a sentence start may show it.
const standsAt = (text, s, pos) => s !== '' && lowerHu(text.charAt(pos)) === lowerHu(s.charAt(0)) && text.startsWith(s.slice(1), pos + 1)
const inCaseOf = (shown, s) => (shown !== shown.toLowerCase() ? s.charAt(0).toUpperCase() + s.slice(1) : s)
const splitId = (s) => `split ${s.file}#${s.reference}`
const rowId = (kind, r) => `${kind} ${r.target} '${r.linkText}'`
const isTarget = (fqn, target) => fqn === target || fqn.endsWith(`.${target}`)
const rowOf = (rows, o) => (o.targets.length === 1 ? rows.find((r) => isTarget(o.targets[0], r.target) && r.linkText === itemText(o)) : undefined)
const headwordId = (h) => `headword ${h.term} '${h.before}'`
const quoteId = (q) => `quotes ${q.term}`
// A listed quote move: the reference's single link is the term's word in its quotes.
const quoteMoveOf = (o) => {
  const link = o.segments.filter((s) => s.kind === 'link')
  return o.targets.length === 1 && link.length === 1
    ? tf4b.quoteMoves.find((q) => isTarget(o.targets[0], q.term) && link[0].text.startsWith(q.quote) && link[0].text.endsWith(q.quote))
    : undefined
}

const REFLEXIVE_FROM = 'definitions.reflexiv-relacio.terms.reflexive-relation'
const REFLEXIVE_TO = 'definitions.reflexiv-relacio'
const REFLEXIVE_FILE = /antiszimmetrikus-relacio-megjegyzes\.yaml$/
let removed
// CLEANUP names a JSON file mapping a content commit to the files it changed, for a base taken
// before the cleanup commits: a difference in such a file is attributed to that commit.
const cleanup = process.env.CLEANUP ? read(process.env.CLEANUP) : {}
const cleanupCommitOf = (file) => Object.keys(cleanup).find((commit) => cleanup[commit].includes(file))
const collapse = (s) => s.replace(/\s+/g, ' ').trim()
const bracketed = (s) => collapse(s.replace(/⟦/g, '[').replace(/⟧/g, ']'))
const plain = (s) => collapse(s.replace(/[⟦⟧]/g, ''))
const plainManifest = (s) => collapse(s.replace(/[[\]]/g, ''))
const fileText = (f) => f.marked.join('\n¶\n')
const withoutEmptyText = (o) => o && { ...o, segments: o.segments.filter((s) => s.kind === 'link' || s.text !== '') }
const occurrences = (dump, file) => Array.from({ length: dump.files[file]?.occurrences ?? 0 }, (_, i) => withoutEmptyText(dump.refs[`ref ${file}#${i}`]))
const markedOf = (o) => o.segments.map((s) => (s.kind === 'link' ? `[${s.text}]` : s.text)).join('')
// A dump taken before the build has no .generated/content-lastmod.json and so no dateModified.
const withoutDates = (v) => JSON.parse(JSON.stringify(v ?? null).replace(/,"dateModified":"[^"]*"/g, '').replace(/"dateModified":"[^"]*",?/g, ''))
const links = (occs) => occs.flatMap((o) => o.segments.filter((s) => s.kind === 'link'))

// claim-nouns: which intended entries the candidate shows.
const produced = new Set()
const entryId = (kind, e) => `${kind} ${e.file ?? e.entity}${e.position !== undefined ? `#${e.position}` : ''}${e.row ? ` row ${e.row}` : ''}${e.before && kind === 'text edit' ? ` '${e.before}'` : ''}`
const sameLinks = (x, y) => isDeepStrictEqual(links([x]).map((s) => [s.target, s.href, s.kbHref]), links([y]).map((s) => [s.target, s.href, s.kbHref]))
const claimNounTextRows = () => [
  ...claimNouns.references,
  ...claimNouns.places,
  ...claimNouns.textEdits,
]
function claimNounOf(locale, variant) {
  const type = cand.registry?.claim?.[locale]
  return type?.variants?.[variant ?? type.default]?.canonical
}
const declaredVariant = (fqn) => claimNouns.claimLabels.find((e) => e.entity === fqn)?.variant
const KB_MAPS = { definition: 'definitions', theorem: 'theorems', proof: 'proofs', remark: 'remarks' }
const fqnOfId = (id) => { const [type, name] = id.split(':'); return `${KB_MAPS[type]}.${name}` }

for (const p of base.problems) unexpected('base dump problem', { detail: p })
for (const p of cand.problems) unexpected('candidate dump problem', { detail: p })

// The candidate uses the list as the plan requires: each item once, in order.
for (const [file, f] of Object.entries(cand.files)) {
  if (f.unused.length || f.reused.length || f.inOrder === false) unexpected('candidate list not single-use in order', { file, unused: f.unused, reused: f.reused })
  if (f.inOrder === undefined) unexpected('candidate file still has a dictionary', { file })
}
for (const [file, f] of Object.entries(base.files)) {
  if (f.unused.length) report.info.push({ what: 'base declares references the text never uses', file, keys: f.unused })
}

const files = [...new Set([...Object.keys(base.files), ...Object.keys(cand.files)])].sort()
for (const file of files) {
  if (!base.files[file] || !cand.files[file]) unexpected('file in one build only', { file, base: !!base.files[file], cand: !!cand.files[file] })
}
const common = files.filter((f) => base.files[f] && cand.files[f])

// ── Occurrences and page text ──
const manifestByFile = new Map()
for (const row of manifest) {
  if (!manifestByFile.has(row.file)) manifestByFile.set(row.file, [])
  manifestByFile.get(row.file).push(row)
}
let occurrencesCompared = 0
const reorderedFiles = new Set()
for (const file of common) {
  const b = base.files[file], c = cand.files[file]
  const bOcc = occurrences(base, file), cOcc = occurrences(cand, file)
  if (mode === 'step4') {
    if (bOcc.length !== cOcc.length) unexpected('occurrence count differs', { file, base: bOcc.length, cand: cOcc.length })
    for (let i = 0; i < Math.min(bOcc.length, cOcc.length); i++) {
      occurrencesCompared++
      if (isDeepStrictEqual(bOcc[i], cOcc[i])) continue
      const d = { file, position: i, before: bOcc[i], after: cOcc[i] }
      const listed = manifest.find((m) => m.file === file && cOcc[i].targets.includes(m.target) && markedOf(bOcc[i]) === m.before && markedOf(cOcc[i]) === m.after)
      if (listed) intended(`listed step 4 change: ${listed.reason.split('.')[0]}`, d)
      else if (isReflexiveRetarget(file, bOcc[i], cOcc[i])) intended('retargeted reflexive relation link', d)
      else if (cleanupCommitOf(file) && bOcc[i].segments.length === 0) intended(`${cleanupCommitOf(file)}: a reference without a display got one`, d)
      else unexpected('reference occurrence differs', d)
    }
    let expectedText = bracketed(fileText(b))
    for (const m of manifest.filter((m) => m.file === file)) expectedText = expectedText.split(m.before).join(m.after)
    const actualText = bracketed(fileText(c))
    if (expectedText !== actualText) {
      const d = { file, ...firstDiff(expectedText, actualText) }
      if (cleanupCommitOf(file)) intended(`${cleanupCommitOf(file)}: the file's text changed in that commit`, d)
      else if (plainManifest(expectedText) === plainManifest(actualText)) unexpected('link boundaries differ', d)
      else unexpected('page text differs', d)
    }
    continue
  }

  if (claimNouns) {
    compareClaimNounFile(file, b, c, bOcc, cOcc)
    continue
  }

  if (termForms4b) {
    compareTermForms4bFile(file, bOcc, cOcc)
    continue
  }

  if (termForms4a) {
    if (bOcc.length !== cOcc.length) unexpected('occurrence count differs', { file, base: bOcc.length, cand: cOcc.length })
    for (let i = 0; i < Math.min(bOcc.length, cOcc.length); i++) {
      occurrencesCompared++
      if (!isDeepStrictEqual(bOcc[i], cOcc[i])) unexpected('reference occurrence differs', { file, position: i, before: bOcc[i], after: cOcc[i] })
    }
    const expectedText = bracketed(fileText(b)), actualText = bracketed(fileText(c))
    if (expectedText !== actualText) {
      unexpected(plain(expectedText) === plain(actualText) ? 'link boundaries differ' : 'page text differs', { file, ...firstDiff(expectedText, actualText) })
    }
    continue
  }

  // step4a: walk the candidate's occurrences, consuming one base occurrence per target.
  const rows = manifestByFile.get(file) ?? []
  const usedRows = new Set()
  let i = 0
  for (const occ of cOcc) {
    if (occ.targets.length === 1 && !rows.some((r) => r.targets.length === 1 && r.targets[0] === occ.targets[0])) {
      occurrencesCompared++
      if (!isDeepStrictEqual(bOcc[i], occ)) unexpected('single reference differs', { file, basePosition: i, before: bOcc[i], after: occ })
      i++
      continue
    }
    const members = bOcc.slice(i, i + occ.targets.length)
    const row = rows.find((r, k) => !usedRows.has(k) && isDeepStrictEqual([...r.targets].sort(), [...occ.targets].sort()))
    if (!row) {
      unexpected('multi-reference not in the manifest', { file, targets: occ.targets })
      i += occ.targets.length
      continue
    }
    usedRows.add(rows.indexOf(row))
    occurrencesCompared += members.length
    const memberTargets = members.map((m) => m.targets[0])
    const linkTargets = occ.segments.filter((s) => s.kind === 'link').map((s) => s.target)
    if (!isDeepStrictEqual([...memberTargets].sort(), [...occ.targets].sort()) || members.some((m) => m.targets.length !== 1)) {
      unexpected('multi-reference targets are not the base members', { file, members: memberTargets, targets: occ.targets })
    }
    const reordered = !isDeepStrictEqual(memberTargets, linkTargets)
    if (reordered && !row.reorders) unexpected('reordered without reorders in the manifest', { file, before: row.before, after: row.after })
    if (!reordered && row.reorders) unexpected('manifest says reorders, but the order is kept', { file, before: row.before })
    for (const t of occ.targets) {
      const before = links(members).find((s) => s.target === t), after = occ.segments.find((s) => s.kind === 'link' && s.target === t)
      if (before?.href !== after?.href || before?.kbHref !== after?.kbHref) unexpected('link href differs', { file, target: t, before, after })
    }
    const wordsChanged = plainManifest(row.before) !== plainManifest(row.after)
    if (wordsChanged && !row.change && !row.reorders) unexpected('words change without change in the manifest', { file, before: row.before, after: row.after })
    if (!wordsChanged && row.change) unexpected('manifest records a change, but the words are the same', { file, before: row.before })
    const kind = row.change && reordered ? 'words change and reorder' : row.change ? 'words change' : reordered ? 'reorder' : row.before === row.after ? 'identical' : 'link boundary only'
    if (reordered) reorderedFiles.add(file)
    intended(`converted place: ${kind}`, { file, template: row.template, before: row.before, after: row.after, change: row.change })
    i += occ.targets.length
  }
  if (i !== bOcc.length) unexpected('base occurrences left over', { file, consumed: i, base: bOcc.length })
  rows.forEach((r, k) => { if (!usedRows.has(k)) unexpected('manifest place not found in the candidate', { file, before: r.before }) })

  // The file's text, with each manifest place's before replaced by its after, must be the candidate's.
  let expected = bracketed(fileText(b))
  let from = 0
  for (const row of [...rows].sort((x, y) => expected.indexOf(x.before) - expected.indexOf(y.before))) {
    const at = expected.indexOf(row.before, from)
    if (at === -1) { unexpected('manifest before not in the base text', { file, before: row.before }); continue }
    expected = expected.slice(0, at) + row.after + expected.slice(at + row.before.length)
    from = at + row.after.length
  }
  const actual = bracketed(fileText(c))
  if (expected !== actual) {
    const d = firstDiff(expected, actual)
    unexpected(plainManifest(expected) === plainManifest(actual) ? 'link boundaries differ outside the manifest' : 'page text differs outside the manifest', { file, expected: d.a, actual: d.b })
  }
  const bLinks = links(bOcc).map((s) => s.target), cLinks = links(cOcc).map((s) => s.target)
  if (!isDeepStrictEqual([...bLinks].sort(), [...cLinks].sort())) unexpected('the file links different targets', { file })
}
for (const file of manifestByFile.keys()) if (!common.includes(file)) unexpected('manifest file not found', { file })

// ── Backlinks ──
const owningEntity = (t) => t.replace(/\.(claims|terms)\.[^.]+$/, '')
const isUrl = (t) => /^[a-z]+:\/\//.test(t)
// source -> entity -> target ('*' for all) -> count. A base in the dictionary format counts
// declared keys, a list-format build counts citations.
function citations(dump) {
  const own = new Map()
  const bump = (src, e, t) => {
    if (!own.has(src)) own.set(src, new Map())
    const m = own.get(src)
    m.set(`${e} ${t}`, (m.get(`${e} ${t}`) ?? 0) + 1)
  }
  for (const [file, f] of Object.entries(dump.files)) {
    const src = f.owner.slice(f.owner.indexOf(':') + 1)
    const targets = f.inOrder === undefined
      ? f.declared.flatMap((d) => d.targets)
      : occurrences(dump, file).flatMap((o) => o.targets)
    for (const t of targets) {
      if (isUrl(t)) continue
      bump(src, owningEntity(t), '*')
      bump(src, owningEntity(t), t)
    }
  }
  return own
}
const collator = new Intl.Collator('hu', { sensitivity: 'variant', numeric: true })
function checkBacklinkRule(dump, label) {
  const own = citations(dump)
  let lists = 0, nodes = 0, bad = 0
  for (const [key, rows] of Object.entries(dump.owners)) {
    if (!key.startsWith('backlinks ')) continue
    const [, entity, target] = key.split(' ')
    lists++
    const inTree = new Set()
    const walk = (level) => {
      for (let k = 0; k < level.length; k++) {
        const r = level[k]
        nodes++
        inTree.add(r.fqn)
        const expected = (own.get(r.fqn)?.get(`${entity} ${target}`) ?? 0) + r.children.reduce((s, c) => s + c.count, 0)
        if (r.count !== expected) { bad++; unexpected(`${label}: backlink count is not the citation count`, { list: key, source: r.fqn, count: r.count, expected }) }
        if (k > 0) {
          const p = level[k - 1]
          if (p.count < r.count || (p.count === r.count && collator.compare(p.title, r.title) > 0)) { bad++; unexpected(`${label}: backlink rows out of order`, { list: key, rows: [p.fqn, r.fqn] }) }
        }
        walk(r.children)
      }
    }
    walk(rows)
    for (const [src, m] of own) {
      if (m.get(`${entity} ${target}`) && !inTree.has(src) && !/^\/(articles|newsletters|pages|landings)\//.test(src)) {
        bad++
        unexpected(`${label}: a citing source has no backlink row`, { list: key, source: src })
      }
    }
  }
  report.info.push({ what: `${label}: backlink rule checked`, lists, nodes, failures: bad })
}
checkBacklinkRule(base, 'base')
checkBacklinkRule(cand, 'candidate')

const backlinkKeys = (d) => Object.keys(d.owners).filter((k) => k.startsWith('backlinks '))
let countChanges = 0, orderChanges = 0
for (const key of new Set([...backlinkKeys(base), ...backlinkKeys(cand)])) {
  const a = base.owners[key], b = cand.owners[key]
  if (isDeepStrictEqual(a, b)) continue
  if (termForms4b && splitBacklinkLists().has(key.slice('backlinks '.length))) { intended('backlinks follow a split reference', { list: key }); continue }
  if (mode !== 'step4') { unexpected('backlinks differ', { list: key, before: a, after: b }); continue }
  const paths = (rows, pre = '') => (rows ?? []).flatMap((r) => [`${pre}/${r.fqn}`, ...paths(r.children, `${pre}/${r.fqn}`)])
  const shapeA = paths(a), shapeB = paths(b)
  if (!isDeepStrictEqual([...shapeA].sort(), [...shapeB].sort())) {
    const gone = shapeA.filter((p) => !shapeB.includes(p)), added = shapeB.filter((p) => !shapeA.includes(p))
    const d = { list: key, gone, added }
    if (explainedByCleanup(key, gone, added)) intended('backlink rows from a removed or retargeted reference', d)
    else unexpected('backlink rows differ', d)
    continue
  }
  if (isDeepStrictEqual([...shapeA], [...shapeB])) countChanges++
  else orderChanges++
}
if (mode === 'step4') report.info.push({ what: 'backlink lists whose counts change (checked by rule above)', countOnly: countChanges, countAndOrder: orderChanges })

// ── Other entries: labels, titles, row lines, reference panels, structured data ──
const HEADWORD_KEYS = /^(glossaryOrder$|glossaryRows |termPanelTitle |definedTerm |referencePanelTitles |structuredData )/
const TERM_ENTRY_DIFFERS = {
  glossaryOrder: 'glossary row order differs',
  glossaryRows: 'glossary rows of a term differ',
  termPanelTitle: 'term panel title differs',
  definedTerm: 'DefinedTerm name or alternateName differs',
}
if (termForms4b) checkSplitCitations()
if (termForms) {
  const countOf = (dump, prefix) => Object.keys(dump.owners).filter((k) => k === prefix || k.startsWith(`${prefix} `)).length
  for (const [dump, label] of [[base, 'base'], [cand, 'candidate']]) {
    const counts = Object.fromEntries(['glossaryRows', 'termPanelTitle', 'definedTerm'].map((p) => [p, countOf(dump, p)]))
    const names = dump.owners.glossaryOrder?.length ?? 0
    report.info.push({ what: `${label}: terms captured`, ...counts, glossaryNames: names })
    if (!counts.definedTerm || new Set(Object.values(counts)).size !== 1) unexpected(`${label}: the term entries don't cover the same terms`, counts)
  }
}
const otherKeys = (d) => Object.keys(d.owners).filter((k) => !k.startsWith('backlinks '))
let otherCompared = 0
for (const key of new Set([...otherKeys(base), ...otherKeys(cand)])) {
  otherCompared++
  const a = withoutDates(base.owners[key]), b = withoutDates(cand.owners[key])
  if (isDeepStrictEqual(a, b)) continue
  const d = { key, before: a, after: b }
  if (termVariantsAudit && HEADWORD_KEYS.test(key)) {
    const renamed = withHeadwords(key, a)
    const same = key === 'glossaryOrder' ? isDeepStrictEqual([...(renamed ?? [])].sort(), [...(b ?? [])].sort()) : isDeepStrictEqual(renamed, b)
    if (same || (key.startsWith('structuredData ') && structuredDataFollows4b(key, renamed, b))) { intended('a merge changes a word the glossary shows', d); continue }
  }
  if (termForms && key === 'glossaryOrder') {
    const at = (a ?? []).findIndex((row, k) => row !== b?.[k])
    unexpected(TERM_ENTRY_DIFFERS.glossaryOrder, { key, firstDifference: at, before: a?.slice(at, at + 5), after: b?.slice(at, at + 5), rows: [a?.length, b?.length] })
    continue
  }
  if (termForms4b && key.startsWith('structuredData ') && structuredDataFollows4b(key, a, b)) { intended('structured data follows a typo fix or a split reference', d); continue }
  if (termForms4b && /^referencePanel(s|Titles) /.test(key) && panelsFollowSplit(key, a, b)) { intended('reference panels gain a split reference\'s new target', d); continue }
  if (termForms) { unexpected(TERM_ENTRY_DIFFERS[key.split(' ')[0]] ?? 'entry differs', d); continue }
  if (claimNouns && key.startsWith('kbClaimTitles ')) { claimTitlesFollowRule(key, a, b); continue }
  if (claimNouns && key.startsWith('referencePanelTitles ')) { referenceClaimTitlesFollowRule(key, a, b); continue }
  if (claimNouns && key.startsWith('structuredData ') && descriptionFollowsManifest(key, a, b, claimNounTextRows())) { intended('structured data description follows an intended text change', d); continue }
  const sdListed = key.startsWith('structuredData ') && manifest.some((m) => JSON.stringify(a).split(plainManifest(m.before)).join(plainManifest(m.after)) === JSON.stringify(b))
  if (sdListed) { intended('structured data description follows a listed step 4 change', d); continue }
  if (key.startsWith('structuredData ') && descriptionFollowsManifest(key, a, b)) { intended('structured data description follows a converted place', d); continue }
  const panelFile = () => common.find((f) => f.endsWith(`/${key.split(':')[1]}.yaml`))
  if (key.startsWith('referencePanels ') && a && b && isDeepStrictEqual([...a].sort(), [...b].sort()) && (mode === 'step4' || reorderedFiles.has(panelFile()))) {
    intended(mode === 'step4' ? 'reference panel order follows the order of appearance' : 'reference panel order follows a reordered place', d)
  }
  else if (!claimNouns && explainedEntry(key, a, b)) intended('panel or citation from a removed or retargeted reference', d)
  else unexpected('entry differs', d)
}

// term-variants-audit: the entry with each listed headword's old word, as a whole string, made
// its new one. A glossary order row is `name | owner | term key`, and its name is renamed only
// for the row of the listed term.
function withHeadwords(key, value) {
  const hit = new Set()
  const rename = (v) => {
    if (typeof v === 'string') {
      for (const h of tf4b.headwords) {
        const termKey = h.term.split('.').pop()
        if (v === h.before) { hit.add(h); return h.after }
        if (key === 'glossaryOrder' && v.startsWith(`${h.before} | `) && v.endsWith(` | ${termKey}`)) { hit.add(h); return `${h.after}${v.slice(h.before.length)}` }
      }
      return v
    }
    if (Array.isArray(v)) return v.map(rename)
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rename(x)]))
    return v
  }
  const out = rename(value)
  if (key.startsWith('glossaryRows ')) for (const h of hit) bump4b(produced4b, headwordId(h))
  return out
}

// ── Explanations for a base taken before the cleanup commits ──
function isReflexiveRetarget(file, a, b) {
  if (!REFLEXIVE_FILE.test(file)) return false
  const swap = (o) => JSON.parse(JSON.stringify(o).split(REFLEXIVE_FROM).join(REFLEXIVE_TO).replace(/fogalmak\.reflexive-relation|#[^"]*reflexive-relation[^"]*/g, ''))
  return isDeepStrictEqual(a.targets, [REFLEXIVE_FROM]) && isDeepStrictEqual(b.targets, [REFLEXIVE_TO]) &&
    isDeepStrictEqual(a.segments.map((s) => s.text), b.segments.map((s) => s.text))
}
function removedPairs() {
  const pairs = new Set()
  for (const [file, f] of Object.entries(base.files)) {
    const src = f.owner.slice(f.owner.indexOf(':') + 1)
    for (const d of f.declared) if (f.unused.includes(d.key)) for (const t of d.targets) pairs.add(`${src} ${t}`)
    if (REFLEXIVE_FILE.test(file)) pairs.add(`${src} ${REFLEXIVE_FROM}`).add(`${src} ${REFLEXIVE_TO}`)
  }
  return pairs
}

function explainedByCleanup(key, gone, added) {
  removed ??= removedPairs()
  const [, entity, target] = key.split(' ')
  const matches = (r) => (target === '*' ? owningEntity(r.split(' ')[1]) === entity : r.endsWith(` ${target}`))
  const changed = [...gone, ...added]
  const explained = changed.filter((p) => [...removed].some((r) => r.startsWith(`${p.split('/').pop()} `) && matches(r)))
  return changed.every((p) => explained.includes(p) || explained.some((e) => e.startsWith(`${p}/`)))
}
function explainedEntry(key, a, b) {
  removed ??= removedPairs()
  if (!key.startsWith('referencePanels ') && !key.startsWith('structuredData ')) return false
  const [type, name] = key.split(' ')[1].split(':')
  return [...removed].some((r) => r.split(' ')[0].endsWith(`.${name}`)) && !!a && !!b && type !== undefined
}

// The description is a truncated excerpt of the body, so a word change shifts where it is cut.
function descriptionFollowsManifest(key, a, b, rowsFrom = manifest) {
  const name = key.split(' ')[1].split(':')[1]
  const rows = rowsFrom.filter((m) => m.file?.endsWith(`/${name}.yaml`) && plainManifest(m.before) !== plainManifest(m.after))
  if (!rows.length || !a || !b) return false
  const descriptions = (v) => v['@graph'].map((g) => g.description)
  const strip = (v) => JSON.stringify({ ...v, '@graph': v['@graph'].map(({ description, ...g }) => g) })
  if (strip(a) !== strip(b)) return false
  return descriptions(a).every((da, i) => {
    const db = descriptions(b)[i]
    if (da === db) return true
    let x = (da ?? '').replace(/\u2026$/, '')
    for (const m of rows) x = x.split(plainManifest(m.before)).join(plainManifest(m.after))
    const y = (db ?? '').replace(/\u2026$/, '')
    return x.startsWith(y) || y.startsWith(x)
  })
}

function firstDiff(a, b) {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  let ea = a.length, eb = b.length
  while (ea > i && eb > i && a[ea - 1] === b[eb - 1]) { ea--; eb-- }
  return { a: a.slice(Math.max(0, i - 60), ea + 30), b: b.slice(Math.max(0, i - 60), eb + 30) }
}

// ── claim-nouns ──
// A file's text cut at its occurrences: text 0, occurrence 0, text 1, …, text n.
function textPieces(dump, file) {
  const text = fileText(dump.files[file])
  const texts = []
  let at = 0
  for (const o of occurrences(dump, file)) {
    const m = o.segments.map((s) => (s.kind === 'link' ? `\u27e6${s.text}\u27e7` : s.text)).join('')
    const k = text.indexOf(m, at)
    if (k === -1) { unexpected('occurrence not found in its file\'s text', { file, occurrence: markedOf(o) }); return null }
    texts.push(text.slice(at, k))
    at = k + m.length
  }
  texts.push(text.slice(at))
  return texts
}
function compareClaimNounFile(file, b, c, bOcc, cOcc) {
  const refs = claimNouns.references.filter((r) => r.file === file)
  const places = claimNouns.places.filter((p) => p.file === file)
  const edits = claimNouns.textEdits.filter((e) => e.file === file)
  const texts = textPieces(base, file)
  if (!texts) return
  // The expected text, built from the base's pieces: a listed reference renders its after, a
  // place's span its after, and a text edit changes the text between two references.
  const collapseKeep = (t) => t.replace(/\s+/g, ' ')
  const expectedTexts = texts.map(collapseKeep)
  for (const e of edits) {
    const at = expectedTexts.findIndex((t) => t.includes(e.before))
    if (at === -1 || expectedTexts.filter((t) => t.includes(e.before)).length > 1 || expectedTexts[at].split(e.before).length > 2) {
      unexpected('text edit before is not in exactly one place of the base text', { file, before: e.before })
      continue
    }
    expectedTexts[at] = expectedTexts[at].replace(e.before, e.after)
  }
  // `without`: the same text with every entry the candidate doesn't show left as in the base,
  // so a file whose only difference is an unproduced entry fails once, for that entry.
  const baseTexts = texts.map(collapseKeep)
  let expected = expectedTexts[0], without = baseTexts[0], withoutEdited = expectedTexts[0]
  const add = (x, y, z = y) => { expected += x; without += y; withoutEdited += z }
  let i = 0, j = 0
  const placeAt = new Map(places.map((p) => [p.firstPosition, p]))
  while (i < bOcc.length) {
    const occ = cOcc[j]
    const place = placeAt.get(i)
    if (place && occ && isDeepStrictEqual([...occ.targets].sort(), [...place.targets].sort()) && occ.targets.length === place.targets.length) {
      const members = bOcc.slice(i, i + place.targets.length)
      occurrencesCompared += members.length
      if (!isDeepStrictEqual(members.map((m) => m.targets), place.targets.map((t) => [t]))) unexpected('place targets are not the base members', { file, row: place.row })
      for (const t of occ.targets) {
        const x = links(members).find((s) => s.target === t), y = occ.segments.find((s) => s.kind === 'link' && s.target === t)
        if (x?.href !== y?.href || x?.kbHref !== y?.kbHref) unexpected('link href differs', { file, row: place.row, target: t })
      }
      const linkTargets = occ.segments.filter((s) => s.kind === 'link').map((s) => s.target)
      const reordered = !isDeepStrictEqual(place.targets, linkTargets)
      if (reordered !== place.reorders) unexpected(place.reorders ? 'place says reorders, but the order is kept' : 'place reordered without reorders', { file, row: place.row })
      if (reordered) reorderedFiles.add(file)
      const rendered = bracketed(markedOf(occ))
      if (rendered !== bracketed(place.after)) unexpected('place renders otherwise', { file, row: place.row, expected: place.after, actual: markedOf(occ) })
      else {
        produced.add(entryId('place', place))
        intended(place.keepsText ? 'chain place: one item, text kept' : `chain place: one item, text changes${reordered ? ' and reorders' : ''}`, { file, row: place.row, before: place.before, after: markedOf(occ) })
      }
      add(place.after + expectedTexts[i + place.targets.length], place.after + baseTexts[i + place.targets.length], place.after + expectedTexts[i + place.targets.length])
      i += place.targets.length
      j++
      continue
    }
    if (place) unexpected('chain place not produced: the candidate has no one item for it', { file, row: place.row, before: place.before })
    occurrencesCompared++
    const ref = refs.find((r) => r.position === i)
    const before = bOcc[i]
    if (!occ) { unexpected('base occurrences left over', { file, position: i }); break }
    if (ref) {
      const ok = markedOf(before) === ref.before && markedOf(occ) === ref.after && isDeepStrictEqual(before.targets, occ.targets) && isDeepStrictEqual(occ.targets, ref.targets) && sameLinks(before, occ)
      if (ok) { produced.add(entryId('reference', ref)); intended(`listed ${ref.kind} change`, { file, position: i, before: ref.before, after: ref.after }) }
      else if (isDeepStrictEqual(before, occ)) unexpected(`listed ${ref.kind} change not produced`, { file, position: i, before: ref.before, expected: ref.after })
      else unexpected(`listed ${ref.kind} change renders otherwise`, { file, position: i, before: markedOf(before), expected: ref.after, actual: markedOf(occ) })
      add(ref.after, ok ? ref.after : markedOf(before))
    } else {
      if (!isDeepStrictEqual(before, occ)) unexpected('reference occurrence differs', { file, position: i, candidatePosition: j, before, after: occ })
      add(markedOf(before), markedOf(before))
    }
    add(expectedTexts[i + 1], baseTexts[i + 1], expectedTexts[i + 1])
    i++
    j++
  }
  if (j !== cOcc.length) unexpected('candidate occurrences left over', { file, consumed: j, cand: cOcc.length })
  const actual = bracketed(fileText(c))
  expected = bracketed(expected)
  const editsShown = expected === actual || bracketed(withoutEdited) === actual
  if (editsShown) for (const e of edits) { produced.add(entryId('text edit', e)); intended('text edit', { file, before: e.before, after: e.after }) }
  else for (const e of edits) unexpected('text edit not produced', { file, before: e.before, after: e.after })
  if (expected !== actual && bracketed(without) !== actual && bracketed(withoutEdited) !== actual) {
    const d = { file, ...firstDiff(expected, actual) }
    unexpected(plainManifest(expected) === plainManifest(actual) ? 'link boundaries differ outside the intended changes' : 'page text differs outside the intended changes', d)
  }
  const bLinks = links(bOcc).map((s) => s.target), cLinks = links(cOcc).map((s) => s.target)
  if (!isDeepStrictEqual([...bLinks].sort(), [...cLinks].sort())) unexpected('the file links different targets', { file })
}
// The 17 entities' claim titles: the index and the declared noun. Every other title is identical.
function claimTitlesFollowRule(key, a, b) {
  const fqn = fqnOfId(key.split(' ')[1])
  const variant = declaredVariant(fqn)
  const d = { key, before: a, after: b }
  if (!variant) { unexpected('claim panel titles differ', d); return }
  const noun = claimNounOf('hu', variant)
  const ok = a && b && noun && b.claimLabel === variant &&
    isDeepStrictEqual(a.claims.map((x) => x.claim), b.claims.map((x) => x.claim)) &&
    b.claims.every((x, k) => x.title === `${k + 1}. ${noun}`)
  if (ok) { produced.add(entryId('claim label', { entity: fqn })); intended('claim panel titles take the declared noun', { key, variant, titles: b.claims.map((x) => x.title) }) }
  else unexpected('claim panel titles do not follow the rule: index and declared noun', { ...d, variant, noun })
}
// A reference panel names another entity's claim the way that entity's own claim panel does.
function referenceClaimTitlesFollowRule(key, a, b) {
  const byTarget = (list) => new Map((list ?? []).map((x) => [x.target, x]))
  const ma = byTarget(a), mb = byTarget(b)
  if (!isDeepStrictEqual([...ma.keys()].sort(), [...mb.keys()].sort())) { unexpected('reference panel targets differ', { key, before: a, after: b }); return }
  const file = common.find((f) => f.endsWith(`/${key.split(':')[1]}.yaml`))
  if (!isDeepStrictEqual([...ma.keys()], [...mb.keys()]) && !reorderedFiles.has(file)) unexpected('reference panel order differs outside a reordered place', { key })
  for (const [target, x] of ma) {
    const y = mb.get(target)
    if (isDeepStrictEqual(x, y)) continue
    const owner = y.fqn?.replace(/\.claims\.[^.]+$/, '')
    const claim = y.fqn?.split('.claims.')[1]
    const ownerTitles = Object.entries(cand.owners).find(([k]) => k.startsWith('kbClaimTitles ') && fqnOfId(k.split(' ')[1]) === owner)?.[1]
    const own = ownerTitles?.claims.find((c) => c.claim === claim)?.title
    if (declaredVariant(owner) && x.fqn === y.fqn && own === y.title && x.title.replace(/^\d+\. /, '') !== y.title.replace(/^\d+\. /, '') && x.title.match(/^\d+\./)?.[0] === y.title.match(/^\d+\./)?.[0]) {
      intended('reference panel names the claim with its owner\'s declared noun', { key, target, before: x.title, after: y.title })
    } else unexpected('reference panel title differs', { key, target, before: x, after: y })
  }
}
if (claimNouns) {
  const declared = Object.entries(cand.owners).filter(([k, v]) => k.startsWith('kbClaimTitles ') && v.claimLabel).map(([k, v]) => [fqnOfId(k.split(' ')[1]), v.claimLabel])
  for (const [fqn, v] of declared) if (declaredVariant(fqn) !== v) unexpected('claim-label not in the intended changes', { entity: fqn, claimLabel: v })
  const all = [
    ...claimNouns.references.map((e) => entryId('reference', e)),
    ...claimNouns.textEdits.map((e) => entryId('text edit', e)),
    ...claimNouns.places.map((e) => entryId('place', e)),
    ...claimNouns.claimLabels.map((e) => entryId('claim label', e)),
  ]
  const missing = all.filter((id) => !produced.has(id))
  for (const id of missing) unexpected('intended entry not produced', { entry: id })
  report.info.push({ what: 'claim-nouns entries', listed: all.length, produced: all.length - missing.length })
}

// ── term-forms-4b ──
// The file's text with whitespace collapsed and every link as a span of it, in order.
function linkStream(dump, file, occs) {
  const raw = collapse((dump.files[file].shown ?? dump.files[file].marked).join('\n¶\n'))
  const spans = occs.flatMap((o, occurrence) => o.segments.filter((s) => s.kind === 'link').map((s) => ({ occurrence, target: s.target, href: s.href, kbHref: s.kbHref })))
  let text = '', k = 0, open = 0
  for (const ch of raw) {
    if (ch === '⟦') open = text.length
    else if (ch === '⟧') { if (spans[k]) Object.assign(spans[k], { start: open, end: text.length }); k++ }
    else text += ch
  }
  return k === spans.length ? { text, spans } : null
}

// The base text with each edit's written replaced by its fix. The fixed link then spans the
// whole fixed word, and the boundary rule applies to it as to any other link.
// An article edit replaces the article and the space right before its link, and moves the link.
function applyEdits(stream, edits) {
  let text = stream.text
  const spans = stream.spans.map((x) => ({ ...x }))
  const misplaced = []
  const startOf = (e, s) => s[e.link].start - (e.kind === 'article' ? e.written.length : 0)
  for (const e of [...edits].sort((x, y) => startOf(y, stream.spans) - startOf(x, stream.spans))) {
    const at = spans[e.link]
    const pos = startOf(e, spans)
    if (e.kind === 'article' ? !text.startsWith(e.written, pos) : !standsAt(text, e.written, pos)) { misplaced.push(e); continue }
    const fix = e.kind === 'article' ? e.fix : inCaseOf(text.charAt(pos), e.fix)
    const delta = fix.length - e.written.length
    text = text.slice(0, pos) + fix + text.slice(pos + e.written.length)
    for (const x of spans) if (x !== at && x.start >= pos + e.written.length) { x.start += delta; x.end += delta }
    if (e.kind === 'article') { at.start += delta; at.end += delta; at.articleEdit = e } else { at.end = at.start + fix.length; at.edit = e }
  }
  return { text, spans, misplaced }
}

function compareTermForms4bFile(file, bOcc, cOcc) {
  const parameters = bOcc.map((o) => rowOf(tf4b.parameters, o))
  for (const row of parameters) if (row) bump4b(found4b, rowId('parameter', row))
  const bs = linkStream(base, file, bOcc)
  if (!bs) { unexpected('links not found in the base file text', { file }); return }
  const firstLink = (r) => bs.spans.findIndex((x) => x.occurrence === r)
  const edits = []
  for (const f of tf4b.fixes.filter((f) => f.file === file)) {
    const link = firstLink(f.reference)
    if (link === -1) { unexpected('fix reference has no link in the base', { file, reference: f.reference }); continue }
    edits.push({ link, written: f.written, fix: f.fix, id: fixId(f), reference: f.reference })
  }
  bOcc.forEach((o, r) => {
    const row = rowOf(tf4b.linkTextFixes, o)
    if (!row) return
    bump4b(found4b, rowId('link text fix', row))
    if (o.segments[0]?.kind !== 'link') { unexpected('link text fix on a reference that does not start with its link', { file, position: r }); return }
    edits.push({ link: firstLink(r), written: unbracket(row.linkText), fix: row.fix, id: rowId('link text fix', row), reference: r })
  })
  edits.forEach((e, k) => { if (edits.findIndex((x) => x.link === e.link) !== k) unexpected('two fixes for one reference', { file, reference: e.reference }) })

  const splits = new Map(tf4b.splits.filter((s) => s.file === file).map((s) => [s.reference, s]))
  for (const s of splits.values()) if (s.reference >= bOcc.length) unexpected('split reference not in the base', { file, reference: s.reference })
  const cs = linkStream(cand, file, cOcc)
  if (!cs) { unexpected('links not found in the candidate file text', { file }); return }
  if (cOcc.length !== bOcc.length + splits.size) { unexpected('occurrence count is not the base count plus the splits', { file, base: bOcc.length, cand: cOcc.length, splits: splits.size }); return }
  const candPosition = []
  for (let r = 0, shift = 0; r < bOcc.length; r++) { candPosition[r] = r + shift; if (splits.has(r)) shift++ }

  // The article the template renders is capitalized where the candidate's reference starts a sentence.
  const candLinks = (p) => cs.spans.filter((x) => x.occurrence === p)
  for (const a of tf4b.articles.filter((a) => a.file === file)) {
    const link = firstLink(a.reference)
    if (link === -1) { unexpected('article reference has no link in the base', { file, reference: a.reference }); continue }
    const written = `${a.written.split(' ')[0]} `
    const candLink = candLinks(candPosition[a.reference])[0]
    const shownArticle = candLink ? cs.text.slice(candLink.start - a.article.length - 1, candLink.start - 1) : a.article
    const fix = `${inCaseOf(shownArticle.charAt(0), a.article)} `
    edits.push({ kind: 'article', link, written, fix, id: articleId(a), reference: a.reference, phrase: { written: a.written, fix: `${a.article} ${a.written.split(' ').slice(1).join(' ')}` } })
  }
  fixesByFile.set(file, edits)

  const applied = applyEdits(bs, edits)
  for (const e of applied.misplaced) unexpected(e.kind === 'article' ? 'article written is not right before its reference in the base' : 'fix written is not at its reference in the base', { file, reference: e.reference, written: e.written, base: bs.text.slice(bs.spans[e.link].start, bs.spans[e.link].start + e.written.length + 20) })
  if (applied.text !== cs.text) {
    const unproduced = cs.text === bs.text ? edits : edits.filter((e) => applyEdits(bs, edits.filter((x) => x !== e)).text === cs.text)
    if (unproduced.length) for (const e of unproduced) unexpected('listed fix not produced', { file, reference: e.reference, written: e.written, fix: e.fix })
    else unexpected('page text differs outside the listed fixes', { file, ...firstDiff(applied.text, cs.text) })
    return
  }

  const describe = (x, text) => `${text.slice(Math.max(0, x.start - 20), x.start)}[${text.slice(x.start, x.end)}]${text.slice(x.end, x.end + 20)}`
  const sameLink = (x, y) => x.target === y.target && x.href === y.href && x.kbHref === y.kbHref
  for (let r = 0; r < bOcc.length; r++) {
    occurrencesCompared++
    const p = candPosition[r]
    const bl = applied.spans.filter((x) => x.occurrence === r)
    const split = splits.get(r)
    if (split) { compareSplit(file, split, bOcc[r], [p, p + 1], cOcc, bl, cs, describe); continue }
    if (!isDeepStrictEqual(bOcc[r].targets, cOcc[p].targets)) { unexpected('reference targets differ', { file, position: r, before: bOcc[r].targets, after: cOcc[p].targets }); continue }
    const cl = cs.spans.filter((x) => x.occurrence === p)
    if (bl.length !== cl.length) { unexpected('link count of a reference differs', { file, position: r, before: markedOf(bOcc[r]), after: markedOf(cOcc[p]) }); continue }
    const parameter = parameters[r]
    const growth = rowOf(tf4b.linkGrowths, bOcc[r])
    if (growth) bump4b(found4b, rowId('link growth', growth))
    const quoteMove = quoteMoveOf(bOcc[r])
    if (quoteMove) bump4b(found4b, quoteId(quoteMove))
    bl.forEach((x, k) => {
      const y = cl[k]
      const d = { file, position: r, before: describe(x, applied.text), after: describe(y, cs.text) }
      if (!sameLink(x, y)) { unexpected('link target differs', { ...d, target: [x.target, y.target] }); return }
      const inside = y.start >= x.start && y.end <= x.end && y.end > y.start
      const pre = applied.text.slice(x.start, y.start), post = applied.text.slice(y.end, x.end)
      if (x.edit) {
        if (inside && pre === '' && isEnding(post)) { bump4b(produced4b, x.edit.id); intended('listed typo fix', { ...d, written: x.edit.written, fix: x.edit.fix }) }
        else unexpected('fixed reference breaks the link boundary rule', d)
      } else if (parameter && k === 0) {
        const outside = collapse(parameter.outside)
        const moved = inside && ((pre === `${outside} ` && isEnding(post)) || (pre === '' && new RegExp(`^[\\p{L}\\p{M}-]* ${escapeRe(outside)}$`, 'u').test(post)))
        if (moved) { bump4b(produced4b, rowId('parameter', parameter)); intended('parameter moves out of the link', { ...d, outside }) }
        else unexpected(x.start === y.start && x.end === y.end ? 'listed parameter move not produced' : 'listed parameter move renders otherwise', { ...d, outside })
      } else if (quoteMove && k === 0) {
        const q = quoteMove.quote
        const moved = applied.text.startsWith(q, x.start) && y.start === x.start + q.length && y.end > y.start && y.end < x.end &&
          new RegExp(`^[\\p{L}\\p{M}-]*${escapeRe(q)}$`, 'u').test(applied.text.slice(y.end, x.end))
        if (moved) { bump4b(produced4b, quoteId(quoteMove)); intended('quotes move out of the link into the text', d) }
        else unexpected('listed quote move renders otherwise', d)
      } else if (x.start !== y.start || x.end !== y.end) {
        const grown = growth && k === 0 && y.start === x.start && y.end > x.end && WORD_ENDING.test(cs.text.slice(x.end, y.end))
        if (inside && pre === '' && WORD_ENDING.test(post)) intended('link boundary moves: the ending follows the link', d)
        else if (grown && growth.words.some((w) => isWordOrLengthened(cs.text.slice(y.start, y.end), w))) { bump4b(produced4b, rowId('link growth', growth)); intended('link grows over the letters after it to a variant word', { ...d, words: growth.words }) }
        else unexpected('link boundary changes outside the rules', d)
      }
    })
    const lead = (o) => (o.segments[0]?.kind === 'text' ? o.segments[0].text : '')
    if (lead(bOcc[r]) !== lead(cOcc[p])) {
      const articleEdit = bl[0]?.articleEdit
      if (quoteMove?.article && lead(cOcc[p]) === '' && lead(bOcc[r]).toLowerCase() === `${quoteMove.article} `) intended('the article moves out of the reference with the quotes', { file, position: r })
      else if (lead(bOcc[r]) === '' && /^az? $/i.test(lead(cOcc[p]))) {
        if (articleEdit) { bump4b(produced4b, articleEdit.id); intended('listed article fix', { file, position: r, written: articleEdit.phrase.written, fix: articleEdit.phrase.fix }) }
        else intended('article moves into the reference', { file, position: r, article: lead(cOcc[p]) })
      }
      else unexpected('the text a reference renders before its link changes', { file, position: r, before: markedOf(bOcc[r]), after: markedOf(cOcc[p]) })
    }
  }
}

// A split: the base link's text is the pattern with [0] and [1] filled in, and each new link
// starts where its slot starts and keeps to it, with only an ending after it.
function compareSplit(file, split, before, positions, cOcc, bl, cs, describe) {
  const after = positions.map((p) => cOcc[p])
  const d = { file, reference: split.reference, written: split.written, split: split.split, after: after.map(markedOf) }
  const targetsOk = before.targets.length === 1 && after.every((o, k) => isDeepStrictEqual(o.targets, [split.targets[k]]))
  if (!targetsOk) { unexpected('split references have other targets', { ...d, before: before.targets, targets: after.map((o) => o.targets) }); return }
  const newLinks = positions.map((p) => cs.spans.filter((x) => x.occurrence === p))
  if (bl.length !== 1 || newLinks.some((l) => l.length !== 1)) { unexpected('split reference is not one link becoming two', d); return }
  const x = bl[0]
  const written = cs.text.slice(x.start, x.end)
  if (written !== collapse(split.written)) { unexpected('split written is not the base link text', { ...d, base: written }); return }
  const [lit0, lit1, lit2] = collapse(split.split).split(/\[\d\]/)
  const m = new RegExp(`^${escapeRe(lit0)}(.+?)${escapeRe(lit1)}(.+?)${escapeRe(lit2)}$`, 'du').exec(written)
  if (!m) { unexpected('split pattern does not match the written text', d); return }
  const slotsOk = newLinks.every(([y], k) => {
    const [from, to] = m.indices[k + 1]
    return y.start === x.start + from && y.end <= x.start + to && y.end > y.start && isEnding(cs.text.slice(y.end, x.start + to))
  })
  if (!slotsOk) { unexpected('split links do not follow the pattern', { ...d, links: newLinks.map(([y]) => describe(y, cs.text)) }); return }
  splitHrefsByFile.set(file, new Set([...(splitHrefsByFile.get(file) ?? []), ...newLinks.flatMap(([y]) => [y.href, y.kbHref]).filter(Boolean)]))
  bump4b(produced4b, splitId(split))
  intended('reference split into two', d)
}

// citations() per source, entity and target, as the splits change it: one citation of each new
// target, one fewer of the base target.
function expectedSplitDelta() {
  const delta = new Map()
  const add = (src, key, n) => {
    if (!delta.has(src)) delta.set(src, new Map())
    delta.get(src).set(key, (delta.get(src).get(key) ?? 0) + n)
  }
  for (const s of tf4b.splits) {
    const f = base.files[s.file], o = base.refs[`ref ${s.file}#${s.reference}`]
    if (!f || !o) continue
    const src = f.owner.slice(f.owner.indexOf(':') + 1)
    for (const [targets, n] of [[s.targets, 1], [o.targets, -1]]) {
      for (const t of targets) if (!isUrl(t)) { add(src, `${owningEntity(t)} *`, n); add(src, `${owningEntity(t)} ${t}`, n) }
    }
  }
  return delta
}
function splitBacklinkLists() {
  splitLists ??= new Set([...expectedSplitDelta().values()].flatMap((m) => [...m].filter(([, n]) => n !== 0).map(([key]) => key)))
  return splitLists
}
function checkSplitCitations() {
  const before = citations(base), after = citations(cand), delta = expectedSplitDelta()
  for (const src of new Set([...before.keys(), ...after.keys(), ...delta.keys()])) {
    for (const key of new Set([...(before.get(src)?.keys() ?? []), ...(after.get(src)?.keys() ?? []), ...(delta.get(src)?.keys() ?? [])])) {
      const change = (after.get(src)?.get(key) ?? 0) - (before.get(src)?.get(key) ?? 0)
      if (change !== (delta.get(src)?.get(key) ?? 0)) unexpected('citations change other than the splits change them', { source: src, key, change, expected: delta.get(src)?.get(key) ?? 0 })
    }
  }
}

function kbFileOf(key) {
  return common.find((f) => f.endsWith(`/${key.split(':')[1]}.yaml`))
}
function isSubsequence(a, b) {
  let i = 0
  for (const x of b) if (i < a.length && x === a[i]) i++
  return i === a.length
}
function panelsFollowSplit(key, a, b) {
  const hrefs = splitHrefsByFile.get(kbFileOf(key))
  if (!hrefs || !a || !b) return false
  const asText = (list) => list.map((x) => JSON.stringify(x))
  const ta = asText(a), tb = asText(b)
  const extras = b.filter((x, k) => !ta.includes(tb[k]))
  return isSubsequence(ta, tb) && extras.length === b.length - a.length && extras.every((x) => hrefs.has(typeof x === 'string' ? x : x.target))
}
// The description is a truncated excerpt of the body, so a fix can shift where it is cut. A
// split adds a citation of its new target.
function structuredDataFollows4b(key, a, b) {
  const file = kbFileOf(key)
  const edits = fixesByFile.get(file) ?? [], hrefs = splitHrefsByFile.get(file) ?? new Set()
  if (!a || !b || (!edits.length && !hrefs.size)) return false
  const strip = (v) => JSON.stringify({ ...v, '@graph': v['@graph'].map(({ description, citation, ...g }) => g) })
  if (strip(a) !== strip(b)) return false
  return a['@graph'].every((ga, i) => {
    const gb = b['@graph'][i]
    let x = (ga.description ?? '').replace(/…$/, '')
    for (const e of edits) x = x.split((e.phrase ?? e).written).join((e.phrase ?? e).fix)
    const y = (gb.description ?? '').replace(/…$/, '')
    const ca = (ga.citation ?? []).map((c) => c['@id']), cb = (gb.citation ?? []).map((c) => c['@id'])
    const citationsOk = ca.every((c) => cb.includes(c)) && cb.filter((c) => !ca.includes(c)).every((c) => [...hrefs].some((h) => c.endsWith(h)))
    return citationsOk && (x.startsWith(y) || y.startsWith(x))
  })
}

if (termForms4b) {
  const expected = [
    ...tf4b.fixes.map((f) => [fixId(f), 1]),
    ...tf4b.splits.map((s) => [splitId(s), 1]),
    ...tf4b.linkTextFixes.map((r) => [rowId('link text fix', r), r.refs]),
    ...tf4b.parameters.map((r) => [rowId('parameter', r), r.refs]),
    ...tf4b.articles.map((a) => [articleId(a), 1]),
    ...tf4b.linkGrowths.map((r) => [rowId('link growth', r), r.refs ?? 'some']),
    ...tf4b.headwords.map((h) => [headwordId(h), 'some']),
    ...tf4b.quoteMoves.map((q) => [quoteId(q), 'every']),
  ]
  const isProduced = (id, refs) => (refs === 'some' ? (produced4b.get(id) ?? 0) > 0
    : refs === 'every' ? (found4b.get(id) ?? 0) > 0 && produced4b.get(id) === found4b.get(id)
      : produced4b.get(id) === refs)
  for (const [id, refs] of expected) {
    if (!isProduced(id, refs)) unexpected('intended entry not produced', { entry: id, produced: produced4b.get(id) ?? 0, listed: refs, inBase: found4b.get(id) })
  }
  report.info.push({ what: `${mode} entries`, listed: expected.length, produced: expected.filter(([id, refs]) => isProduced(id, refs)).length })
}

const tally = (list) => Object.entries(list.reduce((m, x) => ((m[x.what] = (m[x.what] ?? 0) + 1), m), {}))
console.log(`layer 1 (${mode}): ${common.length} files, ${occurrencesCompared} base occurrences compared, ${otherCompared} other entries compared`)
for (const x of report.info) console.log(`  info: ${JSON.stringify(x).slice(0, 300)}`)
console.log(`  intended: ${report.intended.length}`)
for (const [what, n] of tally(report.intended)) console.log(`    ${n}  ${what}`)
console.log(`  unexpected: ${report.unexpected.length}`)
for (const [what, n] of tally(report.unexpected)) console.log(`    ${n}  ${what}`)
for (const u of report.unexpected.slice(0, 15)) console.log(`  UNEXPECTED ${JSON.stringify(u).slice(0, 700)}`)
if (reportFile) fs.writeFileSync(reportFile, JSON.stringify(report, null, 1))
console.log(report.unexpected.length === 0 ? 'layer 1 PASS' : 'layer 1 FAIL')
process.exit(report.unexpected.length === 0 ? 0 : 1)
