import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import type { Command } from '../engine/command-types.ts'
import { addCharacter, debugGame, farmAt, play, skillId } from '../engine/test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import type { Character, GameState } from '../state/types.ts'
import { catchUp } from './catch-up.ts'

/**
 * Repair after 0.3.0: zeny that a party owes while it is away is paid when its chunk ends. A command in between (new
 * rules, new gear, another map) left the whole sum in the save, and the game refused to read that save again.
 */
const data = loadTestData()

/** A Blacksmith who pays zeny for its blows (Mammonite), 28 minutes away. */
function mammonite(): GameState {
  const built = addCharacter(debugGame(5), data, { job: 'Blacksmith', baseLevel: 90, jobLevel: 50, stats: { str: 80, vit: 60, dex: 40, agi: 40 }, gear: ['Axe'], skills: { MC_MAMMONITE: 10 } })
  const state = play(built.state, data, { kind: 'debugGiveZeny', amount: 10_000_000 }, {
    kind: 'setSkillRules', characterId: 'c1', rules: [
      { id: 's', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'sit' } },
      { id: 'm', when: { kind: 'selfSpAtLeast', percent: 50 }, then: { kind: 'skill', skillId: skillId(data, 'MC_MAMMONITE'), level: 10 } }
    ]
  })
  return advance(farmAt(state, data, 'pay_dun00'), data, 28 * 60_000, []).state
}

describe('a command while zeny is owed for time away', () => {
  const away = mammonite()
  const bg = away.parties.p1!.background!

  it('the test party owes zeny in an open chunk', () => {
    expect(bg.chunk).not.toBeNull()
    expect(bg.rates!.zenyPerHour).toBeLessThan(-1000)
  })

  const commands: [string, Command][] = [
    ['new rules', { kind: 'setSkillRules', characterId: 'c1', rules: [] }],
    ['another map', { kind: 'setPartyMap', partyId: 'p1', map: 'prt_fild08' }],
    ['back to town', { kind: 'setPartyMap', partyId: 'p1', map: null }]
  ]
  it.each(commands)('%s: the zeny is paid at once and the save can be read', (_, command) => {
    const after = play(away, data, command)
    const owed = bg.carry.zeny + (bg.rates!.zenyPerHour * (bg.chunk!.paidToMs - bg.chunk!.startMs)) / 3_600_000
    expect(after.account.zeny - away.account.zeny).toBe(Math.trunc(owed))
    expect(Math.abs(after.parties.p1!.background!.carry.zeny)).toBeLessThan(1)
    const read = parseSave(serializeSave(after), undefined, data)
    expect('error' in read ? read.detail : null).toBeNull()
  })

  it('the purse never goes below 0', () => {
    const poor = play({ ...away, account: { ...away.account, zeny: 5 } }, data, commands[0]![1])
    expect(poor.account.zeny).toBe(0)
  })
})

/**
 * The same debt is paid when something inside the time away changes the party: a member back from its job change, a
 * mercenary whose contract ends, a pet that becomes loyal. "Welcome back" counts it as spent.
 */
describe('zeny paid in the middle of time away is in the summary', () => {
  const MINUTE = 60_000
  const away = mammonite()
  const change = (state: GameState, more: Partial<Character>): GameState => ({ ...state, characters: { ...state.characters, c1: { ...state.characters.c1!, ...more } } })
  const middles: [string, () => GameState][] = [
    ['a member comes back from a job change', () => {
      const made = addCharacter(away, data, { name: 'Pupil', job: 'Swordman', baseLevel: 60, jobLevel: 50 })
      const pupil = { ...made.state.characters[made.id]!, partyId: null, jobChange: { toJob: 'Knight', readyAtMs: away.clockMs + 20 * MINUTE, partyId: 'p1' } }
      const parties = Object.fromEntries(Object.entries(made.state.parties).filter(([id]) => id === 'p1'))
      return { ...made.state, parties, characters: { ...made.state.characters, [made.id]: pupil } } as GameState
    }],
    ['a mercenary leaves', () => {
      const hired = play(away, data, { kind: 'hireMercenary', characterId: 'c1', type: 'Swordman', grade: 1, autoRenew: false })
      return hired
    }],
    ['a pet becomes loyal', () =>
      change({ ...away, account: { ...away.account, pets: { pet1: { id: 'pet1', mobId: 1002, name: 'Poring', intimacy: 900, hunger: 80, accessory: false, nextHungerAtMs: away.clockMs + 20 * MINUTE, upkeepStopped: null } }, storage: { ...away.account.storage, stacks: { ...away.account.storage.stacks, [data.pet(1002)!.foodItemId!]: 500 } } } }, { petId: 'pet1' })]
  ]
  it.each(middles)('%s', (_, build) => {
    const state = build()
    const { state: after, summary } = catchUp(state, data, 90 * MINUTE)
    const told = Object.values(summary.parties).reduce((sum, party) => sum + party.zenyEarned - party.zenySpent, 0)
    expect(after.account.zeny - state.account.zeny).toBeLessThan(-1_000)
    expect(told).toBe(after.account.zeny - state.account.zeny)
  })
  it.each(middles)('%s: a plain step does not tell of it, as nobody asked', (_, build) => {
    const kinds = advance(build(), data, 90 * MINUTE, []).events.map((event) => event.kind)
    expect(kinds).not.toContain('backgroundProgress')
  })
})
