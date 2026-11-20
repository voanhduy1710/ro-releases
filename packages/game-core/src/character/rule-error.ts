import type { RuleError } from '../state/types.ts'

/** Tells a refusal from a successful result; a refusal always has a `kind` and a `message`, a character never does. */
export function isRuleError(value: unknown): value is RuleError {
  return typeof value === 'object' && value !== null && 'kind' in value && 'message' in value
}

export function ruleError(kind: string, message: string): RuleError {
  return { kind, message }
}
