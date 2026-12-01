import {
  labels,
  labelVariant,
  KB_ENTITY_TYPES,
  type ContentIndex,
  type LabelRegistry,
  type OutlineEntity,
  type OutlineTerm,
  type PathRefTarget,
  type RefTarget,
  type TermVariant,
} from '@youproof.org/content-model'
import type { ListMember } from './resolve'
import type { ContextObject, DisplayTemplateGroupBy, TemplateContext } from './types'

function labelContext(registry: LabelRegistry, entity: OutlineEntity): ContextObject {
  return labels(registry, entity.locale, entity.type, entity.label) as unknown as ContextObject
}

const hasOwn = (record: object, key: string): boolean => Object.prototype.hasOwnProperty.call(record, key)

/** The term a term target names, or undefined when the content doesn't hold it. */
export function outlineTerm(target: PathRefTarget, content: ContentIndex): OutlineTerm | undefined {
  return content.entities.get(target.parentFqn)?.terms.find((term) => term.key === target.name)
}

/** The variant of `term` named `name`, or undefined when the term has none by that name. */
export function termVariant(term: OutlineTerm, name: string): TermVariant | undefined {
  return hasOwn(term.variants, name) ? term.variants[name] : undefined
}

/**
 * The context a template reads for one target, in the shapes `TEMPLATE_CONTEXT_SHAPES`
 * declares. A term target's `label` is its `variant`, or the term's default when
 * that is absent. Null when the content doesn't hold the target or the variant, or
 * when nothing renders its type (a part, or an external URL).
 */
export function buildContext(
  target: RefTarget,
  content: ContentIndex,
  registry: LabelRegistry,
  variant?: string,
): TemplateContext | null {
  if (target.type === 'book') {
    const book = content.books.get(target.fqn)
    if (!book) return null
    return { target: { name: book.name, title: book.title, type: 'book' } }
  }

  if (target.type === 'article' || target.type === 'newsletter' || target.type === 'page' || target.type === 'landing') {
    const item = content.standalones.find((candidate) => candidate.kind === target.type && candidate.name === target.name)
    if (!item) return null
    return { target: { name: item.name, title: item.title, type: target.type } }
  }

  if (target.type === 'chapter') {
    const found = content.chapters.get(target.fqn)
    if (!found) return null
    return { target: { index: found.index, name: found.chapter.name, title: found.chapter.title, type: 'chapter' } }
  }

  if (target.type === 'claim') {
    const parent = content.entities.get(target.parentFqn)
    if (!parent) return null
    let claimIdx = 0
    let found = false
    for (const block of parent.body) {
      if (block.type === 'claim') {
        claimIdx++
        if (block.name === target.name) { found = true; break }
      }
    }
    if (!found) return null
    return {
      target: {
        index: `${claimIdx}.`,
        name: target.name,
        type: 'claim',
        label: labels(registry, parent.locale, 'claim', parent.claimLabel) as unknown as ContextObject,
        parent: {
          index: content.embedding.get(target.parentFqn)?.index ?? '',
          label: labelContext(registry, parent),
        },
      },
    }
  }

  if (target.type === 'term') {
    const parent = content.entities.get(target.parentFqn)
    const term = outlineTerm(target, content)
    if (!parent || !term) return null
    const chosen = termVariant(term, variant ?? term.default)
    if (!chosen) return null
    return {
      target: {
        type: 'term',
        name: target.name,
        label: { canonical: chosen.canonical, cases: (chosen.cases ?? {}) as unknown as ContextObject },
        parent: {
          index: content.embedding.get(target.parentFqn)?.index ?? '',
          label: labelContext(registry, parent),
        },
      },
    }
  }

  if (target.type === 'section') {
    const found = content.sections.get(target.fqn)
    if (!found) return null
    return { target: { index: found.index, name: found.section.name, title: found.section.title, type: 'section' } }
  }

  if (target.type === 'definition' || target.type === 'theorem' || target.type === 'proof' || target.type === 'remark') {
    const entity = content.entities.get(target.fqn)
    if (!entity) return null
    return {
      target: {
        type: target.type,
        name: target.name,
        title: entity.title ?? '',
        label: labelContext(registry, entity),
        index: content.embedding.get(target.fqn)?.index ?? '',
      },
    }
  }

  return null
}

/** What a target shares with the other members of its group, for each `group-by` it supports. */
export function groupKeys(target: RefTarget, content: ContentIndex, registry: LabelRegistry): ListMember<RefTarget>['groups'] {
  if (target.type === 'external') return {}
  const groups: Partial<Record<DisplayTemplateGroupBy, string>> = { type: target.type }
  if (target.type === 'claim') groups.parent = target.parentFqn
  const entity = (KB_ENTITY_TYPES as readonly string[]).includes(target.type) ? content.entities.get(target.fqn) : undefined
  if (entity) groups.label = `${entity.type}:${labelVariant(registry, entity.locale, entity.type, entity.label)}`
  return groups
}
