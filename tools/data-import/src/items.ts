import {
  AMMO_TYPES,
  EQUIP_JOBS,
  ITEM_TYPES,
  WEAPON_TYPES,
  type Effect,
  type EquipJob,
  type EquipSlot,
  type Item,
  type JobTier
} from '@ro-idle/game-data'
import { translateScript } from './item-script.ts'
import { ImportError, type Reference } from './reference.ts'
import type { Report } from './report.ts'
import type { ScriptContext } from './script-values.ts'
import { bool, entryName, loadYamlDb, mergeRows, num, oneOf, rowSource, str, type YamlRow } from './yaml-db.ts'

export const ITEM_DB = 'db/item_db.yml'

const SLOTS: Record<string, EquipSlot[]> = {
  Head_Top: ['headTop'],
  Head_Mid: ['headMid'],
  Head_Low: ['headLow'],
  Armor: ['armor'],
  Right_Hand: ['rightHand'],
  Left_Hand: ['leftHand'],
  Both_Hand: ['rightHand', 'leftHand'],
  Garment: ['garment'],
  Shoes: ['shoes'],
  Right_Accessory: ['accessory'],
  Left_Accessory: ['accessory'],
  Both_Accessory: ['accessory'],
  Ammo: ['ammo'],
  Costume_Head_Top: ['costumeHeadTop'],
  Costume_Head_Mid: ['costumeHeadMid'],
  Costume_Head_Low: ['costumeHeadLow'],
  Costume_Garment: ['costumeGarment']
}

const TIERS: Record<string, JobTier | null> = {
  Normal: 'normal',
  Upper: 'transcendent',
  Baby: 'baby',
  // Third jobs are Renewal content; the flags only matter to say "not these".
  Third: null,
  Third_Upper: null,
  Third_Baby: null,
  Fourth: null
}

const ALL_TIERS: JobTier[] = ['normal', 'transcendent', 'baby']

export type ItemImport = {
  items: Item[]
  /** Items that have at least one script. */
  scripted: number
  /** Of those, items whose every statement was translated. */
  fullyTranslated: number
}

export function importItems(ref: Reference, report: Report, ctx: ScriptContext): ItemImport {
  const rows = mergeRows(loadYamlDb(ref, ITEM_DB).rows, 'Id')
  const items = rows.map((row) => toItem(row, report, ctx))
  const scripted = items.filter((i) => i.script !== null || i.equipScript !== null || i.unequipScript !== null)
  const fullyTranslated = scripted.filter((i) => i.fullyTranslated).length

  report.figure('itemsWithScript', scripted.length)
  report.figure('itemsFullyTranslated', fullyTranslated)
  report.figure('itemScriptCoveragePercent', percent(fullyTranslated, scripted.length))
  return { items, scripted: scripted.length, fullyTranslated }
}

export function percent(part: number, whole: number): number {
  return whole === 0 ? 100 : Math.round((part / whole) * 1000) / 10
}

function toItem(row: YamlRow, report: Report, ctx: ScriptContext): Item {
  const id = num(row, 'Id', 0)
  const aegisName = str(row, 'AegisName', '')
  if (id <= 0 || aegisName === '') throw new ImportError(rowSource(row), null, `item ${entryName(row)} has no id or name`)

  const type = oneOf(row, 'Type', ITEM_TYPES, 'Etc')
  const subType = str(row, 'SubType', '')
  let untranslated = 0
  const translate = (key: string): { script: string | null; effects: Effect[] } => {
    const script = row[key]
    if (typeof script !== 'string' || script.trim() === '') return { script: null, effects: [] }
    const translation = translateScript(script, ctx)
    for (const statement of translation.untranslated) {
      report.warn('item-script-untranslated', rowSource(row), id, `${key}: ${statement}`)
    }
    for (const { statement, reason } of translation.ignored) {
      report.warn('item-script-no-effect', rowSource(row), id, `${key}: ${statement} (${reason})`)
    }
    untranslated += translation.untranslated.length
    return { script: script.trim(), effects: translation.effects }
  }
  const main = translate('Script')
  const onEquip = translate('EquipScript')
  const onUnequip = translate('UnEquipScript')

  const { buy, sell } = prices(row)
  const trade = (row.Trade ?? {}) as YamlRow
  const delay = (row.Delay ?? {}) as YamlRow

  return {
    id,
    aegisName,
    name: str(row, 'Name', aegisName),
    type,
    weaponType: type === 'Weapon' ? oneOf(row, 'SubType', WEAPON_TYPES, 'Fist') : null,
    ammoType: type === 'Ammo' && subType !== '' ? oneOf(row, 'SubType', AMMO_TYPES, 'Arrow') : null,
    buy,
    sell,
    weight: num(row, 'Weight', 0),
    attack: num(row, 'Attack', 0),
    magicAttack: num(row, 'MagicAttack', 0),
    defense: num(row, 'Defense', 0),
    range: num(row, 'Range', 0),
    slots: num(row, 'Slots', 0),
    jobs: jobs(row),
    tiers: tiers(row),
    gender: oneOf(row, 'Gender', ['Female', 'Male', 'Both'] as const, 'Both'),
    slotsWorn: slotsWorn(row),
    weaponLevel: type === 'Weapon' ? num(row, 'WeaponLevel', 1) : 0,
    equipLevelMin: num(row, 'EquipLevelMin', 0),
    equipLevelMax: num(row, 'EquipLevelMax', 0),
    refineable: bool(row, 'Refineable', false),
    view: num(row, 'View', 0),
    useDelaySeconds: num(delay, 'Duration', 0),
    trade: {
      canDrop: !bool(trade, 'NoDrop', false),
      canTrade: !bool(trade, 'NoTrade', false),
      canSell: !bool(trade, 'NoSell', false),
      canStore: !bool(trade, 'NoStorage', false),
      canCart: !bool(trade, 'NoCart', false)
    },
    script: main.script,
    equipScript: onEquip.script,
    unequipScript: onUnequip.script,
    effects: main.effects,
    equipEffects: onEquip.effects,
    unequipEffects: onUnequip.effects,
    fullyTranslated: untranslated === 0,
    hasInactiveEffects: [...main.effects, ...onEquip.effects, ...onUnequip.effects].some((e) => e.kind === 'timedBonus')
  }
}

/** A missing buy price is twice the sell price; a missing sell price is half the buy price. */
function prices(row: YamlRow): { buy: number; sell: number } {
  const buy = row.Buy === undefined ? null : num(row, 'Buy', 0)
  const sell = row.Sell === undefined ? null : num(row, 'Sell', 0)
  return { buy: buy ?? (sell ?? 0) * 2, sell: sell ?? Math.floor((buy ?? 0) / 2) }
}

/** Names switched on in a `Name: true` map, where `All` stands for every name and `Name: false` takes one away. */
function selection<T extends string>(row: YamlRow, key: string, everything: readonly T[], nameOf: (key: string) => T | null): T[] | null {
  const map = row[key]
  if (map === undefined || map === null) return null
  const entries = Object.entries(map as Record<string, unknown>)
  const chosen = new Set<T>(entries.some(([name, on]) => name === 'All' && on === true) ? everything : [])
  for (const [name, on] of entries) {
    if (name === 'All') continue
    const value = nameOf(name)
    if (value === null) continue
    if (on === true) chosen.add(value)
    else chosen.delete(value)
  }
  return chosen.size === everything.length ? null : everything.filter((v) => chosen.has(v))
}

function jobs(row: YamlRow): EquipJob[] | null {
  return selection(row, 'Jobs', EQUIP_JOBS, (name) => {
    const job = EQUIP_JOBS.find((j) => j === name)
    // Jobs outside Pre-Renewal (Rebellion, Summoner and so on) do not exist in this game.
    return job ?? null
  })
}

function tiers(row: YamlRow): JobTier[] | null {
  return selection(row, 'Classes', ALL_TIERS, (name) => {
    if (!(name in TIERS)) throw new ImportError(rowSource(row), null, `item ${entryName(row)} has unknown class ${name}`)
    return TIERS[name] ?? null
  })
}

function slotsWorn(row: YamlRow): EquipSlot[] {
  const worn = new Set<EquipSlot>()
  for (const [name, on] of Object.entries((row.Locations ?? {}) as Record<string, unknown>)) {
    if (on !== true) continue
    const slots = SLOTS[name]
    if (slots === undefined) throw new ImportError(rowSource(row), null, `item ${entryName(row)} has unknown location ${name}`)
    for (const slot of slots) worn.add(slot)
  }
  return [...worn]
}
