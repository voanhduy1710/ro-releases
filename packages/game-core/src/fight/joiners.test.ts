import type { Spawn } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import type { Rng } from '../rng.ts'
import type { Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { effectiveCount } from '../world/crowding.ts'
import { startEncounter } from './encounter.ts'
import type { GameEvent } from './events.ts'
import { focusTarget } from './focus.ts'
import { answersCall, hasAggressiveJoiners, joinChance, joinsAggressively, rollJoiners } from './joiners.ts'
import type { JoinEvent, JoinMoment } from './joiners.ts'
import { nextActionAt } from './schedule.ts'
import { stepEncounter } from './step.ts'
import { countAttackers } from './targeting.ts'
import { itemId, monsterOf, playerOf } from './test-kit.ts'
import type { FightStep } from './world.ts'

const data = loadTestData()
const FAMILIAR = 1005
const ZOMBIE = 1015
const THIEF_BUG = 1051
const TAROU = 1175
const MINOROUS = 1149
const ANUBIS = 1098
const LUCIOLA_VESPA = 1994
const PORING = 1002
const STARTS = 10_000

const knight = (baseLevel = 50): Combatant => ({
  ...playerOf(data, 'Knight', { rightHand: { item: itemId(data, 'Claymore') } }, { baseLevel, jobLevel: 30 }),
  id: 'c1'
})

function spawnOf(map: string, mobId: number): Spawn {
  const found = data.spawnsOn(map).find((spawn) => spawn.mobId === mobId)
  if (found === undefined) throw new Error(`no spawn of ${mobId} on ${map}`)
  return found
}

const stepOf = (enc: Encounter, rng: Rng, atMs = 0, events: GameEvent[] | null = null): FightStep => ({
  enc,
  rng,
  data,
  atMs,
  partyId: 'p1',
  events,
  world: null
})

/** `STARTS` fights begun on `map` against one `mobId`, each rolled at `moment`; the joiners of each, in order. */
function starts(map: string, mobId: number, player: Combatant, moment: JoinMoment = 'start', seed = 1): JoinEvent[][] {
  const rng = createRng(seed)
  const all: JoinEvent[][] = []
  for (let n = 0; n < STARTS; n++) {
    const enc = startEncounter([player], [monsterOf(data, mobId)], 0, data)
    all.push(rollJoiners(stepOf(enc, rng), map, moment, moment === 'assistCall' ? enc.monsters[0] : undefined))
  }
  return all
}

const mean = (runs: JoinEvent[][], why?: JoinEvent['why']): number =>
  runs.reduce((sum, joined) => sum + joined.filter((event) => why === undefined || event.why === why).length, 0) / runs.length

/** Expected joiners of one roll: Σλ over the spawns that join, worked out here from the data (no rounding anywhere). */
function expected(map: string, kind: 'aggressive' | 'assist', joins: (spawn: Spawn) => boolean, percent = 100): number {
  let sum = 0
  for (const spawn of data.spawnsOn(map)) {
    if (!joins(spawn)) continue
    const mob = data.mob(spawn.mobId)
    const cells = data.map(map)?.walkableCells ?? 0
    if (mob === undefined || cells <= 0) continue
    const r = kind === 'aggressive' ? mob.skillRange : tuning.assistRangeCells
    const factor = (kind === 'aggressive' ? tuning.aggroJoinPercent : tuning.assistJoinPercent) / 100
    sum += ((effectiveCount(spawn) / cells) * (2 * r + 1) ** 2 * factor * percent) / 100
  }
  return sum
}

describe('joinChance on the real data (λ = effectiveCount ÷ walkableCells × (2r + 1)² × factor)', () => {
  it('pay_dun00: Zombie 0.532 and Familiar 0.399 (aggressive, view range 10, 8,285 cells)', () => {
    expect(joinChance(data, 'pay_dun00', spawnOf('pay_dun00', ZOMBIE), 'aggressive')).toBeCloseTo(0.532, 3)
    expect(joinChance(data, 'pay_dun00', spawnOf('pay_dun00', FAMILIAR), 'aggressive')).toBeCloseTo(0.399, 3)
    // Exactly: 20 ÷ 8,285 × 21² × 0.5.
    expect(joinChance(data, 'pay_dun00', spawnOf('pay_dun00', ZOMBIE), 'aggressive')).toBe((20 / 8_285) * 441 * 0.5)
  })

  it('prt_sewb1: Thief Bug (assist, range 11) 0.262 and Familiar (aggressive) 0.036', () => {
    expect(joinChance(data, 'prt_sewb1', spawnOf('prt_sewb1', THIEF_BUG), 'assist')).toBeCloseTo(0.262, 3)
    expect(joinChance(data, 'prt_sewb1', spawnOf('prt_sewb1', FAMILIAR), 'aggressive')).toBeCloseTo(0.036, 3)
    // assist_range 11 (conf/battle/monster.conf:114): (2 × 11 + 1)² cells.
    expect(joinChance(data, 'prt_sewb1', spawnOf('prt_sewb1', THIEF_BUG), 'assist')).toBe((30 / 60_458) * 23 ** 2)
  })

  it('in_sphinx4: Minorous 0.258, Anubis 0.077', () => {
    expect(joinChance(data, 'in_sphinx4', spawnOf('in_sphinx4', MINOROUS), 'aggressive')).toBeCloseTo(0.258, 3)
    expect(joinChance(data, 'in_sphinx4', spawnOf('in_sphinx4', ANUBIS), 'aggressive')).toBeCloseTo(0.077, 3)
  })

  it('prt_fild08 has no kind that joins at all', () => {
    const party = startEncounter([knight(1)], [monsterOf(data, PORING)], 0, data)
    expect(hasAggressiveJoiners(data, 'prt_fild08', party)).toBe(false)
    for (const spawn of data.spawnsOn('prt_fild08')) {
      const mob = data.mob(spawn.mobId)
      if (mob === undefined) throw new Error('missing monster')
      expect(joinsAggressively(mob, spawn, 1), mob.name).toBe(false)
      expect(answersCall(mob, spawn, mob.id), mob.name).toBe(false)
    }
  })

  it('passive, immobile and boss spawns never join', () => {
    const plant = spawnOf('pay_dun00', 1078)
    const zombie = spawnOf('pay_dun00', ZOMBIE)
    const zombieMob = data.mob(ZOMBIE)
    const plantMob = data.mob(1078)
    const skeleton = data.mob(1076)
    if (zombieMob === undefined || plantMob === undefined || skeleton === undefined) throw new Error('missing monster')
    expect(joinsAggressively(plantMob, plant, 1)).toBe(false)
    expect(joinsAggressively(skeleton, spawnOf('pay_dun00', 1076), 1)).toBe(false)
    expect(joinsAggressively(zombieMob, zombie, 1)).toBe(true)
    expect(joinsAggressively(zombieMob, { ...zombie, boss: true }, 1)).toBe(false)
  })
})

describe('rollJoiners, 10,000 seeded fight starts each', () => {
  it('prt_fild08: never a joiner, and not one random roll used', () => {
    const rng = createRng(5)
    for (let n = 0; n < STARTS; n++) {
      const mobId = n % 2 === 0 ? PORING : 1063
      const enc = startEncounter([knight(1)], [monsterOf(data, mobId)], 0, data)
      const before = rng.state()
      expect(rollJoiners(stepOf(enc, rng), 'prt_fild08', 'start')).toEqual([])
      expect(rollJoiners(stepOf(enc, rng), 'prt_fild08', 'recheck')).toEqual([])
      expect(rng.state()).toBe(before)
      expect(enc.monsters).toHaveLength(1)
      expect(enc.joinCheck).toBeUndefined()
    }
  })

  it('pay_dun00: mean joiners at the start = Σλ of Zombie and Familiar = 0.9315 (± 0.05)', () => {
    const want = expected('pay_dun00', 'aggressive', (spawn) => spawn.mobId === ZOMBIE || spawn.mobId === FAMILIAR)
    expect(want).toBeCloseTo(0.9315, 3)
    const runs = starts('pay_dun00', ZOMBIE, knight())
    expect(Math.abs(mean(runs) - want)).toBeLessThan(0.05)
    expect(runs.flat().every((event) => event.why === 'aggressive' && (event.mobId === ZOMBIE || event.mobId === FAMILIAR))).toBe(true)
    // A recheck rolls a quarter of that.
    const rechecks = starts('pay_dun00', ZOMBIE, knight(), 'recheck', 2)
    expect(Math.abs(mean(rechecks) - want / 4)).toBeLessThan(0.02)
  })

  it('prt_sewb1: against a Thief Bug the assist joiners average λ = 0.262 (± 0.03); against a Tarou none', () => {
    const want = expected('prt_sewb1', 'assist', (spawn) => spawn.mobId === THIEF_BUG)
    expect(want).toBeCloseTo(0.262, 3)
    const bugs = starts('prt_sewb1', THIEF_BUG, knight())
    expect(Math.abs(mean(bugs, 'assist') - want)).toBeLessThan(0.03)
    expect(bugs.flat().filter((event) => event.why === 'assist').every((event) => event.mobId === THIEF_BUG)).toBe(true)
    // The Familiars (aggressive) come in either fight.
    expect(Math.abs(mean(bugs, 'aggressive') - expected('prt_sewb1', 'aggressive', (spawn) => spawn.mobId === FAMILIAR))).toBeLessThan(0.02)
    expect(mean(starts('prt_sewb1', TAROU, knight()), 'assist')).toBe(0)
    // The call alone (moment 'assistCall') gives the same.
    expect(Math.abs(mean(starts('prt_sewb1', THIEF_BUG, knight(), 'assistCall'), 'assist') - want)).toBeLessThan(0.03)
  })

  it('targetWeak (Luciola Vespa, level 104, spl_fild03): aggressive to a level 10 party, not to a level 99 one', () => {
    const vespa = data.mob(LUCIOLA_VESPA)
    expect(vespa?.behavior.targetWeak).toBe(true)
    expect(vespa?.level).toBe(104)
    const want = expected('spl_fild03', 'aggressive', (spawn) => spawn.mobId === LUCIOLA_VESPA)
    expect(want).toBeGreaterThan(0.05)
    const vespas = (runs: JoinEvent[][]): number => mean(runs.map((joined) => joined.filter((event) => event.mobId === LUCIOLA_VESPA)))
    const weak = starts('spl_fild03', LUCIOLA_VESPA, knight(10))
    expect(Math.abs(vespas(weak) - want)).toBeLessThan(0.03)
    // mob.cpp:1328: a target of level >= 104 − 5 = 99 is skipped; level 98 is still under it (the plan's level 90
    // party would be too: Luciola Vespa is the only targetWeak kind on any map, and its level is 104).
    expect(vespas(starts('spl_fild03', LUCIOLA_VESPA, knight(99)))).toBe(0)
    expect(vespas(starts('spl_fild03', LUCIOLA_VESPA, knight(98)))).toBeGreaterThan(0)
  })

  it('a dead member does not count for targetWeak: a dead level 10 and living level 99 members do not draw the Luciola Vespa', () => {
    const dead = { ...knight(10), id: 'c2', hp: 0 }
    const rng = createRng(6)
    let seen = 0
    for (let n = 0; n < STARTS; n++) {
      const enc = startEncounter([knight(99), dead, { ...knight(99), id: 'c3' }], [monsterOf(data, LUCIOLA_VESPA)], 0, data)
      seen += rollJoiners(stepOf(enc, rng), 'spl_fild03', 'start').filter((event) => event.mobId === LUCIOLA_VESPA).length
    }
    expect(seen).toBe(0)
    // With the level 10 member alive, they come.
    const alive = starts('spl_fild03', LUCIOLA_VESPA, knight(10))
    expect(alive.flat().filter((event) => event.mobId === LUCIOLA_VESPA).length).toBeGreaterThan(0)
  })

  it('a chance under 0.5 in 10,000 per trial is not rounded away: such a spawn still joins, seeded, in many fights', () => {
    // The spawn of the whole data with the largest per-trial chance that is still below 0.5 / 10,000.
    let best: { map: string; mobId: number; perTrial: number } | null = null
    for (const map of data.maps()) {
      for (const spawn of data.spawnsOn(map.name)) {
        const mob = data.mob(spawn.mobId)
        if (mob === undefined || !joinsAggressively(mob, spawn, 1)) continue
        const perTrial = (joinChance(data, map.name, spawn, 'aggressive') / tuning.joinTrials) * 10_000
        if (perTrial > 0 && perTrial < 0.5 && (best === null || perTrial > best.perTrial)) best = { map: map.name, mobId: spawn.mobId, perTrial }
      }
    }
    if (best === null) throw new Error('no such spawn in the data')
    const target = best
    const rng = createRng(77)
    const enc = startEncounter([knight(1)], [monsterOf(data, PORING)], 0, data)
    const rolls = 400_000
    let joined = 0
    for (let n = 0; n < rolls; n++) {
      enc.monsters.length = 1
      joined += rollJoiners(stepOf(enc, rng), target.map, 'start').filter((event) => event.mobId === target.mobId).length
    }
    // Expected: rolls x lambda (lambda = perTrial x joinTrials / 10,000), a few dozen at least.
    const want = (rolls * target.perTrial * tuning.joinTrials) / 10_000
    expect(want).toBeGreaterThan(5)
    expect(joined).toBeGreaterThan(0)
    expect(Math.abs(joined - want)).toBeLessThan(5 * Math.sqrt(want))
  })

  it("moment 'rest' rolls at restJoinPercent; at 0 it uses no random roll at all", () => {
    const tunable = tuning as { restJoinPercent: number }
    const rng = createRng(8)
    const enc = startEncounter([knight()], [], 0, data)
    const before = rng.state()
    expect(rollJoiners(stepOf(enc, rng), 'pay_dun00', 'rest')).toEqual([])
    expect(rng.state()).toBe(before)
    tunable.restJoinPercent = 50
    try {
      const want = expected('pay_dun00', 'aggressive', (spawn) => spawn.mobId === ZOMBIE || spawn.mobId === FAMILIAR, 50)
      const runs = starts('pay_dun00', ZOMBIE, knight(), 'rest', 3)
      expect(Math.abs(mean(runs) - want)).toBeLessThan(0.03)
    } finally {
      tunable.restJoinPercent = 0
    }
  })

  it('never puts a 13th living monster into a fight', () => {
    const rng = createRng(3)
    let filled = 0
    for (let n = 0; n < 2_000; n++) {
      const eleven = Array.from({ length: 11 }, (_, index) => monsterOf(data, ZOMBIE, `m${index + 1}`))
      const enc = startEncounter([knight()], eleven, 0, data)
      for (let recheck = 0; recheck < 5; recheck++) rollJoiners(stepOf(enc, rng), 'pay_dun00', 'start')
      expect(enc.monsters.filter((monster) => monster.hp > 0).length).toBeLessThanOrEqual(tuning.maxMonstersInFight)
      if (enc.monsters.length === 12) filled++
    }
    expect(filled).toBeGreaterThan(0)
    const twelve = Array.from({ length: 12 }, (_, index) => monsterOf(data, ZOMBIE, `m${index + 1}`))
    const full = startEncounter([knight()], twelve, 0, data)
    const rng2 = createRng(4)
    const before = rng2.state()
    expect(rollJoiners(stepOf(full, rng2), 'pay_dun00', 'start')).toEqual([])
    expect(rng2.state()).toBe(before)
  })
})

describe('a joiner in the fight', () => {
  /** A fight on pay_dun00 whose start brought at least one joiner. */
  function joinedFight(): { enc: Encounter; joined: JoinEvent; events: GameEvent[]; rng: Rng } {
    const rng = createRng(11)
    for (;;) {
      const events: GameEvent[] = []
      const enc = startEncounter([knight()], [monsterOf(data, ZOMBIE)], 0, data)
      const joined = rollJoiners(stepOf(enc, rng, 0, events), 'pay_dun00', 'start')
      if (joined[0] !== undefined) return { enc, joined: joined[0], events, rng }
    }
  }

  it('is reported, arrives after 2 to 10 cells of its walk, and before that does not act, is not attacked and counts for nobody', () => {
    const { enc, joined, events } = joinedFight()
    const mob = data.mob(joined.mobId)
    if (mob === undefined) throw new Error('missing monster')
    expect(events[0]).toEqual({ kind: 'monsterJoined', atMs: 0, partyId: 'p1', ...joined })
    expect(joined.arrivesAtMs % mob.walkSpeed).toBe(0)
    expect(joined.arrivesAtMs / mob.walkSpeed).toBeGreaterThanOrEqual(2)
    expect(joined.arrivesAtMs / mob.walkSpeed).toBeLessThanOrEqual(mob.skillRange)
    const fighter = enc.monsters.find((monster) => monster.id === joined.combatantId) as Combatant
    expect(fighter.arrivesAtMs).toBe(joined.arrivesAtMs)
    expect(enc.next[fighter.id]).toBeGreaterThanOrEqual(joined.arrivesAtMs + mob.attackMotion)
    // Before its arrival the knight's attackers are only the first Zombie.
    countAttackers(enc, data, joined.arrivesAtMs - 1)
    expect(enc.players[0]?.attackersCount).toBe(1)
    countAttackers(enc, data, joined.arrivesAtMs)
    expect(enc.players[0]?.attackersCount).toBe(2)

    // Played out: no blow of the joiner, and none at it, before it arrives.
    const played = stepEncounter(enc, 120_000, createRng(2), data, { partyId: 'p1' })
    for (const event of played.events) {
      if (event.kind !== 'attack') continue
      if (event.sourceId === fighter.id || event.targetId === fighter.id) expect(event.atMs).toBeGreaterThanOrEqual(joined.arrivesAtMs)
    }
  })

  it('the party keeps to the monster that started the fight; one still on its way is not its focus', () => {
    const { enc, joined } = joinedFight()
    expect(focusTarget(enc)).toBe('m1')
    const first = enc.monsters[0] as Combatant
    first.hp = 0
    enc.nowMs = joined.arrivesAtMs - 1
    expect(focusTarget(enc)).toBeNull()
    enc.nowMs = joined.arrivesAtMs
    expect(focusTarget(enc)).toBe(joined.combatantId)
  })
})

describe('the recheck in the fight schedule', () => {
  it('falls every 10,000 ms from the start, whatever the slicing, and a fight without one is unchanged', () => {
    const enc = startEncounter([knight(99)], [{ ...monsterOf(data, ZOMBIE), hp: 1_000_000, maxHp: 1_000_000 }], 0, data)
    const rng = createRng(9)
    rollJoiners(stepOf(enc, rng), 'pay_dun00', 'start')
    enc.joinCheck = { atMs: tuning.joinRecheckMs, map: 'pay_dun00' }
    expect(nextActionAt({ ...enc, next: {} })).toBe(tuning.joinRecheckMs)

    const whole = stepEncounter(enc, 60_000, createRng(4), data, { partyId: 'p1' })
    let sliced = enc
    const events: GameEvent[] = []
    const slicedRng = createRng(4)
    for (let at = 1_000; at <= 60_000; at += 1_000) {
      const step = stepEncounter(sliced, at, slicedRng, data, { partyId: 'p1' })
      sliced = step.encounter
      events.push(...step.events)
    }
    expect(sliced).toEqual(whole.encounter)
    expect(events).toEqual(whole.events)
    expect(whole.encounter.joinCheck).toEqual({ atMs: 60_000 + tuning.joinRecheckMs, map: 'pay_dun00' })
    for (const event of whole.events) if (event.kind === 'monsterJoined') expect(event.atMs % tuning.joinRecheckMs).toBe(0)

    // A fight without `joinCheck` (prt_fild08, or saved before stage 4 Task 3) has no extra step.
    const plain = startEncounter([knight()], [monsterOf(data, PORING)], 0, data)
    expect(nextActionAt(plain)).toBe(Math.min(...Object.values(plain.next)))
  })
})
