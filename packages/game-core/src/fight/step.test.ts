import { describe, expect, it } from 'vitest'
import { monsterFighter } from '../combat/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { startEncounter } from './encounter.ts'
import type { AttackEvent, GameEvent } from './events.ts'
import { stepEncounter } from './step.ts'
import { deepFreeze, itemId, monsterOf, playerOf, withoutMobSkills } from './test-kit.ts'

const data = loadTestData()
const PORING = 1002
const PUPA = 1008
const ANUBIS = 1098

const knight = (): Combatant =>
  playerOf(data, 'Knight', { rightHand: { item: itemId(data, 'Claymore') } }, {
    baseLevel: 99,
    jobLevel: 50,
    stats: { str: 90, agi: 60, vit: 60, int: 1, dex: 50, luk: 1 }
  })
const novice = (): Combatant => playerOf(data, 'Novice', { rightHand: { item: itemId(data, 'Knife') } })

const attacksOf = (events: GameEvent[], sourceId: string): AttackEvent[] =>
  events.filter((e): e is AttackEvent => e.kind === 'attack' && e.sourceId === sourceId)

function fight(players: Combatant[], monsters: Combatant[], seed: number, untilMs = 3_600_000, using = data) {
  return stepEncounter(startEncounter(players, monsters, 0, using), untilMs, createRng(seed), using)
}

describe('stepEncounter', () => {
  it('lets a level 99 Knight kill a Poring in one or two attacks, with events in time order', () => {
    const { result, events, encounter } = fight([knight()], [monsterOf(data, PORING)], 1)
    expect(result).toBe('playersWon')
    const attacks = attacksOf(events, 'c1')
    expect(attacks.length).toBeGreaterThanOrEqual(1)
    expect(attacks.length).toBeLessThanOrEqual(2)
    expect(events.at(-1)).toEqual({ kind: 'death', atMs: encounter.nowMs, partyId: null, id: 'm1' })
    expect(attacks.at(-1)).toMatchObject({ targetId: 'm1', killed: true, targetHp: 0 })
    const times = events.map((e) => e.atMs)
    expect(times).toEqual([...times].sort((a, b) => a - b))
  })

  it('gives the same events for the same seed and different ones for another seed', () => {
    const run = (seed: number) => fight([knight()], [monsterOf(data, ANUBIS)], seed)
    expect(run(7)).toEqual(run(7))
    expect(run(7).events).not.toEqual(run(8).events)
  })

  it('gives the same fight in one call of 60,000 ms as in 600 calls of 100 ms', () => {
    const start = startEncounter([knight()], [monsterOf(data, ANUBIS)], 0, data)
    const whole = stepEncounter(start, 60_000, createRng(3), data)

    const rng = createRng(3)
    let enc = start
    const events: GameEvent[] = []
    let result = 'ongoing'
    for (let t = 100; t <= 60_000; t += 100) {
      const step = stepEncounter(enc, t, rng, data)
      enc = step.encounter
      events.push(...step.events)
      result = step.result
    }
    expect(whole.events.length).toBeGreaterThan(50)
    expect(enc).toEqual(whole.encounter)
    expect(events).toEqual(whole.events)
    expect(result).toBe(whole.result)
  })

  it('gives the same encounter and uses the same rolls when events are not collected', () => {
    const start = startEncounter([knight()], [monsterOf(data, ANUBIS)], 0, data)
    const loud = createRng(5)
    const quiet = createRng(5)
    const withEvents = stepEncounter(start, 60_000, loud, data)
    const without = stepEncounter(start, 60_000, quiet, data, { collectEvents: false })
    expect(without.events).toEqual([])
    expect(without.encounter).toEqual(withEvents.encounter)
    expect(quiet.state()).toBe(loud.state())
  })

  it('never changes the encounter it is given, and hands it back when nothing is due', () => {
    const start = deepFreeze(startEncounter([knight()], [monsterOf(data, ANUBIS)], 1_000, data))
    expect(stepEncounter(start, 1_001, createRng(1), data).encounter).toBe(start)
    const later = stepEncounter(start, 30_000, createRng(1), data).encounter
    expect(later).not.toBe(start)
    expect(start.nowMs).toBe(1_000)
  })

  it('spaces a fighter attacks by its attack delay, the first landing after one attack motion', () => {
    const player = knight()
    const monster = monsterOf(data, ANUBIS)
    // Anubis's own skills would come between its blows.
    const { events } = fight([player], [monster], 2, 20_000, withoutMobSkills(data))
    const gaps = (attacks: AttackEvent[]) => attacks.slice(1).map((a, i) => a.atMs - (attacks[i] as AttackEvent).atMs)

    const mine = attacksOf(events, 'c1')
    expect(mine[0]?.atMs).toBe(player.attackMotionMs)
    expect(new Set(gaps(mine))).toEqual(new Set([player.attackDelayMs]))

    const its = attacksOf(events, 'm1')
    expect(its[0]?.atMs).toBe(monster.attackMotionMs)
    expect(new Set(gaps(its))).toEqual(new Set([monster.attackDelayMs]))
    expect(monster.attackDelayMs).toBe(1250)
  })

  it('lets the lower id act first when two fighters are due at the same moment', () => {
    const twin = { attackMotionMs: 500, attackDelayMs: 1000, hp: 1_000_000, maxHp: 1_000_000 }
    const player = { ...knight(), ...twin }
    const { events } = fight([player], [monsterFighter({ ...twin, atkMin: 5, atkMax: 10, hit: 500 })], 1, 5_000)
    expect(events.filter((e) => e.kind === 'attack').map((e) => `${e.atMs}:${(e as AttackEvent).sourceId}`)).toEqual([
      '500:c1', '500:m1', '1500:c1', '1500:m1', '2500:c1', '2500:m1', '3500:c1', '3500:m1', '4500:c1', '4500:m1'
    ])
  })

  it('ends in the death of a level 1 Novice who fights Anubis (Review Focus 4)', () => {
    const { result, events, encounter } = fight([novice()], [monsterOf(data, ANUBIS)], 1)
    expect(result).toBe('playersDead')
    expect(events.at(-1)).toEqual({ kind: 'death', atMs: encounter.nowMs, partyId: null, id: 'c1' })
    expect(encounter.players[0]?.hp).toBe(0)
    expect(encounter.next).toEqual({ m1: expect.any(Number) })
  })

  it('ends as a timeout at exactly the limit when the target cannot be hit or killed (Review Focus 4)', () => {
    // Flee far above any Hit leaves the 5% minimum chance; the HP cannot be worn down in ten minutes.
    const wall = monsterFighter({ hp: 2_000_000_000, maxHp: 2_000_000_000, flee: 30_000, atkMin: 1, atkMax: 2, hit: 1 })
    const start = startEncounter([knight()], [wall], 5_000, data)
    const before = stepEncounter(start, 5_000 + tuning.fightTimeLimitMs - 1, createRng(1), data)
    expect(before.result).toBe('ongoing')

    const { result, encounter, events } = stepEncounter(start, 9_999_999, createRng(1), data)
    expect(result).toBe('timeout')
    expect(encounter.nowMs).toBe(5_000 + tuning.fightTimeLimitMs)
    expect(encounter.monsters[0]?.hp).toBeGreaterThan(0)
    expect(Math.max(...events.map((e) => e.atMs))).toBeLessThan(5_000 + tuning.fightTimeLimitMs)
    const misses = attacksOf(events, 'c1').filter((a) => a.outcome === 'miss').length
    expect(misses / attacksOf(events, 'c1').length).toBeGreaterThan(0.85)
  })

  it('gives no attacks to a monster that cannot attack', () => {
    const { result, events } = fight([novice()], [monsterOf(data, PUPA)], 1)
    expect(result).toBe('playersWon')
    expect(attacksOf(events, 'm1')).toEqual([])
  })

  it('gives no attacks to an archer without arrows, and all of them to one with arrows', () => {
    const bow = { item: itemId(data, 'Bow') }
    const level = { baseLevel: 30, jobLevel: 20, stats: { str: 1, agi: 30, vit: 20, int: 1, dex: 40, luk: 1 } }
    const empty = playerOf(data, 'Archer', { rightHand: bow }, level)
    const loaded = playerOf(data, 'Archer', { rightHand: bow, ammo: { item: itemId(data, 'Arrow') } }, level)
    expect(empty.outOfAmmo).toBe(true)
    expect(loaded.outOfAmmo).toBeUndefined()

    const without = fight([empty], [monsterOf(data, PORING)], 1, 20_000)
    expect(attacksOf(without.events, 'c1')).toEqual([])
    expect(attacksOf(without.events, 'm1').length).toBeGreaterThan(0)
    expect(fight([loaded], [monsterOf(data, PORING)], 1).result).toBe('playersWon')
  })
})

describe('attackers and damage records', () => {
  const three = (): Encounter =>
    startEncounter([knight()], [monsterOf(data, PORING, 'm1'), monsterOf(data, PORING, 'm2'), monsterOf(data, PUPA, 'm3')], 0, data)

  it('counts who attacks whom from the start: monsters that cannot attack are left out', () => {
    const enc = three()
    expect(enc.players[0]?.attackersCount).toBe(2)
    expect(enc.monsters.map((m) => m.attackersCount)).toEqual([1, 0, 0])
    expect(Object.keys(enc.next).sort()).toEqual(['c1', 'm1', 'm2'])
  })

  it('moves the counts on when a monster dies', () => {
    const rng = createRng(4)
    let enc = three()
    let t = 0
    while ((enc.monsters[0] as Combatant).hp > 0 && (enc.players[0] as Combatant).hp > 0) enc = stepEncounter(enc, (t += 100), rng, data).encounter
    expect(enc.monsters[0]?.hp).toBe(0)
    expect(enc.players[0]?.attackersCount).toBe(1)
    expect(enc.monsters.map((m) => m.attackersCount)).toEqual([0, 1, 0])
    expect(enc.next.m1).toBeUndefined()
  })

  it('records the damage each character dealt to each monster and took from it', () => {
    // Anubis's Sonic Blow (stage 5 Task 12) kills the Knight a little after 13 s; an overkill is shown, not tanked.
    const { encounter, events } = fight([knight()], [monsterOf(data, ANUBIS, 'm1'), monsterOf(data, PORING, 'm2')], 6, 12_000)
    const monster = encounter.monsters[0] as Combatant
    const player = encounter.players[0] as Combatant
    expect(encounter.damageBy.m1?.c1).toBe(monster.maxHp - monster.hp)
    // Only a monster's normal attacks are logged as tanking (status.cpp:1671); its skills' damage is lost HP all the same.
    const skills = events.filter((e) => e.kind === 'skillDamage' && e.sourceId === 'm1' && e.targetId === 'c1')
    const bySkills = skills.reduce((sum, e) => sum + (e.kind === 'skillDamage' ? e.damage : 0), 0)
    expect(bySkills).toBeGreaterThan(0)
    expect((encounter.tankedBy.m1?.c1 ?? 0) + (encounter.tankedBy.m2?.c1 ?? 0) + bySkills).toBe(player.maxHp - player.hp)
    expect(encounter.tankedBy.m1?.c1).toBe(attacksOf(events, 'm1').reduce((sum, a) => sum + a.damage, 0))
  })
})
