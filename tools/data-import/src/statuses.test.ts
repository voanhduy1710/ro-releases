import { describe, expect, it } from 'vitest'
import { openReference } from './reference.ts'
import { importStatuses } from './statuses.ts'
import { fixtureReference } from './test-fixture.ts'

describe('statuses from the real reference', () => {
  const ref = openReference()
  const statuses = importStatuses(ref)
  const bodyEntries = (ref.readText('db/pre-re/status.yml').match(/^ {2}- Status:/gm) ?? []).length

  it('imports every Pre-Renewal status once', () => {
    expect(bodyEntries).toBeGreaterThan(600)
    expect(statuses).toHaveLength(bodyEntries)
    expect(new Set(statuses.map((s) => s.name)).size).toBe(bodyEntries)
  })

  it('keeps Blessing and Poison with their flags', () => {
    const blessing = statuses.find((s) => s.name === 'Blessing')
    expect(blessing).toMatchObject({
      icon: 'EFST_BLESSING',
      durationLookup: 'AL_BLESSING',
      calcFlags: ['Str', 'Int', 'Dex'],
      flags: ['BossResist', 'TaekwonAngel', 'RemoveOnHermode']
    })
    const poison = statuses.find((s) => s.name === 'Poison')
    expect(poison).toMatchObject({
      durationLookup: 'NPC_POISON',
      opt2: ['Poison'],
      fail: ['Refresh', 'Inspiration', 'Poison', 'Dpoison']
    })
    expect(poison?.flags).toContain('SendOption')
  })

  it('keeps Stone with its states, endReturn and endOnStart', () => {
    const stone = statuses.find((s) => s.name === 'Stone')
    expect(stone?.opt1).toBe('Stone')
    expect(stone?.states).toEqual(['NoMove', 'NoCast', 'NoAttack'])
    expect(stone?.endOnStart).toEqual(['Aeterna'])
    expect(stone?.endReturn).toEqual(['StoneWait', 'Stone'])
  })
})

describe('status defaults', () => {
  it('fills what the reference leaves out and lets a later entry override an earlier one', () => {
    const ref = fixtureReference({
      'db/status.yml': 'Header:\n  Type: STATUS_DB\n  Version: 4\n\nFooter:\n  Imports:\n  - Path: db/pre-re/status.yml\n    Mode: Prerenewal\n',
      'db/pre-re/status.yml':
        'Header:\n  Type: STATUS_DB\n  Version: 4\n\nBody:\n  - Status: Plain\n  - Status: Scripted\n    MinDuration: 500\n    Script: |\n      bonus bStr,1;\n'
    })
    const [plain, scripted] = importStatuses(ref)
    expect(plain).toEqual({
      name: 'Plain', icon: 'EFST_BLANK', durationLookup: null, states: [], calcFlags: [], opt1: null, opt2: [],
      opt3: [], options: [], flags: [], minRate: 0, minDuration: 1, fail: [], endOnStart: [], endReturn: [],
      endOnEnd: [], script: null
    })
    expect(scripted).toMatchObject({ minDuration: 500, script: 'bonus bStr,1;\n' })
  })
})
