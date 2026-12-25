import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, play, skillId, yieldToWorker } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import type { GameState } from '../state/types.ts'
import { catchUp } from './catch-up.ts'
import { measureRates } from './measure.ts'

/**
 * Repair after 0.3.0: what a thief stole went into the thief's own bag, where the player could neither see it nor
 * take it out, until the thief was too heavy to fight; and time away stole nothing at all. It is loot like any drop.
 */
const data = loadTestData()
const HOUR = 3_600_000
const MAP = 'orcsdun01'

/** A Rogue with Steal, Gank (steals with its blows) and, when asked, a rule for Mug. */
function rogue(seed: number, options: { steals?: boolean; mugs?: boolean } = {}): GameState {
  const { steals = true, mugs = false } = options
  const built = addCharacter(debugGame(seed), data, {
    job: 'Rogue', baseLevel: 80, jobLevel: 45, stats: { str: 60, agi: 70, vit: 30, dex: 40 }, gear: ['Main_Gauche'],
    skills: { ...(steals ? { TF_STEAL: 10, RG_SNATCHER: 10 } : {}), ...(mugs ? { RG_STEALCOIN: 10 } : {}) }
  })
  const sit = { id: 's', when: { kind: 'selfHpBelow' as const, percent: 50 }, then: { kind: 'sit' as const } }
  const mug = { id: 'm', when: { kind: 'always' as const }, then: { kind: 'skill' as const, skillId: skillId(data, 'RG_STEALCOIN'), level: 10 } }
  return farmAt(play(built.state, data, { kind: 'setSkillRules', characterId: built.id, rules: mugs ? [mug, sit] : [sit] }), data, MAP)
}

const amountIn = (state: GameState): number =>
  Object.values(state.account.storage.stacks).reduce((sum, amount) => sum + amount, 0) + Object.keys(state.account.storage.pieces).length
const kills = (events: readonly GameEvent[]): number => events.filter((event) => event.kind === 'death' && event.id !== 'c1').length

describe('stolen items while the party is watched', () => {
  const start = rogue(3)
  const { state, events } = advance(start, data, HOUR, ['p1'])
  const plain = advance(rogue(3, { steals: false }), data, HOUR, ['p1'])

  it('lie in the shared storage after an hour, and the bag is as the player left it', () => {
    expect(state.characters.c1!.carried).toEqual(start.characters.c1!.carried)
    expect((amountIn(state) - amountIn(start)) / kills(events)).toBeGreaterThan(1.1 * ((amountIn(plain.state) - amountIn(start)) / kills(plain.events)))
  })

  it('come with a drop message each, as every other drop', () => {
    const drops = events.filter((event) => event.kind === 'drop')
    expect(drops.reduce((sum, drop) => sum + drop.amount, 0)).toBe(amountIn(state) - amountIn(start))
    expect(drops.every((drop) => drop.partyId === 'p1' && data.mob(drop.mobId)?.drops.some((line) => line.itemId === drop.itemId))).toBe(true)
  })

  it('are sold by an auto-sell rule', () => {
    // The item it got most of: with the rule none of it is left, so the stolen ones were sold too.
    const [most] = Object.entries(state.account.storage.stacks).sort((a, b) => b[1] - a[1])[0]!
    const sells = play(start, data, { kind: 'setAutoSellRules', rules: [{ itemId: Number(most), keep: 0 }] })
    const sold = advance(sells, data, HOUR, ['p1'])
    expect(sold.state.account.storage.stacks[Number(most)]).toBeUndefined()
    expect(sold.state.characters.c1!.carried).toEqual({})
    expect(sold.state.account.zeny).toBeGreaterThan(start.account.zeny)
  })
})

describe('stolen items and zeny while the player is away', () => {
  it('come as often as in a watched party', async () => {
    const SEEDS = 6
    const watched = { items: 0, zeny: 0, kills: 0 }
    const away = { items: 0, zeny: 0, kills: 0 }
    for (let seed = 1; seed <= SEEDS; seed++) {
      const start = rogue(seed, { mugs: true })
      const seen = advance(start, data, 2 * HOUR, ['p1'])
      watched.items += amountIn(seen.state) - amountIn(start)
      watched.zeny += seen.state.account.zeny - start.account.zeny
      watched.kills += kills(seen.events)
      const { state, summary } = catchUp(start, data, 2 * HOUR)
      away.items += amountIn(state) - amountIn(start)
      away.zeny += state.account.zeny - start.account.zeny
      away.kills += summary.parties.p1!.kills
      expect(state.characters.c1!.carried).toEqual(start.characters.c1!.carried)
      await yieldToWorker()
    }
    expect(watched.zeny).toBeGreaterThan(0)
    expect(Math.abs(away.items / away.kills / (watched.items / watched.kills) - 1)).toBeLessThan(0.05)
    expect(Math.abs(away.zeny / watched.zeny - 1)).toBeLessThan(0.1)
  })

  it('are in the summary of the time away', () => {
    const start = rogue(1, { mugs: true })
    const { state, summary } = catchUp(start, data, 2 * HOUR)
    const { drops, zenyEarned, zenySpent } = summary.parties.p1!
    expect(Object.values(drops).reduce((sum, amount) => sum + amount, 0)).toBe(amountIn(state) - amountIn(start))
    expect(zenyEarned - zenySpent).toBe(state.account.zeny - start.account.zeny)
    expect(zenyEarned).toBeGreaterThan(0)
  })

  it('are the same however the time is cut, also through a save', () => {
    const start = rogue(2, { mugs: true })
    const whole = catchUp(start, data, 3 * HOUR).state
    let cut = start
    for (let minutes = 0; minutes < 180; minutes += 7) {
      cut = advance(cut, data, Math.min(7, 180 - minutes) * 60_000, []).state
      const read = parseSave(serializeSave(cut))
      if ('error' in read) throw new Error(read.detail)
      cut = read.state
    }
    expect(cut).toEqual(whole)
  })

  it('a rare item is as rare as it is: the rate is the chance of every try, not what the short sample happened to give', () => {
    const { stolenPerHour, killsPerHour } = measureRates(rogue(4), data, 'p1')
    expect(Object.keys(stolenPerHour!).length).toBeGreaterThan(0)
    for (const [mobId, items] of Object.entries(stolenPerHour!)) {
      const mob = data.mob(Number(mobId))!
      for (const [id, perHour] of Object.entries(items)) {
        const line = mob.drops.filter((drop) => drop.itemId === Number(id)).reduce((sum, drop) => sum + drop.rate, 0)
        // At most one theft per monster, each line at no more than its own rate (steal rate at most 100%).
        expect(perHour).toBeLessThanOrEqual((3 * killsPerHour[Number(mobId)]! * line) / 10_000 + 0.1)
      }
    }
  })

  it('a party that steals nothing has no such rates', () => {
    const rates = measureRates(rogue(1, { steals: false }), data, 'p1')
    expect(rates.stolenPerHour).toBeUndefined()
    expect(rates.stolenZenyPerHour).toBeUndefined()
  })

  it('a save written after a command in the middle of the time away can be read', () => {
    const before = advance(rogue(5, { mugs: true }), data, 25 * 60_000, []).state
    const rules = before.characters.c1!.skillRules
    const changed = play(before, data, { kind: 'setSkillRules', characterId: 'c1', rules: [...rules].reverse() })
    const read = parseSave(serializeSave(changed), undefined, data)
    expect('error' in read ? read.detail : null).toBeNull()
  })

  it('what was stolen up to the moment the player changes the party is paid', () => {
    const start = rogue(5, { mugs: true })
    const before = advance(start, data, 25 * 60_000, []).state
    const changed = play(before, data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    const plain = play(advance(rogue(5, { steals: false }), data, 25 * 60_000, []).state, data, { kind: 'assignToParty', characterId: 'c1', partyId: null })
    expect(changed.account.zeny).toBeGreaterThan(plain.account.zeny)
    expect(changed.characters.c1!.carried).toEqual(start.characters.c1!.carried)
  })
})
