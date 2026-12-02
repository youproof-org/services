import 'server-only'
import {
  labelCases as registryCases,
  labels as registryLabels,
  labelVariant as registryVariant,
  labelVariants as registryVariants,
  validateLabelRegistry,
  type LabelRegistry,
  type Labels,
} from '@youproof.org/content-model'
import registryData from './labels.json'
import { LOCALES } from './config'

export { KB_ENTITY_TYPES, KEBAB_CASE, LABEL_TYPES, validateLabelRegistry } from '@youproof.org/content-model'
export type {
  LabelLocale,
  LabelRegistry,
  LabelType,
  LabelVariant,
  KbEntityType,
  LabelTypeName,
} from '@youproof.org/content-model'

/** The parsed and validated label registry, for the shared code that takes it as data. */
export const LABEL_REGISTRY = registryData as LabelRegistry

const registryErrors = validateLabelRegistry(LABEL_REGISTRY, LOCALES)
if (registryErrors.length > 0) {
  throw new Error(`lib/i18n/labels.json is invalid:\n  ${registryErrors.join('\n  ')}`)
}

/** The case keys a locale's display templates may name in `base` and `suffix`. */
export function labelCases(locale: string): readonly string[] {
  return registryCases(LABEL_REGISTRY, locale)
}

/** The variant keys an entity of `type` may name in its `label`. */
export function labelVariants(locale: string, type: string): readonly string[] {
  return registryVariants(LABEL_REGISTRY, locale, type)
}

/** The variant an entity of `type` uses: the one it names, or the type's default. */
export function labelVariant(locale: string, type: string, variant?: string): string {
  return registryVariant(LABEL_REGISTRY, locale, type, variant)
}

export function labels(locale: string, type: string, variant?: string): Labels {
  return registryLabels(LABEL_REGISTRY, locale, type, variant)
}
