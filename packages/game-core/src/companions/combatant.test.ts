import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { openDraft } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import { reportDeath } from '../fight/damage.ts'
import { startEncounter } from '../fight/encounter.ts'
import type { GameEvent } from '../fight/events.ts'
import { rollRandomTarget } from '../fight/monster-target.ts'
import { reviveFighter } from '../fight/revive.ts'
import { takeNextAction } from '../fight/step.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import type { Combatant, Encounter, GameState } from '../state/types.ts'
import { companionFighters, gainHomunculusExp, homunculusCombatant, mercenaryCombatant } from './combatant.ts'
import { homunculusRow, newHomunculus } from './homunculus.ts'
import { MERCENARY_CONTRACT_MS, mercenaryRow, onMercenaryDied } from './mercenary.ts'
import { statusHandler } from '../statuses/registry.ts'
import { gameWith, withCharacter, withStorage } from './test-kit.ts'

const data = loadTestData()
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'
const HOUR = 3_600_000
const ZOMBIE = 1015
const FIRE_IMP = 1837
const LUNATIC = 1063

function lif() {
  const row = homunculusRow(data, 'Lif')
  if (row === undefined) throw new Error('no Lif')
  return row
}

/** A grade `grade` mercenary of `type` hired by `c1` (base level 40, enough zeny), autoRenew. */
function withMercenary(state: GameState, characterId = 'c1', type: 'Archer' | 'Lancer' | 'Swordman' = 'Archer', grade = 1): GameState {
  return play(state, data, { kind: 'hireMercenary', characterId, type, grade, autoRenew: true })
}

function stepOf(draft: Draft, enc: Encounter, atMs: number, seed = 1): FightStep {
  return { enc, rng: createRng(seed), data, atMs, partyId: 'p1', events: [], world: worldOver(draft, data) }
}

/** The fight of `c1` (with its companions, as a party fight puts them) against one monster, over the draft's state. */
function fightOf(draft: Draft, mobId: number): Encounter {
  const owner = draft.state.characters.c1
  if (owner === undefined) throw new Error('no c1')
  const fighter = playerFighter(owner, draft.state, data)
  return startEncounter([fighter, ...companionFighters(owner, fighter, data)], [monsterOf(data, mobId)], draft.state.clockMs, data)
}

const fighter = (enc: Encounter, id: string): Combatant | undefined => enc.players.find((player) => player.id === id)

describe('companionCombatant (stage 6 Task 4)', () => {
  it('a mercenary has the HP, attack and attack delay of its data row', () => {
    const row = mercenaryRow(data, 'Archer', 1)
    if (row === undefined) throw new Error('no MER_ARCHER01')
    const merc = mercenaryCombatant('c1', { mercId: row.id, hp: row.hp, sp: row.sp, contractEndsAtMs: MERCENARY_CONTRACT_MS, kills: 0 }, data)
    expect(merc).toMatchObject({
      kind: 'mercenary',
      id: 'c1:merc',
      level: 20,
      hp: 256,
      maxHp: 256,
      sp: 200,
      // `Attack` 170 to `Attack + Attack2` 170 + 85 (mercenary.cpp:585-606)
      atkMin: 170,
      atkMax: 255,
      baseAtk: 0,
      attackDelayMs: row.attackDelay,
      attackMotionMs: row.attackMotion,
      attackRangeCells: row.attackRange,
      def: row.defense,
      mdef: row.magicDefense,
      // 10 + LUK 8 × 10 / 3
      critical: 36
    })
    expect(row.attackDelay).toBe(700)
  })

  it('a new Lif: its HP and SP, stats in whole points, attack DEX to STR + level, delay from AGI and DEX', () => {
    const hom = homunculusCombatant('c1', newHomunculus(lif(), 0), data)
    expect(hom).toMatchObject({
      kind: 'homunculus',
      id: 'c1:hom',
      level: 1,
      hp: 150,
      maxHp: 150,
      sp: 40,
      stats: { str: 17, agi: 20, vit: 15, int: 35, dex: 24, luk: 12 },
      // atk = dex 24, atk2 = str 17 + level 1 = 18: the minimum above the maximum is lowered to it
      atkMin: 18,
      atkMax: 18,
      // 17 + (17 / 10)²
      baseAtk: 18,
      // (1000 − 4 × 20 − 24) × 700 / 1000
      attackDelayMs: 627,
      attackMotionMs: 627,
      attackRangeCells: 1,
      def: 3,
      mdef: 7,
      critical: 0
    })
  })

  it('a homunculus has the same minimum and maximum MATK, at creation and under Mental Charge (HOMSET_SAME_MATK)', () => {
    const hom = homunculusCombatant('c1', newHomunculus(lif(), 0), data)!
    // 35 + (35 / 5)²
    expect(hom.matkMin).toBe(84)
    expect(hom.matkMax).toBe(84)
    const charged = { ...hom }
    // Mental Charge 1: INT 35 → 55
    statusHandler('Change')!.fighter!({ level: 1 } as never, charged)
    // 55 + (55 / 5)²
    expect(charged.matkMin).toBe(176)
    expect(charged.matkMax).toBe(176)
  })

  it('stands in its owner row: a companion of an archer is back line, of a knight front line', () => {
    const state = withMercenary(withCharacter(withStorage(gameWith(data), {}, 100_000), 'c1', { baseLevel: 40 }), 'c1', 'Swordman')
    const owner = state.characters.c1
    if (owner === undefined) throw new Error('no c1')
    const own = playerFighter(owner, state, data)
    const [merc] = companionFighters(owner, { ...own, engageRangeCells: 9 }, data)
    expect(merc?.engageRangeCells).toBe(9)
    expect(companionFighters(owner, own, data)[0]?.engageRangeCells).toBe(own.attackRangeCells)
    expect(companionFighters(owner, { ...own, hp: 0 }, data)).toEqual([])
  })
})

describe('companions in a fight', () => {
  function knightWithMercenary(): GameState {
    let state = addCharacter(debugGame(3), data, KNIGHT).state
    state = withStorage(state, {}, 1_000_000)
    return withMercenary(state, 'c1', 'Swordman', 1)
  }

  it('a monster with random targeting can pick the companion', () => {
    const picked = new Set<string>()
    for (let seed = 1; seed <= 30; seed++) {
      const draft = openDraft(knightWithMercenary())
      const enc = fightOf(draft, FIRE_IMP)
      expect(enc.players.map((player) => player.id)).toEqual(['c1', 'c1:merc'])
      const imp = enc.monsters[0] as Combatant
      imp.targetId = 'c1'
      rollRandomTarget(stepOf(draft, enc, 0, seed), imp)
      picked.add(imp.targetId ?? '')
    }
    expect([...picked].sort()).toEqual(['c1', 'c1:merc'])
  })

  it("the owner's death removes the companion from encounter.players (its HP kept); it is back when the owner stands up", () => {
    const draft = openDraft(knightWithMercenary())
    const enc = fightOf(draft, LUNATIC)
    const merc = fighter(enc, 'c1:merc') as Combatant
    merc.hp = 100
    const owner = fighter(enc, 'c1') as Combatant
    owner.hp = 0
    const step = stepOf(draft, enc, 1_000)
    reportDeath(step, owner)
    expect(step.companionsChanged).toBe(true)
    step.world?.companions?.(step)
    expect(fighter(enc, 'c1:merc')).toBeUndefined()
    expect(enc.next['c1:merc']).toBeUndefined()
    expect(draft.state.characters.c1?.mercenary?.hp).toBe(100)

    reviveFighter(step, owner, 50, 'c2')
    step.world?.companions?.(step)
    expect(fighter(enc, 'c1:merc')).toMatchObject({ hp: 100 })
    expect(enc.next['c1:merc']).toBe(1_000 + merc.attackMotionMs)
  })

  it('in a whole fight the owner dying takes the companion out at that action', () => {
    const draft = openDraft(knightWithMercenary())
    const enc = fightOf(draft, ZOMBIE)
    const owner = fighter(enc, 'c1') as Combatant
    owner.hp = 1
    // The owner and its mercenary wait; the Zombie goes for the owner until it lands a blow.
    delete enc.next.c1
    delete enc.next['c1:merc']
    const zombie = enc.monsters[0] as Combatant
    zombie.targetId = 'c1'
    const events: GameEvent[] = []
    for (let n = 0; n < 50 && owner.hp > 0; n++) takeNextAction(enc, createRng(n + 1), data, events, 'p1', worldOver(draft, data))
    expect(owner.hp).toBe(0)
    expect(enc.players.map((player) => player.id)).toEqual(['c1'])
  })

  it('companions take no share of the party exp; a mercenary kill is its owner kill', () => {
    const state = knightWithMercenary()
    const draft = openDraft(state)
    const enc = fightOf(draft, LUNATIC)
    delete enc.next.c1
    enc.next['c1:merc'] = 0
    enc.next.m1 = 10 * HOUR
    for (let n = 0; n < 40 && (enc.monsters[0]?.hp ?? 0) > 0; n++) takeNextAction(enc, createRng(n + 1), data, null, 'p1', worldOver(draft, data))
    expect(enc.monsters[0]?.hp).toBe(0)
    // The mercenary's damage is on its owner's entry (mob.cpp:2700-2706) and the kill paid the owner alone.
    expect(Object.keys(enc.damageBy.m1 ?? {})).toEqual(['c1'])
    expect(enc.livingAtKill?.m1).toEqual(['c1'])
    expect(draft.state.characters.c1?.baseExp).toBeGreaterThan(state.characters.c1?.baseExp ?? 0)
  })
})

describe('homunculus exp (mob.cpp:3205-3206)', () => {
  function alchemistWithLif(exp = 0): GameState {
    const state = withCharacter(gameWith(data), 'c1', { job: 'Alchemist', baseLevel: 50, homunculus: { ...newHomunculus(lif(), 0), exp } })
    return state
  }

  function lifKillsZombie(state: GameState): { draft: Draft; enc: Encounter; events: GameEvent[] } {
    const draft = openDraft(state)
    const enc = fightOf(draft, ZOMBIE)
    // Only the Lif attacks; the Zombie (1 HP left) never acts.
    delete enc.next.c1
    enc.next['c1:hom'] = 0
    enc.next.m1 = 10 * HOUR
    const zombie = enc.monsters[0] as Combatant
    zombie.hp = 1
    const events: GameEvent[] = []
    for (let n = 0; n < 100 && zombie.hp > 0; n++) takeNextAction(enc, createRng(n + 1), data, events, 'p1', worldOver(draft, data))
    expect(zombie.hp).toBe(0)
    return { draft, enc, events }
  }

  it('a Lif that hit a Zombie gets 50 base exp from its death; its owner gets the entry base exp, no job exp from it', () => {
    const state = alchemistWithLif()
    const { draft, enc, events } = lifKillsZombie(state)
    expect(Object.keys(enc.damageBy.m1 ?? {})).toEqual(['c1:hom'])
    expect(draft.state.characters.c1?.homunculus).toMatchObject({ level: 1, exp: 50 })
    expect(events).toContainEqual(expect.objectContaining({ kind: 'homunculusExp', characterId: 'c1', exp: 50, level: 1 }))
    const before = state.characters.c1
    const after = draft.state.characters.c1
    expect((after?.baseExp ?? 0) - (before?.baseExp ?? 0)).toBe(50)
    expect(after?.jobExp).toBe(before?.jobExp)
  })

  it('with 49 exp already the Zombie takes it to level 2 (99 > 50), healed in the fight', () => {
    const { draft, enc } = lifKillsZombie(alchemistWithLif(49))
    const h = draft.state.characters.c1?.homunculus
    expect(h).toMatchObject({ level: 2, exp: 49 })
    expect(h?.maxHp).toBeGreaterThan(150)
    expect(fighter(enc, 'c1:hom')).toMatchObject({ level: 2, hp: h?.maxHp })
  })

  it('exactly the next level exp waits for more (hom_gainexp: while exp > exp_next); level 99 keeps 0', () => {
    const rng = createRng(1)
    const at = gainHomunculusExp(newHomunculus(lif(), 0), 50, data, rng)
    expect(at).toMatchObject({ homunculus: { level: 1, exp: 50 }, healed: true })
    const top = { ...newHomunculus(lif(), 0), level: 99, exp: 0 }
    expect(gainHomunculusExp(top, 1_000, data, rng)).toEqual({ homunculus: top, healed: false })
  })
})

describe('mercenary death (mercenary.cpp:313-315) and its replacement at the next fight start', () => {
  function archerOwner(): GameState {
    let state = withCharacter(withStorage(gameWith(data), {}, 100_000), 'c1', {
      baseLevel: 40,
      mercenaryLoyalty: { Archer: 5, Lancer: 0, Swordman: 0 }
    })
    state = withMercenary(state, 'c1', 'Archer', 1)
    return state
  }

  it('dies in a fight: loyalty −1, out of the fight, the order waits for the next fight start', () => {
    const draft = openDraft(archerOwner())
    const enc = fightOf(draft, LUNATIC)
    const merc = fighter(enc, 'c1:merc') as Combatant
    merc.hp = 0
    const step = stepOf(draft, enc, 5_000)
    reportDeath(step, merc)
    step.world?.companions?.(step)
    expect(fighter(enc, 'c1:merc')).toBeUndefined()
    const owner = draft.state.characters.c1
    expect(owner?.mercenary).toBeNull()
    expect(owner?.mercenaryLoyalty?.Archer).toBe(4)
    expect(owner?.mercenaryOrder).toMatchObject({ autoRenew: true, retryAtMs: null })
    expect(step.events).toContainEqual({ kind: 'mercenaryLeft', atMs: 5_000, characterId: 'c1', mercId: 6017, reason: 'died' })
  })

  it('with autoRenew it is replaced at the next fight start: fee paid then, the new one in that fight', () => {
    const start = archerOwner()
    const draft = openDraft(start)
    onMercenaryDied(draft, data, 'c1', 0)
    const zenyBefore = draft.state.account.zeny
    const farming = farmAt(draft.state, data, 'prt_fild08')
    // Before the fight start nothing is hired (no upkeep time of its own).
    const early = advance(farming, data, 1)
    expect(early.state.characters.c1?.mercenary).toBeNull()
    const run = advance(farming, data, 60_000)
    const startEvent = run.events.find((event) => event.kind === 'encounterStart')
    if (startEvent === undefined) throw new Error('no fight began')
    expect(run.events).toContainEqual(expect.objectContaining({ kind: 'mercenaryHired', atMs: startEvent.atMs, characterId: 'c1', fee: 7_000 }))
    expect(run.state.characters.c1?.mercenary?.contractEndsAtMs).toBe(startEvent.atMs + MERCENARY_CONTRACT_MS)
    expect(run.state.account.zeny).toBeLessThanOrEqual(zenyBefore - 7_000 + 1_000_000)
    // It fights there: Double Strafe (its row's skill, stage 6 Task 6), then normal attacks once its SP is low.
    expect(run.events).toContainEqual(expect.objectContaining({ kind: 'skillUsed', sourceId: 'c1:merc', skillId: 8207 }))
  })

  it('without the zeny the order stays and one upkeepStopped is raised, nothing else', () => {
    const draft = openDraft(archerOwner())
    onMercenaryDied(draft, data, 'c1', 0)
    const broke = farmAt({ ...draft.state, account: { ...draft.state.account, zeny: 0 } }, data, 'prt_fild08')
    const run = advance(broke, data, 10 * 60_000)
    expect(run.state.characters.c1?.mercenary).toBeNull()
    expect(run.state.characters.c1?.mercenaryOrder).toMatchObject({ autoRenew: true, upkeepStopped: 'noZeny' })
    expect(run.events.filter((event) => event.kind === 'upkeepStopped')).toHaveLength(1)
  })
})

describe('companion HP after the fight, and time slicing', () => {
  /**
   * Two Knights on pay_dun00 (monsters that hit back and join in): c1 with an autoRenew Archer at 1 HP (it dies in
   * the first fight that reaches it and is hired again at a fight start), c2 with a Lif at 120 of 150 HP.
   */
  function mixedParty(): GameState {
    let state = debugGame(5)
    state = addCharacter(state, data, { ...KNIGHT, name: 'K1' }).state
    state = addCharacter(state, data, { ...KNIGHT, name: 'K2' }).state
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    state = withStorage(state, { 537: 1_000 }, 5_000_000)
    state = withMercenary(state, 'c1', 'Archer', 2)
    const merc = state.characters.c1?.mercenary
    if (merc == null) throw new Error('no mercenary')
    state = withCharacter(state, 'c1', { mercenary: { ...merc, hp: 1 } })
    state = withCharacter(state, 'c2', { homunculus: { ...newHomunculus(lif(), 0), hp: 120 } })
    return farmAt(state, data, 'pay_dun00')
  }

  it('companions are hit, die, are hired again and earn exp; their HP goes back to the record', () => {
    const run = advance(mixedParty(), data, 30 * 60_000)
    const count = (kind: string, targetId?: string) =>
      run.events.filter((event) => event.kind === kind && (targetId === undefined || ('targetId' in event && event.targetId === targetId))).length
    expect(count('attack', 'c2:hom')).toBeGreaterThan(0)
    expect(count('attack', 'c1:merc')).toBeGreaterThan(0)
    expect(run.events).toContainEqual(expect.objectContaining({ kind: 'mercenaryLeft', characterId: 'c1', reason: 'died' }))
    expect(count('mercenaryHired')).toBeGreaterThan(0)
    expect(count('homunculusExp')).toBeGreaterThan(0)
    const h = run.state.characters.c2?.homunculus
    expect(h?.level).toBeGreaterThan(1)
    // The record is the fighter's last HP (or its rested / healed HP), not the 120 it started with.
    expect(h?.hp).not.toBe(120)
  })

  it('2 hours in one call equal 120 calls of a minute and 1,000 calls of 7.2 s (companions dying, rehired, renewed, fed)', () => {
    const start = mixedParty()
    const once = advance(start, data, 2 * HOUR, undefined, { collectEvents: false }).state
    let minutes = start
    for (let n = 0; n < 120; n++) minutes = advance(minutes, data, 60_000, undefined, { collectEvents: false }).state
    expect(minutes).toEqual(once)
    let odd = start
    for (let n = 0; n < 1_000; n++) odd = advance(odd, data, 7_200, undefined, { collectEvents: false }).state
    expect(odd).toEqual(once)
    expect(once.characters.c2?.homunculus?.exp).toBeGreaterThan(0)
    expect(once.characters.c1?.mercenary?.contractEndsAtMs).not.toBe(start.characters.c1?.mercenary?.contractEndsAtMs)
  })

  it('in the background (rates measured with the companions): 2 hours in one call equal 120 calls of a minute', () => {
    const start = advance(mixedParty(), data, 60_000).state
    const once = advance(start, data, 2 * HOUR, [], { collectEvents: false }).state
    let minutes = start
    for (let n = 0; n < 120; n++) minutes = advance(minutes, data, 60_000, [], { collectEvents: false }).state
    expect(minutes).toEqual(once)
    expect(once.parties.p1?.background).toBeDefined()
  })
})


describe('speed: 8 h of a 12-member party, each with a mercenary', () => {
  function farmingParty(count: number): GameState {
    let state = debugGame(5)
    for (let n = 0; n < count; n++) state = addCharacter(state, data, { ...KNIGHT, name: `K${n}` }).state
    for (let n = 2; n <= count; n++) state = play(state, data, { kind: 'assignToParty', characterId: `c${n}`, partyId: 'p1' })
    return farmAt(state, data, 'prt_fild08')
  }

  function timed(state: GameState): { state: GameState; ms: number } {
    const t0 = performance.now()
    const result = advance(state, data, 8 * HOUR, undefined, { collectEvents: false })
    return { state: result.state, ms: performance.now() - t0 }
  }

  it.skipIf(!BENCH)('under 8 × the run without companions (+ 200 ms for a loaded machine, as the upkeep bench)', () => {
    timed(farmingParty(2)) // warm-up
    const plain = withStorage(farmingParty(12), {}, 100_000_000)
    let withMercs = plain
    for (let n = 1; n <= 12; n++) withMercs = withMercenary(withMercs, `c${n}`, 'Swordman', 1)
    // Best of 3, taken in turns, so one slow moment of a loaded machine does not decide it.
    let without = timed(plain)
    let withThem = timed(withMercs)
    for (let n = 0; n < 2; n++) {
      const a = timed(plain)
      if (a.ms < without.ms) without = a
      const b = timed(withMercs)
      if (b.ms < withThem.ms) withThem = b
    }
    const ratio = withThem.ms / without.ms
    console.log(`8 h, 12 Knights: without mercenaries ${without.ms.toFixed(0)} ms; with 12 fighting mercenaries ${withThem.ms.toFixed(0)} ms (${ratio.toFixed(2)}×)`)
    // Re-based (F4, 2026-11-25). The 1.2-1.5 × measured when this was written was before mercenaries used skills
    // (stage 6 Task 6). Now each of the 12 starts a 1 s Decrease AGI cast at the start of every fight, before the
    // first Knight's one-hit kill ends it: about 13.7 actions per fight instead of 1.6, each among 25 fighters.
    // That is the game working as built, not slow code. Measured after the F4 speed fix: 4.6-5.3 × on a loaded PC.
    // Away-time is not hurt: catch-up runs by rates, and 8 h / 24 h with a 6-member party, each with a mercenary,
    // took 0.35 s / 0.57 s of the 8 s budget on this PC.
    expect(withThem.ms).toBeLessThan(8 * without.ms + 200)
    expect(withThem.state.characters.c12?.mercenary).not.toBeNull()
  })
})
