import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { createNewGame } from '../engine/new-game.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { packText } from './pack.ts'
import { dropRemovedArt } from './drop-removed-art.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import { parseSave, serializeSave } from './serialize.ts'

const data = loadTestData()

// Ids from art-exclusions.ts: 6293 F_Token_Of_Siegfried, 5054 Assassin_Mask, 4768 Str1_J (a card), 1829 SWORD_GUARDIAN,
// 1630 is the removed pet kind. 501 Red_Potion, 4001 Poring Card and 1002 Poring are kept.
const KEPT_ITEM = 501
const KEPT_CARD = 4001

function baseState(): GameState {
  return play(createNewGame(1), data, { kind: 'createCharacter', name: 'Ánh', gender: 'Female', hair: { style: 2, color: 0 } })
}

/** The state as plain JSON with removed content put in everywhere an old save could hold it. */
function oldSave(): Record<string, any> {
  const raw = JSON.parse(JSON.stringify(baseState())) as Record<string, any>
  const character = Object.values(raw.characters)[0] as Record<string, any>
  raw.account.storage.stacks = { 6293: 3, [KEPT_ITEM]: 5 }
  raw.account.storage.pieces = {
    e1: { id: 'e1', itemId: 5054, refine: 0, cards: [] },
    e2: { id: 'e2', itemId: 1201, refine: 4, cards: [4768, KEPT_CARD] }
  }
  raw.account.unlockedArrows = [6293, 1750]
  raw.account.autoSellRules = [{ itemId: 6293, keep: 0 }, { itemId: KEPT_ITEM, keep: 10 }]
  raw.account.pets = {
    pet1: { id: 'pet1', mobId: 1630, name: 'White Lady', intimacy: 500, hunger: 50, accessory: false, nextHungerAtMs: null, upkeepStopped: null },
    pet2: { id: 'pet2', mobId: 1002, name: 'Poring', intimacy: 500, hunger: 50, accessory: false, nextHungerAtMs: null, upkeepStopped: null }
  }
  raw.account.tameOrders = [{ mobId: 1630, characterId: character.id }, { mobId: 1002, characterId: character.id }]
  character.petId = 'pet1'
  character.hair = { style: 73, color: 0 }
  character.equipment = { head: 'e1', rightHand: 'e2' }
  character.carried = { 6293: 2, [KEPT_ITEM]: 4 }
  character.ammo = 6293
  character.restock = [{ itemId: 6293, amount: 5 }, { itemId: KEPT_ITEM, amount: 20 }]
  character.skillRules = [
    { id: 'r1', when: { kind: 'always' }, then: { kind: 'item', itemId: 6293 } },
    { id: 'r2', when: { kind: 'always' }, then: { kind: 'item', itemId: KEPT_ITEM } },
    { id: 'r3', when: { kind: 'always' }, then: { kind: 'attack' } }
  ]
  raw.bosses = { 'thor_v02:1829': { map: 'thor_v02', mobId: 1829, respawnAtMs: null, lastKilledAtMs: null, lastMvp: null, watched: false } }
  return raw
}

const character = (raw: any): Record<string, any> => Object.values(raw.characters)[0] as Record<string, any>

describe('dropRemovedArt', () => {
  it('leaves a save with nothing removed alone: same object, no repairs', () => {
    const raw = JSON.parse(JSON.stringify(baseState()))
    const result = dropRemovedArt(raw)
    expect(result.value).toBe(raw)
    expect(result.repairs).toEqual([])
  })

  it('takes removed items out of storage, equipment, cards, bags, arrows, auto-sell, restock and rules', () => {
    const raw = oldSave()
    const { value, repairs } = dropRemovedArt(raw) as { value: Record<string, any>; repairs: string[] }
    expect(value.account.storage.stacks).toEqual({ [KEPT_ITEM]: 5 })
    expect(Object.keys(value.account.storage.pieces)).toEqual(['e2'])
    expect(value.account.storage.pieces.e2.cards).toEqual([KEPT_CARD])
    expect(value.account.unlockedArrows).toEqual([1750])
    expect(value.account.autoSellRules).toEqual([{ itemId: KEPT_ITEM, keep: 10 }])
    const c = character(value)
    expect(c.equipment).toEqual({ rightHand: 'e2' })
    expect(c.carried).toEqual({ [KEPT_ITEM]: 4 })
    expect(c.ammo).toBeNull()
    expect(c.restock).toEqual([{ itemId: KEPT_ITEM, amount: 20 }])
    expect(c.skillRules.map((r: any) => r.id)).toEqual(['r2', 'r3'])
    expect(repairs.length).toBeGreaterThan(5)
    expect(repairs.join('\n')).toContain('dropped removed items from storage')
  })

  it('does not change its input', () => {
    const raw = oldSave()
    const before = JSON.stringify(raw)
    dropRemovedArt(raw)
    expect(JSON.stringify(raw)).toBe(before)
  })

  it('is idempotent', () => {
    const once = dropRemovedArt(oldSave())
    const twice = dropRemovedArt(once.value)
    expect(twice.repairs).toEqual([])
    expect(twice.value).toBe(once.value)
  })

  it('gives a removed hair style the first style, for that gender only', () => {
    const { value } = dropRemovedArt(oldSave()) as { value: Record<string, any> }
    expect(character(value).hair).toEqual({ style: 1, color: 0 })
    // Style 73 has art for men (only the women's head is missing), so a man keeps it.
    const man = oldSave()
    character(man).gender = 'Male'
    character(man).hair.style = 73
    expect(character(dropRemovedArt(man).value).hair.style).toBe(73)
    // A style with art is left alone.
    const kept = oldSave()
    character(kept).hair.style = 31
    expect(character(dropRemovedArt(kept).value).hair.style).toBe(31)
  })

  it('removes a pet of a removed kind, its order, and the character\'s hold on it', () => {
    const { value } = dropRemovedArt(oldSave()) as { value: Record<string, any> }
    expect(Object.keys(value.account.pets)).toEqual(['pet2'])
    expect(value.account.tameOrders).toEqual([{ mobId: 1002, characterId: character(value).id }])
    expect(character(value).petId).toBeNull()
  })

  it('drops the timer of a removed boss monster', () => {
    const { value } = dropRemovedArt(oldSave()) as { value: Record<string, any> }
    expect(value.bosses).toEqual({})
  })
})

describe('parseSave with removed content', () => {
  const packed = (raw: unknown): string => packText(JSON.stringify(raw))

  it('loads an old v4 save, strips the removed content and reports it', () => {
    const parsed = parseSave(packed(oldSave()))
    if ('error' in parsed) throw new Error(parsed.detail)
    expect(parsed.state.version).toBe(CURRENT_SAVE_VERSION)
    expect(parsed.state.account.storage.stacks).toEqual({ [KEPT_ITEM]: 5 })
    expect(parsed.repairs?.length).toBeGreaterThan(0)
  })

  it('has no repairs entry for a save with nothing removed', () => {
    const parsed = parseSave(serializeSave(baseState()))
    if ('error' in parsed) throw new Error(parsed.detail)
    expect(parsed.repairs).toBeUndefined()
  })

  it('a loaded, repaired save writes back and loads again without repairs', () => {
    const first = parseSave(packed(oldSave()))
    if ('error' in first) throw new Error(first.detail)
    const second = parseSave(serializeSave(first.state))
    if ('error' in second) throw new Error(second.detail)
    expect(second.repairs).toBeUndefined()
    expect(second.state).toEqual(first.state)
  })
})

describe('a fight against a removed monster', () => {
  it('is ended and the party goes on looking for the next one', () => {
    let state = addCharacter(debugGame(1), data, KNIGHT).state
    state = farmAt(state, data, 'prt_fild08', 'p1')
    while (state.parties.p1?.encounter == null) state = advance(state, data, 50, undefined, { collectEvents: false }).state
    const raw = JSON.parse(JSON.stringify(state)) as Record<string, any>
    raw.parties.p1.encounter.monsters[0].mobId = 1829
    const { value, repairs } = dropRemovedArt(raw) as { value: Record<string, any>; repairs: string[] }
    expect(value.parties.p1.encounter).toBeNull()
    expect(value.parties.p1.activity).toEqual({ kind: 'fighting', nextEncounterAtMs: raw.clockMs })
    expect(repairs).toContain('ended fights against a removed monster')
    const parsed = parseSave(packText(JSON.stringify(raw)))
    if ('error' in parsed) throw new Error(parsed.detail)
    // The loaded game plays on.
    const later = advance(parsed.state, data, 60_000, undefined, { collectEvents: false }).state
    expect(later.clockMs).toBeGreaterThan(parsed.state.clockMs)
  })
})

describe('party background bookkeeping', () => {
  it('clears removed monsters and items, and throws away rates that name them', () => {
    const raw = oldSave()
    raw.parties = {
      p1: {
        id: 'p1',
        encounter: null,
        background: {
          rates: { killsPerHour: { 1829: 3, 1002: 5 }, usedPerHour: {}, expPerHour: {} },
          stale: false,
          carry: { kills: { 1829: 0.5 }, used: { c1: { 6293: 1, [KEPT_ITEM]: 2 } }, exp: {}, zeny: 0, deaths: 0 },
          unrolledKills: { 1829: 2, 1002: 1 }
        }
      }
    }
    const { value } = dropRemovedArt(raw) as { value: Record<string, any> }
    const bg = value.parties.p1.background
    expect(bg.rates).toBeNull()
    expect(bg.stale).toBe(true)
    expect(bg.unrolledKills).toEqual({ 1002: 1 })
    expect(bg.carry.kills).toEqual({})
    expect(bg.carry.used.c1).toEqual({ [KEPT_ITEM]: 2 })
  })
})
