import type { SkillRule } from '@ro-idle/game-core'

/** Moves the rule at `index` one place up (-1) or down (+1); the list comes back as it was when it cannot move. */
export function moveRule(rules: readonly SkillRule[], index: number, step: -1 | 1): SkillRule[] {
  const target = index + step
  if (index < 0 || index >= rules.length || target < 0 || target >= rules.length) return [...rules]
  const next = [...rules]
  const moved = next[index]!
  next[index] = next[target]!
  next[target] = moved
  return next
}

export const removeRule = (rules: readonly SkillRule[], id: string): SkillRule[] => rules.filter((rule) => rule.id !== id)

/** Puts `rule` in place of the rule with the same id. */
export const replaceRule = (rules: readonly SkillRule[], rule: SkillRule): SkillRule[] => rules.map((old) => (old.id === rule.id ? rule : old))

/** An id no rule in the list has: `r1`, `r2` … after the highest number in use. */
export function nextRuleId(rules: readonly SkillRule[]): string {
  let highest = 0
  for (const rule of rules) {
    const number = /^r(\d+)$/.exec(rule.id)
    if (number !== null) highest = Math.max(highest, Number(number[1]))
  }
  return `r${highest + 1}`
}
