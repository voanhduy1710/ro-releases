import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BONUS_SHAPES } from '@ro-idle/game-data'
import type { BonusKind, Effect, Item } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import type { GameData } from '../data/game-data.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, play, yieldToWorker } from '../engine/test-kit.ts'
import { itemHealing } from '../items/consumables.ts'
import type { GameState, WornSlot } from '../state/types.ts'
import { BONUS_HOMES } from './bonus-homes.ts'
import { addBonus, emptyBonusSet } from './bonus-set.ts'
import { effectWorks, gearEffects, isUnreadBonus } from './effect-use.ts'

const data = loadTestData()
const items = Object.values(JSON.parse(readFileSync(new URL('../../../game-data/data/items.json', import.meta.url), 'utf8')) as Item[])
const gear = items.filter((item) => item.type === 'Card' || item.type === 'Weapon' || item.type === 'Armor' || item.type === 'Ammo')
const named = (aegisName: string): Item => {
  const found = data.itemByName(aegisName)
  if (found === undefined) throw new Error(`no item ${aegisName} in the test data`)
  return found
}

/** Every rule file of game-core, without tests and without the two files that only store bonuses. */
const sources = (() => {
  const root = new URL('../', import.meta.url)
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.ts') && !/\.test\.ts$|test-?kit\.ts$/.test(path) && !/bonus-(homes|set)\.ts$|effect-use\.ts$/.test(path))
    .map((path) => readFileSync(fileURLToPath(new URL(path.replaceAll('\\', '/'), root)), 'utf8'))
    .join('\n')
})()
/** The kind is asked for somewhere in the rules. `kind: 'x'` only gives a bonus (a passive skill, a status), it reads none. */
const askedFor = (kind: string): boolean => new RegExp(`(?<!kind:\\s*)['"\`]${kind}['"\`]`).test(sources)
const READ_THROUGH_STAT_BONUS: readonly BonusKind[] = ['stat', 'allStats']

describe('the `unread` mark of BONUS_HOMES', () => {
  const kinds = Object.keys(BONUS_SHAPES) as BonusKind[]
  it.each(kinds)('%s: marked exactly when no rule asks for it', (kind) => {
    const used = READ_THROUGH_STAT_BONUS.includes(kind) || askedFor(kind)
    expect('unread' in BONUS_HOMES[kind]).toBe(!used)
  })
})

describe('gearEffects over all items', () => {
  /** The same question asked without the mark: from the source of the rules. */
  const does = (effect: Effect): boolean =>
    Object.hasOwn(BONUS_SHAPES, effect.kind) &&
    (READ_THROUGH_STAT_BONUS.includes(effect.kind as BonusKind) || askedFor(effect.kind)) &&
    !(effect.kind === 'itemHealPercent' && effect.itemGroup !== undefined)

  it('marks every item with an effect that no rule uses, and none whose effects all work', () => {
    let marked = 0
    const known = new Map<string, boolean>()
    const cached = (effect: Effect): boolean => {
      const key = effect.kind === 'itemHealPercent' ? `${effect.kind}:${String(effect.itemGroup !== undefined)}` : effect.kind
      const found = known.get(key) ?? does(effect)
      known.set(key, found)
      return found
    }
    for (const item of gear) {
      const { state, missing, untranslated } = gearEffects(item)
      const dead = item.effects.filter((effect) => !cached(effect))
      for (const effect of dead) expect(missing.map((one) => one.effect), item.name).toContain(effect)
      // Effects on a skill that is not in this version (guns, Ninja gear) come on top.
      for (const { at, effect } of missing) if (at === 'worn' && cached(effect)) expect('skillId' in effect, item.name).toBe(true)
      expect(untranslated).toBe(!item.fullyTranslated)
      if (state === 'works' || state === 'plain') expect([dead, missing], item.name).toEqual([[], []])
      else marked++
    }
    expect(marked).toBeGreaterThan(500)
  })

  it('tells the four cases apart', () => {
    expect(gearEffects(named('Hunter_Fly_Card')).state).toBe('none')
    expect(gearEffects(named('Savage_Babe_Card')).state).toBe('none')
    expect(gearEffects(named('Vanberk_Card')).state).toBe('part')
    expect(gearEffects(named('Hydra_Card'))).toEqual({ state: 'works', missing: [], untranslated: false })
    expect(gearEffects(named('Sword'))).toEqual({ state: 'plain', missing: [], untranslated: false })
    // Not worn: what a potion or a box does is not the question here.
    expect(gearEffects(named('Red_Potion')).state).toBe('plain')
    // Its script only names guardians of the castle sieges, which are not in this game.
    expect(gearEffects(named('Elder_Card'))).toEqual({ state: 'none', missing: [], untranslated: false })
    // A loss when it is taken off is a part of the item too.
    expect(gearEffects(named('Pitman_Card'))).toMatchObject({ state: 'part', missing: [{ at: 'takenOff', effect: { kind: 'heal', sp: -50 } }] })
  })

  it('counts an effect on a skill that is not in this version as missing', () => {
    const boost = (aegisName: string): Effect => ({ kind: 'skillDamagePercent', skillId: data.skillByName(aegisName)!.id, percent: 10 })
    expect(effectWorks(boost('SM_BASH'))).toBe(true)
    expect(effectWorks(boost('GS_TRACKING'))).toBe(false)
  })
})

/** A Knight in Payon Cave with a slotted piece in every place; `change` puts something else on. */
const PLACES: Partial<Record<WornSlot, string>> = { headTop: 'Hat_', headMid: 'Glasses_', armor: 'Cotton_Shirt_', rightHand: 'Sword', leftHand: 'Guard_', garment: 'Hood_', shoes: 'Sandals_', accessoryLeft: 'Belt' }
function knight(): GameState {
  const made = addCharacter(debugGame(7), data, {
    job: 'Knight', baseLevel: 60, jobLevel: 30, stats: { str: 50, agi: 20, vit: 30, dex: 30 },
    skills: { SM_BASH: 10 }, carried: { Red_Potion: 100 }, gear: Object.values(PLACES)
  }).state
  const rules = [{ id: 'bash', when: { kind: 'always' as const }, then: { kind: 'skill' as const, skillId: 5, level: 10 } }, ...made.characters.c1!.skillRules]
  return farmAt(play(made, data, { kind: 'setSkillRules', characterId: 'c1', rules }), data, 'pay_dun01')
}

function wearing(state: GameState, item: Item): GameState | null {
  const place = item.slotsWorn[0]
  if (place === undefined || place === 'ammo') return null
  const slot = (item.slotsWorn.includes('headTop') ? 'headTop' : place === 'accessory' ? 'accessoryLeft' : place) as WornSlot
  const pieceId = state.characters.c1!.equipment[slot]
  const piece = pieceId === undefined ? undefined : state.account.storage.pieces[pieceId]
  if (pieceId === undefined || piece === undefined) return null
  const changed = item.type === 'Card' ? { ...piece, cards: [item.id] } : { ...piece, itemId: item.id }
  return { ...state, account: { ...state.account, storage: { ...state.account.storage, pieces: { ...state.account.storage.pieces, [pieceId]: changed } } } }
}

/** The data with one item holding other effects. */
const withItem = (item: Item): GameData => ({ ...data, item: (id) => (id === item.id ? item : data.item(id)) })

/** Everything that happens in some minutes of watched fighting, and what it earns, as one text. */
function played(state: GameState, using: GameData, forMs: number): string {
  const { events, state: after } = advance(state, using, forMs)
  const { baseExp, jobExp, baseLevel, jobLevel, carried } = after.characters.c1!
  return JSON.stringify([events, after.account.zeny, after.account.storage.stacks, baseExp, jobExp, baseLevel, jobLevel, carried])
}

describe('in a real fight', () => {
  it('nothing changes when the effects called missing are taken out of an item, for every card and piece of gear', async () => {
    const state = knight()
    let tried = 0
    for (const item of gear) {
      const { missing } = gearEffects(item)
      const worn = missing.length === 0 ? null : wearing(state, item)
      if (worn === null) continue
      const gone = new Set(missing.map((one) => one.effect))
      const without = withItem({ ...item, effects: item.effects.filter((effect) => !gone.has(effect)), equipEffects: [], unequipEffects: [] })
      expect(played(worn, data, 90_000) === played(worn, without, 90_000), item.name).toBe(true)
      if (++tried % 20 === 0) await yieldToWorker()
    }
    expect(tried).toBeGreaterThan(450)
  }, 120_000)

  it.each(['Hunter_Fly_Card', 'Savage_Babe_Card', 'Dracula_Card', 'Orc_Load_Card', 'Side_Winder_Card', 'Marine_Sphere_Card', 'Moonlight_Flower_Card', 'Elder_Card'])(
    'a card of which nothing works leaves ten minutes as they were: %s',
    (name) => {
      const state = knight()
      expect(gearEffects(named(name)).state).toBe('none')
      expect(played(wearing(state, named(name))!, data, 600_000)).toBe(played(state, data, 600_000))
    }
  )

  it.each(['Andre_Card', 'Mummy_Card', 'Whisper_Card', 'Farmiliar_Card', 'Pupa_Card', 'Minorous_Card', 'Drops_Card', 'Sohee_Card', 'Ghostring_Card', 'Ring', 'Fortune_Sword_I'])(
    'the working effects of a card or a piece of gear change the fight: %s',
    (name) => {
      const state = knight()
      const item = named(name)
      expect(['works', 'part']).toContain(gearEffects(item).state)
      const without = withItem({ ...item, effects: item.effects.filter((effect) => !effectWorks(effect)) })
      const worn = wearing(state, item)!
      expect(played(worn, data, 600_000)).not.toBe(played(worn, without, 600_000))
    }
  )

  it('healing items follow the bonus for the item, not the one for its group', () => {
    const state = knight()
    const character = state.characters.c1!
    const potion = named('Red_Potion')
    const heal = (bonus?: Parameters<typeof addBonus>[2]): number => {
      const bonuses = emptyBonusSet()
      if (bonus !== undefined) addBonus(bonuses, 'main', bonus)
      const user = { kind: 'player', stats: { vit: 10, int: 1 }, bonuses, maxHp: 1000, maxSp: 100 } as unknown as Parameters<typeof itemHealing>[1]
      return itemHealing({ ...potion, effects: [{ kind: 'itemHeal', hp: 100, sp: 0 }] }, user, character, { int: () => 0 } as never, data).hp
    }
    expect(heal({ kind: 'itemHealPercent', itemId: potion.id, percent: 50 })).toBeGreaterThan(heal())
    expect(heal({ kind: 'itemHealPercent', itemGroup: 'POTION', percent: 50 })).toBe(heal())
    expect(effectWorks({ kind: 'itemHealPercent', itemGroup: 'POTION', percent: 50 })).toBe(false)
  })

  it('knows a marked kind from one the rules read', () => {
    expect([isUnreadBonus('drain'), isUnreadBonus('hit'), isUnreadBonus('timedBonus')]).toEqual([true, false, false])
  })
})
