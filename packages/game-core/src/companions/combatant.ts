import type { Mercenary as MercenaryRow, Size } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { putCharacter } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { emptyBonusSet } from '../equipment/bonus-set.ts'
import type { GameEvent } from '../fight/events.ts'
import { reachOf } from '../fight/line.ts'
import { onMemberDown } from '../fight/monster-target.ts'
import { firstActionAt } from '../fight/schedule.ts'
import { overwrite } from '../fight/status-changes.ts'
import { canAttack, countAttackers } from '../fight/targeting.ts'
import type { FightStep } from '../fight/world.ts'
import type { Rng } from '../rng.ts'
import type { Character, CharacterId, Combatant } from '../state/types.ts'
import { homunculusMatk } from '../statuses/homunculus.ts'
import { applyStatusesToFighter } from '../statuses/registry.ts'
import { tuning } from '../tuning.ts'
import { homunculusOf, mercenaryOf } from './fields.ts'
import { HAMI_SKIN, HLIF_BRAIN, HOMUNCULUS_MAX_LEVEL, HVAN_INSTRUCT, homunculusActor, homunculusMaxPools, homunculusRow, INSTRUCT_INT, INSTRUCT_STR, levelUpHomunculus } from './homunculus.ts'
import { homunculusFighterId, isCompanionFighter, mercenaryFighterId, ownerKey } from './ids.ts'
import { onMercenaryDied } from './mercenary.ts'
import type { Homunculus, Mercenary } from './types.ts'
import type { UpkeepRun } from './upkeep-kit.ts'

/**
 * Companions as fighters (stage 6 Tasks 4, 5, 6): the homunculus and the mercenary of a living party member fight
 * beside it (their skills go through the stage 5 skill pipeline: companions/homunculus-turn.ts and
 * companions/mercenary-turn.ts). Pets do not fight (`tuning.petsFight`).
 *
 * - A companion joins every fight of its owner's party next to its owner (`companionFighters`, after the members in
 *   `Encounter.players`), attacks the party's focus target, and stands in its owner's row: monsters go for it and
 *   walk to it as to its owner (`engageRangeCells` is the owner's reach), random targeting included.
 * - When its owner dies it leaves the fight with the HP and SP it has (written back to its record); it is back as
 *   soon as its owner stands up again in the fight (`syncCompanions`, after the action in which that happened).
 * - Its HP and SP go back to its record when the fight ends (`writeBackCompanion`, engine/write-back.ts).
 * - A mercenary that dies leaves (`onMercenaryDied`: loyalty −1) and is replaced at the party's next fight start by
 *   its owner's `autoRenew` order. A homunculus that dies is down (`alive: false`) until its owner's next town
 *   service (`healCompanionsInTown`; builder's call, stage 6 plan Task 5).
 */

const SHORT_MAX = 32_767
/** `MAX_ASPD_NOPC / AMOTION_DIVIDER_NOPC` and `MIN_ASPD / AMOTION_DIVIDER_NOPC` (status.hpp:44-63). */
const AMOTION_MIN = 100
const AMOTION_MAX = 8_000

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

const SIZE_INDEX: Record<Size, number> = { Small: 0, Medium: 1, Large: 2 }

/**
 * A homunculus as a fighter, as `status_calc_homunculus_` (status.cpp:5049-5163, Pre-Renewal) and
 * `status_calc_misc` (2600-2790) work it out: its stats are the record's tenths cut to whole points; DEF
 * `level / 10 + VIT / 5` and MDEF `level / 10 + INT / 5` (both at most 99); attack motion
 * `(1000 − 4 × AGI − DEX) × base delay / 1000`, and its attack delay is the same (`adelay = amotion`); attack from DEX
 * to STR + level (battle.cpp lowers a minimum above the maximum to it); base attack STR + (STR / 10)²
 * (`enable_baseatk` has homunculi); no critical (`enable_critical` is players and mercenaries); reach 1 + size.
 * HP and SP are the record's. Undefined when the data no longer has its kind.
 *
 * Its passive skills come in where the reference adds them (status.cpp:5107-5121), after DEF, MDEF and the motion
 * and before `status_calc_misc`: Adamantium Skin DEF + 4 × level and max HP + 2 × level %, Instruction Change INT
 * and STR + its table, Brain Surgery max SP + level % (`homunculusMaxPools`). Its skills are on the fighter
 * (`Combatant.skills`) for the skill pipeline and the handlers.
 */
export function homunculusCombatant(ownerId: CharacterId, h: Homunculus, data: GameData): Combatant | undefined {
  const row = homunculusRow(data, h.kind)
  if (row === undefined) return undefined
  const whole = (tenths: number): number => Math.trunc(tenths / 10)
  const agi = whole(h.stats.agi)
  const vit = whole(h.stats.vit)
  const dex = whole(h.stats.dex)
  const luk = whole(h.stats.luk)
  const level = h.level
  // ref: src/map/status.cpp:5086-5094 (Pre-Renewal DEF, MDEF and attack motion, before the passives)
  const amotion = clamp(Math.trunc(((1000 - 4 * agi - dex) * row.attackDelay) / 1000), AMOTION_MIN, AMOTION_MAX)
  const skin = h.skills[HAMI_SKIN] ?? 0
  // ref: src/map/status.cpp:5107-5108 (Adamantium Skin, after the cap of 99)
  const def = clamp(Math.trunc(level / 10) + Math.trunc(vit / 5), 0, 99) + 4 * skin
  const mdef = clamp(Math.trunc(level / 10) + Math.trunc(whole(h.stats.int) / 5), 0, 99)
  // ref: src/map/status.cpp:5110-5115 (Instruction Change)
  const instruct = h.skills[HVAN_INSTRUCT] ?? 0
  const str = whole(h.stats.str) + (instruct > 0 ? (INSTRUCT_STR[instruct - 1] ?? 0) : 0)
  const int = whole(h.stats.int) + (instruct > 0 ? (INSTRUCT_INT[instruct - 1] ?? 0) : 0)
  const pools = homunculusMaxPools(h)
  const size = h.evolved ? row.evolutionSize : row.size
  // ref: src/map/status.cpp:5159-5160 (`rhw.atk = dex`, `rhw.atk2 = str + level`)
  const atkMax = str + level
  return {
    kind: 'homunculus',
    id: homunculusFighterId(ownerId),
    mobId: null,
    level,
    hp: clamp(h.hp, 0, pools.maxHp),
    sp: clamp(h.sp, 0, pools.maxSp),
    maxHp: pools.maxHp,
    maxSp: pools.maxSp,
    stats: { str, agi, vit, int, dex, luk },
    hit: clamp(level + dex, 1, SHORT_MAX),
    flee: clamp(level + agi, 1, SHORT_MAX),
    critical: 0,
    perfectDodge: 0,
    def,
    def2: clamp(vit, 0, SHORT_MAX),
    mdef,
    mdef2: clamp(int + Math.trunc(vit / 2), 0, SHORT_MAX),
    atkMin: Math.min(dex, atkMax),
    atkMax,
    // ref: src/map/status.cpp:2466-2472 (BL_HOM: str + (str / 10)²)
    baseAtk: str + Math.trunc(str / 10) * Math.trunc(str / 10),
    // HOMSET_SAME_MATK: min MATK = max MATK
    matkMin: homunculusMatk(int),
    matkMax: homunculusMatk(int),
    weapon: { atk: atkMax, level: 0, type: 'Fist', element: 'Neutral', refine: 0 },
    leftWeapon: null,
    // ref: src/map/status.cpp:5068-5073
    element: row.element,
    elementLevel: 1,
    race: row.race,
    size,
    monsterClass: 'Normal',
    attackDelayMs: amotion,
    attackMotionMs: amotion,
    attackRangeCells: 1 + SIZE_INDEX[size],
    bonuses: emptyBonusSet(),
    statuses: {},
    attackersCount: 0,
    skills: h.skills
  }
}

/**
 * A mercenary as a fighter, from its data row as `status_calc_mercenary_` (status.cpp:5020-5040) copies it, then
 * `status_calc_misc` (Pre-Renewal): HP and SP maximums of the row; attack from `Attack` to `Attack + Attack2`
 * (mercenary.cpp:585-606); no base attack (`enable_baseatk` is players and homunculi); critical `10 + LUK × 10 / 3`
 * (`enable_critical: 17` has mercenaries); hit level + DEX, flee level + AGI, soft DEF VIT, soft MDEF INT + VIT / 2;
 * the row's attack delay, motion and reach. HP and SP are the record's. Undefined when the data has no such row.
 * Its skills are its row's, each at the row's level (`Combatant.skills`, for the skill pipeline; stage 6 Task 6).
 */
export function mercenaryCombatant(ownerId: CharacterId, m: Mercenary, data: GameData): Combatant | undefined {
  const row = data.mercenary(m.mercId)
  if (row === undefined) return undefined
  const { str, agi, vit, int, dex, luk } = row.stats
  const atkMax = row.attackMin + row.attackMax
  return {
    kind: 'mercenary',
    id: mercenaryFighterId(ownerId),
    mobId: null,
    level: row.level,
    hp: clamp(m.hp, 0, row.hp),
    sp: clamp(m.sp, 0, row.sp),
    maxHp: row.hp,
    maxSp: row.sp,
    stats: { str, agi, vit, int, dex, luk },
    hit: clamp(row.level + dex, 1, SHORT_MAX),
    flee: clamp(row.level + agi, 1, SHORT_MAX),
    // ref: src/map/status.cpp:2758-2766 (Pre-Renewal critical, `enable_critical: 17`)
    critical: clamp(10 + Math.trunc((luk * 10) / 3), 1, SHORT_MAX),
    perfectDodge: 0,
    def: row.defense,
    def2: clamp(vit, 0, SHORT_MAX),
    mdef: row.magicDefense,
    mdef2: clamp(int + Math.trunc(vit / 2), 0, SHORT_MAX),
    atkMin: Math.min(row.attackMin, atkMax),
    atkMax,
    baseAtk: 0,
    matkMin: int + Math.trunc(int / 7) * Math.trunc(int / 7),
    matkMax: int + Math.trunc(int / 5) * Math.trunc(int / 5),
    weapon: { atk: atkMax, level: 0, type: 'Fist', element: 'Neutral', refine: 0 },
    leftWeapon: null,
    element: row.element,
    elementLevel: row.elementLevel,
    race: row.race,
    size: row.size,
    monsterClass: 'Normal',
    attackDelayMs: row.attackDelay,
    attackMotionMs: row.attackMotion,
    attackRangeCells: row.attackRange,
    bonuses: emptyBonusSet(),
    statuses: {},
    attackersCount: 0,
    skills: mercenarySkills(row)
  }
}

const rowSkills = new WeakMap<MercenaryRow, Readonly<Record<number, number>>>()

/** The skills a mercenary knows, skill id to level: its data row's list, each at its `MaxLevel` (mercenary_db.yml). */
export function mercenarySkills(row: MercenaryRow): Readonly<Record<number, number>> {
  let skills = rowSkills.get(row)
  if (skills === undefined) {
    skills = Object.freeze(Object.fromEntries(row.skills.map((entry) => [entry.skillId, entry.maxLevel])))
    rowSkills.set(row, skills)
  }
  return skills
}

/** The companion as a fighter (stage 6 plan, Task 4 "Produces"): a homunculus or a mercenary. */
export function companionCombatant(owner: Character, c: Homunculus | Mercenary, data: GameData): Combatant | undefined {
  return 'mercId' in c ? mercenaryCombatant(owner.id, c, data) : homunculusCombatant(owner.id, c, data)
}

/**
 * The companions that fight beside a living owner, standing in its row: a living homunculus with HP left, and its
 * mercenary. `ownerFighter` is the owner's fighter in this fight. Empty for an owner that is down.
 */
export function companionFighters(owner: Character, ownerFighter: Combatant, data: GameData): Combatant[] {
  if (ownerFighter.hp <= 0) return []
  const h = homunculusOf(owner)
  const m = mercenaryOf(owner)
  if (h === null && m === null) return []
  const row = reachOf(ownerFighter)
  const fighters: Combatant[] = []
  const hom = h !== null && h.alive && h.hp > 0 ? homunculusCombatant(owner.id, h, data) : undefined
  if (hom !== undefined) fighters.push({ ...hom, engageRangeCells: row })
  const merc = m !== null && m.hp > 0 ? mercenaryCombatant(owner.id, m, data) : undefined
  if (merc !== undefined) fighters.push({ ...merc, engageRangeCells: row })
  return fighters
}

/**
 * A companion fighter worked out again from its record (after its statuses changed): the fresh numbers with the
 * fight's statuses applied, as for a monster (fight/status-changes.ts). Undefined when the owner has no such
 * companion any more.
 */
export function rebuiltCompanion(draft: Draft, data: GameData, fighter: Combatant): Combatant | undefined {
  const owner = draft.state.characters[ownerKey(fighter.id)]
  if (owner === undefined) return undefined
  const h = fighter.kind === 'homunculus' ? homunculusOf(owner) : null
  const m = fighter.kind === 'mercenary' ? mercenaryOf(owner) : null
  const fresh = h !== null ? homunculusCombatant(owner.id, h, data) : m !== null ? mercenaryCombatant(owner.id, m, data) : undefined
  if (fresh === undefined) return undefined
  if (fighter.engageRangeCells !== undefined) fresh.engageRangeCells = fighter.engageRangeCells
  fresh.statuses = fighter.statuses
  applyStatusesToFighter(fresh)
  return fresh
}

/** The companion's HP and SP from the fight go back to its record (a homunculus only while it is alive). */
export function writeBackCompanion(draft: Draft, fighter: Combatant): void {
  const owner = draft.state.characters[ownerKey(fighter.id)]
  if (owner === undefined) return
  if (fighter.kind === 'homunculus') {
    const h = homunculusOf(owner)
    if (h === null || !h.alive || (h.hp === fighter.hp && h.sp === fighter.sp)) return
    const pools = homunculusMaxPools(h)
    putCharacter(draft, { ...owner, homunculus: { ...h, hp: clamp(fighter.hp, 0, pools.maxHp), sp: clamp(fighter.sp, 0, pools.maxSp) } })
  } else if (fighter.kind === 'mercenary') {
    const m = mercenaryOf(owner)
    if (m === null || (m.hp === fighter.hp && m.sp === fighter.sp)) return
    putCharacter(draft, { ...owner, mercenary: { ...m, hp: Math.max(fighter.hp, 0), sp: Math.max(fighter.sp, 0) } })
  }
}

/**
 * The companion died in a fight at `atMs`. A mercenary leaves (`onMercenaryDied`: −1 loyalty; replaced at the next
 * fight start when its owner's order has `autoRenew`). A homunculus is down until its owner's next town service;
 * its hunger ticks due up to its death are worked out first (they would have been had the time been cut there),
 * and none falls while it is down. Returns the events raised.
 */
function companionDied(draft: Draft, data: GameData, fighter: Combatant, atMs: number, events: GameEvent[] | null): void {
  const ownerId = ownerKey(fighter.id)
  if (fighter.kind === 'mercenary') {
    const left = onMercenaryDied(draft, data, ownerId, atMs)
    if (left !== null) events?.push(left)
    return
  }
  const run: UpkeepRun = { draft, data, toMs: atMs, events }
  const actor = homunculusActor(ownerId)
  for (let guard = 0; guard < tuning.maxUpkeepEventsPerCall; guard++) {
    const due = actor.dueAt(run)
    if (!(due <= atMs)) break
    actor.step(run, due)
  }
  const owner = draft.state.characters[ownerId]
  const h = owner === undefined ? null : homunculusOf(owner)
  if (owner === undefined || h === null || !h.alive) return
  putCharacter(draft, { ...owner, homunculus: { ...h, alive: false, hp: 0, sp: clamp(fighter.sp, 0, homunculusMaxPools(h).maxSp) } })
}

/**
 * After an action in which a member or a companion died or a member stood up again (`FightStep.companionsChanged`):
 * dead companions leave the fight (`companionDied`), companions whose owner is down leave it with what they have,
 * and the companions of members standing again come back, acting one attack motion later. The players list is
 * replaced by a new array (nothing iterating the old one sees a change). Monsters that went for a companion that
 * left look for another member as for a member who died.
 */
export function syncCompanions(draft: Draft, data: GameData, step: FightStep): void {
  const enc = step.enc
  const atMs = step.atMs
  let leaving: Combatant[] | null = null
  for (const fighter of enc.players) {
    if (!isCompanionFighter(fighter)) continue
    const owner = enc.players.find((player) => player.id === ownerKey(fighter.id))
    if (fighter.hp > 0 && owner !== undefined && owner.hp > 0) continue
    ;(leaving ??= []).push(fighter)
  }
  if (leaving !== null) {
    const gone = leaving
    enc.players = enc.players.filter((fighter) => !gone.includes(fighter))
    for (const fighter of gone) {
      delete enc.next[fighter.id]
      delete fighter.casting
      if (fighter.hp <= 0) {
        companionDied(draft, data, fighter, atMs, step.events)
      } else {
        writeBackCompanion(draft, fighter)
        onMemberDown(step, fighter.id)
      }
    }
  }
  for (const player of [...enc.players]) {
    if (player.kind !== 'player' || player.hp <= 0) continue
    const owner = draft.state.characters[player.id]
    if (owner === undefined) continue
    for (const joined of companionFighters(owner, player, data)) {
      if (enc.players.some((fighter) => fighter.id === joined.id)) continue
      enc.players.push(joined)
      if (canAttack(joined, data)) enc.next[joined.id] = firstActionAt(joined, atMs)
    }
  }
  countAttackers(enc, data, atMs)
}

/**
 * One tick of a rest of the owner's party: its companions regain HP and SP at the rest's plain rate (builder's call).
 * A homunculus's passives raise it as in the reference (`status_calc_regen_rate`, status.cpp:5346-5355): Adamantium Skin
 * HP regen × (100 + 5 × level) %, Brain Surgery SP regen × (100 + 3 × level) %.
 */
export function restCompanions(draft: Draft, data: GameData, owner: Character, tick: number): void {
  const share = tuning.sitRegenBasisPoints
  let changed: Character | null = null
  const h = homunculusOf(owner)
  const pools = h === null ? null : homunculusMaxPools(h)
  if (h !== null && pools !== null && h.alive && h.hp > 0 && (h.hp < pools.maxHp || h.sp < pools.maxSp)) {
    const hpPercent = 100 + 5 * (h.skills[HAMI_SKIN] ?? 0)
    const spPercent = 100 + 3 * (h.skills[HLIF_BRAIN] ?? 0)
    const hp = Math.min(h.hp + restGainOf(pools.maxHp, share, tick, hpPercent), pools.maxHp)
    const sp = Math.min(h.sp + restGainOf(pools.maxSp, share, tick, spPercent), pools.maxSp)
    changed = { ...owner, homunculus: { ...h, hp, sp } }
  }
  const m = mercenaryOf(owner)
  const row = m === null ? undefined : data.mercenary(m.mercId)
  if (m !== null && row !== undefined && m.hp > 0 && (m.hp < row.hp || m.sp < row.sp)) {
    const hp = Math.min(m.hp + restGainOf(row.hp, share, tick), row.hp)
    const sp = Math.min(m.sp + restGainOf(row.sp, share, tick), row.sp)
    changed = { ...(changed ?? owner), mercenary: { ...m, hp, sp } }
  }
  if (changed !== null) putCharacter(draft, changed)
}

/** The same sum as `restGain` (rules/rest.ts): the ticks of a rest add up to exactly `max × share × ticks`. */
function restGainOf(max: number, basisPoints: number, tick: number, percent = 100): number {
  if (tick < 1) return 0
  const rate = basisPoints * percent
  return Math.floor((max * rate * tick) / 1_000_000) - Math.floor((max * rate * (tick - 1)) / 1_000_000)
}

/**
 * The town's service (engine/trips.ts) heals the owner's companions fully, and a homunculus that died stands up
 * there (builder's call, stage 6 plan Task 5), its hunger ticks starting again one delay later. Returns true when a
 * homunculus came back (its upkeep has ticks again).
 */
export function healCompanionsInTown(draft: Draft, data: GameData, owner: Character, atMs: number): boolean {
  let changed: Character | null = null
  let revived = false
  const h = homunculusOf(owner)
  const row = h === null ? undefined : homunculusRow(data, h.kind)
  const pools = h === null ? null : homunculusMaxPools(h)
  if (h !== null && pools !== null && row !== undefined && (!h.alive || h.hp < pools.maxHp || h.sp < pools.maxSp)) {
    revived = !h.alive
    const nextHungerAtMs = h.alive ? h.nextHungerAtMs : atMs + Math.max(row.hungryDelay, 1)
    changed = { ...owner, homunculus: { ...h, alive: true, hp: pools.maxHp, sp: pools.maxSp, nextHungerAtMs } }
  }
  const m = mercenaryOf(owner)
  const mercRow = m === null ? undefined : data.mercenary(m.mercId)
  if (m !== null && mercRow !== undefined && (m.hp < mercRow.hp || m.sp < mercRow.sp)) {
    changed = { ...(changed ?? owner), mercenary: { ...m, hp: mercRow.hp, sp: mercRow.sp } }
  }
  if (changed !== null) putCharacter(draft, changed)
  return revived
}

/**
 * The owner's dead homunculus standing up at `atMs` (Resurrect Homunculus, `hom_ressurect` → `status_revive`,
 * homunculus.cpp:1288-1330, status.cpp:1983-2013): HP `max HP × percent / 100`, at least 1; SP as it was; its hunger
 * ticks start again one delay later, as after a town service. Null when it has none, it is alive or its kind is gone.
 */
export function revivedHomunculus(owner: Character, data: GameData, hpPercent: number, atMs: number): Homunculus | null {
  const h = homunculusOf(owner)
  const row = h === null ? undefined : homunculusRow(data, h.kind)
  if (h === null || row === undefined || h.alive) return null
  const { maxHp } = homunculusMaxPools(h)
  const hp = clamp(Math.trunc((maxHp * hpPercent) / 100), hpPercent > 0 ? 1 : 0, maxHp)
  return { ...h, alive: true, hp, nextHungerAtMs: atMs + Math.max(row.hungryDelay, 1) }
}

/**
 * Base exp for a homunculus (`hom_gainexp`, homunculus.cpp:704-746, Pre-Renewal): nothing at level 99 (its exp
 * stays 0); otherwise added, and when it reaches the next level's exp the homunculus levels up while it has MORE
 * than that (`while (exp > exp_next)`: exactly the amount waits for more), each level taking its exp, and it is worked
 * out again with full HP and SP (`status_percent_heal(hd, 100, 100)`), even when no level came. `healed` says so.
 */
export function gainHomunculusExp(h: Homunculus, exp: number, data: GameData, rng: Rng): { homunculus: Homunculus; healed: boolean } {
  const table = data.homunculus.expTable.exp
  const nextOf = (level: number): number => (level >= HOMUNCULUS_MAX_LEVEL ? 0 : (table[level - 1] ?? 0))
  // ref: src/map/homunculus.cpp:718-724
  if (nextOf(h.level) === 0) return { homunculus: h.exp === 0 ? h : { ...h, exp: 0 }, healed: false }
  let current: Homunculus = { ...h, exp: h.exp + exp }
  // ref: src/map/homunculus.cpp:728-731
  if (current.exp < nextOf(current.level)) return { homunculus: current, healed: false }
  // ref: src/map/homunculus.cpp:734-739, 507-519 (`hom.exp -= hd->exp_next`)
  for (let next = nextOf(current.level); next > 0 && current.exp > next; next = nextOf(current.level)) {
    current = { ...levelUpHomunculus(current, data, rng), exp: current.exp - next }
  }
  // ref: src/map/homunculus.cpp:741-742
  if (nextOf(current.level) === 0) current = { ...current, exp: 0 }
  // ref: src/map/homunculus.cpp:744-745
  const pools = homunculusMaxPools(current)
  return { homunculus: { ...current, hp: pools.maxHp, sp: pools.maxSp }, healed: true }
}

/**
 * Pays the homunculi their exp of a kill (`hom_gainexp(base_exp)` for an `MDLF_HOMUN` entry of the damage log,
 * mob.cpp:3205-3206): `shares` is owner id to the base exp of its homunculus's entry. A homunculus that is down gets
 * nothing. One that levels up or reaches its next level is worked out again in the fight with full HP and SP.
 */
export function payHomunculusExp(draft: Draft, data: GameData, step: FightStep, shares: Readonly<Record<CharacterId, number>>): void {
  for (const [ownerId, base] of Object.entries(shares)) {
    const owner = draft.state.characters[ownerId]
    const h = owner === undefined ? null : homunculusOf(owner)
    if (owner === undefined || h === null || !h.alive || base <= 0) continue
    const fighter = step.enc.players.find((player) => player.id === homunculusFighterId(ownerId))
    // The fight holds its true HP and SP; the record follows before it is changed.
    const current: Homunculus = fighter === undefined || fighter.hp <= 0 ? h : { ...h, hp: fighter.hp, sp: fighter.sp }
    const gained = gainHomunculusExp(current, base, data, step.rng)
    putCharacter(draft, { ...owner, homunculus: gained.homunculus })
    step.events?.push({ kind: 'homunculusExp', atMs: step.atMs, characterId: ownerId, exp: base, level: gained.homunculus.level })
    if (!gained.healed || fighter === undefined || fighter.hp <= 0) continue
    const fresh = homunculusCombatant(ownerId, gained.homunculus, data)
    if (fresh === undefined) continue
    if (fighter.engageRangeCells !== undefined) fresh.engageRangeCells = fighter.engageRangeCells
    fresh.statuses = fighter.statuses
    applyStatusesToFighter(fresh)
    overwrite(fighter, fresh)
    fighter.hp = fighter.maxHp
    fighter.sp = fighter.maxSp
    countAttackers(step.enc, data, step.atMs)
  }
}

/**
 * The character with its companions at full HP and SP (a homunculus that is down stays down): how a background
 * party's sample (background/measure.ts) starts, as its members do.
 */
export function withFullCompanions(character: Character, data: GameData): Character {
  const h = homunculusOf(character)
  const m = mercenaryOf(character)
  if (h === null && m === null) return character
  let full = character
  const pools = h === null ? null : homunculusMaxPools(h)
  if (h !== null && pools !== null && h.alive && (h.hp !== pools.maxHp || h.sp !== pools.maxSp)) full = { ...full, homunculus: { ...h, hp: pools.maxHp, sp: pools.maxSp } }
  const row = m === null ? undefined : data.mercenary(m.mercId)
  if (m !== null && row !== undefined && (m.hp !== row.hp || m.sp !== row.sp)) full = { ...full, mercenary: { ...m, hp: row.hp, sp: row.sp } }
  return full
}
