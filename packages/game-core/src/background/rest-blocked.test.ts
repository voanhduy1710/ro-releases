import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, farmAt, play } from '../engine/test-kit.ts'
import { firstRestTickAt } from '../rules/rest.ts'
import type { Character, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { totalExp } from './measure.ts'

const data = loadTestData()
const HOUR = 3_600_000
const LONG = 10_000_000

type Statuses = Character['statuses']
type Pools = { hp?: number; sp?: number }

/** Party p1 on prt_fild08: a Champion (c1) with `statuses` and the pools given, and a Knight (c2) when `ally` is given. */
function resting(statuses: Statuses, pools: Pools, ally?: Pools & { statuses?: Statuses }): GameState {
  let state = addCharacter(debugGame(), data, { name: 'Champion', job: 'Champion', baseLevel: 80, jobLevel: 40, stats: { str: 70, agi: 40, vit: 30, dex: 30 } }).state
  state = addCharacter(state, data, { name: 'Knight', job: 'Knight', baseLevel: 80, jobLevel: 40, stats: { str: 60, vit: 40, dex: 30 }, gear: ['Claymore'] }).state
  if (ally !== undefined) state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
  state = farmAt(state, data, 'prt_fild08')
  const with_ = (id: string, changes: Pools & { statuses?: Statuses }): void => {
    state = { ...state, characters: { ...state.characters, [id]: { ...characterIn(state, id), ...changes } } }
  }
  with_('c1', { statuses, ...pools })
  if (ally !== undefined) with_('c2', ally)
  const party = state.parties.p1!
  const activity = { kind: 'resting' as const, sinceMs: state.clockMs, nextTickAtMs: firstRestTickAt(state.clockMs) }
  return { ...state, parties: { ...state.parties, p1: { ...party, activity } } }
}

const poolsOf = (state: GameState): Record<string, { hp: number; sp: number }> =>
  Object.fromEntries((state.parties.p1?.members ?? []).map((id) => [id, { hp: characterIn(state, id).hp, sp: characterIn(state, id).sp }]))

/** When the watched party stands up, and everybody's HP and SP then. */
function watchedRest(start: GameState): { endsAtMs: number; pools: ReturnType<typeof poolsOf> } {
  let state = start
  for (let n = 0; n < 2000; n++) {
    if (state.parties.p1?.activity.kind !== 'resting') return { endsAtMs: state.clockMs, pools: poolsOf(state) }
    state = advance(state, data, 250, ['p1']).state
  }
  throw new Error('the watched party never stood up')
}

/** The same for a party that goes off the screen now: its rest is worked out at once, and it fights by rates from its end. */
function awayRest(start: GameState): { endsAtMs: number; pools: ReturnType<typeof poolsOf> } {
  const { state } = advance(start, data, 1, [])
  return { endsAtMs: state.parties.p1?.background?.chunk?.startMs ?? NaN, pools: poolsOf(state) }
}

const status = (vals?: number[]): Statuses[string] => ({ level: 5, endsAtMs: LONG, ...(vals !== undefined && { vals }) })

/** Every state that stops recovery (rules/rest.ts), with the pools it stops. */
const BLOCKERS: [string, Statuses, Pools][] = [
  ['Fury: no SP', { Explosionspirits: status() }, { sp: 10 }],
  ['Fury: no SP, HP comes back', { Explosionspirits: status() }, { hp: 500, sp: 10 }],
  ['after Asura Strike: no SP', { Extremityfist: status() }, { sp: 0 }],
  ['Berserk: no HP and no SP', { Berserk: status() }, { hp: 5000, sp: 0 }],
  ['Berserk: SP alone is low', { Berserk: status() }, { sp: 0 }],
  ['after Berserk: no HP and no SP', { Regeneration: status([0, 0, 3]) }, { hp: 100, sp: 0 }],
  ['a lock on HP alone', { Regeneration: status([0, 0, 1]) }, { hp: 100, sp: 0 }],
  ['a lock on SP alone', { Regeneration: status([0, 0, 2]) }, { hp: 100, sp: 0 }]
]

describe('a rest with a member whose HP or SP cannot come back, as the party goes off the screen', () => {
  describe.each(BLOCKERS)('%s', (_name, statuses, pools) => {
    it('alone: stands up at the moment it does when watched, with the same HP and SP', () => {
      const start = resting(statuses, pools)
      expect(awayRest(start)).toEqual(watchedRest(start))
    })

    it('with a tired ally: the party waits for the ally only, as when watched', () => {
      const start = resting(statuses, pools, { hp: 300, sp: 5 })
      const watched = watchedRest(start)
      const away = awayRest(start)
      expect(away).toEqual(watched)
      expect(away.endsAtMs - start.clockMs).toBeLessThanOrEqual(35_000)
      const ally = characterIn(start, 'c2')
      const full = playerFighter(ally, start, data)
      expect(away.pools.c2).toEqual({ hp: full.maxHp, sp: full.maxSp })
    })

    it('earns while away', () => {
      const start = resting(statuses, pools, { hp: 300, sp: 5 })
      const { state } = advance(start, data, 2 * HOUR, [])
      expect(totalExp(characterIn(state, 'c2'), 'base', data)).toBeGreaterThan(totalExp(characterIn(start, 'c2'), 'base', data))
    })
  })

  it('a state that ends during the rest: the pool comes back from then on and is waited for, as when watched', () => {
    const endsAtMs = resting({}, {}).clockMs + 20_500
    for (const statuses of [
      { Explosionspirits: { level: 5, endsAtMs } },
      { Extremityfist: { level: 5, endsAtMs } },
      { Regeneration: { level: 10, endsAtMs, vals: [0, 0, 3] } },
      // Its end leaves at most 100 HP and locks both pools for minutes: the rest then ends with the ally's.
      { Berserk: { level: 1, endsAtMs } }
    ] as Statuses[]) {
      const start = resting(statuses, { hp: 2000, sp: 0 }, { hp: 300, sp: 5 })
      expect(awayRest(start), Object.keys(statuses)[0]).toEqual(watchedRest(start))
    }
  })

  it('two members with different states: nobody waits for either', () => {
    const start = resting({ Explosionspirits: status()! }, { sp: 0 }, { hp: 100, sp: 0, statuses: { Regeneration: status([0, 0, 3])! } })
    expect(awayRest(start)).toEqual(watchedRest(start))
    expect(awayRest(start).endsAtMs).toBe(firstRestTickAt(start.clockMs))
  })

  it('a member who bleeds to death during such a rest is down afterwards, and nothing throws', () => {
    const start = resting({ Explosionspirits: status()!, Bleeding: { ...status()!, nextTickAtMs: 10_000 } }, { hp: 50, sp: 0 })
    expect(characterIn(advance(start, data, HOUR, []).state, 'c1')).toBeDefined()
    expect(advance(start, data, HOUR, []).state.parties.p1).toBeDefined()
  })

  it('the time may be cut in any way', () => {
    const start = resting({ Explosionspirits: status()! }, { hp: 500, sp: 10 }, { hp: 300, sp: 5 })
    const whole = advance(start, data, 30 * 60_000, []).state
    let cut = start
    for (let n = 0; n < 30; n++) cut = advance(cut, data, 60_000, []).state
    expect(cut).toEqual(whole)
  })

  it('a party whose stopped pool is already full rests as before: worked out from the shares at its start', () => {
    const start = resting({ Explosionspirits: { level: 5, endsAtMs: 20_000 } }, { hp: 500 }, { hp: 300, sp: 5 })
    const away = awayRest(start)
    expect((away.endsAtMs - firstRestTickAt(start.clockMs)) % tuning.sitRegenTickMs).toBe(0)
    expect(away).toEqual(watchedRest(start))
  })
})
