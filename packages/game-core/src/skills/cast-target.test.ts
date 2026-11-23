import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { addCharacter, debugGame } from '../engine/test-kit.ts'
import { playerFighter } from '../engine/fighter.ts'
import { worldOver } from '../engine/fight-world.ts'
import { openDraft } from '../engine/draft.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import { SKILL } from './ids.ts'
import { finishCast } from './pipeline.ts'
import './all.ts'

describe('finishing a cast in a multi-monster encounter', () => {
  it.each([true, false])('uses the original target, alive=%s, instead of picking the first monster', (alive) => {
    const data = loadTestData()
    const { state } = addCharacter(debugGame(), data, { job: 'Acolyte', baseLevel: 50, jobLevel: 20, skills: { AL_HEAL: 10 } })
    const character = state.characters.c1!
    const player = playerFighter(character, state, data)
    const first = { ...monsterOf(data, 1002), id: 'first' }
    const original = { ...monsterOf(data, 1002), id: 'original', element: 'Undead' as const, hp: alive ? 200 : 0, maxHp: 200 }
    const enc = startEncounter([player], [first, original], 0, data)
    const caster = enc.players[0]!
    caster.casting = { skillId: SKILL.AL_HEAL, level: 10, targetId: 'original', startedAtMs: 0 }
    const step: FightStep = { enc, atMs: 1_000, partyId: 'p1', events: [], data, rng: createRng(1), world: worldOver(openDraft(state), data) }
    finishCast(step, caster, character)
    expect(enc.monsters[0]!.hp).toBe(first.hp)
    if (alive) {
      expect(step.events!.some((event) => event.kind === 'skillUsed' && event.targetId === 'original')).toBe(true)
      expect(enc.monsters[1]!.hp).toBeLessThan(200)
    } else {
      expect(step.events!.some((event) => event.kind === 'castCancel')).toBe(true)
      expect(caster.sp).toBe(player.sp)
    }
  })
})
