/**
 * The `terms` map of a definition, theorem, proof or remark. A term declares its
 * words as variants, each in the label registry's variant shape with sparse
 * `cases`: a variant defines only the case keys its references use, out of the
 * keys its locale declares in the registry. `default` names the variant that is
 * the term's canonical form, and the variants marked `synonym: true` are the
 * names the glossary lists beside it.
 *
 * The reader derives `canonical` and `synonyms` from the variants, so code that
 * shows a term's names reads them as it did when they were authored directly.
 */

import { KEBAB_CASE, type InflectedForm } from './labels'

export const TERM_MIGRATION_SCRIPT = 'scripts/migrate-term-forms.mjs'

export interface TermVariant {
  canonical: string
  synonym?: boolean
  cases?: Record<string, InflectedForm>
}

export interface TermDefinition {
  display: string
  // Localized fragment identifier, as for a claim: `#term-{slug}` on the node that
  // introduces the term. Falls back to the term's map key when absent.
  slug?: string
  default: string
  variants: Record<string, TermVariant>
  canonical: string
  synonyms: string[]
}

export type TermMap = Record<string, TermDefinition>

export interface TermMapScope {
  locale: string
  /** The case keys the locale declares in the label registry. */
  cases: readonly string[]
}

export interface TermMapReadResult {
  terms: TermMap | undefined
  errors: string[]
}

const isMapping = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const has = (record: Record<string, unknown>, key: string): boolean =>
  Object.prototype.hasOwnProperty.call(record, key)

/**
 * Read a parsed `terms` map and check every term in it, reporting every problem at
 * once. A term that has a problem is left out of `terms`.
 */
export function readTermMap(raw: unknown, scope: TermMapScope): TermMapReadResult {
  if (raw === undefined || raw === null) return { terms: undefined, errors: [] }
  if (!isMapping(raw)) return { terms: undefined, errors: ["'terms' must be a mapping of term keys to terms"] }
  const terms: TermMap = {}
  const errors: string[] = []
  for (const [key, value] of Object.entries(raw)) {
    const termErrors: string[] = []
    const term = readTerm(value, `terms.${key}`, scope, termErrors)
    if (term && termErrors.length === 0) terms[key] = term
    errors.push(...termErrors)
  }
  return { terms, errors }
}

function readTerm(raw: unknown, where: string, scope: TermMapScope, errors: string[]): TermDefinition | undefined {
  if (!isMapping(raw)) {
    errors.push(`${where}: a term must be a mapping`)
    return undefined
  }
  if (has(raw, 'canonical') || has(raw, 'synonyms')) {
    errors.push(
      `${where}: 'canonical' and 'synonyms' on a term are no longer supported. A term now lists its words ` +
        "under 'variants', each with a 'canonical' word, 'synonym: true' when the glossary lists it, and " +
        "the 'cases' its references use, and 'default' names the variant that is the term's canonical form. " +
        `Run ${TERM_MIGRATION_SCRIPT} in the content repo to convert the file.`,
    )
    return undefined
  }
  if (!has(raw, 'default')) errors.push(`${where}: no 'default' variant`)
  if (!has(raw, 'variants')) {
    errors.push(`${where}: no 'variants'`)
    return undefined
  }
  if (!isMapping(raw.variants)) {
    errors.push(`${where}: 'variants' must be a mapping of variant keys to variants`)
    return undefined
  }

  const variants: Record<string, TermVariant> = {}
  const variantByCanonical = new Map<string, string>()
  for (const [name, value] of Object.entries(raw.variants)) {
    const variant = readVariant(value, `${where}.variants.${name}`, name, scope, errors)
    if (!variant) continue
    variants[name] = variant
    const earlier = variantByCanonical.get(variant.canonical)
    if (earlier !== undefined) {
      errors.push(`${where}: variants '${earlier}' and '${name}' have the same canonical word '${variant.canonical}'`)
    } else {
      variantByCanonical.set(variant.canonical, name)
    }
  }

  if (!has(raw, 'default')) return undefined
  const defaultName = raw.default
  if (typeof defaultName !== 'string' || !has(raw.variants, defaultName)) {
    errors.push(`${where}: default '${String(defaultName)}' is not one of its variants`)
    return undefined
  }
  const defaultVariant = variants[defaultName]
  if (!defaultVariant) return undefined

  return {
    display: raw.display as string,
    ...(raw.slug !== undefined ? { slug: raw.slug as string } : {}),
    default: defaultName,
    variants,
    canonical: defaultVariant.canonical,
    synonyms: Object.values(variants)
      .filter((variant) => variant.synonym === true)
      .map((variant) => variant.canonical),
  }
}

function readVariant(
  raw: unknown,
  where: string,
  name: string,
  scope: TermMapScope,
  errors: string[],
): TermVariant | undefined {
  const before = errors.length
  if (!KEBAB_CASE.test(name)) errors.push(`${where}: variant key is not kebab-case`)
  if (!isMapping(raw)) {
    errors.push(`${where}: a variant must be a mapping`)
    return undefined
  }
  if (typeof raw.canonical !== 'string' || raw.canonical === '') errors.push(`${where}: no canonical word`)
  if (raw.synonym !== undefined && typeof raw.synonym !== 'boolean') {
    errors.push(`${where}: 'synonym' must be true or false`)
  }

  let cases: Record<string, InflectedForm> | undefined
  if (raw.cases !== undefined) {
    if (!isMapping(raw.cases)) {
      errors.push(`${where}: 'cases' must be a mapping of case keys to forms`)
    } else {
      cases = {}
      for (const [key, form] of Object.entries(raw.cases)) {
        const read = readForm(form, `${where}: case '${key}'`, errors)
        if (!scope.cases.includes(key)) errors.push(`${where}: case '${key}' is not declared for '${scope.locale}'`)
        else if (read) cases[key] = read
      }
    }
  }

  if (errors.length > before) return undefined
  return {
    canonical: raw.canonical as string,
    ...(raw.synonym !== undefined ? { synonym: raw.synonym as boolean } : {}),
    ...(cases !== undefined ? { cases } : {}),
  }
}

function readForm(raw: unknown, where: string, errors: string[]): InflectedForm | undefined {
  const base = isMapping(raw) ? raw.base : undefined
  if (typeof base !== 'string' || base === '') {
    errors.push(`${where} has no base`)
    return undefined
  }
  const suffix = (raw as Record<string, unknown>).suffix
  if (suffix !== undefined && typeof suffix !== 'string') {
    errors.push(`${where} has a suffix that is not text`)
    return undefined
  }
  return suffix === undefined ? { base } : { base, suffix }
}
