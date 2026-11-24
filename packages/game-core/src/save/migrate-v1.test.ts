import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { playerFighter } from '../engine/fighter.ts'
import { characterIn } from '../engine/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import { fromVersion1 } from './migrate-v1.ts'
import { packText } from './pack.ts'
import { parseSave, serializeSave } from './serialize.ts'
import { shapeProblem } from './validate.ts'

const data = loadTestData()

/**
 * A real version 1 save, written by stage 2's code (commit 7502175) on 2026-11-21: seed 7, an Archer `c1` with a
 * Bow and - the only way stage 2 could wear ammunition - a Silver Arrow as the worn piece `i2`, and a Swordman `c2`
 * with a Blade in the middle of a fight on prt_fild08, 3.9 seconds into the game.
 */
const VERSION_1_SAVE = [
  'H4sIAAAAAAAAA+1WTY/bNhD9Lzr7YFm29+O2X8EGqINgfeghKApaom3GlOhS1HodY/973yP1YdW7ybZIWhTIxRyOZ4bkvDczOkSP0pbKFNFlPI',
  'hSbdLNrIwuk4vhcBDZYjV3wknsp9MkTuJpkgyiQj659xmMDlG6FlakTlpYDKKtsG4fJCVTeI2fB1EpnVPFypvLp+2DDxczemZNbysX1Sq6dLaS',
  'cBNpaqrC0euLLBAVFqU2DnHiEURnrFjB9QBRpBuGh5c/1x+lYv+bRZcUB5FyMn+PXXw2xDutXKoC3giaCsu3fPoN7mrUOY16TpOvOCWdU3LsFA',
  '/PX3F6hltVMNcyu7LW7Lwaj66cmUutHyrNV/jwbYpDwrtnQQQWIkfw6MEsVIHtShYZwYjeyVxoCc1aKOyZpT32l0hdarQhXoj92Sxge2XTNZwG',
  '0UKU8hf5KDXscF/8W+9i7Pjn3dPWvwT/NCKyT0x4AIIiS2Kl/PqoAB5WRRCxZvLJr7raYCUx4PnR4G9Cmkyg2CitG81Fva+BlX9UapvLQAirVm',
  't3L4oWXJHnJmDGhAlrlcR/9FvjlqPxFMEgEMRFpXT2UQvw3VOHZzH1zWE+537TgkAQwbcU9+bGs5wAR9vYn9eRBmILyfVnY3uQzF4EhEUXAGFO',
  'AiDznbFZjiv2IEl6kBCgHwrJiKD3IInfjEnyIg6TUY3DGe/+PXEA7ix+KFSofiDTYALxpExymS98QX1iFSGWE3Yl3UzgctHWut+XuNzwHJbO7H',
  'BD6EyBEhTkWuoUEomOdIg2yr93ybejx/Eg9Ma7wrcuaa8cW2lRac1sNdr6wdah9r1Bck4wC7PrNlst9uGC7SFBxf7SFn9uFnw/DwCIHS9OSJ+L',
  'p/tGB3leq/tEQWt4kSjQe6JgbYmypsEImqWW7CpksVVOpYLdggNA2qVM3a3J2KRjT7alZydWFAwv1WgoQMXz3WYGgKikKEhPNAby/MrhaJjkjU',
  '0j0wjyTooth9iBnsGtzgiOcvutL0mzQ9akloG00b3ReyjaFo2Habl0v9ahQl7BYrPzp7MAO+cPsnIWz211Ta9EQMHhF93KXK2rUMel+kLVTGaq',
  'yj10RQku3GhRAoHog7Ho12SX4zS7lQCbbIiTC58WKmfGYUxTO70AjkH5IIqVvMHIgJqZMkVVhhIA16woSo0BC4746eK7JKZwuK+3ClHu+inx84',
  'nkqGNxHHs7UPImTOX4GQHrR/RoWusanuZHPI2HUzCjRgUSaTplk8HakZSamqMnFG16GZw9RbGGXuZ5BSJg4HqOTomlJympF0iKnHUcZY31KBqY',
  'ecRQxA4MZUXVFGWwhn9ohi1HgVHLUX/92ob2LUnj8SlLWVMhH3CrWfpOla5H045pX2fqt7mJN9XcvLYVPrxaXs7BPpq/lZbjScvAjpZHymNacu',
  'i+Tsu3MY1ttfn8GU9itjFKo7MpPDKR41Pw2ndkqg+krxMFPq56Smh3aivnzkpBoDgyutkN8WR2H8+J0f9zTvBVL80JNrOToVyXoNfVNUh1vwhB',
  'ot6caIvwtTmRtHMi+dtzoq3Cb82JCSzbGqRXW4PHJXhSgXQ7mRPx2n+B/aMi7MbFfzAthhfoMX8ty8n47EeV5c8B8HMA/MsDACCMkykY/T0GAB',
  'QLU9YnP/8J0j8XggsRAAA=',
].join('')

function load(text: string): GameState {
  const result = parseSave(text)
  if ('error' in result) throw new Error(`${result.error}: ${result.detail}`)
  return result.state
}

describe('a version 1 save from stage 2', () => {
  it.each(['morocc', 'moscovia'])('sends a party farming corrected town %s home', (targetMap) => {
    const party = { id: 'p1', town: 'prontera', targetMap, encounter: null, activity: { kind: 'fighting', nextEncounterAtMs: 5 } }
    const old = { version: 1, account: { unlockedArrows: [], storage: { stacks: {}, pieces: {} } }, characters: {}, parties: { p1: party } }
    expect((fromVersion1(old) as any).parties.p1).toMatchObject({ targetMap: null, location: 'prontera', encounter: null, activity: { kind: 'idle' } })
  })
  const state = load(VERSION_1_SAVE)

  it('loads as the current version', () => {
    expect(CURRENT_SAVE_VERSION).toBe(4)
    expect(state.version).toBe(4)
    expect(state.clockMs).toBe(3900)
    expect(Object.keys(state.characters)).toEqual(['c1', 'c2'])
  })

  it('gives every character no statuses, First Aid, and ammunition of its own kind', () => {
    const swordman = characterIn(state, 'c2')
    expect(swordman).toMatchObject({ name: 'Bjorn', ammo: null, statuses: {}, skills: { 142: 1 }, skillRules: [] })
    expect(swordman.equipment).toEqual({ rightHand: 'i3' })
    // The Silver Arrow (item 1751) the Archer wore as a piece is now the arrow type it uses.
    const archer = characterIn(state, 'c1')
    expect(archer).toMatchObject({ name: 'Robin', ammo: 1751, statuses: {}, skills: { 142: 1 } })
    expect(archer.equipment).toEqual({ rightHand: 'i1' })
    expect(Object.keys(state.account.storage.pieces)).toEqual(['i1', 'i3'])
    expect(playerFighter(archer, state, data)).toMatchObject({ arrowAtk: 30, weapon: { element: 'Holy' } })
  })

  it('unlocks the plain Arrow and the arrow that was worn', () => {
    expect(state.account.unlockedArrows).toEqual([1750, 1751])
  })

  it('plays on: the open fight is finished and both go on farming', () => {
    expect(state.parties.p2?.encounter).not.toBeNull()
    const { state: later, events } = advance(state, data, 600_000)
    expect(events.filter((e) => e.kind === 'encounterEnd').length).toBeGreaterThan(20)
    expect(parseSave(serializeSave(later))).toEqual({ state: later })
  })

  it('puts every party on the map it was farming, or in its town', () => {
    // Both were farming prt_fild08; the Swordman was in a fight there.
    expect(state.parties.p1).toMatchObject({ targetMap: 'prt_fild08', location: 'prt_fild08', town: 'prontera', activity: { kind: 'fighting' } })
    expect(state.parties.p2).toMatchObject({ targetMap: 'prt_fild08', location: 'prt_fild08' })
    expect(state.parties.p2?.encounter).not.toBeNull()
  })

  it('stops a party that was farming its own town, which stage 2 allowed: it stands idle there', () => {
    const farmingTown = {
      id: 'p1', name: 'A', members: ['c1'], targetMap: 'prontera', town: 'prontera',
      activity: { kind: 'fighting', nextEncounterAtMs: 9_000 }, encounter: null, wipeStreak: 0
    }
    const old = { version: 1, account: { unlockedArrows: [], storage: { stacks: {}, pieces: {} } }, characters: {}, parties: { p1: farmingTown } }
    const migrated = fromVersion1(old) as { parties: { p1: object } }
    expect(migrated.parties.p1).toEqual({ ...farmingTown, targetMap: null, location: 'prontera', activity: { kind: 'idle' } })
  })

  it('leaves the version 1 object it was given alone', () => {
    const old = { version: 1, account: { unlockedArrows: [], storage: { stacks: {}, pieces: {} } }, characters: { c1: { skills: {}, equipment: {}, skillRules: [{ id: 'r1' }] } }, parties: {} }
    const copy = structuredClone(old)
    const migrated = fromVersion1(old) as { characters: { c1: object }; account: object }
    expect(old).toEqual(copy)
    // A version 1 rule had only an id: there is nothing to keep of it.
    expect(migrated.characters.c1).toEqual({ skills: { 142: 1 }, equipment: {}, ammo: null, statuses: {}, skillRules: [] })
    expect(migrated.account).toMatchObject({ unlockedArrows: [1750] })
  })
})

describe('the shape check of version 2', () => {
  const state = load(VERSION_1_SAVE)
  const broken = (change: (save: any) => void): string | null => {
    const save = structuredClone(state)
    change(save)
    return shapeProblem(save)
  }

  it('accepts the migrated save', () => {
    expect(shapeProblem(state)).toBeNull()
  })
  it('rejects unknown travel destinations, hold reasons and non-text route entries', () => {
    expect(broken((save) => { save.parties.p1.activity = { kind: 'travelling', route: ['prt_fild08'], to: 'other', arriveAtMs: 5 } })).toContain('activity.to:')
    expect(broken((save) => { save.parties.p1.activity = { kind: 'held', reason: 'other' } })).toContain('activity.reason:')
    expect(broken((save) => { save.parties.p1.activity = { kind: 'travelling', route: [17], to: 'map', arriveAtMs: 5 } })).toContain('activity.route[0]:')
  })

  it('names a character without ammo, without statuses, or with a broken status or rule', () => {
    expect(broken((save) => delete save.characters.c1.ammo)).toBe('characters.c1.ammo: expected a number or null, found nothing')
    expect(broken((save) => delete save.characters.c2.statuses)).toBe('characters.c2.statuses: expected an object, found nothing')
    expect(broken((save) => (save.characters.c1.statuses = { Blessing: { endsAtMs: 5 } }))).toBe(
      'characters.c1.statuses.Blessing.level: expected a number, found nothing'
    )
    expect(broken((save) => (save.characters.c1.skillRules = [{ id: 'r1' }]))).toMatch(/^characters\.c1\.skillRules: Rule 1 /)
  })

  it('names a party without a location, and a trip without its arrival time', () => {
    expect(broken((save) => delete save.parties.p1.location)).toBe('parties.p1.location: expected text, found nothing')
    expect(broken((save) => (save.parties.p1.activity = { kind: 'travelling', route: ['izlude'], to: 'town' }))).toBe(
      'parties.p1.activity.arriveAtMs: expected a number, found nothing'
    )
    expect(broken((save) => (save.parties.p1.activity = { kind: 'restocking' }))).toBe('parties.p1.activity.doneAtMs: expected a number, found nothing')
    expect(broken((save) => (save.parties.p1.activity = { kind: 'held', reason: 'restockFailed' }))).toBeNull()
  })

  it('names a party that is doing something this version does not know, or is missing a time', () => {
    expect(broken((save) => (save.parties.p1.activity = { kind: 'dancing' }))).toBe(
      'parties.p1.activity.kind: expected one of idle, fighting, resting, travelling, restocking, held, found string "dancing"'
    )
    expect(broken((save) => (save.parties.p1.activity = { kind: 'resting', sinceMs: 5 }))).toBe(
      'parties.p1.activity.nextTickAtMs: expected a number, found nothing'
    )
    expect(broken((save) => (save.parties.p1.activity = { kind: 'fighting' }))).toBe(
      'parties.p1.activity.nextEncounterAtMs: expected a number or null, found nothing'
    )
    expect(broken((save) => (save.parties.p1.activity = { kind: 'resting', sinceMs: 5, nextTickAtMs: 11_005 }))).toBeNull()
  })

  it('refuses such a save when it is loaded', () => {
    const save = structuredClone(state) as any
    save.parties.p1.activity = { kind: 'dancing' }
    expect(parseSave(packText(JSON.stringify(save)))).toEqual({ error: 'invalid', detail: expect.stringContaining('parties.p1.activity.kind') })
  })
})
