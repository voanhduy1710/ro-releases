import type { MobSkill, MobSkillCondition, MobSkillState, MobSkillStatus, Skill } from '@ro-idle/game-data'
import { monsterCombatant } from '../combat/monster.ts'
import { inReach, inReachAt } from '../fight/approach.ts'
import { reportDeath } from '../fight/damage.ts'
import { endStatuses, refit } from '../fight/status-changes.ts'
import { countAttackers, pickTarget, targetOf } from '../fight/targeting.ts'
import { initialTarget } from '../fight/monster-target.ts'
import type { FightStep } from '../fight/world.ts'
import type { GameData } from '../data/game-data.ts'
import type { Combatant, Encounter, PendingCast } from '../state/types.ts'
import { hasStatus, statusBlocks } from '../statuses/engine.ts'
import { statusEntry, type IncomingHit } from '../statuses/registry.ts'
import { tuning } from '../tuning.ts'
import { disableSkill, runSkillHandler, skillDisabled } from './failure.ts'
import { canBeSeen } from './hiding.ts'
import { skillHandler, type SkillContext, type SkillHandler } from './registry.ts'
import { skillLevel } from './level.ts'

/**
 * Monster skills (stage 5 Task 12): the skill lines of `mob-skills.json` tried the way `mobskill_use` does
 * (reference/src/map/mob.cpp:4275-4503), casts with the line's own cast time, the line delays of `mobskill_delay`
 * (mob.cpp:4228-4268), the hit events of `mobskill_event` (mob.cpp:4506-4533), and the monsters that join or leave a
 * fight. A monster casts a player's skill through that skill's own handler; the NPC_* skills and the monster's
 * Teleport are in a registry of their own (`registerMonsterSkill`), so a player can never learn them.
 */

/** `MOB_SKILL_INTERVAL` (mob.hpp): a monster looks at its skill lines once a second (mob.cpp:1884). */
export const MOB_SKILL_INTERVAL = 1000

const monsterOnly = new Map<number, SkillHandler>()

/** A skill only monsters use (NPC_*, a monster's Teleport). Players never see these. */
export function registerMonsterSkill(skillId: number, handler: SkillHandler): void {
  monsterOnly.set(skillId, handler)
}

/** The handler a monster casts a skill with: its own, else the player skill's. */
export function monsterSkillHandler(skillId: number): SkillHandler | undefined {
  return monsterOnly.get(skillId) ?? skillHandler(skillId)
}

/** True when a monster can really use this skill in this version. */
export function hasMonsterSkill(skillId: number): boolean {
  return monsterSkillHandler(skillId) !== undefined
}

const clamped = new Map<string, Skill>()
/**
 * The skill as seen at `level`, so that `values[level - 1]` reads what the reference's `skill_get` macros read
 * (skill_get_lv, skill.cpp:161-173, via `skillLevel`): the stored value up to the server's 13 levels, extrapolated
 * above them; an array shorter than that (a test fixture) repeats its last value. The level itself is kept for the
 * formulas, which read the line's level (mob.cpp:6513 keeps it up to `mob_max_skilllvl`).
 */
export function skillAtLevel(skill: Skill, level: number): Skill {
  if (skill.maxLevel < 1 || !Object.values(skill).some((value) => isLevelArray(value) && value.length < level)) return skill
  const key = `${skill.id}:${level}`
  let view = clamped.get(key)
  if (view === undefined) {
    const copy: Record<string, unknown> = { ...skill }
    for (const [name, value] of Object.entries(skill)) {
      if (isLevelArray(value) && value.length > 0 && value.length < level) {
        copy[name] = Array.from({ length: level }, (_, index) => skillLevel(value as number[], index + 1) ?? value[value.length - 1])
      }
    }
    view = copy as Skill
    clamped.set(key, view)
  }
  return view
}

function isLevelArray(value: unknown): value is readonly (number | string)[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'number' || typeof entry === 'string')
}

/**
 * How far a monster's skill reaches (`skill_get_range2`, skill.cpp:330-372): a negative range counts as its size
 * (`skillrange_from_weapon: 0`), never above 14 for the server, and a range of 0 reaches 9 cells for a non-player.
 */
export function monsterSkillReach(skill: Skill, level: number): number {
  const listed = skillAtLevel(skill, level).range[level - 1] ?? 0
  const range = Math.min(Math.abs(listed), 14)
  return range === 0 ? 9 : range
}

function mobOf(data: GameData, fighter: Combatant) {
  return fighter.mobId === null ? undefined : data.mob(fighter.mobId)
}

/** The game time of the monster's first swing once it reaches its target; null when it never will. */
function attackFromMs(enc: Encounter, monster: Combatant, data: GameData): number | null {
  const at = inReachAt(enc, monster, monster.attackRangeCells, data)
  return at === null ? null : at + monster.attackMotionMs
}

function chasing(step: FightStep, monster: Combatant): boolean {
  const from = attackFromMs(step.enc, monster, step.data)
  return from === null ? !inReach(step.enc, monster, monster.attackRangeCells, step.atMs, step.data) : step.atMs < from
}

/**
 * The skill state (`md->state.skillstate`): attacking within reach, chasing before. A monster with the `angry`
 * behaviour is `angry` / `follow` until it is first hurt by a player (`state.aggressive`, mob.cpp:1925-1930).
 */
function skillState(step: FightStep, monster: Combatant): MobSkillState {
  const mob = mobOf(step.data, monster)
  const calm = mob?.behavior.angry === true && Object.keys(step.enc.damageBy[monster.id] ?? {}).length === 0
  if (chasing(step, monster)) return calm ? 'follow' : 'chase'
  return calm ? 'angry' : 'attack'
}

/** mob.cpp:4310-4317: the line's state, `any` but dead, `anyTarget` with a target (not looting). */
function stateMatches(line: MobSkillState, state: MobSkillState, hasTarget: boolean): boolean {
  return line === state || line === 'any' || (line === 'anyTarget' && hasTarget && state !== 'loot')
}

/** The reference's status for each condition name (mob.cpp:6430-6447); `anyBad` is SC_COMMON_MIN..MAX (status.hpp:237-250). */
const CONDITION_STATUS: Record<Exclude<MobSkillStatus, 'anyBad'>, string> = {
  stone: 'Stone', freeze: 'Freeze', stun: 'Stun', sleep: 'Sleep', poison: 'Poison', curse: 'Curse', silence: 'Silence',
  confusion: 'Confusion', blind: 'Blind', hiding: 'Hiding', sight: 'Sight'
}
const COMMON_AILMENTS = ['Stone', 'Freeze', 'Stun', 'Sleep', 'Poison', 'Curse', 'Silence', 'Confusion', 'Blind', 'Bleeding', 'Dpoison', 'StoneWait']

function hasConditionStatus(fighter: Combatant, status: MobSkillStatus): boolean {
  return status === 'anyBad' ? COMMON_AILMENTS.some((name) => hasStatus(fighter, name)) : hasStatus(fighter, CONDITION_STATUS[status])
}

/** `get_percentage`: whole percent of HP left. */
function hpPercent(fighter: Combatant): number {
  return fighter.maxHp <= 0 ? 0 : Math.trunc((fighter.hp * 100) / fighter.maxHp)
}

function friendsOf(enc: Encounter, monster: Combatant): Combatant[] {
  return enc.monsters.filter((other) => other !== monster && other.hp > 0)
}

function slavesOf(enc: Encounter, master: Combatant): Combatant[] {
  return enc.monsters.filter((other) => other.masterId === master.id && other.hp > 0)
}

function masterOf(enc: Encounter, monster: Combatant): Combatant | undefined {
  return monster.masterId === undefined ? undefined : enc.monsters.find((other) => other.id === monster.masterId && other.hp > 0)
}

/** What happened to the monster, for the lines that wait for it (`mobskill_event`, mob.cpp:4506-4533). */
export type MonsterEvent =
  | { kind: 'spawn' }
  | { kind: 'castTargeted' }
  /** A hit that connected: `range` is BF_SHORT / BF_LONG (not magic) / anything else (mob.cpp:4519-4526). */
  | { kind: 'hit'; range: 'melee' | 'ranged' | 'other'; damage: number }
  /** A skill was used on it (battle.cpp:352-353, skill.cpp:4608, 7599). */
  | { kind: 'skill'; skillId: number; damage: number; ground: boolean }

type Found = { friend?: Combatant }

/** Whether a line's condition holds (mob.cpp:4319-4389). Returns what the condition found, null when it fails. */
export function conditionHolds(step: FightStep, monster: Combatant, condition: MobSkillCondition, event: MonsterEvent | null): Found | null {
  const { enc } = step
  if (event !== null) {
    switch (condition.kind) {
      case 'onSpawn': return event.kind === 'spawn' ? {} : null
      case 'castTargeted': return event.kind === 'castTargeted' ? {} : null
      case 'meleeAttacked': return event.kind === 'hit' && event.range === 'melee' ? {} : null
      case 'rangedAttacked': return event.kind === 'hit' && event.range === 'ranged' ? {} : null
      case 'skillUsedOnIt': return event.kind === 'skill' && (condition.skillId === null || condition.skillId === event.skillId) ? {} : null
      case 'groundAttacked': return event.kind === 'skill' && event.ground && event.damage > 0 ? {} : null
      case 'damagedMoreThan': return event.kind === 'hit' && event.damage > condition.damage ? {} : null
      default: return null
    }
  }
  switch (condition.kind) {
    case 'always': return {}
    case 'hpBelow': return hpPercent(monster) <= condition.percent ? {} : null
    case 'hpBetween': {
      const percent = hpPercent(monster)
      return percent >= condition.minPercent && percent <= condition.maxPercent ? {} : null
    }
    // mob.cpp:4342-4350: with no status at all, neither "on" nor "off" holds.
    case 'hasStatus': return Object.keys(monster.statuses).length > 0 && hasConditionStatus(monster, condition.status) ? {} : null
    case 'lacksStatus': return Object.keys(monster.statuses).length > 0 && !hasConditionStatus(monster, condition.status) ? {} : null
    // mob.cpp:4088-4126: the first friend (not itself) whose HP is in the range.
    case 'friendHpBelow': {
      const friend = friendsOf(enc, monster).find((other) => hpPercent(other) <= condition.percent)
      return friend === undefined ? null : { friend }
    }
    case 'friendHpBetween': {
      const friend = friendsOf(enc, monster).find((other) => hpPercent(other) >= condition.minPercent && hpPercent(other) <= condition.maxPercent)
      return friend === undefined ? null : { friend }
    }
    // mob.cpp:4172-4203: the last friend found wins.
    case 'friendHasStatus':
    case 'friendLacksStatus': {
      const wanted = condition.kind === 'friendHasStatus'
      const friend = friendsOf(enc, monster).filter((other) => hasConditionStatus(other, condition.status) === wanted).at(-1)
      return friend === undefined ? null : { friend }
    }
    case 'slavesFewerThan': return slavesOf(enc, monster).length < condition.count ? {} : null
    case 'slavesAtMost': return slavesOf(enc, monster).length <= condition.count ? {} : null
    case 'attackersMoreThan': return monster.attackersCount > condition.count ? {} : null
    case 'attackersAtLeast': return monster.attackersCount >= condition.count ? {} : null
    case 'afterOwnSkill': return monster.lastSkillId !== undefined && (condition.skillId === null || monster.lastSkillId === condition.skillId) ? {} : null
    // mob.cpp:4130-4140: strictly below.
    case 'masterHpBelow': {
      const master = masterOf(enc, monster)
      return master !== undefined && hpPercent(master) < condition.percent ? { friend: master } : null
    }
    case 'masterAttacked': {
      const master = masterOf(enc, monster)
      return master !== undefined && master.attackersCount > 0 ? {} : null
    }
    case 'mobsNearbyMoreThan': return friendsOf(enc, monster).length > condition.count ? {} : null
    // Plan default (tuning.rudeAttackedNeverFires): nobody attacks a monster it cannot reach in a fight with no map.
    case 'rudeAttacked': return tuning.rudeAttackedNeverFires ? null : {}
    default: return null
  }
}

function fighterById(enc: Encounter, id: string): Combatant | undefined {
  return enc.monsters.find((f) => f.id === id) ?? enc.players.find((f) => f.id === id)
}

function enemiesOf(enc: Encounter, monster: Combatant): Combatant[] {
  return (enc.monsters.includes(monster) ? enc.players : enc.monsters).filter((f) => f.hp > 0)
}

/**
 * The monster's target for its skills: the member it fights (`md->target_id`, mob.cpp:4402-4407 and 4433-4438), as
 * for its attacks (`pickTarget`). While that one is hidden the first member it can see; nobody when it has lost its
 * target. A caster of the players' side has no such target and takes the first enemy it can see.
 *
 * Wink of Charm only stops a monster's attacks on the charmer (unit_can_attack, unit.cpp:3394-3395, called at
 * unit.cpp:2932 and 3227); the target search and skill use do not check it, so a charmed monster's skill lines still
 * go at the charmer.
 */
function skillTargetOf(enc: Encounter, monster: Combatant, data: GameData): Combatant | null {
  if (enc.monsters.includes(monster)) {
    const target = targetOf(enc, monster)
    if (target === null || canBeSeen(monster, target, false, data)) return target
  }
  return enemiesOf(enc, monster).find((f) => canBeSeen(monster, f, false, data)) ?? null
}

/** Whom the line goes at (mob.cpp:4400-4478); null when nobody fits. */
function lineTarget(step: FightStep, monster: Combatant, line: MobSkill, skill: Skill, found: Found): Combatant | null {
  const { enc, data } = step
  switch (line.target.kind) {
    case 'target': return skillTargetOf(enc, monster, data)
    // battle_getenemy: a random enemy within the skill's reach.
    case 'randomEnemy': {
      const reach = monsterSkillReach(skill, line.level)
      const near = enemiesOf(enc, monster).filter((f) => canBeSeen(monster, f, false, data) && inReach(enc, monster, reach, step.atMs, data))
      return near.length === 0 ? null : near[step.rng.int(0, near.length - 1)]!
    }
    case 'master': return masterOf(enc, monster) ?? found.friend ?? monster
    case 'friend': return found.friend ?? monster
    case 'area': return line.target.around === 'target' ? skillTargetOf(enc, monster, data) : monster
    default: return monster
  }
}

/** status_check_skilluse (status.cpp:2192-2201, pre-renewal): Loki's Veil stops every skill but Adaptation. */
function blockedFromCasting(monster: Combatant, data: GameData): boolean {
  return hasStatus(monster, 'Silence') || hasStatus(monster, 'Rokisweil') || statusBlocks(monster, data, 'NoCast')
}

/** The monster's skill lines it can use: those of skills this version has. */
function linesOf(data: GameData, monster: Combatant): readonly MobSkill[] {
  const mob = mobOf(data, monster)
  if (mob === undefined || mob.behavior.noCast) return []
  return data.mobSkills(mob.id)
}

/**
 * One pass over the lines (mobskill_use, mob.cpp:4300-4503): a line waiting for its delay or for another state is
 * passed over; then the rate is rolled, then the condition is checked. The first line that holds is used; when it
 * cannot be used (no target, out of reach, the skill refused), the pass stops there. True when a skill was begun.
 */
export function tryMonsterLines(step: FightStep, monster: Combatant, lines: readonly MobSkill[], event: MonsterEvent | null): boolean {
  if (monster.casting !== undefined || monster.hp <= 0 || lines.length === 0 || blockedFromCasting(monster, step.data)) return false
  const state: MobSkillState = event?.kind === 'spawn' ? 'idle' : skillState(step, monster)
  const hasTarget = pickTarget(step.enc, monster, step.data) !== null
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    if (!hasMonsterSkill(line.skillId)) continue
    if ((monster.skillDelays?.[index] ?? 0) > step.atMs) continue
    if (!stateMatches(line.state, state, hasTarget)) continue
    if (step.rng.int(0, 9999) > line.rate) continue
    const found = conditionHolds(step, monster, line.condition, event)
    if (found === null) continue
    return beginMonsterSkill(step, monster, line, index, found, event === null || event.kind === 'spawn')
  }
  return false
}

function beginMonsterSkill(step: FightStep, monster: Combatant, line: MobSkill, index: number, found: Found, inline: boolean): boolean {
  const { enc, data } = step
  const listed = data.skill(line.skillId)
  const handler = monsterSkillHandler(line.skillId)
  if (listed === undefined || handler === undefined || skillDisabled(enc, line.skillId)) return false
  const skill = skillAtLevel(listed, line.level)
  const target = lineTarget(step, monster, line, skill, found)
  if (target === null || target.hp <= 0) return false
  const enemy = !enc.monsters.includes(target)
  if (enemy && !canBeSeen(monster, target, (skill.splashArea[line.level - 1] ?? 0) !== 0 || skill.unit !== null, data)) return false
  if (enemy && !inReach(enc, monster, monsterSkillReach(listed, line.level), step.atMs, data)) return false
  try {
    if (handler.usableOn?.(monster, target, enc, line.level) === false) return false
  } catch {
    disableSkill(step, line.skillId)
    return false
  }
  monster.lastSkillId = line.skillId
  const cast: PendingCast = { skillId: line.skillId, level: line.level, targetId: target.id, startedAtMs: step.atMs, interruptible: line.interruptible, line: index }
  if (line.castTime > 0 || !inline) {
    monster.casting = cast
    step.enc.next[monster.id] = step.atMs + Math.max(line.castTime, 0)
    if (line.castTime > 0) {
      step.events?.push({ kind: 'castStart', atMs: step.atMs, partyId: step.partyId, sourceId: monster.id, targetId: target.id, skillId: line.skillId, level: line.level, castMs: line.castTime })
    }
    return true
  }
  landMonsterSkill(step, monster, cast)
  return true
}

let usingLine: { casterId: string; params: readonly number[] } | null = null

/** The parameters of the skill line being used (`md->db->skill[md->skill_idx]->val`): summon ids, an emotion. */
export function lineParams(ctx: SkillContext): readonly number[] {
  return usingLine !== null && usingLine.casterId === ctx.caster.id ? usingLine.params : []
}

/** Runs a monster skill's handler with its line's parameters known (tests pass them in). */
export function useMonsterSkill(ctx: SkillContext, handler: SkillHandler, params: readonly number[]): void {
  const before = usingLine
  usingLine = { casterId: ctx.caster.id, params }
  try { handler.use(ctx) } finally { usingLine = before }
}

/** A context for a monster's use of a skill; tests build one the same way. */
export function monsterSkillContext(step: FightStep, caster: Combatant, target: Combatant | null, skill: Skill, level: number): SkillContext {
  return {
    enc: step.enc, data: step.data, rng: step.rng, caster, target, skill: skillAtLevel(skill, level), level, nowMs: step.atMs,
    emit: (event) => step.events?.push(event), step
  }
}

/** The skill takes effect (`skill_castend_id` for a monster: no cost, mob.cpp skill lines carry none). */
function landMonsterSkill(step: FightStep, monster: Combatant, cast: PendingCast): void {
  const { enc, data } = step
  const listed = data.skill(cast.skillId)
  const handler = monsterSkillHandler(cast.skillId)
  const target = cast.targetId === monster.id ? monster : fighterById(enc, cast.targetId)
  if (listed === undefined || handler === undefined || target === undefined || target.hp <= 0 || blockedFromCasting(monster, data)) {
    step.events?.push({ kind: 'castCancel', atMs: step.atMs, partyId: step.partyId, sourceId: monster.id, skillId: cast.skillId })
    afterMonsterCast(step, monster, cast)
    return
  }
  // skill_castend_id_check (skill.cpp:4828): an attack skill on an enemy in Fog Wall fails 75% of the time.
  if (listed.targetType === 'Attack' && enc.players.includes(target) && hasStatus(target, 'Fogwall') && step.rng.int(0, 99) < 75) {
    step.events?.push({ kind: 'castCancel', atMs: step.atMs, partyId: step.partyId, sourceId: monster.id, skillId: cast.skillId })
    afterMonsterCast(step, monster, cast)
    return
  }
  step.events?.push({ kind: 'skillUsed', atMs: step.atMs, partyId: step.partyId, sourceId: monster.id, targetId: target.id, skillId: cast.skillId, level: cast.level, hp: monster.hp, sp: monster.sp })
  const ctx = monsterSkillContext(step, monster, target, listed, cast.level)
  const line = cast.line === undefined ? undefined : linesOf(data, monster)[cast.line]
  const mobBefore = monster.mobId
  runSkillHandler(step, monster, cast.skillId, () => useMonsterSkill(ctx, handler, line?.skillId === cast.skillId ? line.params : []))
  // skill.cpp:4608: a skill that does no damage tells a monster it was used on it.
  if (target !== monster && target.kind === 'monster' && listed.damageFlags.includes('NoDamage')) monsterEvent(step, target, { kind: 'skill', skillId: listed.id, damage: 0, ground: false })
  afterMonsterCast(step, monster, cast, monster.mobId !== mobBefore)
}

/**
 * After the cast ends or is broken (`mob_set_delay`, mob.cpp:4545-4555): the line delays of `mobskill_delay`, and
 * the monster acts again one attack delay later (`unit_set_attackdelay` for a monster).
 */
function afterMonsterCast(step: FightStep, monster: Combatant, cast: PendingCast, changed = false): void {
  // mob_class_change (mob.cpp:3856-3858) clears every line delay: a Metamorphosis sets none of the new mob's.
  if (!changed) setLineDelays(step, monster, cast)
  if (monster.hp <= 0 || !step.enc.monsters.includes(monster)) return
  // status.cpp:10835-10840: Keeping and Barrier hold the monster's next action until they end.
  let at = step.atMs + Math.max(monster.attackDelayMs, 1)
  for (const name of ['Keeping', 'Barrier']) at = Math.max(at, statusEntry(monster.statuses, name)?.[1].endsAtMs ?? 0)
  step.enc.next[monster.id] = nextTurnAt(step, monster, at)
}

/**
 * mob.cpp:4228-4268: the delay of the first line of the same skill whose state matches now, set on every line of
 * that skill.
 */
function setLineDelays(step: FightStep, monster: Combatant, cast: PendingCast): void {
  if (cast.line === undefined) return
  const lines = linesOf(step.data, monster)
  const state = skillState(step, monster)
  const hasTarget = pickTarget(step.enc, monster, step.data) !== null
  const delay = lines.find((line) => line.skillId === cast.skillId && stateMatches(line.state, state, hasTarget))?.delay ?? 0
  const delays: Record<number, number> = { ...monster.skillDelays }
  lines.forEach((line, index) => { if (line.skillId === cast.skillId) delays[index] = step.atMs + delay })
  monster.skillDelays = delays
}

/** While chasing, the monster looks at its lines every second until it can swing at its target. */
function nextTurnAt(step: FightStep, monster: Combatant, otherwise: number): number {
  if (!chasing(step, monster)) return otherwise
  const swing = attackFromMs(step.enc, monster, step.data) ?? Infinity
  const check = (monster.skillCheckAtMs ?? step.atMs) + MOB_SKILL_INTERVAL
  return Math.max(step.atMs + 1, Math.min(swing, check, otherwise))
}

/** Most skill checks one turn makes up for: a monster idle for longer looks once per second it missed, up to this. */
const MAX_CHECKS_PER_TURN = 10

/**
 * The monster's turn (`chooseMonsterSkill`): a cast in progress lands; else, once a second, its lines are tried.
 * True when the turn is taken (a skill, or still walking up); false lets it make its normal attack.
 */
export function monsterTurn(step: FightStep, monster: Combatant): boolean {
  if (monster.casting !== undefined) {
    const cast = monster.casting
    delete monster.casting
    landMonsterSkill(step, monster, cast)
    return true
  }
  const lines = linesOf(step.data, monster)
  const walking = chasing(step, monster)
  if (lines.length > 0) {
    if (monster.skillCheckAtMs === undefined) {
      monster.skillCheckAtMs = step.atMs - MOB_SKILL_INTERVAL
      // mob.cpp:1222: the spawn event, the moment the monster comes into the fight.
      if (tryMonsterLines(step, monster, lines, { kind: 'spawn' })) return true
    }
    const due = Math.floor((step.atMs - monster.skillCheckAtMs) / MOB_SKILL_INTERVAL)
    if (due > 0) {
      monster.skillCheckAtMs = due > MAX_CHECKS_PER_TURN ? step.atMs : monster.skillCheckAtMs + due * MOB_SKILL_INTERVAL
      for (let check = 0; check < Math.min(due, MAX_CHECKS_PER_TURN); check++) if (tryMonsterLines(step, monster, lines, null)) return true
    }
  }
  // A monster with no chase lines keeps the schedule the fight gave it.
  if (!walking || !hasChaseLines(lines)) return false
  step.enc.next[monster.id] = nextTurnAt(step, monster, Infinity)
  return true
}

/**
 * A monster that starts its fight walking up wakes up early to look at its chase lines; one with none keeps the
 * schedule it has (`startEncounter`).
 */
export function firstMonsterTurnAt(monster: Combatant, data: GameData, startMs: number, swingAt: number): number {
  return hasChaseLines(linesOf(data, monster)) ? Math.min(swingAt, startMs) : swingAt
}

/** Lines a walking monster can use, so it looks at them every second while it walks up. */
function hasChaseLines(lines: readonly MobSkill[]): boolean {
  return lines.some((line) => hasMonsterSkill(line.skillId) && (line.state === 'chase' || line.state === 'follow' || line.state === 'any' || line.state === 'anyTarget'))
}

/** Something happened to the monster: the lines that wait for it are tried (`mobskill_event`). */
export function monsterEvent(step: FightStep, monster: Combatant, event: MonsterEvent): boolean {
  if (monster.kind !== 'monster' || monster.hp <= 0 || !step.enc.monsters.includes(monster)) return false
  return tryMonsterLines(step, monster, linesOf(step.data, monster), event)
}

/** battle.cpp:345-354: a hit that connected on a living monster from someone else. */
export function monsterHit(step: FightStep, source: Combatant, target: Combatant, hit: IncomingHit, taken: number): void {
  if (target.kind !== 'monster' || target.hp <= 0 || source === target || taken <= 0) return
  const range = !hit.ranged ? 'melee' : hit.kind === 'magic' ? 'other' : 'ranged'
  monsterEvent(step, target, { kind: 'hit', range, damage: taken })
  if (hit.skillId !== null) {
    const skill = step.data.skill(hit.skillId)
    monsterEvent(step, target, { kind: 'skill', skillId: hit.skillId, damage: taken, ground: skill?.targetType === 'Ground' })
  }
}

/** The monster's cast was broken by a hit (`unit_skillcastcancel` → `mob_set_delay`, mob.cpp:4545-4555). */
export function monsterCastBroken(step: FightStep, monster: Combatant, cast: PendingCast): void {
  afterMonsterCast(step, monster, cast)
}

// --- Monsters that join or leave --------------------------------------------------------------------------------

/** A new monster comes into the fight at `step.atMs` (`mob_summonslave`, mob.cpp:3944-4040). */
export function joinMonster(step: FightStep, mobId: number, masterId: string | null, skillId: number): Combatant | null {
  const { enc, data } = step
  const mob = data.mob(mobId)
  if (mob === undefined) return null
  // Ids are never reused: a monster that left still has its damage records (and may be some cast's target).
  let serial = 0
  for (const id of [...enc.monsters.map((other) => other.id), ...Object.keys(enc.damageBy), ...Object.keys(enc.tankedBy)]) {
    const number = /^m(\d+)$/.exec(id)
    if (number !== null) serial = Math.max(serial, Number(number[1]))
  }
  const fighter = monsterCombatant(mob, `m${serial + 1}`)
  if (masterId !== null) fighter.masterId = masterId
  // Stage 4 targeting (fight/monster-target.ts): a slave locks on to its master's target (mob.cpp:1585-1600);
  // anything else picks one as a monster that joined by itself.
  const master = masterId === null ? undefined : enc.monsters.find((other) => other.id === masterId)
  fighter.targetId = master?.targetId !== undefined && master.targetId !== null ? master.targetId : initialTarget(fighter, enc, step.rng, 'joined')
  enc.monsters.push(fighter)
  enc.damageBy[fighter.id] = {}
  enc.tankedBy[fighter.id] = {}
  const swing = attackFromMs(enc, fighter, data)
  if (swing !== null && mob.behavior.canAttack) enc.next[fighter.id] = Math.max(step.atMs, swing)
  // Like a monster at fight start (fight/encounter.ts), one that cannot attack gets no turns: every such mob's lines
  // in the data are idle-state, which never fire in a fight.
  step.events?.push({ kind: 'monsterJoined', atMs: step.atMs, partyId: step.partyId, combatantId: fighter.id, mobId, arrivesAtMs: step.atMs, why: 'summon', ...(masterId === null ? {} : { masterId }), skillId })
  countAttackers(enc, data)
  return fighter
}

/** The monster leaves the fight: no exp and no drops (`unit_warp`, the master's slaves with it, mob.cpp:3891). */
export function removeMonster(step: FightStep, monster: Combatant, reason: 'teleport' | 'masterDied' | 'suicide'): void {
  const { enc } = step
  const at = enc.monsters.indexOf(monster)
  if (at < 0) return
  enc.monsters.splice(at, 1)
  delete enc.next[monster.id]
  delete monster.casting
  step.events?.push({ kind: 'monsterLeft', atMs: step.atMs, partyId: step.partyId, id: monster.id, reason })
  if (reason === 'teleport') for (const slave of slavesOf(enc, monster)) removeMonster(step, slave, reason)
  countAttackers(enc, step.data)
}

/**
 * The master died (`mob_deleteslave`, mob.cpp:2639-2662): its slaves die with it. Plan default: one a party member
 * hurt dies and gives its exp and drops; one nobody touched leaves with nothing.
 */
export function monsterDied(step: FightStep, monster: Combatant): void {
  if (monster.kind !== 'monster') return
  for (const slave of slavesOf(step.enc, monster)) {
    if (Object.keys(step.enc.damageBy[slave.id] ?? {}).length > 0) {
      slave.hp = 0
      reportDeath(step, slave)
    } else removeMonster(step, slave, 'masterDied')
  }
}

/**
 * The monster becomes another (`mob_class_change`, mob.cpp:3683-3757): full HP (`monster_class_change_recover`),
 * Keeping and Barrier end, the cast stops, the line delays start over. It keeps its other statuses.
 */
export function changeMonster(step: FightStep, monster: Combatant, mobId: number): void {
  const mob = step.data.mob(mobId)
  if (mob === undefined || monster.mobId === mobId) return
  endStatuses(step, monster, ['Keeping', 'Barrier'])
  delete monster.casting
  delete monster.skillDelays
  monster.mobId = mobId
  refit(step, monster)
  monster.hp = monster.maxHp
  monster.sp = monster.maxSp
  step.enc.damageBy[monster.id] = {}
  step.events?.push({ kind: 'monsterChanged', atMs: step.atMs, partyId: step.partyId, id: monster.id, mobId })
}
