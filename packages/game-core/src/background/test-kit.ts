import type { GameData } from '../data/game-data.ts'
import { addCharacter, debugGame, farmAt, play, skillId } from '../engine/test-kit.ts'
import { itemId } from '../fight/test-kit.ts'
import type { GameState, SkillRule } from '../state/types.ts'

/** For tests only: helpers for background parties (stage 4 Task 6). */

/**
 * A level 1 Novice whose 48 points were assigned by hand, with a Swordman plan for later (unspent points are too
 * weak to farm even `prt_fild08` since monsters join fights), standing on `map` looking for its first monster.
 */
export function plannedNovice(data: GameData, map: string, seed = 1): GameState {
  let state = debugGame(seed)
  state = play(state, data, { kind: 'createCharacter', name: 'Novice', gender: 'Male', hair: { style: 1, color: 1 }, startingStats: { str: 13, agi: 1, vit: 10, int: 1, dex: 3, luk: 1 }, buildPlan: 'swordman' })
  return farmAt(state, data, map)
}

export const SWORDMAN_STATS = { str: 30, agi: 20, dex: 15 }

/**
 * For tests only: party `p1` of one Swordman of `level` with a Blade, Bash, Increase HP Recovery and `potions` Red
 * Potions (also its restock list), drinking below 40% HP, sitting below 50% between fights and bashing otherwise,
 * standing on `map` looking for its first monster. `seed` is the game's.
 */
export function potionSwordman(data: GameData, map: string, level = 40, potions = 30, seed = 1): GameState {
  let state = debugGame(seed)
  const built = addCharacter(state, data, {
    job: 'Swordman',
    baseLevel: level,
    jobLevel: Math.min(50, Math.max(10, level - 10)),
    stats: SWORDMAN_STATS,
    gear: ['Blade_'],
    skills: { SM_BASH: 10, SM_RECOVERY: 5 },
    carried: potions > 0 ? { Red_Potion: potions } : {}
  })
  state = built.state
  const potion = itemId(data, 'Red_Potion')
  const rules: SkillRule[] = [
    ...(potions > 0 ? [{ id: 'p', when: { kind: 'selfHpBelow' as const, percent: 40 }, then: { kind: 'item' as const, itemId: potion } }] : []),
    { id: 's', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'sit' } },
    { id: 'b', when: { kind: 'selfSpAtLeast', percent: 10 }, then: { kind: 'skill', skillId: skillId(data, 'SM_BASH'), level: 10 } }
  ]
  state = play(state, data, { kind: 'setSkillRules', characterId: built.id, rules })
  if (potions > 0) state = play(state, data, { kind: 'setRestock', characterId: built.id, rules: [{ itemId: potion, amount: potions }] })
  state = play(state, data, { kind: 'debugGiveZeny', amount: 1_000_000 })
  return farmAt(state, data, map)
}
