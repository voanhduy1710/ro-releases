import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BONUS_SHAPES } from '@ro-idle/game-data'
import type { BonusKind, Condition, Effect, Item, Mob } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import type { GameData } from '../data/game-data.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, duel, farmAt, play, yieldToWorker } from '../engine/test-kit.ts'
import { itemHealing } from '../items/consumables.ts'
import type { GameState, WornSlot } from '../state/types.ts'
import { BONUS_HOMES } from './bonus-homes.ts'
import type { BonusHome } from './bonus-homes.ts'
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
      // Effects on a skill that is not in this version (guns, Ninja gear), or that need its level, come on top.
      for (const { at, effect, needsSkill } of missing) if (at === 'worn' && cached(effect)) expect('skillId' in effect || needsSkill !== undefined, item.name).toBe(true)
      if (item.fullyTranslated) expect(untranslated, item.name).toBe(false)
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
  })

  it('leaves out what an item takes when it comes off: nothing it is worn for is missing', () => {
    // So in the data; a gain at that moment would have to be told.
    for (const item of gear) for (const effect of item.unequipEffects) {
      if (effect.kind === 'endStatus') continue
      expect(effect.kind === 'heal' && Number(effect.hp) <= 0 && Number(effect.sp) <= 0, item.name).toBe(true)
    }
    expect(gearEffects(named('Pitman_Card'))).toEqual({ state: 'works', missing: [], untranslated: false })
    // The loss of HP of this card is the only take-off script that was not translated; its other effects all were.
    const samurai = gearEffects(named('Incant_Samurai_Card'))
    expect(samurai.untranslated).toBe(false)
    expect(samurai.missing.map((one) => one.effect.kind)).toEqual(['hpRegenPercent', 'lossOverTime'])
    expect(gear.filter((item) => !item.fullyTranslated && !gearEffects(item).untranslated).map((item) => item.aegisName)).toEqual(['Incant_Samurai_Card'])
  })

  it('counts an effect on a skill that is not in this version as missing', () => {
    const boost = (aegisName: string): Effect => ({ kind: 'skillDamagePercent', skillId: data.skillByName(aegisName)!.id, percent: 10 })
    expect(effectWorks(boost('SM_BASH'))).toBe(true)
    expect(effectWorks(boost('GS_TRACKING'))).toBe(false)
  })

  it('counts an effect that needs a level of a skill that is not in this version as missing', () => {
    const at = (aegisName: string, op: 'eq' | 'ge' | 'lt', level: number): Condition =>
      ({ kind: 'compare', left: { kind: 'skillLevel', skillId: data.skillByName(aegisName)!.id }, op, right: level })
    const when = (condition: Condition): boolean => effectWorks({ kind: 'baseAtk', value: 10, when: condition })
    const never = at('BS_DAGGER', 'eq', 3)
    const maybe = at('SM_BASH', 'ge', 3)
    expect([when(never), when(maybe)]).toEqual([false, true])
    // Level 0 is what everybody has of such a skill.
    expect([when(at('BS_DAGGER', 'lt', 1)), when({ kind: 'not', of: never }), when({ kind: 'not', of: at('BS_DAGGER', 'lt', 1) })]).toEqual([true, true, false])
    expect([when({ kind: 'all', of: [maybe, never] }), when({ kind: 'any', of: [maybe, never] }), when({ kind: 'any', of: [never, never] })]).toEqual([false, true, false])

    const axe = gearEffects(named('Veteran_Axe'))
    expect(axe.state).toBe('part')
    expect(axe.missing.map((one) => data.skill(one.needsSkill!)?.aegisName).sort()).toEqual(['BS_AXE', 'BS_DAGGER', 'BS_KNUCKLE', 'BS_MACE', 'BS_SPEAR', 'BS_SWORD', 'BS_TWOHANDSWORD'])
  })
})

/**
 * A bonus for a race, a size, a status or a skill does something only when the rules ask for it under the very name
 * the item uses. Resistance against petrifying did not: the gear says Stone, the rules asked for StoneWait.
 */
describe('the names that gear uses are the names of the rules', () => {
  const mobs = Object.values(JSON.parse(readFileSync(new URL('../../../game-data/data/mobs.json', import.meta.url), 'utf8')) as Mob[])
  /** The names each key field can have in a fight. A status is proved by a fight below, a skill by the skill registry. */
  const inFights: Record<string, ReadonlySet<string>> = {
    // Players are of the race Demihuman; Player and Doram are written beside it for fights between players.
    race: new Set([...mobs.map((mob) => mob.race), 'Player', 'Doram']),
    element: new Set(mobs.map((mob) => mob.element)),
    size: new Set(mobs.map((mob) => mob.size)),
    class: new Set(mobs.map((mob) => mob.class)),
    raceGroup: new Set(mobs.flatMap((mob) => mob.raceGroups)),
    mobId: new Set(mobs.map((mob) => String(mob.id))),
    itemId: new Set(items.map((item) => String(item.id))),
    stat: new Set(['str', 'agi', 'vit', 'int', 'dex', 'luk']),
    // Shoes and garments never break (`where_list`, skill.cpp:1953), so nothing asks for them.
    gear: new Set(['weapon', 'armor', 'shield', 'helm', 'shoes', 'garment'])
  }

  it('races, elements, sizes, classes, groups, monsters and places', () => {
    const seen = new Set<string>()
    for (const item of gear) for (const effect of item.effects) {
      if (!Object.hasOwn(BONUS_SHAPES, effect.kind) || !effectWorks(effect)) continue
      const home: BonusHome = BONUS_HOMES[effect.kind as BonusKind]
      if (home.in !== 'keyed') continue
      for (const field of home.key) {
        const key = (effect as unknown as Record<string, unknown>)[field]
        if (key === undefined || key === 'All') continue
        seen.add(field)
        if (field === 'status' || field === 'skillId') continue
        expect(inFights[field]?.has(String(key)), `${item.name}: ${effect.kind} ${String(key)}`).toBe(true)
      }
    }
    expect([...seen].sort()).toEqual(['class', 'element', 'gear', 'itemId', 'mobId', 'race', 'raceGroup', 'size', 'skillId', 'stat', 'status'])
  })

  /** The monster skill that gives each status. */
  const GIVEN_BY: Record<string, string> = {
    Poison: 'NPC_POISON', Blind: 'NPC_BLINDATTACK', Silence: 'NPC_SILENCEATTACK', Stun: 'NPC_STUNATTACK', Stone: 'NPC_PETRIFYATTACK',
    Curse: 'NPC_CURSEATTACK', Sleep: 'NPC_SLEEPATTACK', Bleeding: 'NPC_BLEEDING', Freeze: 'NPC_WIDEFREEZE', Confusion: 'NPC_DRAGONFEAR'
  }
  const resisted = [...new Set(gear.flatMap((item) => item.effects.flatMap((effect) => (effect.kind === 'statusResistance' ? [effect.status] : []))))].sort()

  it('every status that gear resists is tried', () => expect(resisted).toEqual(Object.keys(GIVEN_BY).sort()))

  it.each(resisted)('gear against %s really keeps it off in a fight', (status) => {
    const skill = data.skillByName(GIVEN_BY[status]!)!
    const poring = data.mob(1002)!
    const caster: GameData = {
      ...data,
      mob: (id) => (id === 1002 ? { ...poring, level: 90, hp: 10_000_000, attackMin: 1, attackMax: 2, stats: { ...poring.stats, dex: 150 } } : data.mob(id)),
      mobSkills: () => [{ skillId: skill.id, level: Math.min(5, skill.maxLevel), state: 'any', rate: 10_000, castTime: 0, delay: 1_000, interruptible: false, target: { kind: 'target' }, condition: { kind: 'always' }, params: [] }]
    }
    const belt = named('Belt')
    const times = (chance: number): number => {
      const using: GameData = { ...caster, item: (id) => (id === belt.id ? { ...belt, effects: [{ kind: 'statusResistance', status, chance }] } : data.item(id)) }
      const { events } = duel(knight(), using, 1002, 120_000)
      return events.filter((event) => event.kind === 'statusStart' && event.id === 'c1' && (event.status === status || event.status === `${status}Wait`)).length
    }
    expect(times(0)).toBeGreaterThan(2)
    expect(times(10_000)).toBe(0)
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
