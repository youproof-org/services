import {
  labelCases,
  labelVariant,
  refTargetKey,
  type ContentIndex,
  type LabelRegistry,
  type RefTarget,
} from '@youproof.org/content-model'
import { buildContext, groupKeys, outlineTerm, termVariant } from './context'
import { TemplateCaseError } from './expression'
import { RulesetError, type LocaleRulesets } from './rulesets'
import type { ReferenceItem } from './references'
import { DisplayListError, resolveDisplay, type ListMember } from './resolve'
import { linkSegments } from './segments'
import type { ContextObject, DisplaySegment, DisplayTemplateCollection } from './types'

/** What resolving the references of one file needs. */
export interface ReferenceDisplayOptions {
  /** The locale of the file the references are written in. */
  locale: string
  /** That locale's display template collection, or undefined when it has none. */
  templates: DisplayTemplateCollection | undefined
  /** That locale's rulesets, which built-ins such as `the()` apply, or undefined when it has none. */
  rulesets: LocaleRulesets | undefined
  content: ContentIndex
  registry: LabelRegistry
}

/** A resolved reference, or why it can't be rendered. */
export type ReferenceDisplay =
  | { segments: DisplaySegment<RefTarget>[]; error?: undefined }
  | { segments?: undefined; error: string }

/** The locale whose case keys a template on `target` may name: the labelled entity's. */
function targetLabelLocale(target: RefTarget, content: ContentIndex): string | undefined {
  if (target.type === 'external') return undefined
  const key = target.type === 'claim' || target.type === 'term' ? target.parentFqn : target.fqn
  return key ? content.entities.get(key)?.locale : undefined
}

/**
 * One reference, resolved to segments: a `text` item through its link brackets, a
 * `display` item through its template, against the context of each target. Every
 * target must come out with exactly one link, since that link is what its
 * incoming reference lands on.
 */
export function resolveReference(item: ReferenceItem, options: ReferenceDisplayOptions): ReferenceDisplay {
  const resolved = displaySegments(item, options)
  if (resolved.error !== undefined) return resolved
  for (const target of item.targets) {
    const links = resolved.segments.filter((segment) => segment.kind === 'link' && segment.target === target).length
    if (links !== 1) {
      return {
        error: `'${refTargetKey(target)}' renders ${links === 0 ? 'no link' : `${links} links`}; every target renders exactly one.`,
      }
    }
  }
  return resolved
}

function describeTarget(target: RefTarget): string {
  return target.type === 'external' ? 'a URL' : `a ${target.type}`
}

/** Why `item` can't name its `variant`: a text item, a target that isn't a term, or a variant the term lacks. */
function variantError(item: ReferenceItem, content: ContentIndex): string | undefined {
  if (item.variant === undefined) return undefined
  if (item.display === undefined) return `a 'text' item has no 'variant': name a term template in 'display' to render a variant.`
  for (const target of item.targets) {
    const key = refTargetKey(target)
    if (target.type !== 'term') return `'variant' names a variant of a term, and '${key}' is ${describeTarget(target)}.`
    const term = outlineTerm(target, content)
    if (term && !termVariant(term, item.variant)) {
      return `term '${key}' has no variant '${item.variant}'. Its variants: ${Object.keys(term.variants).join(', ')}.`
    }
  }
  return undefined
}

function displaySegments(item: ReferenceItem, options: ReferenceDisplayOptions): ReferenceDisplay {
  const invalidVariant = variantError(item, options.content)
  if (invalidVariant !== undefined) return { error: invalidVariant }
  if (item.display === undefined) return { segments: linkSegments(item.text ?? '', item.targets[0]) }
  const { locale, content, registry } = options
  const template = options.templates?.[item.display]
  if (!template) return { error: `'${item.display}' is not a display template in '${locale}'.` }
  const members: ListMember<RefTarget>[] = []
  for (const target of item.targets) {
    const key = refTargetKey(target)
    const context = buildContext(target, content, registry, item.variant)
    if (!context) return { error: `'${key}' is not in the content graph.` }
    members.push({
      target,
      key,
      context,
      position: content.positions.get(key) ?? Number.MAX_SAFE_INTEGER,
      groups: groupKeys(target, content, registry),
    })
  }
  try {
    return { segments: resolveDisplay(template, members, { template: item.display, locale, rulesets: options.rulesets }) }
  } catch (err) {
    if (err instanceof DisplayListError) return { error: `template '${item.display}': ${err.message}.` }
    if (err instanceof RulesetError) return { error: `${err.message}.` }
    if (!(err instanceof TemplateCaseError)) throw err
    return { error: missingCaseMessage(err, item, members, options) }
  }
}

/**
 * Why a template's case is missing: the locale doesn't declare the key, or the
 * label it was read from, a term's variant or an entity's or claim's label
 * variant, doesn't define it.
 */
function missingCaseMessage(
  err: TemplateCaseError,
  item: ReferenceItem,
  members: readonly ListMember<RefTarget>[],
  { content, registry }: ReferenceDisplayOptions,
): string {
  const caseKey = err.caseKey
  const caseLocale = item.targets.map((target) => targetLabelLocale(target, content)).find(Boolean)
  const declaredKeys = caseLocale ? labelCases(registry, caseLocale) : []
  const declared = caseLocale ? ` '${caseLocale}' declares: ${declaredKeys.join(', ')}.` : ''
  if (err.label === undefined) return `${err.message}.${declared}`
  if (!declaredKeys.includes(caseKey)) return `case '${caseKey}' is not declared.${declared}`
  for (const { target, context } of members) {
    if (target.type === 'external') continue
    const key = refTargetKey(target)
    if (context.target.label === err.label) {
      if (target.type === 'term') {
        const term = outlineTerm(target, content)
        const variant = item.variant ?? term?.default
        return `term '${key}' has no case '${caseKey}' in its variant '${variant}': add the case to the variant's 'cases'.`
      }
      const owner = content.entities.get(target.type === 'claim' ? target.parentFqn : target.fqn)
      if (owner) {
        const labelType = target.type === 'claim' ? 'claim' : owner.type
        const variant = labelVariant(registry, owner.locale, labelType, target.type === 'claim' ? owner.claimLabel : owner.label)
        return `the ${labelType} label '${variant}' in '${owner.locale}', which '${key}' renders, has no case '${caseKey}'.`
      }
    }
    const parent = (context.target.parent as ContextObject | undefined)?.label
    const owner = content.entities.get(target.parentFqn)
    if (parent !== undefined && parent === err.label && owner) {
      const variant = labelVariant(registry, owner.locale, owner.type, owner.label)
      return `the ${owner.type} label '${variant}' in '${owner.locale}', which '${target.parentFqn}' renders, has no case '${caseKey}'.`
    }
  }
  return `the label has no case '${caseKey}'.`
}

/** Every reference of a file, resolved, in list order. */
export function resolveReferences(items: readonly ReferenceItem[], options: ReferenceDisplayOptions): ReferenceDisplay[] {
  return items.map((item) => resolveReference(item, options))
}
