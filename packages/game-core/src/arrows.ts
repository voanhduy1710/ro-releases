import type { GameData } from './data/game-data.ts'
import { refuse, ruleRefusal } from './engine/command-kit.ts'
import type { Command, CommandResult } from './engine/command-types.ts'
import { changeStack, openDraft } from './engine/draft.ts'
import type { GameState } from './state/types.ts'

/**
 * Arrow unlock (stage 5 Task 15, design 6.6): crafting an arrow type once makes it unlimited, weightless and
 * equippable for the whole account. A character who knows Arrow Crafting turns one source item of the reference's
 * `create_arrow_db` into that arrow type for good. The one arrow type no recipe makes (Arrow of Counter Evil) is
 * unlocked by handing in one of that arrow itself.
 */

/** Arrow Crafting (`AC_MAKINGARROW`). It has no handler yet (stage 5, Archer line), so it is not in `SKILL`. */
export const ARROW_CRAFTING_SKILL_ID = 147

/** Whether some character of the roster knows Arrow Crafting (a quest skill: any level counts). */
export function hasArrowCrafter(state: GameState): boolean {
  return Object.values(state.characters).some((character) => (character.skills[ARROW_CRAFTING_SKILL_ID] ?? 0) > 0)
}

/** Whether handing in `sourceItemId` unlocks `arrowItemId`: a recipe makes it, or the source is that arrow itself. */
export function sourceMakes(data: GameData, sourceItemId: number, arrowItemId: number): boolean {
  if (data.arrowRecipe(sourceItemId)?.makes.some((make) => make.arrowItemId === arrowItemId) === true) return true
  // The arrow no recipe makes is unlocked by one of itself.
  return sourceItemId === arrowItemId && !data.arrowRecipes.some((recipe) => recipe.makes.some((make) => make.arrowItemId === arrowItemId))
}

/**
 * `unlockArrow`: refused with `unknownItem` (not an arrow), `rule: wrongSource` (that item does not make that
 * arrow), `rule: alreadyUnlocked`, `rule: noArrowCrafter` or `missingItems` (none of the source in the storage).
 * Consumes one source item and appends the arrow to `account.unlockedArrows`.
 */
export function unlockArrow(state: GameState, data: GameData, command: Extract<Command, { kind: 'unlockArrow' }>): CommandResult {
  const arrow = typeof command.arrowItemId === 'number' ? data.item(command.arrowItemId) : undefined
  if (arrow === undefined || arrow.type !== 'Ammo' || arrow.ammoType !== 'Arrow') {
    return refuse(state, { kind: 'unknownItem', itemId: Number(command.arrowItemId), message: `Item ${String(command.arrowItemId)} is not an arrow.` })
  }
  const source = typeof command.sourceItemId === 'number' ? data.item(command.sourceItemId) : undefined
  if (source === undefined) {
    return refuse(state, { kind: 'unknownItem', itemId: Number(command.sourceItemId), message: `There is no item ${String(command.sourceItemId)}.` })
  }
  if (!sourceMakes(data, source.id, arrow.id)) {
    return ruleRefusal(state, { kind: 'wrongSource', message: `${source.name} cannot be made into ${arrow.name}.` })
  }
  if (state.account.unlockedArrows.includes(arrow.id)) {
    return ruleRefusal(state, { kind: 'alreadyUnlocked', message: `${arrow.name} is already unlocked.` })
  }
  if (!hasArrowCrafter(state)) {
    return ruleRefusal(state, { kind: 'noArrowCrafter', message: 'Nobody in the roster knows Arrow Crafting.' })
  }
  const have = state.account.storage.stacks[source.id] ?? 0
  if (have < 1) {
    return refuse(state, {
      kind: 'missingItems',
      missing: [{ itemId: source.id, need: 1, have }],
      message: `The storage has no ${source.name}.`
    })
  }

  const draft = openDraft(state)
  changeStack(draft, source.id, -1)
  draft.state.account = { ...draft.state.account, unlockedArrows: [...draft.state.account.unlockedArrows, arrow.id] }
  return { state: draft.state, error: null }
}
