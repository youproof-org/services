// node make-intended-changes-4b.mjs <content checkout>/scripts <out.json> [layer2-manifest.json]
// Writes the intended changes of step 4b for `layer1-diff.mjs term-forms-4b` from the content
// migration's reviewed data: the typo fixes, article fixes and splits of migrate-term-forms.fixes.yaml,
// and the link text fixes, moved parameters and links that grow to a variant word of
// migrate-term-forms.variants.yaml. An article entry that keeps the article in the text changes no page. `layer1-diff.mjs`
// runs `intendedChanges4b` again on the same files and fails when the written file differs.
// The layer 2 manifest holds the typo and article fixes as plain-text before and after, for
// `layer2-classify.mjs step4a`.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const yaml = createRequire(new URL('../../../apps/website/package.json', import.meta.url))('js-yaml')
const FIXES = 'migrate-term-forms.fixes.yaml'
const VARIANTS = 'migrate-term-forms.variants.yaml'
const contentRelative = (file) => file.replace(/^content\//, '')
const ARTICLES = ['a', 'az']
const ARTICLE_KEEPS_TEXT = 'text'
const lower = (s) => s.toLocaleLowerCase('hu')

export function intendedChanges4b(scriptsDir) {
  const problems = []
  const fixesData = yaml.load(fs.readFileSync(path.join(scriptsDir, FIXES), 'utf8')) ?? []
  const variantsData = yaml.load(fs.readFileSync(path.join(scriptsDir, VARIANTS), 'utf8')) ?? {}
  if (!Array.isArray(fixesData)) problems.push(`${FIXES} is not a list`)

  const fixes = [], splits = [], articles = []
  for (const entry of Array.isArray(fixesData) ? fixesData : []) {
    const where = `${FIXES}: ${entry.file} reference ${entry.reference}`
    if (entry.todo) problems.push(`${where}: still has todo`)
    if (typeof entry.written !== 'string' || !Number.isInteger(entry.reference) || !entry.file) problems.push(`${where}: needs file, reference and written`)
    if (['fix', 'split', 'article'].filter((k) => entry[k] !== undefined).length !== 1) { problems.push(`${where}: needs exactly one of fix, split and article`); continue }
    const file = contentRelative(entry.file)
    if (entry.article !== undefined) {
      const [article, ...word] = String(entry.written).split(' ')
      if (!/^az?$/i.test(article) || !word.length) problems.push(`${where}: an article's written is the article and the word after it`)
      else if (entry.article === ARTICLE_KEEPS_TEXT) continue
      else if (!ARTICLES.includes(entry.article)) problems.push(`${where}: article is '${entry.article}', not a, az or ${ARTICLE_KEEPS_TEXT}`)
      else articles.push({ file, reference: entry.reference, written: entry.written, article: entry.article })
      continue
    }
    if (entry.fix !== undefined) {
      if (entry.fix === entry.written) problems.push(`${where}: fix is the written word`)
      fixes.push({ file, reference: entry.reference, written: entry.written, fix: entry.fix })
      continue
    }
    const slots = [...entry.split.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]))
    const references = entry.references ?? []
    if (slots.join() !== '0,1' || references.length !== 2 || references.some((r) => !r.target)) {
      problems.push(`${where}: a split needs [0] and [1] in order and two references with a target`)
      continue
    }
    splits.push({ file, reference: entry.reference, written: entry.written, split: entry.split, targets: references.map((r) => r.target) })
  }

  const linkTextFixes = [], parameters = [], linkGrowths = []
  for (const [target, term] of Object.entries(variantsData)) {
    for (const [linkText, row] of Object.entries({ ...term?.exact, ...term?.review })) {
      if (!row || row.variant === 'keep-text') continue
      const where = `${VARIANTS}: ${target} '${linkText}'`
      const growth = linkGrowthOf(row, term.variants ?? {}, linkText)
      if (growth) linkGrowths.push({ target, linkText, ...growth })
      if (row.fix !== undefined && row.math === 'parameter') problems.push(`${where}: a fix and a moved parameter on one row is not something the check knows`)
      if (row.fix !== undefined) linkTextFixes.push({ target, linkText, fix: row.fix, refs: row.refs })
      if (row.math === 'parameter') {
        if (!row.outside) problems.push(`${where}: a parameter row without outside`)
        else parameters.push({ target, linkText, outside: row.outside, refs: row.refs })
      }
    }
  }
  const byPlace = (a, b) => a.file.localeCompare(b.file) || a.reference - b.reference
  const byRow = (a, b) => a.target.localeCompare(b.target) || a.linkText.localeCompare(b.linkText)
  return {
    changes: {
      fixes: fixes.sort(byPlace), linkTextFixes: linkTextFixes.sort(byRow), splits: splits.sort(byPlace), parameters: parameters.sort(byRow),
      articles: articles.sort(byPlace), linkGrowths: linkGrowths.sort(byRow),
    },
    problems,
  }
}

// The words a row's link may grow to over the letters after it: the derived variants the letters
// spell, for some of its references, or, for every reference, its own variant when that word is
// the link and more (`[megoldásszám]ra` as the variant `megoldásszámra`).
function linkGrowthOf(row, variants, linkText) {
  const linkPart = linkText.match(/^\[([^\]]+)\]/)?.[1] ?? linkText
  const own = variants[row.variant]?.canonical
  if (own && own.length > linkPart.length && lower(own).startsWith(lower(linkPart))) return { words: [own], refs: row.refs }
  const derived = (row.derived ?? []).map((key) => variants[key]?.canonical).filter(Boolean)
  return derived.length ? { words: derived } : null
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [scriptsDir, outFile, layer2File] = process.argv.slice(2)
  const { changes, problems } = intendedChanges4b(scriptsDir)
  if (problems.length) {
    for (const p of problems) console.error(p)
    process.exit(1)
  }
  fs.writeFileSync(outFile, JSON.stringify(changes, null, 1) + '\n')
  if (layer2File) {
    const rows = [
      ...changes.fixes.map((f) => ({ file: f.file, before: f.written, after: f.fix })),
      ...changes.linkTextFixes.map((r) => ({ target: r.target, before: r.linkText.replace(/[[\]]/g, ''), after: r.fix })),
      ...changes.articles.map((a) => ({ file: a.file, before: a.written, after: [a.article, ...a.written.split(' ').slice(1)].join(' ') })),
    ]
    fs.writeFileSync(layer2File, JSON.stringify(rows, null, 1) + '\n')
  }
  console.log(`${changes.fixes.length} fixes, ${changes.articles.length} article fixes, ${changes.linkTextFixes.length} link text fixes, ${changes.splits.length} splits, ${changes.parameters.length} parameter rows, ${changes.linkGrowths.length} link growth rows`)
}
