import { describe, expect, it } from 'vitest'
import { arrowSources } from './arrows.ts'
import { loadTestData } from './data/test-data.ts'
import { computeDerived } from './derive/derived.ts'
import { applyCommand } from './engine/commands.ts'
import { addCharacter, characterIn, debugGame, play } from './engine/test-kit.ts'
import type { GameState } from './state/types.ts'

const data = loadTestData()
const ARROW = 1750
const SILVER_ARROW = 1751
const FIRE_ARROW = 1752
const FLAME_HEART = 994
const COUNTER_EVIL = 1766
const VENOM_KNIFE = 1771
const MAKING_ARROW = 147

/** A Hunter with a bow; `crafter` gives it Arrow Crafting (a quest skill, set straight on the character). */
function hunter(crafter: boolean): GameState {
  const { state, id } = addCharacter(debugGame(), data, { job: 'Hunter', baseLevel: 60, jobLevel: 30, gear: ['Bow'] })
  if (!crafter) return state
  const character = characterIn(state, id)
  return { ...state, characters: { ...state.characters, [id]: { ...character, skills: { ...character.skills, [MAKING_ARROW]: 1 } } } }
}

describe('arrow-crafting.json', () => {
  it('has 136 source items making 21 distinct arrows; Arrow of Counter Evil is made by none', () => {
    const recipes = data.arrowRecipes()
    expect(recipes).toHaveLength(136)
    const arrows = new Set(recipes.flatMap((recipe) => recipe.makes.map((make) => make.arrowItemId)))
    expect(arrows.size).toBe(21)
    expect(arrows.has(COUNTER_EVIL)).toBe(false)
    expect(data.arrowRecipe(FLAME_HEART)?.makes.map((make) => make.arrowItemId)).toContain(FIRE_ARROW)
    expect(arrowSources(data, FIRE_ARROW)).toContain(FLAME_HEART)
  })
})

describe('unlockArrow', () => {
  it('unlocks Fire Arrow with a Flame Heart from storage once, and refuses the second time', () => {
    const state = play(hunter(true), data, { kind: 'debugGiveItem', itemId: FLAME_HEART, amount: 2 })
    const once = applyCommand(state, data, { kind: 'unlockArrow', arrowItemId: FIRE_ARROW, sourceItemId: FLAME_HEART })
    expect(once.error).toBeNull()
    expect(once.state.account.unlockedArrows).toEqual([ARROW, FIRE_ARROW])
    expect(once.state.account.storage.stacks[FLAME_HEART]).toBe(1)
    const twice = applyCommand(once.state, data, { kind: 'unlockArrow', arrowItemId: FIRE_ARROW, sourceItemId: FLAME_HEART })
    expect(twice.error?.kind).toBe('alreadyUnlocked')
    expect(twice.state).toBe(once.state)
  })

  it('needs a roster character with Arrow Crafting and the source in storage', () => {
    const noCrafter = play(hunter(false), data, { kind: 'debugGiveItem', itemId: FLAME_HEART })
    expect(applyCommand(noCrafter, data, { kind: 'unlockArrow', arrowItemId: FIRE_ARROW, sourceItemId: FLAME_HEART }).error?.kind).toBe('noArrowCrafter')
    const empty = applyCommand(hunter(true), data, { kind: 'unlockArrow', arrowItemId: FIRE_ARROW, sourceItemId: FLAME_HEART })
    expect(empty.error).toMatchObject({ kind: 'missingItems', itemId: FLAME_HEART })
    // The source has to be one Arrow Crafting turns into that arrow.
    expect(applyCommand(hunter(true), data, { kind: 'unlockArrow', arrowItemId: SILVER_ARROW, sourceItemId: FLAME_HEART }).error).toMatchObject({
      kind: 'invalidInput',
      field: 'sourceItemId'
    })
    // Throwing weapons of the expanded jobs are not unlockable.
    expect(applyCommand(hunter(true), data, { kind: 'unlockArrow', arrowItemId: 13250, sourceItemId: 13250 }).error?.kind).toBe('unknownItem')
  })

  it('unlocks the arrow no recipe makes, and Venom Knife, by handing in one of it, without a crafter', () => {
    const state = play(hunter(false), data, { kind: 'debugGiveItem', itemId: COUNTER_EVIL }, { kind: 'debugGiveItem', itemId: VENOM_KNIFE })
    expect(applyCommand(state, data, { kind: 'unlockArrow', arrowItemId: COUNTER_EVIL, sourceItemId: FLAME_HEART }).error?.kind).toBe('invalidInput')
    const holy = play(state, data, { kind: 'unlockArrow', arrowItemId: COUNTER_EVIL, sourceItemId: COUNTER_EVIL })
    expect(holy.account.unlockedArrows).toContain(COUNTER_EVIL)
    expect(holy.account.storage.stacks[COUNTER_EVIL]).toBeUndefined()
    const knife = play(holy, data, { kind: 'unlockArrow', arrowItemId: VENOM_KNIFE, sourceItemId: VENOM_KNIFE })
    expect(knife.account.unlockedArrows).toContain(VENOM_KNIFE)
  })
})

describe('arrow types and the Hunter', () => {
  it('a Hunter with only Arrow unlocked cannot equip Silver Arrow; once unlocked it can, and it weighs nothing', () => {
    const state = hunter(true)
    const refused = applyCommand(state, data, { kind: 'equipAmmo', characterId: 'c1', itemId: SILVER_ARROW })
    expect(refused.error).toMatchObject({ kind: 'rule', rule: 'notUnlocked' })
    const source = arrowSources(data, SILVER_ARROW)[0] as number
    const unlocked = play(state, data, { kind: 'debugGiveItem', itemId: source }, { kind: 'unlockArrow', arrowItemId: SILVER_ARROW, sourceItemId: source })
    const before = applyCommand(unlocked, data, { kind: 'equipAmmo', characterId: 'c1', itemId: null }).state
    const equipped = play(unlocked, data, { kind: 'equipAmmo', characterId: 'c1', itemId: SILVER_ARROW })
    expect(characterIn(equipped, 'c1').ammo).toBe(SILVER_ARROW)
    expect(equipped.account.storage.stacks[SILVER_ARROW]).toBeUndefined()
    const weight = (s: GameState): number => computeDerived(characterIn(s, 'c1'), s, data).weightCarried
    expect(weight(equipped)).toBe(weight(before))
  })
})
