import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { hurt } from './damage.ts'
import { startEncounter } from './encounter.ts'
import { itemId, monsterOf, playerOf } from './test-kit.ts'
import type { FightStep } from './world.ts'

const data = loadTestData()

function scene() {
  const player = playerOf(data, 'Novice', { rightHand: { item: itemId(data, 'Knife') } })
  const monster = monsterOf(data, 1002, 'm1')
  const enc = startEncounter([player], [monster], 0, data)
  const step = { enc, atMs: 0, events: null, partyId: null, data } as unknown as FightStep
  return { step, player: enc.players[0]!, monster: enc.monsters[0]! }
}

describe('hurt: the damage log (review L2)', () => {
  it("a monster's normal attack is logged as tanking (status.cpp:1669-1672)", () => {
    const { step, player, monster } = scene()
    hurt(step, monster, player, 5)
    expect(step.enc.tankedBy.m1).toEqual({ c1: 5 })
  })

  it("a monster's skill damage is not (skill_id != 0)", () => {
    const { step, player, monster } = scene()
    hurt(step, monster, player, 5, true)
    expect(step.enc.tankedBy.m1?.c1).toBeUndefined()
    expect(player.hp).toBe(player.maxHp - 5)
  })

  it("a player's skill damage is logged as any damage (mob_damage)", () => {
    const { step, player, monster } = scene()
    hurt(step, player, monster, 7, true)
    expect(step.enc.damageBy.m1).toEqual({ c1: 7 })
  })
})
