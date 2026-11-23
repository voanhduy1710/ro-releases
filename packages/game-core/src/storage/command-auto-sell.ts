import type { GameData } from '../data/game-data.ts'
import { invalid, refuse, ruleRefusal } from '../engine/command-kit.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { openDraft } from '../engine/draft.ts'
import type { AutoSellRule, GameState } from '../state/types.ts'
import { canHaveAutoSellRule } from './auto-sell.ts'
import { autoSellRulesProblem } from './auto-sell-rules.ts'

/**
 * Replaces the auto-sell rule list. Every line names a plain stacking item an NPC buys, with a whole `keep` of 0 or
 * more; an item is listed once. A card, equipment or an item NPCs do not buy is refused (`rule: notSellableByRule`
 * for the first two kinds, `rule: cannotSell` for the last). The new rules do not sell what is already stored:
 * they act on the next item that arrives.
 */
export function setAutoSellRules(state: GameState, data: GameData, command: Extract<Command, { kind: 'setAutoSellRules' }>): CommandResult {
  const shape = autoSellRulesProblem(command.rules, 'rules')
  if (shape !== null) return invalid(state, 'rules', shape)
  const rules: AutoSellRule[] = []
  for (const rule of command.rules) {
    const item = data.item(rule.itemId)
    if (item === undefined) return refuse(state, { kind: 'unknownItem', itemId: rule.itemId, message: `There is no item ${rule.itemId}.` })
    if (!canHaveAutoSellRule(item.type)) {
      return ruleRefusal(state, { kind: 'notSellableByRule', message: `${item.name} is never sold by a rule.` })
    }
    if (!item.trade.canSell) return ruleRefusal(state, { kind: 'cannotSell', message: `No NPC buys ${item.name}.` })
    rules.push({ itemId: item.id, keep: rule.keep })
  }
  const draft = openDraft(state)
  draft.state.account = { ...draft.state.account, autoSellRules: rules }
  return { state: draft.state, error: null }
}
