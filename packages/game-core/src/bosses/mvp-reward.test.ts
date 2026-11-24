import { describe, expect, it } from 'vitest'
import { monsterCombatant } from '../combat/monster.ts'
import { loadTestData } from '../data/test-data.ts'
import { openDraft } from '../engine/draft.ts'
import { playerFighter } from '../engine/fighter.ts'
import { KNIGHT, addCharacter, debugGame, play } from '../engine/test-kit.ts'
import { startEncounter } from '../fight/encounter.ts'
import type { GameEvent } from '../fight/events.ts'
import type { Rng } from '../rng.ts'
import { createRng } from '../rng.ts'
import type { Encounter, GameState, Party } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { attackerCount, bossRecords, mvpDropChance, mvpExp, mvpReward, onBossDefeated, pickMvp, rollMvpItem } from './mvp-reward.ts'

const data = loadTestData()
const BAPHOMET = 'prt_maze03:1039'
const baphomet = data.mob(1039)!

/** A random source whose every chance passes (or fails) and whose integer rolls give the lowest value. */
function rigged(pass: boolean | ((perTenThousand: number) => boolean)): Rng & { chances: number[] } {
  const chances: number[] = []
  return {
    chances,
    next: () => 0,
    int: (min) => min,
    chance: (perTenThousand) => {
      chances.push(perTenThousand)
      return typeof pass === 'boolean' ? pass : pass(perTenThousand)
    },
    state: () => 0
  }
}

/** Two level 60 Knights, c1 and c2, in one party p1. */
function twoKnights(): { state: GameState; party: Party } {
  let state = debugGame(1)
  state = addCharacter(state, data, { ...KNIGHT, name: 'Ann' }).state
  state = addCharacter(state, data, { ...KNIGHT, name: 'Bob' }).state
  state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
  return { state, party: state.parties.p1! }
}

/** A fight against Baphomet as it stands at its end: the boss dead, with the damage records given. */
function bossFight(
  state: GameState,
  damageBy: Record<string, number>,
  tankedBy: Record<string, number>,
  hp: Record<string, number> = {}
): Encounter {
  const players = ['c1', 'c2'].map((id) => {
    const fighter = playerFighter(state.characters[id]!, state, data)
    return { ...fighter, hp: hp[id] ?? fighter.hp }
  })
  const enc = startEncounter(players, [{ ...monsterCombatant(baphomet, 'm1'), hp: 0 }], 5000, data)
  enc.nowMs = 60_000
  enc.damageBy.m1 = damageBy
  enc.tankedBy.m1 = tankedBy
  return enc
}

describe('pickMvp (mob.cpp:2907-2927)', () => {
  it('picks by damage dealt plus damage taken: A deals 60%, B takes most of the hits and wins', () => {
    const records = { damageBy: { c1: 6000, c2: 4000 }, tankedBy: { c1: 500, c2: 3000 } }
    expect(pickMvp(records, ['c1', 'c2'])).toBe('c2')
    // By damage dealt alone A would have it.
    expect(pickMvp({ ...records, tankedBy: {} }, ['c1', 'c2'])).toBe('c1')
  })

  it('a tie goes to the one earlier in the log; a total of 0 never makes an MVP', () => {
    expect(pickMvp({ damageBy: { c2: 100, c1: 100 }, tankedBy: {} }, ['c1', 'c2'])).toBe('c2')
    expect(pickMvp({ damageBy: { c1: 0 }, tankedBy: { c2: 0 } }, ['c1', 'c2'])).toBeNull()
    expect(pickMvp({ damageBy: {}, tankedBy: { c2: 1 } }, ['c1', 'c2'])).toBe('c2')
  })

  it('skips the dead and anyone not in the party; nobody living means no MVP', () => {
    const records = { damageBy: { c1: 9000, c2: 10 }, tankedBy: { c3: 50_000 } }
    expect(pickMvp(records, ['c2'])).toBe('c2')
    expect(pickMvp(records, [])).toBeNull()
  })

  it('counts every character in the records as an attacker, the dead too', () => {
    expect(attackerCount({ damageBy: { c1: 5, c2: 0 }, tankedBy: { c2: 0, c3: 7 } })).toBe(2)
    // c1 hit the boss and is dead at the kill: still an attacker for the exp bonus (mob.cpp:3005-3007), never the MVP.
    const { state, party } = twoKnights()
    const enc = bossFight(state, { c1: 900_000, c2: 100_000 }, {}, { c1: 0 })
    const records = bossRecords(enc, 'm1')
    expect(attackerCount(records)).toBe(2)
    expect(pickMvp(records, ['c2'])).toBe('c2')
    const events: GameEvent[] = []
    onBossDefeated(openDraft(state), data, createRng(9), { key: BAPHOMET, encounter: enc, party, events })
    expect(events.find((e) => e.kind === 'mvp')).toMatchObject({ characterId: 'c2', exp: 53_625 + 13_406 })
  })
})

describe('MVP exp (mob.cpp:3445-3466, 5095)', () => {
  it('Baphomet: 53,625 at 1x and 107,250 at an exp rate of 200', () => {
    expect(baphomet.mvpExp).toBe(53_625)
    const settings = { expRate: 100, dropRate: 100, debug: false }
    expect(mvpExp(baphomet, settings)).toBe(53_625)
    expect(mvpExp(baphomet, { ...settings, expRate: 200 })).toBe(107_250)
  })

  it('adds 25% for each attacker after the first, at most 12 counted; nothing at a rate of 0 or without MVP exp', () => {
    const settings = { expRate: 100, dropRate: 100, debug: false }
    expect(mvpExp(baphomet, settings, 2)).toBe(53_625 + Math.floor((53_625 * 25) / 100))
    expect(mvpExp(baphomet, settings, 20)).toBe(mvpExp(baphomet, settings, 12))
    expect(mvpExp(baphomet, settings, 12)).toBe(53_625 + Math.floor((53_625 * 275) / 100))
    expect(mvpExp(baphomet, { ...settings, expRate: 0 })).toBe(0)
    expect(mvpExp({ ...baphomet, mvpExp: 0 }, settings)).toBe(0)
  })

  it('takes the attacker bonus from tuning, the same numbers as party exp (review M4)', () => {
    const settings = { expRate: 100, dropRate: 100, debug: false }
    const { expBonusAttackerPercent: percent, expBonusMaxAttackers: max } = tuning
    expect(mvpExp(baphomet, settings, max + 5)).toBe(53_625 + Math.floor((53_625 * percent * (max - 1)) / 100))
    const saved = { percent, max }
    try {
      Object.assign(tuning, { expBonusAttackerPercent: 10, expBonusMaxAttackers: 3 })
      expect(mvpExp(baphomet, settings, 5)).toBe(53_625 + Math.floor((53_625 * 20) / 100))
    } finally {
      Object.assign(tuning, { expBonusAttackerPercent: saved.percent, expBonusMaxAttackers: saved.max })
    }
  })
})

describe('MVP item (mob.cpp:3470-3535, item_drop_mvp_mode 0)', () => {
  it('Baphomet rolls Yggdrasil Berry 20%, Baphomet Doll 5%, Evil Horn 50%, in that order', () => {
    expect(baphomet.mvpDrops.map((line) => [line.itemId, mvpDropChance(line.rate)])).toEqual([
      [607, 2000],
      [750, 500],
      [923, 5000]
    ])
  })

  it('when every roll passes only the first is given; each failed roll moves to the next', () => {
    const all = rigged(true)
    expect(rollMvpItem(baphomet, data, all)).toBe(607)
    expect(all.chances).toEqual([2000])
    const firstFails = rigged((chance) => chance !== 2000)
    expect(rollMvpItem(baphomet, data, firstFails)).toBe(750)
    const none = rigged(false)
    expect(rollMvpItem(baphomet, data, none)).toBeNull()
    expect(none.chances).toEqual([2000, 500, 5000])
  })

  it('the exp/drop rates of the settings do not change the MVP item outcome (tuning.mvpItemRatePercent does)', () => {
    const outcomes = (dropRate: number): (number | null)[] => {
      const { state } = twoKnights()
      const settings = { ...state.settings, dropRate }
      const draft = openDraft({ ...state, settings })
      const rng = createRng(77)
      return Array.from({ length: 50 }, () => mvpReward(draft, data, rng, baphomet, 'c1', 60_000).itemId)
    }
    expect(outcomes(1)).toEqual(outcomes(1000))
    expect(outcomes(1).some((id) => id !== null)).toBe(true)
  })

  it('a line at 10,000 is given without a roll; a line at 0 is never rolled', () => {
    const sure = { ...baphomet, mvpDrops: [{ itemId: 0, rate: 10000, stealProtected: false }, { itemId: 923, rate: 0, stealProtected: false }, { itemId: 607, rate: 10000, stealProtected: false }] }
    const rng = rigged(false)
    expect(rollMvpItem(sure, data, rng)).toBe(607)
    expect(rng.chances).toEqual([])
  })
})

describe('mvpReward', () => {
  it('gives the exp through the exp code (level ups, events) and the item into the storage', () => {
    const { state } = twoKnights()
    const draft = openDraft(state)
    const events: GameEvent[] = []
    const event = mvpReward(draft, data, rigged(true), baphomet, 'c1', 60_000, 1, events)
    expect(event).toEqual({ kind: 'mvp', atMs: 60_000, characterId: 'c1', mobId: 1039, exp: 53_625, itemId: 607 })
    expect(events[0]).toBe(event)
    expect(events[1]).toEqual({ kind: 'exp', atMs: 60_000, characterId: 'c1', base: 53_625, job: 0 })
    const before = state.characters.c1!
    const after = draft.state.characters.c1!
    expect(after.baseLevel > before.baseLevel || after.baseExp === before.baseExp + 53_625).toBe(true)
    expect(draft.state.account.storage.stacks[607]).toBe((state.account.storage.stacks[607] ?? 0) + 1)
    expect(draft.state.characters.c2).toBe(state.characters.c2)
  })

  it('an MVP item that is equipment becomes a piece', () => {
    const { state } = twoKnights()
    const draft = openDraft(state)
    const sword = data.item(1129) ?? data.item(1101)!
    const mob = { ...baphomet, mvpDrops: [{ itemId: sword.id, rate: 10000, stealProtected: false }] }
    mvpReward(draft, data, rigged(true), mob, 'c1', 60_000)
    const pieces = Object.values(draft.state.account.storage.pieces).filter((piece) => piece.itemId === sword.id)
    expect(pieces.length).toBe(Object.values(state.account.storage.pieces).filter((piece) => piece.itemId === sword.id).length + 1)
  })
})

describe('onBossDefeated', () => {
  it('reports the kill, gives the MVP award by dealt + taken, then starts the timer', () => {
    const { state, party } = twoKnights()
    const enc = bossFight(state, { c1: 600_000, c2: 400_000 }, { c1: 10_000, c2: 300_000 })
    const draft = openDraft(state)
    const events: GameEvent[] = []
    const rng = createRng(9)
    const result = onBossDefeated(draft, data, rng, { key: BAPHOMET, encounter: enc, party, events })
    expect(result?.mvpId).toBe('c2')
    expect(events[0]).toEqual({ kind: 'bossDefeated', atMs: 60_000, key: BAPHOMET, partyId: 'p1' })
    const mvp = events.find((event) => event.kind === 'mvp')
    // Two attackers: 25% more MVP exp.
    expect(mvp).toMatchObject({ kind: 'mvp', characterId: 'c2', exp: 53_625 + 13_406 })
    const timer = draft.state.bosses[BAPHOMET]!
    expect(timer).toEqual(result?.timer)
    expect(timer.lastKilledAtMs).toBe(60_000)
    expect(timer.lastMvp).toBe('c2')
    expect(timer.respawnAtMs).toBeGreaterThanOrEqual(60_000 + 7_200_000)
    expect(timer.respawnAtMs).toBeLessThanOrEqual(60_000 + 7_799_999)
    expect(Object.keys(bossRecords(enc, 'm1').damageBy)).toEqual(['c1', 'c2'])
  })

  it('a party of dead members gets no MVP, and the timer still runs', () => {
    const { state, party } = twoKnights()
    const enc = bossFight(state, { c1: 600_000, c2: 400_000 }, { c1: 10_000 }, { c1: 0, c2: 0 })
    const draft = openDraft(state)
    const events: GameEvent[] = []
    const result = onBossDefeated(draft, data, createRng(9), { key: BAPHOMET, encounter: enc, party, events })
    expect(result?.mvpId).toBeNull()
    expect(events.map((event) => event.kind)).toEqual(['bossDefeated'])
    expect(draft.state.characters).toBe(state.characters)
    expect(draft.state.account).toBe(state.account)
    expect(draft.state.bosses[BAPHOMET]?.lastMvp).toBeNull()
    expect(draft.state.bosses[BAPHOMET]?.respawnAtMs).not.toBeNull()
  })

  it('a dead member with the most damage is passed over for the living one', () => {
    const { state, party } = twoKnights()
    const enc = bossFight(state, { c1: 900_000, c2: 100 }, {}, { c1: 0 })
    const result = onBossDefeated(openDraft(state), data, createRng(9), { key: BAPHOMET, encounter: enc, party })
    expect(result?.mvpId).toBe('c2')
  })

  it('does nothing for a boss that is not alive, an unknown key or a fight without the boss', () => {
    const { state, party } = twoKnights()
    const enc = bossFight(state, { c1: 1 }, {})
    const draft = openDraft(state)
    expect(onBossDefeated(draft, data, createRng(1), { key: BAPHOMET, encounter: enc, party })).not.toBeNull()
    const again = openDraft(draft.state)
    expect(onBossDefeated(again, data, createRng(1), { key: BAPHOMET, encounter: { ...enc, nowMs: 120_000 }, party })).toBeNull()
    expect(again.state).toEqual(draft.state)
    expect(onBossDefeated(openDraft(state), data, createRng(1), { key: 'prt_fild08:1002', encounter: enc, party })).toBeNull()
    expect(onBossDefeated(openDraft(state), data, createRng(1), { key: 'prt_sewb4:1086', encounter: enc, party })).toBeNull()
  })
})
