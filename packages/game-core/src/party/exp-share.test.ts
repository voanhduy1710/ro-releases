import type { Mob } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { createCharacter } from '../character/create.ts'
import { loadTestData } from '../data/test-data.ts'
import { createNewGame } from '../engine/new-game.ts'
import type { Character, GameState, Party } from '../state/types.ts'
import { evenShare, shareExp } from './exp-share.ts'

const data = loadTestData()
const ZOMBIE = data.mob(1015) as Mob

/** A game whose party `p1` has one member per level given, `c1`, `c2` …; `dead` lists members at 0 HP. */
function partyOf(levels: number[], dead: string[] = [], expRate = 100): { state: GameState; party: Party } {
  const game = createNewGame(1)
  const characters: Record<string, Character> = {}
  const members = levels.map((level, at) => {
    const id = `c${at + 1}`
    const made = createCharacter({ id, name: `M${at + 1}`, gender: 'Male', hair: { style: 1, color: 1 } })
    characters[id] = { ...made, baseLevel: level, hp: dead.includes(id) ? 0 : 100, partyId: 'p1' }
    return id
  })
  const party: Party = {
    id: 'p1',
    name: 'Party',
    members,
    targetMap: null,
    town: 'prontera',
    location: 'prontera',
    activity: { kind: 'idle' },
    encounter: null,
    wipeStreak: 0,
    useKafra: true
  }
  return { state: { ...game, settings: { ...game.settings, expRate }, characters, parties: { p1: party } }, party }
}

describe('shareExp (mob.cpp:2986-3229, party.cpp:1238-1295), a Zombie: 534 HP, 50 base and 33 job exp', () => {
  it('first checks the Zombie of the data', () => {
    expect({ hp: ZOMBIE.hp, baseExp: ZOMBIE.baseExp, jobExp: ZOMBIE.jobExp }).toEqual({ hp: 534, baseExp: 50, jobExp: 33 })
  })

  it('three members of levels 20, 25 and 30 who dealt 178 each get 24 base and 16 job each', () => {
    // Each part is 178 / 534 raised by 2 × 25%: 0.49999999999999994 in double precision, not 0.5, so 50 × it is
    // 24.999… and cut to 24 base; 33 × it is 16.49… and 16 job. Pooled: 72 / 3 and 48 / 3. (The plan said 25.)
    const { state, party } = partyOf([20, 25, 30])
    const shares = shareExp({ mob: ZOMBIE, damageBy: { c1: 178, c2: 178, c3: 178 } }, party, state, data)
    expect(shares).toEqual({ c1: { base: 24, job: 16 }, c2: { base: 24, job: 16 }, c3: { base: 24, job: 16 } })
  })

  it('levels 50 and 60 who dealt 400 and 134: parts 46 / 15 base and 30 / 10 job, pooled to 30 and 20 each', () => {
    const { state, party } = partyOf([50, 60])
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 400, c2: 134 } }, party, state, data)).toEqual({
      c1: { base: 30, job: 20 },
      c2: { base: 30, job: 20 }
    })
  })

  it('levels 50 and 66 are 16 apart: no sharing, each keeps its own part', () => {
    const { state, party } = partyOf([50, 66])
    expect(evenShare(party, state)).toBe(false)
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 400, c2: 134 } }, party, state, data)).toEqual({
      c1: { base: 46, job: 30 },
      c2: { base: 15, job: 10 }
    })
    // 15 apart is still sharing (party_share_level 15, int_party.cpp:341).
    expect(evenShare(partyOf([50, 65]).party, partyOf([50, 65]).state)).toBe(true)
  })

  it('a third member who is dead at the kill takes no share: the pool is still divided by 2', () => {
    const { state, party } = partyOf([50, 60, 55], ['c3'])
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 400, c2: 134 } }, party, state, data)).toEqual({
      c1: { base: 30, job: 20 },
      c2: { base: 30, job: 20 }
    })
  })

  it('a dead attacker still counts for the bonus and the total, but its own part is lost', () => {
    // count 3 (mob.cpp:3005 counts it before 3006 skips the dead): parts 24 / 16 for the two living, pooled / 2.
    const { state, party } = partyOf([20, 25, 30], ['c3'])
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 178, c2: 178, c3: 178 } }, party, state, data)).toEqual({
      c1: { base: 24, job: 16 },
      c2: { base: 24, job: 16 }
    })
  })

  it('the living at the kill can be named: one who died later in the fight still shares', () => {
    const { state, party } = partyOf([50, 60], ['c2'])
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 400, c2: 134 }, living: ['c1', 'c2'] }, party, state, data)).toEqual({
      c1: { base: 30, job: 20 },
      c2: { base: 30, job: 20 }
    })
  })

  it('a member who dealt nothing but is alive gets an equal share when sharing is on', () => {
    const { state, party } = partyOf([50, 60, 55])
    // Pool 61 base and 40 job over three: 20 and 13 each.
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 400, c2: 134 } }, party, state, data)).toEqual({
      c1: { base: 20, job: 13 },
      c2: { base: 20, job: 13 },
      c3: { base: 20, job: 13 }
    })
  })

  it('a member alone gets the whole exp, after the rate setting', () => {
    const { state, party } = partyOf([30], [], 300)
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 534 } }, party, state, data)).toEqual({ c1: { base: 150, job: 99 } })
  })

  it('a part is never below 1 for an attacker who dealt any damage', () => {
    const { state, party } = partyOf([20, 80])
    const poring = data.mob(1002) as Mob
    // 1 of 50 HP raised by 25%: 2 × 0.025 = 0.05 base, which becomes 1.
    expect(shareExp({ mob: poring, damageBy: { c1: 49, c2: 1 } }, party, state, data)).toEqual({ c1: { base: 2, job: 1 }, c2: { base: 1, job: 1 } })
  })

  it('a member the monster only hit counts as an attacker (status.cpp:1669-1672): Knight deals all, Priest was hit', () => {
    // count 2: the Knight's part 1 × 1.25 = 62.5 base / 41.25 job → 62 / 41; the Priest's 0 → floor 1 / 1.
    // Pooled: 63 / 2 = 31 base, 42 / 2 = 21 job each (was 25 / 16 when only damage dealers counted).
    const { state, party } = partyOf([50, 55])
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 534 }, tankedBy: { c2: 30 } }, party, state, data)).toEqual({
      c1: { base: 31, job: 21 },
      c2: { base: 31, job: 21 }
    })
    // Without sharing each keeps its own part.
    const apart = partyOf([50, 70])
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 534 }, tankedBy: { c2: 30 } }, apart.party, apart.state, data)).toEqual({
      c1: { base: 62, job: 41 },
      c2: { base: 1, job: 1 }
    })
  })

  it('one who both dealt and was hit is one entry, counted once', () => {
    const { state, party } = partyOf([30])
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 534 }, tankedBy: { c1: 40 } }, party, state, data)).toEqual({ c1: { base: 50, job: 33 } })
  })

  it('a dead homunculus entry counts for the bonus but its part is lost (hom_is_active, mob.cpp:3013-3018)', () => {
    const { state, party } = partyOf([50, 55])
    const c1 = state.characters.c1 as Character
    const hom = { alive: false } as unknown as NonNullable<Character['homunculus']>
    const withDead = { ...state, characters: { ...state.characters, c1: { ...c1, homunculus: hom } } }
    // count 3 (c1, c2, c1:hom): c1 534 → 1 × 1.5 = 75 / 49.5 → 75 / 49; c2 hit only → 1 / 1; the homunculus's 1 is lost.
    expect(shareExp({ mob: ZOMBIE, damageBy: { c1: 534 }, tankedBy: { c2: 10, 'c1:hom': 10 } }, party, withDead, data)).toEqual({
      c1: { base: 38, job: 25 },
      c2: { base: 38, job: 25 }
    })
  })
})
