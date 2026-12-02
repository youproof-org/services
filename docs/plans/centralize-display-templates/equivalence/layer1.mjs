// node --import tsx --import ./test/support/register.mjs layer1.mjs <grammar dir> <out.json>
// cwd: a website dir, CONTENT_DIR set. <grammar dir> is packages/display-templates/src of a
// services checkout that has the list format, so both builds find their tokens with one grammar.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const [grammarDir, outFile] = process.argv.slice(2)
const contentDir = process.env.CONTENT_DIR
const yaml = createRequire(path.resolve('package.json'))('js-yaml')
const { inlineTokens } = await import(path.join(grammarDir, 'inline-tokens.ts'))
const { fileReferenceTexts } = await import(path.join(grammarDir, 'references.ts'))
const g = await import(path.resolve('lib/content/graph.ts')).then((m) => m.default ?? m)
const graph = g.buildGraphFromRaw(await g.loadRawGraphData())
globalThis.__contentGraph = graph

const fqnOf = (t) => (t.type === 'external' ? t.url : t.fqn)
const targetsOf = (entry) => (entry.targets ?? [entry.target]).map(fqnOf)
const segmentsOf = (entry) =>
  entry.segments.map((s) =>
    s.kind === 'link'
      ? { kind: 'link', text: s.text, target: fqnOf(s.target), href: s.href ?? null, kbHref: s.kbHref ?? null }
      : { kind: 'text', text: s.text },
  )

// atSentenceStart and capitalizeSegments of packages/display-templates, on a resolved reference.
const atSentenceStart = (text, index, startsSentence) => {
  const before = text.slice(0, index).trimEnd()
  return before.length === 0 ? startsSentence : /[.!?]$/.test(before)
}
const capitalizeShown = (resolved) => resolved.replace(/^([\s\u27e6]*)(\S)/u, (_, lead, ch) => lead + ch.toUpperCase())

const MAPS = ['chapters', 'sections', 'definitions', 'theorems', 'proofs', 'remarks', 'articles', 'newsletters', 'pages', 'landings']
const ownerKey = new Map()
for (const map of MAPS) for (const [key, node] of graph[map] ?? []) ownerKey.set(node, `${map}:${key}`)
const KB_TYPES = { definition: 'definitions', theorem: 'theorems', proof: 'proofs', remark: 'remarks' }
const STANDALONE = { article: 'articles', newsletter: 'newsletters', page: 'pages', landing: 'landings' }

function ownerOf(rel, doc) {
  const one = (map, test) => {
    const found = [...(graph[map]?.values() ?? [])].filter(test)
    if (found.length !== 1) throw new Error(`${rel}: ${found.length} ${map} match`)
    return found[0]
  }
  if (doc.type === 'chapter') return one('chapters', (n) => n.name === doc.name)
  if (doc.type === 'section') {
    const chapter = yaml.load(fs.readFileSync(path.join(contentDir, path.dirname(rel), 'chapter.yaml'), 'utf8'))
    return one('sections', (n) => n.name === doc.name && chapterNameOfSection.get(n) === chapter.name)
  }
  if (KB_TYPES[doc.type]) return one(KB_TYPES[doc.type], (n) => n.name === doc.name)
  if (STANDALONE[doc.type]) return one(STANDALONE[doc.type], (n) => n.name === doc.name || n.slug === doc.slug)
  return undefined
}
const chapterNameOfSection = new Map()
for (const chapter of graph.chapters.values()) for (const s of chapter.sections) chapterNameOfSection.set(s, chapter.name)

function* yamlFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) yield* yamlFiles(full)
    else if (e.name.endsWith('.yaml')) yield full
  }
}

const kindOf = (type) =>
  KB_TYPES[type] ? 'entity' : type === 'section' || type === 'chapter' ? type : STANDALONE[type] ? 'standalone' : undefined

const out = { refs: {}, files: {}, owners: {}, problems: [] }
const seenOwners = new Set()
for (const full of yamlFiles(contentDir)) {
  const rel = path.relative(contentDir, full)
  const doc = yaml.load(fs.readFileSync(full, 'utf8'))
  const kind = kindOf(doc?.type)
  if (!kind) continue
  const node = ownerOf(rel, doc)
  seenOwners.add(node)
  const refs = node.references ?? {}
  const listFormat = Array.isArray(refs)
  const used = new Map()
  const sequence = []
  let n = 0
  const resolve = (token, source) => {
    const k = listFormat ? token.index : token.key
    const entry = token.kind === (listFormat ? 'ref' : 'legacy-ref') ? refs[k] : undefined
    if (entry === undefined) {
      if (token.kind === 'ref' || listFormat) out.problems.push(`${rel}: token ${source} has no reference`)
      return source
    }
    used.set(k, (used.get(k) ?? 0) + 1)
    sequence.push(k)
    const segments = segmentsOf(entry)
    out.refs[`ref ${rel}#${n}`] = { targets: targetsOf(entry), segments }
    n++
    return segments.map((s) => (s.kind === 'link' ? `\u27e6${s.text}\u27e7` : s.text)).join('')
  }
  // marked: the references filled in as they resolve. shown: the same, with a reference that
  // starts a sentence capitalized as InlineText shows it.
  const render = (text, startsSentence = true) => {
    let marked = '', shown = ''
    let at = 0
    for (const { token, start, source } of inlineTokens(text)) {
      const between = text.slice(at, start)
      marked += between
      shown += between
      at = start + source.length
      const sentenceStart = atSentenceStart(text, start, startsSentence)
      if (token.kind === 'ref' || token.kind === 'legacy-ref') {
        const resolved = resolve(token, source)
        marked += resolved
        shown += sentenceStart && resolved !== source ? capitalizeShown(resolved) : resolved
      } else if (token.kind === 'bold-italic' || token.kind === 'bold') {
        const fence = token.kind === 'bold' ? '**' : '***'
        const inner = render(token.inner, sentenceStart)
        marked += fence + inner.marked + fence
        shown += fence + inner.shown + fence
      } else {
        marked += source
        shown += source
      }
    }
    return { marked: marked + text.slice(at), shown: shown + text.slice(at) }
  }
  const rendered = fileReferenceTexts(doc, kind).map((text) => render(text))
  const marked = rendered.map((r) => r.marked)
  const keys = listFormat ? refs.map((_, i) => i) : Object.keys(refs)
  const unused = keys.filter((k) => !used.has(k))
  const reused = listFormat ? keys.filter((k) => used.get(k) > 1) : []
  const inOrder = listFormat ? sequence.every((k, i) => k === i) : undefined
  out.files[rel] = {
    owner: ownerKey.get(node),
    occurrences: n,
    declared: listFormat
      ? refs.map((e, i) => ({ item: i, targets: targetsOf(e) }))
      : Object.entries(refs).map(([key, e]) => ({ key, targets: targetsOf(e) })),
    unused,
    reused,
    inOrder,
    marked,
    shown: rendered.map((r) => r.shown),
  }
}
for (const map of MAPS) {
  for (const [key, node] of graph[map] ?? []) {
    const refs = node.references ?? []
    const count = Array.isArray(refs) ? refs.length : Object.keys(refs).length
    if (count > 0 && !seenOwners.has(node)) out.problems.push(`${map}:${key} has ${count} references but no content file was matched to it`)
    for (const section of map === 'articles' || map === 'newsletters' || map === 'pages' || map === 'landings' ? node.sections ?? [] : []) {
      const sr = section.references ?? []
      if ((Array.isArray(sr) ? sr.length : Object.keys(sr).length) > 0) out.problems.push(`${map}:${key} section ${section.name} has references the scan doesn't cover`)
    }
  }
}

const tree = (rows) => rows.map((r) => ({ fqn: r.fqn, title: r.title, count: r.count, children: tree(r.children) }))
for (const [entity, b] of graph.backlinks) {
  out.owners[`backlinks ${entity} *`] = tree(b.all)
  for (const [target, rows] of b.byTarget) out.owners[`backlinks ${entity} ${target}`] = tree(rows)
}

// The label registry: lib/i18n/labels.json since the claim noun plan, entity-labels.json before.
const registryFile = ['lib/i18n/labels.json', 'lib/i18n/entity-labels.json'].find((f) => fs.existsSync(f))
const registryData = JSON.parse(fs.readFileSync(registryFile, 'utf8'))
out.registry = { file: registryFile, claim: Object.fromEntries(Object.entries(registryData).map(([locale, types]) => [locale, types.claim ?? null])) }

// A claim panel's title: kbClaimTitle where the registry names claims, the kbPanelClaim
// locale label before. KbEntityPage and ReferencePanel both build it from webClaims.
const { formatLocaleLabel } = await import(path.resolve('lib/i18n/config.ts'))
const claimTitle = g.kbClaimTitle
  ? (owner, index) => g.kbClaimTitle(owner, index)
  : (owner, index) => formatLocaleLabel(owner.locale, 'kbPanelClaim', { index: index + 1 })
out.claimTitleSource = g.kbClaimTitle ? 'kbClaimTitle' : 'kbPanelClaim'

let panels, webClaims
globalThis.React ??= (await import(createRequire(path.resolve('package.json')).resolve('react'))).default
try {
  panels = (await import(path.resolve('components/kb/panels/ReferencePanel.tsx'))).referencePanels
} catch (err) {
  out.problems.push(`referencePanels not loaded: ${err.message.split('\n')[0]}`)
}
try {
  webClaims = (await import(path.resolve('components/kb/panels/ClaimPanel.tsx'))).webClaims
} catch (err) {
  out.problems.push(`webClaims not loaded: ${err.message.split('\n')[0]}`)
}
let termPanelTitle
try {
  termPanelTitle = (await import(path.resolve('components/kb/panels/TermPanel.tsx'))).TermPanelTitle
} catch (err) {
  out.problems.push(`TermPanelTitle not loaded: ${err.message.split('\n')[0]}`)
}
// The text a server component's element tree shows: string children and each InlineText's `text`.
function elementTexts(el) {
  if (el === null || el === undefined || typeof el === 'boolean') return []
  if (typeof el === 'string' || typeof el === 'number') return [String(el)]
  if (Array.isArray(el)) return el.flatMap(elementTexts)
  if (typeof el.type === 'function' && typeof el.props?.text !== 'string') return elementTexts(el.type(el.props))
  if (typeof el.props?.text === 'string') return [el.props.text]
  return elementTexts(el.props?.children)
}
const titleText = (t) => (typeof t === 'string' ? t : typeof t?.props?.text === 'string' ? t.props.text : null)
const sd = await import(path.resolve('lib/content/structured-data.ts')).then((m) => m.default ?? m)
const { glossaryRows } = await import(path.resolve('lib/content/glossary-rows.ts'))
const urls = await import(path.resolve('lib/content/urls.ts')).then((m) => m.default ?? m)
const rows = glossaryRows(graph.glossary)
out.owners['glossaryOrder'] = rows.map((r) => `${r.name} | ${r.ownerName} | ${r.termKey}`)
for (const r of rows) {
  const key = `glossaryRows ${r.href}`
  ;(out.owners[key] ??= []).push({ name: r.name, canonical: r.canonical, isCanonical: r.isCanonical, ownerName: r.ownerName, ownerTitle: r.ownerTitle, termKey: r.termKey })
}
for (const node of g.kbNodes(graph)) {
  const id = `${node.type}:${node.name}`
  out.owners[`kbNodeLabel ${id}`] = g.kbNodeLabel(graph, node)
  out.owners[`kbNodeTitle ${id}`] = g.kbNodeTitle(graph, node)
  out.owners[`kbEntityRowLines ${id}`] = g.kbEntityRowLines(graph, node)
  if (!g.kbPageExists(graph, node)) continue
  if (webClaims) {
    const claims = webClaims(node).map((claim, index) => ({ claim: claim.name, title: claimTitle(node, index) }))
    if (claims.length) out.owners[`kbClaimTitles ${id}`] = { claimLabel: node.claimLabel ?? null, claims }
  }
  if (panels) {
    const sections = panels(node)
    out.owners[`referencePanels ${id}`] = sections.map((p) => p.target)
    const fqnOfHref = new Map()
    for (const entry of Array.isArray(node.references) ? node.references : Object.values(node.references ?? {})) {
      for (const s of entry.segments ?? []) if (s.kind === 'link') for (const h of [s.href, s.kbHref]) if (h) fqnOfHref.set(h, fqnOf(s.target))
    }
    out.owners[`referencePanelTitles ${id}`] = sections.map((p) => ({ target: p.target, fqn: fqnOfHref.get(p.target) ?? null, title: titleText(p.title) }))
  }
  const structuredData = sd.kbEntityStructuredData(graph, node)
  out.owners[`structuredData ${id}`] = structuredData
  const definedTerms = structuredData['@graph'].filter((x) => x['@type'] === 'DefinedTerm')
  for (const [termKey, term] of Object.entries(node.terms ?? {})) {
    if (termPanelTitle) out.owners[`termPanelTitle ${id} ${termKey}`] = elementTexts(termPanelTitle({ locale: node.locale, term }))
    const anchor = `#${urls.termAnchorId(urls.ownPageScope(node), termKey, term)}`
    const found = definedTerms.filter((x) => x['@id'].endsWith(anchor))
    if (found.length !== 1) out.problems.push(`${id}: ${found.length} DefinedTerm nodes for term ${termKey}`)
    out.owners[`definedTerm ${id} ${termKey}`] = found.map((x) => ({ name: x.name, alternateName: x.alternateName ?? null }))
  }
}

const sortKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]))
fs.writeFileSync(outFile, JSON.stringify({ ...out, refs: sortKeys(out.refs), owners: sortKeys(out.owners) }, null, 1) + '\n')
console.log(`${Object.keys(out.refs).length} reference occurrences in ${Object.keys(out.files).length} files, ${Object.keys(out.owners).length} other entries, ${out.problems.length} problems`)
for (const p of out.problems.slice(0, 20)) console.log(`  ${p}`)
