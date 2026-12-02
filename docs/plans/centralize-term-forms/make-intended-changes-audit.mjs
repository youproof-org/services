// node make-intended-changes-audit.mjs <content checkout>/scripts <out.json>
// Writes the intended changes of the term variants audit for `layer1-diff.mjs term-variants-audit`
// from the content repo's reviewed data: the review the audit drafted,
// scripts/audit-term-variants.review.yaml, and the answers that decided it,
// scripts/audit-term-variants.answers.json. `layer1-diff.mjs` runs `intendedChangesAudit` again
// on the same files and fails when the written file differs.
//
//   fixes        a misspelled form the review chose to fix, per reference, as in step 4b
//   headwords    a word the glossary shows that an accepted merge changes: the new default's
//                canonical form, or the canonical form of a merged synonym
//   linkGrowths  the references whose link grows because their variant's word was a cut-off
//                stem: a base link that ends inside the word now covers it, as in step 4b
//   quoteMoves   a term whose quoted variants merged into a plain one: its quotes move into the
//                text around each reference, and an article the reference rendered moves with them
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const yaml = createRequire(new URL('../../../apps/website/package.json', import.meta.url))('js-yaml')
const REVIEW = 'audit-term-variants.review.yaml'
const ANSWERS = 'audit-term-variants.answers.json'
const contentRelative = (file) => file.replace(/^content\//, '')
const parseDisplay = (display) => display?.match(/^(the-)?term-label(?:-(.+))?$/)

/** The term's path as a reference target ends: `<container>.<file name>.terms.<key>`. */
const termPathOf = (file, term) => `${path.basename(path.dirname(file))}.${path.basename(file, '.yaml')}.terms.${term}`

const formOf = (written) => {
  const [base, suffix = ''] = String(written).split(' + ')
  return { base, suffix }
}

export function intendedChangesAudit(scriptsDir) {
  const problems = []
  const review = yaml.load(fs.readFileSync(path.join(scriptsDir, REVIEW), 'utf8'))
  const answers = JSON.parse(fs.readFileSync(path.join(scriptsDir, ANSWERS), 'utf8'))
  const fixes = [], headwords = [], linkGrowths = [], quoteMoves = []
  const fixChosen = (t, x) => Object.entries(answers.decisions).some(([k, v]) => k === `fix-${termPathOf(t.file, t.term)}-${x.variant}-${x.case}` && v === 'fix')

  for (const t of review.flagged) {
    const termPath = termPathOf(t.file, t.term)
    const answer = answers.terms[termPath]
    if (!answer) { problems.push(`${ANSWERS}: no answer for ${termPath}`); continue }
    if (answer.answer === 'reject') continue
    for (const x of t.fixes ?? []) {
      if (!fixChosen(t, x)) continue
      for (const r of x.references) {
        const [file, reference] = r.split('#')
        fixes.push({ file: contentRelative(file), reference: Number(reference), written: x.written, fix: x.fix })
      }
    }
    const oldDefault = Object.keys(t.variants).find((k) => t.variants[k].default)
    if (answer.answer === 'change') {
      const p = answer.proposal
      if (p.default && p.default !== oldDefault) headwords.push({ term: termPath, before: t.variants[oldDefault].word, after: p.variants[p.default].canonical })
      if (p.wrap) quoteMoves.push({ term: termPath, quote: p.wrap, article: p.article })
      continue
    }
    if (answer.answer !== 'accept') { problems.push(`${ANSWERS}: ${termPath} has answer ${answer.answer}`); continue }

    const proposal = t.proposal ?? {}
    const variants = proposal.variants ?? {}
    if (proposal.default) headwords.push({ term: termPath, before: t.variants[oldDefault].word, after: variants[proposal.default].canonical })
    for (const [k, p] of Object.entries(variants)) {
      if (!p.synonym || t.variants[k]?.synonym) continue
      for (const m of p.merges ?? []) if (t.variants[m]?.synonym) headwords.push({ term: termPath, before: t.variants[m].word, after: p.canonical })
    }

    // A reference whose base link ends inside the word its new form links: the link grows to it.
    const newDefault = proposal.default ?? oldDefault
    const growths = new Map()
    for (const ref of t.references ?? []) {
      const oldKey = parseDisplay(ref.display)?.[2] ?? ''
      const newKey = parseDisplay(ref.to.display)?.[2] ?? ''
      const v = t.variants[ref.variant ?? oldDefault]
      const before = oldKey ? (v.cases?.[oldKey] && formOf(v.cases[oldKey])) : { base: v.word, suffix: '' }
      const target = variants[ref.to.variant ?? newDefault]
      const after = newKey ? target?.cases?.[newKey] : target && { base: target.canonical, suffix: '' }
      if (!before || !after) { problems.push(`${REVIEW}: ${termPath} reference ${ref.file}#${ref.reference} has no form`); continue }
      if (after.base.length <= before.base.length) continue
      const linkText = `[${before.base}]${before.suffix}`
      const key = `${linkText} ${target.canonical}`
      const row = growths.get(key) ?? { target: termPath, linkText, words: [target.canonical], refs: 0 }
      row.refs++
      growths.set(key, row)
    }
    linkGrowths.push(...growths.values())
  }
  const byFile = (a, b) => a.file.localeCompare(b.file) || a.reference - b.reference
  return { changes: { fixes: fixes.sort(byFile), headwords, linkGrowths, quoteMoves }, problems }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [scriptsDir, outFile] = process.argv.slice(2)
  const { changes, problems } = intendedChangesAudit(scriptsDir)
  for (const p of problems) console.error(p)
  fs.writeFileSync(outFile, JSON.stringify(changes, null, 1) + '\n')
  console.log(`${changes.fixes.length} fixes, ${changes.headwords.length} headwords, ${changes.linkGrowths.length} link growth rows, ${changes.quoteMoves.length} quote moves`)
  if (problems.length) process.exit(1)
}
