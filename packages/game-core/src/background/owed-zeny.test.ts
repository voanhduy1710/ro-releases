import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import type { Command } from '../engine/command-types.ts'
import { addCharacter, debugGame, farmAt, play, skillId } from '../engine/test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import type { GameState } from '../state/types.ts'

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
