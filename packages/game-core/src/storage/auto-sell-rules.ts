import { tuning } from '../tuning.ts'

const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max

/** True for a rule whose `keep` can be trusted: a whole number from 0 to the tuning limit. */
export function hasValidKeep(rule: { keep: unknown }): boolean {
  return isWhole(rule.keep, 0, tuning.maxAutoSellKeep)
}

const describeValue = (value: unknown): string => (value === undefined ? 'nothing' : typeof value === 'object' ? 'an object' : `${typeof value} ${String(value)}`)

/**
 * The one shape check for an auto-sell rule list, shared by the `setAutoSellRules` command and the save check so
 * they cannot drift: a list of at most `tuning.maxAutoSellRules` rules, each with a positive whole `itemId` and a
 * whole `keep` from 0 to `tuning.maxAutoSellKeep`, no item twice. Returns the first problem as `path...: text`, or
 * null. Item types and what NPCs buy need game data and are checked by the command and by `applyAutoSell`.
 */
export function autoSellRulesProblem(rules: unknown, path: string): string | null {
  if (!Array.isArray(rules)) return `${path}: expected a list, found ${describeValue(rules)}`
  if (rules.length > tuning.maxAutoSellRules) return `${path}: at most ${tuning.maxAutoSellRules} rules, found ${rules.length}`
  const seen = new Set<number>()
  for (const [index, rule] of rules.entries()) {
    const at = `${path}[${index}]`
    if (typeof rule !== 'object' || rule === null || Array.isArray(rule)) return `${at}: expected an object, found ${describeValue(rule)}`
    const { itemId, keep } = rule as Record<string, unknown>
    if (!isWhole(itemId, 1, Number.MAX_SAFE_INTEGER)) return `${at}.itemId: expected a positive whole number, found ${describeValue(itemId)}`
    if (typeof keep !== 'number') return `${at}.keep: expected a number, found ${describeValue(keep)}`
    if (!isWhole(keep, 0, tuning.maxAutoSellKeep)) return `${at}.keep: expected a whole number from 0 to ${tuning.maxAutoSellKeep}, found ${describeValue(keep)}`
    if (seen.has(itemId)) return `${at}.itemId: item ${itemId} is listed twice`
    seen.add(itemId)
  }
  return null
}
