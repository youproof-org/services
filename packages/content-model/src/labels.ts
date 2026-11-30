/**
 * The word for each label type, per locale, and its inflected forms. The label
 * types are the KB entity types plus `claim`, the word for a claim, which is not a
 * KB entity. An entity names one of its type's variants (a theorem can be a
 * `lemma`), or gets the type's `default`. A canonical word is lowercase except for
 * a leading capital on a proper noun. Variant keys are language-independent; each
 * locale declares the case keys it inflects for, and every variant in that locale
 * defines exactly those, so a display template's case is valid for any target in
 * the locale.
 *
 * The registry is data (the website's lib/i18n/labels.json); everything here
 * takes it parsed, so a reader can load it from wherever it lives.
 */

export const KB_ENTITY_TYPES = ['definition', 'theorem', 'proof', 'remark'] as const
export type KbEntityType = (typeof KB_ENTITY_TYPES)[number]

export const LABEL_TYPES = [...KB_ENTITY_TYPES, 'claim'] as const
export type LabelTypeName = (typeof LABEL_TYPES)[number]

export const KEBAB_CASE = /^[a-z0-9]+(-[a-z0-9]+)*$/

export interface InflectedForm {
  base: string
  suffix?: string
}

export interface Labels {
  canonical: string
  cases?: Record<string, InflectedForm>
}

export interface LabelVariant {
  canonical: string
  cases: Record<string, InflectedForm>
}

export interface LabelType {
  default: string
  variants: Record<string, LabelVariant>
}

export type LabelLocale = { cases: string[] } & Record<LabelTypeName, LabelType>

export type LabelRegistry = Record<string, LabelLocale>

export function validateLabelRegistry(registry: LabelRegistry, locales: readonly string[]): string[] {
  const errors: string[] = []
  for (const locale of locales) {
    if (!Object.prototype.hasOwnProperty.call(registry, locale)) {
      errors.push(`locale '${locale}' has no labels`)
    }
  }
  for (const [locale, entry] of Object.entries(registry)) {
    if (!locales.includes(locale)) errors.push(`'${locale}' is not a configured locale`)
    const declared = entry.cases ?? []
    if (!Array.isArray(entry.cases)) errors.push(`${locale}: 'cases' must list the locale's case keys`)
    for (const key of declared) {
      if (!KEBAB_CASE.test(key)) errors.push(`${locale}: case key '${key}' is not kebab-case`)
    }
    if (new Set(declared).size !== declared.length) errors.push(`${locale}: 'cases' lists a key twice`)
    for (const type of LABEL_TYPES) {
      const labelType = entry[type]
      if (!labelType) {
        errors.push(`${locale}.${type}: missing`)
        continue
      }
      const variants = labelType.variants ?? {}
      if (!Object.prototype.hasOwnProperty.call(variants, labelType.default)) {
        errors.push(`${locale}.${type}: default '${labelType.default}' is not one of its variants`)
      }
      for (const [name, variant] of Object.entries(variants)) {
        const where = `${locale}.${type}.${name}`
        if (!KEBAB_CASE.test(name)) errors.push(`${where}: variant key is not kebab-case`)
        if (!variant.canonical) errors.push(`${where}: no canonical word`)
        else if (!isLowercaseAfterFirstLetter(variant.canonical)) {
          errors.push(`${where}: canonical '${variant.canonical}' is not lowercase after its first letter`)
        }
        const defined = Object.keys(variant.cases ?? {})
        for (const key of declared) {
          if (!defined.includes(key)) errors.push(`${where}: missing case '${key}'`)
        }
        for (const key of defined) {
          if (!declared.includes(key)) errors.push(`${where}: case '${key}' is not declared for '${locale}'`)
          else if (!variant.cases[key].base) errors.push(`${where}: case '${key}' has no base`)
        }
      }
    }
  }
  return errors
}

function isLowercaseAfterFirstLetter(word: string): boolean {
  const rest = word.slice(1)
  return rest === rest.toLowerCase()
}

function localeEntry(registry: LabelRegistry, locale: string): LabelLocale {
  const entry = registry[locale]
  if (!entry) throw new Error(`No labels for locale '${locale}'`)
  return entry
}

function labelType(registry: LabelRegistry, locale: string, type: string): LabelType {
  const entry = localeEntry(registry, locale)
  if (!(LABEL_TYPES as readonly string[]).includes(type)) {
    throw new Error(`'${type}' is not a label type`)
  }
  return entry[type as LabelTypeName]
}

/** The case keys a locale's display templates may name in `base` and `suffix`. */
export function labelCases(registry: LabelRegistry, locale: string): readonly string[] {
  return localeEntry(registry, locale).cases
}

/** The variant keys an entity of `type` may name in its `label`. */
export function labelVariants(registry: LabelRegistry, locale: string, type: string): readonly string[] {
  return Object.keys(labelType(registry, locale, type).variants)
}

/** The variant an entity of `type` uses: the one it names, or the type's default. */
export function labelVariant(registry: LabelRegistry, locale: string, type: string, variant?: string): string {
  return variant ?? labelType(registry, locale, type).default
}

export function labels(registry: LabelRegistry, locale: string, type: string, variant?: string): Labels {
  const t = labelType(registry, locale, type)
  const name = labelVariant(registry, locale, type, variant)
  const found = Object.prototype.hasOwnProperty.call(t.variants, name) ? t.variants[name] : undefined
  if (!found) {
    throw new Error(
      `'${name}' is not a ${type} label in '${locale}'. Known: ${Object.keys(t.variants).join(', ')}`,
    )
  }
  return { canonical: found.canonical, cases: found.cases }
}
