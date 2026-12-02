const fs = require('fs')
const path = require('path')

const [contentDir, yamlModule] = process.argv.slice(2)
if (!contentDir || !yamlModule) {
  console.error('usage: node measure.cjs <content dir> <js-yaml module path>')
  process.exit(1)
}
const yaml = require(yamlModule)

const ENDINGS = [
  ['pl-ine', /^(o|e|a|ö)?k(ban|ben)$/],
  ['poss-dat', /^j?(á|é)n(a|e)k$/],
  ['poss-ine', /^j?(á|é)b(a|e)n$/],
  ['poss-ela', /^j?(á|é)b(ó|ő)l$/],
  ['ine', /^(ban|ben)$/],
  ['ela', /^(ból|ből)$/],
  ['all', /^(hoz|hez|höz)$/],
  ['dat', /^(nak|nek)$/],
  ['sub', /^(ra|re)$/],
  ['ins', /^[bcdfghjklmnprstvz]{1,2}(a|e)l$/],
  ['acc', /^(o|e|a|ö)?t$/],
  ['pl', /^(o|e|a|ö)?k$/],
  ['poss', /^j?(a|e)$/],
]
const caseOf = (ending) => ENDINGS.find(([, shape]) => shape.test(ending))?.[0]

const files = []
const collect = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) collect(full)
    else if (/\.ya?ml$/.test(entry.name) && !full.includes('display-templates')) files.push(full)
  }
}
collect(contentDir)

const bump = (map, key, by = 1) => { map[key] = (map[key] ?? 0) + by }
const unbracket = (text) => text.replace(/[[\]]/g, '')
const isTermTarget = (target) => typeof target === 'string' && /\.terms\.[^.]+$/.test(target)
const termKey = (target) => target.match(/([^.]+\.[^.]+)\.terms\.([^.]+)$/).slice(1).join('.terms.')

const terms = {}
const ownersByType = {}
const references = []
const citations = []
const termChains = []
const CHAIN = /\[\d+\][\p{L}-]*(?:(?:,| és| vagy| illetve|, valamint)(?: az?)? \[\d+\][\p{L}-]*)+/gu

const isMathField = (node, key) =>
  key === 'rows' || key === 'formula' || (key === 'content' && node.type === 'formula')

const textsOf = (node, out) => {
  if (typeof node === 'string') out.push(node)
  else if (Array.isArray(node)) node.forEach((child) => textsOf(child, out))
  else if (node && typeof node === 'object' && !Array.isArray(node.references)) {
    for (const [key, child] of Object.entries(node)) if (!isMathField(node, key) && key !== 'terms') textsOf(child, out)
  }
  return out
}

const readOwner = (node) => {
  if (Array.isArray(node)) return node.forEach(readOwner)
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node.references)) {
    const items = node.references
    for (const item of items) {
      for (const target of item.targets ?? [item.target]) {
        if (isTermTarget(target)) references.push({ target: termKey(target), text: item.text, display: item.display })
      }
    }
    const texts = []
    for (const [key, child] of Object.entries(node)) if (key !== 'references' && key !== 'terms' && !isMathField(node, key)) textsOf(child, texts)
    for (const text of texts) {
      const prose = text.replace(/\$[^$]*\$/g, (math) => ' '.repeat(math.length))
      for (const chain of prose.matchAll(CHAIN)) {
        const members = [...chain[0].matchAll(/\[(\d+)\]([\p{L}-]*)/gu)]
        if (!members.every((member) => isTermTarget(items[Number(member[1])]?.target))) continue
        termChains.push({ length: members.length, endings: new Set(members.map((member) => member[2])).size })
      }
      for (const token of prose.matchAll(/\[(\d+)\]([\p{L}-]*)/gu)) {
        const item = items[Number(token[1])]
        if (!item || !isTermTarget(item.target) || item.text === undefined) continue
        const article = prose.slice(Math.max(0, token.index - 4), token.index).match(/(?:^|\s)(az?)\s$/i)?.[1].toLowerCase()
        citations.push({ target: termKey(item.target), text: item.text, ending: token[2], article })
      }
    }
  }
  for (const [key, child] of Object.entries(node)) if (key !== 'references') readOwner(child)
}

for (const file of files) {
  let doc
  try { doc = yaml.load(fs.readFileSync(file, 'utf8')) } catch { continue }
  if (!doc || typeof doc !== 'object') continue
  if (doc.terms && typeof doc.terms === 'object') {
    bump(ownersByType, doc.type)
    for (const [key, term] of Object.entries(doc.terms)) terms[`${doc.type}s.${doc.name}.terms.${key}`] = { ...term, owner: doc.type }
  }
  readOwner(doc)
}

const all = Object.values(terms)
const termsByOwner = {}
all.forEach((term) => bump(termsByOwner, term.owner))
const links = (text) => (text.match(/\[/g) ?? []).length

console.log('== Terms')
console.log('files that define terms:', JSON.stringify(ownersByType))
console.log('terms:', all.length, JSON.stringify(termsByOwner))
console.log('terms with synonyms:', all.filter((term) => term.synonyms?.length).length,
  '| synonyms:', all.reduce((sum, term) => sum + (term.synonyms?.length ?? 0), 0))
console.log('display: whole text bold-italic', all.filter((term) => links(term.display) === 0).length,
  '| one marked part', all.filter((term) => links(term.display) === 1).length,
  '| several marked parts', all.filter((term) => links(term.display) > 1).length)

console.log('\n== References to terms')
console.log('references:', references.length,
  '| with text', references.filter((ref) => ref.text !== undefined).length,
  '| with display', references.filter((ref) => ref.display !== undefined).length)
console.log('terms cited:', new Set(references.map((ref) => ref.target)).size, 'of', all.length)
console.log('distinct link texts:', new Set(references.map((ref) => ref.text)).size,
  '| distinct (term, link text):', new Set(references.map((ref) => `${ref.target}|${ref.text}`)).size)
console.log('link text with [...] inside:', references.filter((ref) => /\[/.test(ref.text ?? '')).length,
  '| with math:', references.filter((ref) => /\$/.test(ref.text ?? '')).length)

const wordClass = {}
const pairsByClass = {}
for (const ref of references) {
  const term = terms[ref.target]
  const word = unbracket(ref.text ?? '').toLowerCase()
  const kind = !term ? 'unresolved'
    : word === String(term.canonical).toLowerCase() ? 'the canonical form'
    : (term.synonyms ?? []).some((synonym) => synonym.toLowerCase() === word) ? 'a synonym'
    : /\$/.test(word) ? 'another word, with math'
    : 'another word'
  bump(wordClass, kind)
  ;(pairsByClass[kind] ??= new Set()).add(`${ref.target}|${word}`)
}
console.log('link text, brackets aside, is:')
for (const [kind, count] of Object.entries(wordClass)) console.log(`  ${kind}: ${count} references, ${pairsByClass[kind].size} distinct (term, text)`)

const textsPerTerm = {}
for (const ref of references) (textsPerTerm[ref.target] ??= new Set()).add(unbracket(ref.text ?? ''))
const histogram = {}
Object.values(textsPerTerm).forEach((texts) => bump(histogram, texts.size <= 5 ? String(texts.size) : texts.size <= 10 ? '6-10' : '11+'))
console.log('distinct link texts per cited term:', JSON.stringify(histogram))

console.log('\n== Letters typed after the token')
const withEnding = citations.filter((citation) => citation.ending)
console.log('citations read from the text:', citations.length,
  '| followed by letters:', withEnding.length,
  '| preceded by a/az:', citations.filter((citation) => citation.article).length)
const endings = {}
const byCase = {}
for (const citation of withEnding) {
  bump(endings, citation.ending)
  bump(byCase, caseOf(citation.ending) ?? '(no existing case key)')
}
console.log('distinct endings:', Object.keys(endings).length)
console.log('by the existing case key the ending has the shape of:')
for (const [key, count] of Object.entries(byCase).sort((a, b) => b[1] - a[1])) console.log(`  ${key}: ${count}`)
const unmatched = Object.entries(endings).filter(([ending]) => !caseOf(ending)).sort((a, b) => b[1] - a[1])
console.log('endings with no existing case key:', unmatched.length, 'distinct; the 40 most used:')
console.log('  ' + unmatched.slice(0, 40).map(([ending, count]) => `${ending} ${count}`).join(', '))

const surfaces = {}
for (const citation of citations) (surfaces[citation.target] ??= new Set()).add(`${unbracket(citation.text)}|${citation.ending}`)
const sizes = Object.values(surfaces).map((set) => set.size).sort((a, b) => a - b)
console.log('distinct (term, link text, ending):', sizes.reduce((sum, size) => sum + size, 0),
  '| median per term', sizes[sizes.length >> 1], '| most', sizes[sizes.length - 1])

console.log('\n== Articles written before the token')
const VOWEL = /^[aáeéiíoóöőuúüű]/i
const articles = { agree: 0, disagree: [], 'not a letter first': 0 }
for (const citation of citations.filter((entry) => entry.article)) {
  const word = unbracket(citation.text)
  if (!/^\p{L}/u.test(word)) articles['not a letter first']++
  else if ((VOWEL.test(word) ? 'az' : 'a') === citation.article) articles.agree++
  else articles.disagree.push(`${citation.article} ${word}`)
}
console.log('article fits the first letter of the link text:', articles.agree,
  '| does not:', articles.disagree.length,
  '| link text starts with math or punctuation:', articles['not a letter first'])
console.log('  ' + articles.disagree.join(', '))

console.log('\n== Math in the link text')
const skeleton = (text) => unbracket(text).toLowerCase().replace(/\$[^$]*\$/g, '#')
const withMath = references.filter((ref) => /\$/.test(ref.text ?? ''))
const mathKinds = {}
for (const ref of withMath) {
  const term = terms[ref.target]
  const names = [String(term.canonical), ...(term.synonyms ?? [])]
  const word = unbracket(ref.text).toLowerCase()
  bump(mathKinds, names.some((name) => name.toLowerCase() === word) ? 'exactly a declared name'
    : names.some((name) => name.includes('$') && skeleton(name) === skeleton(ref.text)) ? 'a declared name with another symbol'
    : 'something else')
}
console.log('references:', withMath.length, '| terms:', new Set(withMath.map((ref) => ref.target)).size, '|', JSON.stringify(mathKinds))

console.log('\n== Term references chained in the text')
const chainLengths = {}
termChains.forEach((chain) => bump(chainLengths, chain.length))
console.log('chains (a comma or a conjunction between the tokens):', termChains.length,
  '| by length:', JSON.stringify(chainLengths),
  '| every member has the same ending:', termChains.filter((chain) => chain.endings === 1).length)
