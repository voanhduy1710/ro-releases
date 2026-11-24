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

/** Moves the rule at `from` to `to`, the others keeping their order. */
export function moveRuleTo(rules: readonly SkillRule[], from: number, to: number): SkillRule[] {
  if (from < 0 || from >= rules.length || to < 0 || to >= rules.length || from === to) return [...rules]
  const next = [...rules]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved!)
  return next
}

/**
 * Where a row dragged by `dy` pixels lands: the row whose middle is nearest the dragged row's middle. `rows` are
 * the rows' measured tops and heights, in list order; a row not measured yet keeps the list unchanged.
 */
export function dropIndex(rows: readonly ({ y: number; height: number } | undefined)[], from: number, dy: number): number {
  const start = rows[from]
  if (start === undefined) return from
  const middle = start.y + start.height / 2 + dy
  let best = from
  let nearest = Infinity
  rows.forEach((row, index) => {
    if (row === undefined) return
    const gap = Math.abs(row.y + row.height / 2 - middle)
    if (gap < nearest) {
      nearest = gap
      best = index
    }
  })
  return best
}
