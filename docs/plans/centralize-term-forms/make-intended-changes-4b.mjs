// node make-intended-changes-4b.mjs <content checkout>/scripts <out.json> [layer2-manifest.json]
// Writes the intended changes of step 4b for `layer1-diff.mjs term-forms-4b` from the content
// migration's reviewed data: the typo fixes and splits of migrate-term-forms.fixes.yaml, and the
// link text fixes and moved parameters of migrate-term-forms.variants.yaml. `layer1-diff.mjs`
// runs `intendedChanges4b` again on the same files and fails when the written file differs.
// The layer 2 manifest holds the typo fixes as plain-text before and after, for
// `layer2-classify.mjs step4a`.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const yaml = createRequire(new URL('../../../apps/website/package.json', import.meta.url))('js-yaml')
const FIXES = 'migrate-term-forms.fixes.yaml'
const VARIANTS = 'migrate-term-forms.variants.yaml'
const contentRelative = (file) => file.replace(/^content\//, '')

export function intendedChanges4b(scriptsDir) {
  const problems = []
  const fixesData = yaml.load(fs.readFileSync(path.join(scriptsDir, FIXES), 'utf8')) ?? []
  const variantsData = yaml.load(fs.readFileSync(path.join(scriptsDir, VARIANTS), 'utf8')) ?? {}
  if (!Array.isArray(fixesData)) problems.push(`${FIXES} is not a list`)

  const fixes = [], splits = []
  for (const entry of Array.isArray(fixesData) ? fixesData : []) {
    const where = `${FIXES}: ${entry.file} reference ${entry.reference}`
    if (entry.todo) problems.push(`${where}: still has todo`)
    if (typeof entry.written !== 'string' || !Number.isInteger(entry.reference) || !entry.file) problems.push(`${where}: needs file, reference and written`)
    if ((entry.fix === undefined) === (entry.split === undefined)) { problems.push(`${where}: needs exactly one of fix and split`); continue }
    const file = contentRelative(entry.file)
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

  const linkTextFixes = [], parameters = []
  for (const [target, term] of Object.entries(variantsData)) {
    for (const [linkText, row] of Object.entries({ ...term?.exact, ...term?.review })) {
      if (!row || row.variant === 'keep-text') continue
      const where = `${VARIANTS}: ${target} '${linkText}'`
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
    changes: { fixes: fixes.sort(byPlace), linkTextFixes: linkTextFixes.sort(byRow), splits: splits.sort(byPlace), parameters: parameters.sort(byRow) },
    problems,
  }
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
    ]
    fs.writeFileSync(layer2File, JSON.stringify(rows, null, 1) + '\n')
  }
  console.log(`${changes.fixes.length} fixes, ${changes.linkTextFixes.length} link text fixes, ${changes.splits.length} splits, ${changes.parameters.length} parameter rows`)
}
