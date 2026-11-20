import {
  ELEMENTS,
  MONSTER_CLASSES,
  RACES,
  SIZES,
  type Mob,
  type MobBehavior,
  type MobDrop,
  type MobImmunities
} from '@ro-idle/game-data'
import type { NameIndex } from './names.ts'
import { ImportError, type Reference } from './reference.ts'
import type { Report } from './report.ts'
import { bool, entryName, list, loadYamlDb, mergeRows, num, oneOf, rowSource, str, type YamlRow } from './yaml-db.ts'

const MOB_DB = 'db/mob_db.yml'

/** rAthena's monster mode bits (doc/mob_db_mode_list.txt). */
const MODE = {
  CanMove: 0x1,
  Looter: 0x2,
  Aggressive: 0x4,
  Assist: 0x8,
  CastSensorIdle: 0x10,
  NoRandomWalk: 0x20,
  NoCast: 0x40,
  CanAttack: 0x80,
  CastSensorChase: 0x200,
  ChangeChase: 0x400,
  Angry: 0x800,
  ChangeTargetMelee: 0x1000,
  ChangeTargetChase: 0x2000,
  TargetWeak: 0x4000,
  RandomTarget: 0x8000,
  IgnoreMelee: 0x10000,
  IgnoreMagic: 0x20000,
  IgnoreRanged: 0x40000,
  Mvp: 0x80000,
  IgnoreMisc: 0x100000,
  KnockBackImmune: 0x200000,
  TeleportBlock: 0x400000,
  FixedItemDrop: 0x1000000,
  Detector: 0x2000000,
  StatusImmune: 0x4000000,
  SkillImmune: 0x8000000
} as const

type ModeName = keyof typeof MODE

/** Mode bits of each Aegis AI type (the `Ai` field). */
const AI_MODES: Record<string, number> = {
  '01': 0x81,
  '02': 0x83,
  '03': 0x1089,
  '04': 0x3885,
  '05': 0x2085,
  '06': 0x0,
  '07': 0x108b,
  '08': 0x7085,
  '09': 0x3095,
  '10': 0x84,
  '11': 0x84,
  '12': 0x2085,
  '13': 0x308d,
  '17': 0x91,
  '19': 0x3095,
  '20': 0x3295,
  '21': 0x3695,
  '24': 0xa1,
  '25': 0x1,
  '26': 0xb695,
  '27': 0x8084
}

/** Modes every monster of a class gets on top of its own. */
const CLASS_MODES: Record<Mob['class'], number> = {
  Normal: 0,
  Boss: MODE.Detector | MODE.StatusImmune | MODE.KnockBackImmune,
  Guardian: MODE.StatusImmune,
  Battlefield: MODE.StatusImmune | MODE.SkillImmune,
  Event: MODE.FixedItemDrop
}

/** rAthena's DEFAULT_WALK_SPEED: milliseconds per cell. */
const DEFAULT_WALK_SPEED = 150

export function importMobs(ref: Reference, report: Report, items: NameIndex): Mob[] {
  const rows = mergeRows(loadYamlDb(ref, MOB_DB).rows, 'Id')
  return rows.map((row) => toMob(row, report, items))
}

function toMob(row: YamlRow, report: Report, items: NameIndex): Mob {
  const id = num(row, 'Id', 0)
  const aegisName = str(row, 'AegisName', '')
  if (id <= 0 || aegisName === '') throw new ImportError(rowSource(row), null, `monster ${entryName(row)} has no id or name`)

  const mobClass = oneOf(row, 'Class', MONSTER_CLASSES, 'Normal')
  const mode = modeBits(row, mobClass)
  const has = (name: ModeName): boolean => (mode & MODE[name]) !== 0
  const attackMotion = num(row, 'AttackMotion', 0)

  const behavior: MobBehavior = {
    canMove: has('CanMove'),
    canAttack: has('CanAttack'),
    aggressive: has('Aggressive'),
    assist: has('Assist'),
    looter: has('Looter'),
    angry: has('Angry'),
    castSensorIdle: has('CastSensorIdle'),
    castSensorChase: has('CastSensorChase'),
    changeChase: has('ChangeChase'),
    changeTargetMelee: has('ChangeTargetMelee'),
    changeTargetChase: has('ChangeTargetChase'),
    targetWeak: has('TargetWeak'),
    randomTarget: has('RandomTarget'),
    noCast: has('NoCast')
  }
  const immunities: MobImmunities = {
    melee: has('IgnoreMelee'),
    ranged: has('IgnoreRanged'),
    magic: has('IgnoreMagic'),
    misc: has('IgnoreMisc'),
    knockback: has('KnockBackImmune'),
    statusEffects: has('StatusImmune'),
    skills: has('SkillImmune')
  }

  return {
    id,
    aegisName,
    name: str(row, 'Name', aegisName),
    level: num(row, 'Level', 1),
    hp: num(row, 'Hp', 1),
    sp: num(row, 'Sp', 1),
    baseExp: num(row, 'BaseExp', 0),
    jobExp: num(row, 'JobExp', 0),
    mvpExp: num(row, 'MvpExp', 0),
    attackMin: num(row, 'Attack', 0),
    attackMax: num(row, 'Attack2', 0),
    defense: num(row, 'Defense', 0),
    magicDefense: num(row, 'MagicDefense', 0),
    stats: {
      str: num(row, 'Str', 1),
      agi: num(row, 'Agi', 1),
      vit: num(row, 'Vit', 1),
      int: num(row, 'Int', 1),
      dex: num(row, 'Dex', 1),
      luk: num(row, 'Luk', 1)
    },
    attackRange: num(row, 'AttackRange', 0),
    skillRange: num(row, 'SkillRange', 0),
    chaseRange: num(row, 'ChaseRange', 0),
    size: oneOf(row, 'Size', SIZES, 'Small'),
    race: oneOf(row, 'Race', RACES, 'Formless'),
    raceGroups: raceGroups(row),
    element: oneOf(row, 'Element', ELEMENTS, 'Neutral'),
    elementLevel: num(row, 'ElementLevel', 1),
    walkSpeed: num(row, 'WalkSpeed', DEFAULT_WALK_SPEED),
    // The server never lets the delay between attacks be shorter than the attack animation.
    attackDelay: Math.max(num(row, 'AttackDelay', 0), attackMotion),
    attackMotion,
    damageMotion: num(row, 'DamageMotion', 0),
    damageTaken: num(row, 'DamageTaken', 100),
    class: mobClass,
    isMvp: has('Mvp'),
    detector: has('Detector'),
    fixedDrops: has('FixedItemDrop'),
    behavior,
    immunities,
    drops: drops(row, 'Drops', id, report, items),
    mvpDrops: drops(row, 'MvpDrops', id, report, items)
  }
}

function modeBits(row: YamlRow, mobClass: Mob['class']): number {
  const ai = str(row, 'Ai', '06').padStart(2, '0')
  let mode = AI_MODES[ai]
  if (mode === undefined) throw new ImportError(rowSource(row), null, `monster ${entryName(row)} has unknown Ai ${ai}`)

  const overrides = (row.Modes ?? {}) as Record<string, unknown>
  for (const [name, on] of Object.entries(overrides)) {
    const bit = Object.entries(MODE).find(([known]) => known.toLowerCase() === name.toLowerCase())?.[1]
    if (bit === undefined) {
      throw new ImportError(rowSource(row), null, `monster ${entryName(row)} has unknown mode ${name}`)
    }
    mode = on === true ? mode | bit : mode & ~bit
  }
  return mode | CLASS_MODES[mobClass]
}

function raceGroups(row: YamlRow): string[] {
  const groups = (row.RaceGroups ?? {}) as Record<string, unknown>
  return Object.entries(groups)
    .filter(([, on]) => on === true)
    .map(([name]) => name)
}

function drops(row: YamlRow, key: string, mobId: number, report: Report, items: NameIndex): MobDrop[] {
  const result: MobDrop[] = []
  for (const drop of list(row, key)) {
    const itemName = str(drop, 'Item', '')
    const itemId = items.id(itemName)
    if (itemId === null) {
      report.warn('mob-drop-unknown-item', rowSource(row), mobId, `${key}: ${itemName}`)
      continue
    }
    result.push({ itemId, rate: num(drop, 'Rate', 0), stealProtected: bool(drop, 'StealProtected', false) })
  }
  return result
}
