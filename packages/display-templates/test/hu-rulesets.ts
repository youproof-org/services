// The Hungarian rulesets as the content repo's content/rulesets holds them, for the
// tests that resolve a template calling the().
import yaml from 'js-yaml'

import { readRuleset, type LocaleRulesets, type Ruleset, type TemplateResolveOptions } from '../src/index'

const DEFINITE_ARTICLES_HU_YAML = `
- { if: regex, params: ['^(1|1\\d{3}|5\\d*)(?!\\d)'], then: az }
- { if: regex, params: ['^\\d'], then: a }
- { if: starts-with, params: [a, á, e, é, i, í, o, ó, ö, ő, u, ú, ü, ű], then: az }
- { if: regex, params: ['^\\p{L}'], then: a }
`

function read(source: string, name: string, locale: string): Ruleset {
  const { ruleset, errors } = readRuleset(yaml.load(source), name, locale)
  if (!ruleset) throw new Error(errors.join('\n'))
  return ruleset
}

export const HU_RULESETS: LocaleRulesets = {
  'definite-articles': read(DEFINITE_ARTICLES_HU_YAML, 'definite-articles', 'hu'),
}

/** The options a Hungarian template named `template` is resolved with. */
export const hu = (template = 'test'): TemplateResolveOptions => ({ template, locale: 'hu', rulesets: HU_RULESETS })
