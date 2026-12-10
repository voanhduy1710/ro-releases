import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { playerFighter } from '../engine/fighter.ts'
import { createNewGame } from '../engine/new-game.ts'
import { duel } from '../engine/test-kit.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import { chooseAction, chooseTurn, skillRulesProblem } from '../rules/skill-rules.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { SKILL } from '../skills/ids.ts'
import type { Combatant, GameState, SkillRule } from '../state/types.ts'
import { createCharacter, START_STAT_POINTS } from './create.ts'

const data = loadTestData()

describe('createCharacter', () => {
  const input = { id: 'c1', name: 'Aya', gender: 'Female' as const, hair: { style: 3, color: 2 } }

  it('makes a level 1 Novice with all stats 1, the table\'s stat points and First Aid as its only skill', () => {
    const c = createCharacter(input)
    expect(c).toMatchObject({ id: 'c1', name: 'Aya', job: 'Novice', baseLevel: 1, jobLevel: 1, baseExp: 0, jobExp: 0 })
    expect(c.stats).toEqual({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })
    expect(c.statPoints).toBe(48)
    expect(c.statPoints).toBe(data.statPoints.points[0])
    expect(START_STAT_POINTS).toBe(48)
    expect(c.skills).toEqual({ 142: 1 })
    expect(c.skillPoints).toBe(0)
    expect(c.hp).toBe(1)
    expect(c.sp).toBe(1)
    expect(c.partyId).toBeNull()
  })

  it('starts with the owner\'s four rules: potion, First Aid, sit on low HP, sit on low SP', () => {
    expect(createCharacter(input).skillRules).toEqual([
      { id: 'r1', when: { kind: 'selfHpBelow', percent: 30 }, then: { kind: 'item', itemId: 501 } },
      { id: 'r2', when: { kind: 'selfHpBelow', percent: 60 }, then: { kind: 'skill', skillId: SKILL.NV_FIRSTAID, level: 1 } },
      { id: 'r3', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'sit' } },
      { id: 'r4', when: { kind: 'selfSpBelow', percent: 20 }, then: { kind: 'sit' } }
    ])
    expect(skillRulesProblem(createCharacter(input).skillRules)).toBeNull()
  })

  describe('the starting rules at work', () => {
    const made = createCharacter(input)
    const state: GameState = { ...createNewGame(1), characters: { c1: made } }
    const full = playerFighter(made, state, data)
    const at = (percent: number): Combatant => ({ ...full, hp: Math.floor((full.maxHp * percent) / 100), sp: full.maxSp })

    it('casts First Aid at 55% HP in a fight', () => {
      const fighter = at(55)
      const enc = startEncounter([fighter], [monsterOf(data, 1002)], 0, data)
      expect(chooseTurn(made, fighter, enc, data).action).toEqual({ kind: 'skill', skillId: SKILL.NV_FIRSTAID, level: 1 })
    })

    it('sits at 45% HP between fights, but not at 55%', () => {
      expect(chooseAction(made, at(45), null, data)).toEqual({ kind: 'sit' })
      expect(chooseAction(made, at(55), null, data)).toEqual({ kind: 'attack' })
    })
  })

  it('in a real fight a new character below 60% HP casts First Aid: HP goes up and 3 SP are paid', () => {
    const made = createCharacter(input)
    const state: GameState = { ...createNewGame(1), characters: { c1: made } }
    const full = playerFighter(made, state, data)
    const hurt: GameState = { ...state, characters: { c1: { ...made, hp: Math.floor((full.maxHp * 55) / 100), sp: full.maxSp } } }
    const { events } = duel(hurt, data, 1002, 2_000)
    const used = events.find((e) => e.kind === 'skillUsed')
    const healed = events.find((e) => e.kind === 'heal')
    expect(used).toMatchObject({ sourceId: 'c1', targetId: 'c1', skillId: SKILL.NV_FIRSTAID, hp: Math.floor((full.maxHp * 55) / 100), sp: full.maxSp - 3 })
    expect(healed).toMatchObject({ targetId: 'c1', amount: 5, hp: Math.floor((full.maxHp * 55) / 100) + 5 })
  })

  it('does not touch the rules of a loaded character', () => {
    const old: SkillRule[] = [
      { id: 'r1', when: { kind: 'selfHpBelow', percent: 30 }, then: { kind: 'item', itemId: 501 } },
      { id: 'r2', when: { kind: 'selfHpBelow', percent: 90 }, then: { kind: 'sit' } },
      { id: 'r3', when: { kind: 'selfSpBelow', percent: 20 }, then: { kind: 'sit' } }
    ]
    const state: GameState = { ...createNewGame(1), characters: { c1: { ...createCharacter(input), skillRules: old } } }
    const loaded = parseSave(serializeSave(state))
    expect('state' in loaded && loaded.state.characters.c1!.skillRules).toEqual(old)
  })

  it('does not share the hair object with the input', () => {
    const c = createCharacter(input)
    expect(c.hair).toEqual(input.hair)
    expect(c.hair).not.toBe(input.hair)
  })

  it('is plain JSON', () => {
    const c = createCharacter(input)
    expect(JSON.parse(JSON.stringify(c))).toEqual(c)
  })
})
