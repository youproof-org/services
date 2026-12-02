import { KEBAB_CASE } from '@youproof.org/content-model'

/**
 * A ruleset is a named, ordered list of rules for one locale, read from
 * `content/rulesets/{ruleset-name}.{locale}.yaml`. Applied to a string, the first
 * rule whose condition matches gives the result. A pattern is kept as its source,
 * so a ruleset stays plain data that can be cached as JSON.
 */
export type RulesetRule =
  | { if: 'starts-with'; params: string[]; then: string }
  | { if: 'regex'; params: [string]; then: string }
  | { if: 'always'; then: string }

export type RulesetCondition = RulesetRule['if']

export interface Ruleset {
  name: string
  locale: string
  rules: RulesetRule[]
}

/** One locale's rulesets, keyed by ruleset name. */
export type LocaleRulesets = Readonly<Record<string, Ruleset>>

export interface RulesetReadResult {
  /** Undefined when the file has any problem. */
  ruleset: Ruleset | undefined
  /** Every problem in the file, each naming its rule. Empty when the ruleset is valid. */
  errors: string[]
}

const RULE_KEYS = ['if', 'then', 'params']
const CONDITIONS: readonly RulesetCondition[] = ['starts-with', 'regex', 'always']
const REGEX_FLAGS = 'iu'

const RULESET_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.([^.]+)\.yaml$/

/** The ruleset name and locale a file name gives, or undefined when it isn't `{ruleset-name}.{locale}.yaml`. */
export function rulesetFileName(fileName: string): { name: string; locale: string } | undefined {
  const match = RULESET_FILE.exec(fileName)
  return match ? { name: match[1], locale: match[2] } : undefined
}

function isMapping(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
}

function compileError(pattern: string): string | undefined {
  try {
    new RegExp(pattern, REGEX_FLAGS)
    return undefined
  } catch (err) {
    return err instanceof Error ? err.message : String(err)
  }
}

function readParams(condition: RulesetCondition, raw: Record<string, unknown>, problems: string[]): string[] | undefined {
  const hasParams = Object.prototype.hasOwnProperty.call(raw, 'params')
  if (condition === 'always') {
    if (hasParams) problems.push("'always' takes no params")
    return undefined
  }
  const params = raw.params
  if (!Array.isArray(params) || params.some((param) => typeof param !== 'string' || param === '')) {
    problems.push(
      condition === 'regex'
        ? "'regex' takes 'params' with one pattern"
        : "'starts-with' takes 'params' with one or more non-empty prefixes",
    )
    return undefined
  }
  if (condition === 'regex') {
    if (params.length !== 1) {
      problems.push(`'regex' takes one pattern, not ${params.length}`)
      return undefined
    }
    const error = compileError(params[0])
    if (error) {
      problems.push(`pattern '${params[0]}' doesn't compile: ${error}`)
      return undefined
    }
  } else if (params.length === 0) {
    problems.push("'starts-with' takes one or more prefixes")
    return undefined
  }
  return params as string[]
}

function readRule(raw: unknown, problems: string[]): RulesetRule | undefined {
  if (!isMapping(raw)) {
    problems.push(`a rule must map ${RULE_KEYS.join(', ')}`)
    return undefined
  }
  for (const key of Object.keys(raw)) {
    if (!RULE_KEYS.includes(key)) problems.push(`unknown key '${key}'. Known: ${RULE_KEYS.join(', ')}`)
  }
  const condition = raw.if
  const result = raw.then
  if (condition === undefined) problems.push("no 'if'")
  else if (!(CONDITIONS as readonly unknown[]).includes(condition)) {
    problems.push(`'${String(condition)}' is not a condition. Known: ${CONDITIONS.join(', ')}`)
  }
  if (result === undefined) problems.push("no 'then'")
  else if (typeof result !== 'string' || result === '') problems.push("'then' must be non-empty text")
  if (!(CONDITIONS as readonly unknown[]).includes(condition)) return undefined
  const params = readParams(condition as RulesetCondition, raw, problems)
  if (typeof result !== 'string' || result === '') return undefined
  if (condition === 'always') return { if: 'always', then: result }
  if (!params) return undefined
  return condition === 'regex' ? { if: 'regex', params: [params[0]], then: result } : { if: 'starts-with', params, then: result }
}

/** Read and check one ruleset file from its parsed YAML, and report every problem in it at once. */
export function readRuleset(raw: unknown, name: string, locale: string): RulesetReadResult {
  const errors: string[] = []
  if (!KEBAB_CASE.test(name)) errors.push(`the ruleset name '${name}' is not kebab-case.`)
  if (!Array.isArray(raw)) {
    errors.push('the file must be a list of rules.')
    return { ruleset: undefined, errors }
  }
  if (raw.length === 0) errors.push('the ruleset has no rules.')
  const rules: RulesetRule[] = []
  raw.forEach((entry, index) => {
    const problems: string[] = []
    if (index > 0 && rules[rules.length - 1]?.if === 'always') {
      problems.push("it comes after an 'always' rule, which must be the last")
    }
    const rule = readRule(entry, problems)
    if (problems.length > 0) errors.push(...problems.map((problem) => `rule ${index + 1}: ${problem}.`))
    else if (rule) rules.push(rule)
  })
  return errors.length > 0 ? { ruleset: undefined, errors } : { ruleset: { name, locale, rules }, errors }
}

/** A string no rule of a ruleset matches, or a template that needs a ruleset its locale doesn't have. */
export class RulesetError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RulesetError'
  }
}

export function missingRulesetMessage(template: string, fn: string, ruleset: string, locale: string): string {
  return `template '${template}': ${fn}() needs the '${ruleset}' ruleset, and '${locale}' has none: add ${ruleset}.${locale}.yaml`
}

const compiled = new Map<string, RegExp>()

function compiledPattern(pattern: string): RegExp {
  let regex = compiled.get(pattern)
  if (!regex) {
    regex = new RegExp(pattern, REGEX_FLAGS)
    compiled.set(pattern, regex)
  }
  return regex
}

function matches(rule: RulesetRule, text: string): boolean {
  if (rule.if === 'always') return true
  if (rule.if === 'regex') return compiledPattern(rule.params[0]).test(text)
  const lower = text.toLowerCase()
  return rule.params.some((prefix) => lower.startsWith(prefix.toLowerCase()))
}

/**
 * The result of the first rule of `ruleset` that matches `text`. Throws a
 * `RulesetError` naming the string, the ruleset and, when given, the
 * template, if none does.
 */
export function applyRuleset(ruleset: Ruleset, text: string, template?: string): string {
  const rule = ruleset.rules.find((candidate) => matches(candidate, text))
  if (rule) return rule.then
  const where = template === undefined ? '' : ` in template '${template}'`
  throw new RulesetError(
    `no rule of the '${ruleset.name}' ruleset for '${ruleset.locale}' matches '${text}'${where}: add a rule to ${ruleset.name}.${ruleset.locale}.yaml`,
  )
}
