import { describe, expect, it } from 'vitest'
import { applyCommand } from './engine/commands.ts'
import { addCharacter, characterIn, debugGame, play, withCharacter } from './engine/test-kit.ts'
import { itemId } from './fight/test-kit.ts'
import { loadTestData } from './data/test-data.ts'
import { ARROW_CRAFTING_SKILL_ID } from './arrows.ts'
import type { GameState } from './state/types.ts'

const data = loadTestData()
const id = (name: string) => itemId(data, name)
const FIRE = id('Fire_Arrow')
const HEART = id('Flame_Heart')
const refusal = (state: GameState, arrowItemId: number, sourceItemId: number) =>
  applyCommand(state, data, { kind: 'unlockArrow', arrowItemId, sourceItemId }).error

/**
 * A Hunter (c1) who knows Arrow Crafting and a Flame Heart in storage. The skill is put in by hand: it is a quest skill
 * (no skill points) and, until a skill handler for it is registered, `debugSetSkill` refuses it as not in this version.
 */
function crafterGame(): { state: GameState; id: string } {
  const built = addCharacter(debugGame(), data, { job: 'Hunter', baseLevel: 50, jobLevel: 40, gear: ['Composite_Bow'] })
  const crafting = withCharacter(built.state, { skills: { ...characterIn(built.state, built.id).skills, [ARROW_CRAFTING_SKILL_ID]: 1 } })
  return { state: play(crafting, data, { kind: 'debugGiveItem', itemId: HEART, amount: 3 }), id: built.id }
}

describe('arrow-crafting.json', () => {
  it('has 136 sources making 21 distinct arrows, and the one arrow no recipe makes is Arrow of Counter Evil', () => {
    expect(data.arrowRecipes).toHaveLength(136)
    const made = new Set(data.arrowRecipes.flatMap((recipe) => recipe.makes.map((make) => make.arrowItemId)))
    expect(made.size).toBe(21)
    expect(data.arrowRecipe(HEART)?.makes.map((make) => make.arrowItemId)).toContain(FIRE)
    expect(made.has(id('Arrow_Of_Counter_Evil'))).toBe(false)
    expect(made.has(id('Holy_Arrow'))).toBe(true)
  })
})

describe('unlockArrow', () => {
  it('unlocks Fire Arrow with a Flame Heart once, and refuses the second time', () => {
    const { state } = crafterGame()
    const unlocked = play(state, data, { kind: 'unlockArrow', arrowItemId: FIRE, sourceItemId: HEART })
    expect(unlocked.account.unlockedArrows).toEqual([1750, FIRE])
    expect(unlocked.account.storage.stacks[HEART]).toBe(2)
    expect(refusal(unlocked, FIRE, HEART)).toMatchObject({ kind: 'rule', rule: 'alreadyUnlocked' })
  })

  it('refuses without a crafter, without the source item, and for a source that does not make the arrow', () => {
    const lonely = play(addCharacter(debugGame(), data, { job: 'Hunter', baseLevel: 50, jobLevel: 40 }).state, data, { kind: 'debugGiveItem', itemId: HEART })
    expect(refusal(lonely, FIRE, HEART)).toMatchObject({ kind: 'rule', rule: 'noArrowCrafter' })
    const { state } = crafterGame()
    const empty = { ...state, account: { ...state.account, storage: { ...state.account.storage, stacks: {} } } }
    expect(refusal(empty, FIRE, HEART)).toMatchObject({ kind: 'missingItems', missing: [{ itemId: HEART, need: 1, have: 0 }] })
    expect(refusal(state, FIRE, id('Jellopy'))).toMatchObject({ kind: 'rule', rule: 'wrongSource' })
    expect(refusal(state, id('Red_Potion'), HEART)?.kind).toBe('unknownItem')
  })

  it('refuses each bad command with the expected error and returns the very same state', () => {
    const { state } = crafterGame()
    const unlocked = play(state, data, { kind: 'unlockArrow', arrowItemId: FIRE, sourceItemId: HEART })
    const level0 = withCharacter(state, { skills: { ...characterIn(state, 'c1').skills, [ARROW_CRAFTING_SKILL_ID]: 0 } })
    const withFire = play(state, data, { kind: 'debugGiveItem', itemId: FIRE })
    const bad = (value: unknown) => value as number
    const cases: { name: string; state: GameState; arrow: number; source: number; error: object }[] = [
      { name: 'bullet', state, arrow: id('Bullet'), source: HEART, error: { kind: 'unknownItem' } },
      { name: 'kunai', state, arrow: id('Kunai_Of_Icicle'), source: HEART, error: { kind: 'unknownItem' } },
      { name: 'throwing dagger', state, arrow: id('Venom_Knife'), source: HEART, error: { kind: 'unknownItem' } },
      { name: 'fractional arrow id', state, arrow: 1750.5, source: HEART, error: { kind: 'unknownItem' } },
      { name: 'NaN arrow id', state, arrow: NaN, source: HEART, error: { kind: 'unknownItem' } },
      { name: 'string arrow id', state, arrow: bad('1750'), source: HEART, error: { kind: 'unknownItem' } },
      { name: 'fractional source id', state, arrow: FIRE, source: 1750.5, error: { kind: 'unknownItem' } },
      { name: 'NaN source id', state, arrow: FIRE, source: NaN, error: { kind: 'unknownItem' } },
      { name: 'string source id', state, arrow: FIRE, source: bad('1750'), error: { kind: 'unknownItem' } },
      { name: 'Arrow Crafting at level 0', state: level0, arrow: FIRE, source: HEART, error: { kind: 'rule', rule: 'noArrowCrafter' } },
      { name: 'recipe-made arrow as itself', state: withFire, arrow: FIRE, source: FIRE, error: { kind: 'rule', rule: 'wrongSource' } },
      { name: 'already unlocked', state: unlocked, arrow: FIRE, source: HEART, error: { kind: 'rule', rule: 'alreadyUnlocked' } },
      { name: 'source not in storage', state: { ...state, account: { ...state.account, storage: { ...state.account.storage, stacks: {} } } }, arrow: FIRE, source: HEART, error: { kind: 'missingItems' } }
    ]
    for (const { name, state: from, arrow, source, error } of cases) {
      const result = applyCommand(from, data, { kind: 'unlockArrow', arrowItemId: arrow, sourceItemId: source })
      expect(result.error, name).toMatchObject(error)
      expect(result.state, name).toBe(from)
    }
  })

  it('unlocks Arrow of Counter Evil by handing in one of it', () => {
    const counter = id('Arrow_Of_Counter_Evil')
    const { state } = crafterGame()
    expect(refusal(state, counter, counter)).toMatchObject({ kind: 'missingItems' })
    const given = play(state, data, { kind: 'debugGiveItem', itemId: counter })
    const unlocked = play(given, data, { kind: 'unlockArrow', arrowItemId: counter, sourceItemId: counter })
    expect(unlocked.account.unlockedArrows).toContain(counter)
    // An arrow some recipe makes is not unlocked by handing in itself.
    expect(refusal(play(state, data, { kind: 'debugGiveItem', itemId: FIRE }), FIRE, FIRE)).toMatchObject({ rule: 'wrongSource' })
  })

  it('a Hunter with only Arrow unlocked cannot equip Silver Arrow, and can once it is unlocked', () => {
    const silver = id('Silver_Arrow')
    const { state, id: hunter } = crafterGame()
    const equip = (s: GameState) => applyCommand(s, data, { kind: 'equipAmmo', characterId: hunter, itemId: silver })
    expect(equip(state).error).toMatchObject({ kind: 'rule', rule: 'notUnlocked' })
    const source = data.arrowRecipes.find((recipe) => recipe.makes.some((make) => make.arrowItemId === silver))?.sourceItemId as number
    const ready = play(state, data, { kind: 'debugGiveItem', itemId: source }, { kind: 'unlockArrow', arrowItemId: silver, sourceItemId: source })
    const result = equip(ready)
    expect(result.error).toBeNull()
    expect(characterIn(result.state, hunter).ammo).toBe(silver)
  })
})

describe('unlockArrow with an equipment source', () => {
  const HORN = id('Snowy_Horn')
  const SILVER = id('Silver_Arrow')
  const horns = (state: GameState): string[] => Object.values(state.account.storage.pieces).filter((p) => p.itemId === HORN).map((p) => p.id)

  it('hands in a plain Unicorn Horn for Silver Arrow, never a worn one, and the lowest id among equals', () => {
    let { state } = crafterGame()
    // Piece ids are made in order: a +4 horn, a plain horn that gets worn, then two plain horns.
    state = play(state, data, { kind: 'debugGiveItem', itemId: HORN, refine: 4 }, { kind: 'debugGiveItem', itemId: HORN })
    const worn = Object.values(state.account.storage.pieces).find((p) => p.itemId === HORN && p.refine === 0)!
    state = play(state, data, { kind: 'equip', characterId: 'c1', pieceId: worn.id })
    state = play(state, data, { kind: 'debugGiveItem', itemId: HORN }, { kind: 'debugGiveItem', itemId: HORN })
    const before = horns(state)
    expect(before).toHaveLength(4)
    const done = play(state, data, { kind: 'unlockArrow', arrowItemId: SILVER, sourceItemId: HORN })
    expect(done.account.unlockedArrows).toContain(SILVER)
    const plainFree = before.filter((pieceId) => pieceId !== worn.id && state.account.storage.pieces[pieceId]!.refine === 0)
    expect(horns(done)).toEqual(before.filter((pieceId) => pieceId !== plainFree[0]))
    expect(Object.values(characterIn(done, 'c1').equipment)).toContain(worn.id)
  })

  it('refuses with missingItems when the only Unicorn Horn is worn, and takes a refined one when no plain one is left', () => {
    let { state } = crafterGame()
    state = play(state, data, { kind: 'debugGiveItem', itemId: HORN })
    const horn = Object.values(state.account.storage.pieces).find((p) => p.itemId === HORN)!
    state = play(state, data, { kind: 'equip', characterId: 'c1', pieceId: horn.id })
    expect(refusal(state, SILVER, HORN)).toMatchObject({ kind: 'missingItems', missing: [{ itemId: HORN, need: 1, have: 0 }] })
    state = play(state, data, { kind: 'debugGiveItem', itemId: HORN, refine: 2 })
    const done = play(state, data, { kind: 'unlockArrow', arrowItemId: SILVER, sourceItemId: HORN })
    expect(horns(done)).toEqual([horn.id])
  })
})
