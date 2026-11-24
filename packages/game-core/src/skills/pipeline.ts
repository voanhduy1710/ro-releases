import type { Element, Skill } from '@ro-idle/game-data'
import { rollToHit } from '../combat/hit.ts'
import { magicalDamage } from '../combat/magical.ts'
import { physicalDamage } from '../combat/physical.ts'
import type { SkillUse } from '../combat/skill-use.ts'
import type { GameData } from '../data/game-data.ts'
import { bonusValue, grantedSkillLevel, modifierExactly } from '../equipment/bonus-set.ts'
import { inReach } from '../fight/approach.ts'
import { hurt, reportDeath } from '../fight/damage.ts'
import { onCastStart, onMonsterHit } from '../fight/monster-target.ts'
import { startStatus } from '../fight/status-changes.ts'
import { hasArrived } from '../fight/focus.ts'
import { isOnPlayerSide, pickTarget } from '../fight/targeting.ts'
import type { FightStep } from '../fight/world.ts'
import type { Character, Combatant, CombatantStatus, Encounter, RuleAction } from '../state/types.ts'
import { SKILL } from './ids.ts'
import { skillHandler } from './registry.ts'
import type { SkillContext } from './registry.ts'

/**
 * The small skill pipeline: what a skill costs, how long its cast and its delay are, whether it can be used now,
 * and the steps of one use - cast, pay, effect, wait. The effect itself is the skill's handler (one file per job
 * line); the helpers at the end are what handlers build effects from.
 */

/** `castrate_dex_scale` (conf/battle/skill.conf:51): DEX at which every cast is instant. */
const CAST_DEX_SCALE = 150
/** `min_skill_delay_limit` (skill.conf:25): the shortest time a skill blocks the next one (unit.cpp:1983). */
const MIN_SKILL_DELAY_MS = 100
/** A player's swing at the highest attack speed, 190 (unit.cpp:1897: `pc_maxaspd / AMOTION_DIVIDER_PC`). */
export const FASTEST_SWING_MS = 100
/** Server-side skill ranges are never above this (skill.cpp:337). */
const MAX_SKILL_RANGE = 14

type SkillAction = Extract<RuleAction, { kind: 'skill' }>

/**
 * Cast time for a caster with this much DEX, before gear: `castTime × (150 − DEX) / 150`, fraction cut off, and
 * nothing at all from DEX 150 (`skill_castfix`, reference/src/map/skill.cpp:10122-10140, Pre-Renewal).
 */
export function castTimeMs(skill: Skill, level: number, dex: number): number {
  const scale = CAST_DEX_SCALE - dex
  if (scale <= 0) return 0
  return Math.trunc(((skill.castTime[level - 1] ?? 0) * scale) / CAST_DEX_SCALE)
}

/**
 * Cast time of this caster, with gear (skill.cpp:10141-10180): after DEX, the bonus for this one skill is added
 * as a percentage of the time, then the general cast time bonus scales the result. The reference does the last
 * step in single precision, and so does this.
 */
export function castMsOf(caster: Combatant, skill: Skill, level: number): number {
  const scale = CAST_DEX_SCALE - caster.stats.dex
  if (scale <= 0) return 0
  let time = ((skill.castTime[level - 1] ?? 0) * scale) / CAST_DEX_SCALE
  if (caster.kind === 'player') {
    time += (time * modifierExactly(caster.bonuses, 'castTimePercent', skill.id)) / 100
    const general = modifierExactly(caster.bonuses, 'castTimePercent', 'All')
    if (general !== 0) time *= Math.fround(1 - Math.fround(-general / 100))
  }
  return Math.max(Math.trunc(time), 0)
}

/**
 * After-cast delay of this caster (`skill_delayfix`, skill.cpp:10385-10486): the skill's own, straight from the
 * data - DEX and AGI do not shorten it (`delay_dependon_dex: no`, skill.conf:20-21) - scaled by the gear's delay
 * bonus, which can take off 100% at most.
 */
export function afterCastDelayMs(caster: Combatant, skill: Skill, level: number): number {
  let time = skill.afterCastDelay[level - 1] ?? 0
  if (caster.kind === 'player') {
    const change = bonusValue(caster.bonuses, 'skillDelayPercent')
    if (change !== 0) time *= Math.fround(1 - Math.fround(Math.min(-change, 100) / 100))
  }
  return Math.max(Math.trunc(time), 0)
}

/** What one use costs, straight from `skills.json` (`Skill.requires`). */
export function skillCost(skill: Skill, level: number): { sp: number; hp: number; zeny: number } {
  const at = level - 1
  return { sp: skill.requires.spCost[at] ?? 0, hp: skill.requires.hpCost[at] ?? 0, zeny: skill.requires.zenyCost[at] ?? 0 }
}

/**
 * How far the skill reaches, in cells (`skill_get_range2`, skill.cpp:330-346): a negative range in the data is
 * that many cells for a player, never above 14; skills marked for it gain a cell per level of Vulture's Eye.
 */
export function skillReachCells(skill: Skill, level: number, caster: Combatant): number {
  let reach = Math.min(Math.abs(skill.range[level - 1] ?? 0), MAX_SKILL_RANGE)
  if (skill.flags.includes('AlterRangeVulture')) reach += caster.skills?.[SKILL.AC_VULTURE] ?? 0
  return reach
}

/**
 * Whom a rule's skill goes at: what the rule says, else the enemy for attack and ground skills and oneself for the
 * rest. A skill used on oneself only (Angelus, whose effect covers the party) aimed at an ally goes at oneself.
 */
export function aimOf(skill: Skill, action: SkillAction): 'self' | 'enemy' | 'ally' {
  if (action.target === 'ally' && skill.targetType === 'Self') return 'self'
  if (action.target !== undefined) return action.target
  return skill.targetType === 'Attack' || skill.targetType === 'Ground' ? 'enemy' : 'self'
}

/** The level at which the fighter knows a skill: learned, or lent by gear, whichever is higher. */
function knownLevel(character: Character, caster: Combatant, skillId: number): number {
  return Math.max(character.skills[skillId] ?? 0, grantedSkillLevel(caster.bonuses, skillId))
}

/**
 * Why the fighter cannot start this skill now, as one word; null when it can. These are the checks of
 * `skill_check_condition_castbegin` (skill.cpp:9300-9520) that have a meaning here: known, in this version, SP,
 * HP, zeny, weapon and ammunition, weight, cooldown, and a target in reach. A skill aimed at an ally goes at the
 * living player fighter `allyId`; allies are always within reach (positions are abstract).
 */
export function skillProblem(
  character: Character,
  caster: Combatant,
  action: SkillAction,
  enc: Encounter,
  data: GameData,
  zeny: number,
  allyId: string | null = null,
  castTarget?: Combatant
): string | null {
  const skill = data.skill(action.skillId)
  const handler = skillHandler(action.skillId)
  if (skill === undefined || handler === undefined) return 'notInThisVersion'
  const level = action.level
  if (!Number.isInteger(level) || level < 1 || level > knownLevel(character, caster, skill.id)) return 'notLearned'
  if (caster.overweight === true) return 'overweight'

  const cost = skillCost(skill, level)
  if (caster.sp < cost.sp) return 'sp'
  // The reference refuses a skill whose HP cost would leave nothing (skill.cpp:9496).
  if (cost.hp > 0 && caster.hp <= cost.hp) return 'hp'
  if (zeny < cost.zeny) return 'zeny'
  if ((caster.cooldowns?.[skill.id] ?? 0) > enc.nowMs) return 'cooldown'

  const requires = skill.requires
  if (requires.weapons !== null && !requires.weapons.includes(caster.weapon.type)) return 'weapon'
  if (requires.ammo !== null) {
    const ammo = character.ammo === null ? undefined : data.item(character.ammo)
    if (ammo === undefined || ammo.ammoType === null || !requires.ammo.includes(ammo.ammoType)) return 'ammo'
  }

  const aim = aimOf(skill, action)
  if (aim === 'self') return null
  if (aim === 'ally') {
    const ally = allyId === null ? undefined : enc.players.find((player) => player.id === allyId)
    if (ally === undefined || ally.hp <= 0) return 'noTarget'
    return handler.usableOn !== undefined && !handler.usableOn(caster, ally) ? 'wrongTarget' : null
  }
  const target = castTarget ?? pickTarget(enc, caster)
  if (target === null) return 'noTarget'
  if (handler.usableOn !== undefined && !handler.usableOn(caster, target)) return 'wrongTarget'
  return inReach(enc, target, skillReachCells(skill, level, caster), enc.nowMs, data) ? null : 'outOfReach'
}

/**
 * The fighter starts a skill at `step.atMs`: a skill with a cast time lands when the cast ends (the fighter's
 * entry in `Encounter.next`), one without lands at once. The caller has checked `skillProblem` (with the same
 * `allyId` for a skill aimed at an ally). A monster a cast is aimed at may turn to the caster (`onCastStart`).
 */
export function beginSkill(step: FightStep, caster: Combatant, character: Character, action: SkillAction, allyId: string | null = null): void {
  const skill = step.data.skill(action.skillId)
  if (skill === undefined) return
  const aim = aimOf(skill, action)
  const targetId = aim === 'self' ? caster.id : aim === 'ally' ? (allyId ?? caster.id) : (pickTarget(step.enc, caster)?.id ?? caster.id)
  const castMs = castMsOf(caster, skill, action.level)
  const cast = { skillId: skill.id, level: action.level, targetId, startedAtMs: step.atMs }
  if (castMs <= 0) {
    landSkill(step, caster, character, cast)
    return
  }
  caster.casting = cast
  step.enc.next[caster.id] = step.atMs + castMs
  const aimedAt = step.enc.monsters.find((monster) => monster.id === targetId)
  if (aimedAt !== undefined && isOnPlayerSide(step.enc, caster)) onCastStart(step, aimedAt, caster.id)
  step.events?.push({
    kind: 'castStart',
    atMs: step.atMs,
    partyId: step.partyId,
    sourceId: caster.id,
    targetId,
    skillId: skill.id,
    level: action.level,
    castMs
  })
}

/** The cast the fighter began has run its time: the skill lands now. */
export function finishCast(step: FightStep, caster: Combatant, character: Character): void {
  const cast = caster.casting
  if (cast === undefined) return
  delete caster.casting
  landSkill(step, caster, character, cast)
}

/**
 * The skill takes effect: the cost is checked once more and paid (the reference takes SP at the end of the cast,
 * skill.cpp:9600-9690), the handler runs, and the fighter's next action is set.
 *
 * Times after a skill begun at S that lands at L (`unit_set_attackdelay`, unit.cpp:1880-1972; `unit_set_castdelay`,
 * 1981-1990; skill.cpp:5071-5072): the next skill may start at the latest of L + after-cast delay,
 * S + one swing + 100 ms and S + 100 ms; the next normal attack not before S + one attack delay either.
 */
function landSkill(
  step: FightStep,
  caster: Combatant,
  character: Character,
  cast: { skillId: number; level: number; targetId: string; startedAtMs: number }
): void {
  const { enc, data, atMs } = step
  const skill = data.skill(cast.skillId)
  const handler = skillHandler(cast.skillId)
  const world = step.world
  const selfAimed = cast.targetId === caster.id
  const target = selfAimed ? caster : (enc.monsters.find((m) => m.id === cast.targetId) ?? enc.players.find((p) => p.id === cast.targetId))
  const onAlly = !selfAimed && target !== undefined && isOnPlayerSide(enc, target) === isOnPlayerSide(enc, caster)
  const action: SkillAction = { kind: 'skill', skillId: cast.skillId, level: cast.level, target: selfAimed ? 'self' : onAlly ? 'ally' : 'enemy' }

  const freeAt = Math.max(cast.startedAtMs + caster.attackMotionMs + FASTEST_SWING_MS, cast.startedAtMs + MIN_SKILL_DELAY_MS)
  const failed =
    skill === undefined ||
    handler === undefined ||
    world === null ||
    target === undefined ||
    target.hp <= 0 ||
    skillProblem(character, caster, action, enc, data, world.zeny(), onAlly ? target.id : null, onAlly ? undefined : target) !== null
  if (failed) {
    enc.next[caster.id] = Math.max(freeAt, atMs)
    step.events?.push({ kind: 'castCancel', atMs, partyId: step.partyId, sourceId: caster.id, skillId: cast.skillId })
    return
  }

  const cost = skillCost(skill, cast.level)
  caster.sp -= cost.sp
  caster.hp -= cost.hp
  if (cost.zeny > 0) world.spendZeny(cost.zeny)
  const cooldown = skill.cooldown[cast.level - 1] ?? 0
  if (cooldown > 0) caster.cooldowns = { ...caster.cooldowns, [skill.id]: atMs + cooldown }
  step.events?.push({
    kind: 'skillUsed',
    atMs,
    partyId: step.partyId,
    sourceId: caster.id,
    targetId: target.id,
    skillId: skill.id,
    level: cast.level,
    hp: caster.hp,
    sp: caster.sp
  })

  handler.use({
    enc,
    data,
    rng: step.rng,
    caster,
    target,
    skill,
    level: cast.level,
    nowMs: atMs,
    emit: (event) => step.events?.push(event),
    step
  })

  const nextAt = Math.max(atMs + afterCastDelayMs(caster, skill, cast.level), freeAt)
  caster.attackReadyAtMs = Math.max(cast.startedAtMs + caster.attackDelayMs, nextAt)
  if (caster.hp > 0) enc.next[caster.id] = nextAt
}

// --- What handlers build their effects from -----------------------------------------------------------------------

/** The living fighters on the other side from the caster: whom an area skill hits (design 6.2: every monster in the fight). */
export function enemiesOf(ctx: SkillContext): Combatant[] {
  const side = isOnPlayerSide(ctx.enc, ctx.caster) ? ctx.enc.monsters : ctx.enc.players
  return side.filter((fighter) => fighter.hp > 0 && hasArrived(fighter, ctx.nowMs))
}

/** The skill's attacking element at the level used; `Weapon` is the element of what the caster holds or shoots. */
function elementOf(ctx: SkillContext): Element {
  const listed = ctx.skill.element[ctx.level - 1]
  return listed === undefined || listed === 'Weapon' || listed === 'Endowed' || listed === 'Random' ? ctx.caster.weapon.element : listed
}

function hitCountOf(ctx: SkillContext): number {
  return ctx.skill.hitCount[ctx.level - 1] ?? 1
}

function reportDamage(ctx: SkillContext, target: Combatant, hit: boolean, damage: number): void {
  hurt(ctx.step, ctx.caster, target, damage, true)
  ctx.emit({
    kind: 'skillDamage',
    atMs: ctx.nowMs,
    partyId: ctx.step.partyId,
    sourceId: ctx.caster.id,
    targetId: target.id,
    skillId: ctx.skill.id,
    // A hit that does nothing is shown as a miss, as for normal attacks (battle.cpp:6766).
    outcome: hit && damage > 0 ? 'hit' : 'miss',
    damage,
    hits: Math.abs(hitCountOf(ctx)),
    targetHp: target.hp,
    killed: target.hp <= 0
  })
  reportDeath(ctx.step, target)
  // A monster that lives through a skill that connected may turn to the member who used it (stage 4 Task 2); a miss
  // or a hit of no damage raises no attacked event (battle.cpp:345-362, 6763-6767).
  const connected = hit && damage > 0
  if (connected && target.hp > 0 && target.kind === 'monster' && isOnPlayerSide(ctx.enc, ctx.caster)) onMonsterHit(ctx.step, target, ctx.caster.id, 'other')
}

/**
 * One target takes the skill as a weapon attack: the hit roll (skills are never critical and are not dodged by
 * luck, battle.cpp:3028-3050, 5424), then `physicalDamage` with the skill's ratio, hit count and element.
 * `hitPercent` is the skill's own bonus to the hit chance, a percentage of the chance; `flatBonus` see `SkillUse`.
 */
export function weaponHit(
  ctx: SkillContext,
  target: Combatant,
  options: { ratioPercent: number; hitPercent?: number; flatBonus?: number }
): void {
  const hit = rollToHit(ctx.caster, target, ctx.rng, options.hitPercent === undefined ? undefined : { percent: options.hitPercent })
  const use: SkillUse = {
    skillId: ctx.skill.id,
    level: ctx.level,
    ratioPercent: options.ratioPercent,
    hits: hitCountOf(ctx),
    element: elementOf(ctx),
    ...(options.flatBonus === undefined ? {} : { flatBonus: options.flatBonus })
  }
  const dealsOnMiss = options.flatBonus !== undefined
  const damage = hit || dealsOnMiss ? physicalDamage(ctx.caster, target, { critical: false, skill: use, missed: !hit }, ctx.rng, ctx.data) : 0
  reportDamage(ctx, target, hit, damage)
}

/** One target takes the skill as magic, which always hits: `magicalDamage` with the skill's ratio, hit count and element. */
export function magicHit(
  ctx: SkillContext,
  target: Combatant,
  options: { ratioPercent: number; splitAmong?: number; fixedDamage?: number }
): void {
  const use: SkillUse = {
    skillId: ctx.skill.id,
    level: ctx.level,
    ratioPercent: options.ratioPercent,
    hits: hitCountOf(ctx),
    element: elementOf(ctx),
    ...(options.splitAmong === undefined ? {} : { splitAmong: options.splitAmong }),
    ...(options.fixedDamage === undefined ? {} : { fixedDamage: options.fixedDamage })
  }
  reportDamage(ctx, target, true, magicalDamage(ctx.caster, target, use, ctx.rng, ctx.data))
}

/** Gives HP back to a fighter, up to its maximum (`status_heal`, status.cpp:1820-1840). */
export function healFighter(ctx: SkillContext, target: Combatant, amount: number): void {
  target.hp += Math.min(Math.max(amount, 0), target.maxHp - target.hp)
  ctx.emit({
    kind: 'heal',
    atMs: ctx.nowMs,
    partyId: ctx.step.partyId,
    sourceId: ctx.caster.id,
    targetId: target.id,
    skillId: ctx.skill.id,
    amount,
    hp: target.hp
  })
}

/**
 * Puts the skill's own status (`Skill.status`) on a fighter at the skill's level. `durationMs` left out: the
 * skill's first duration for this level.
 */
export function giveStatus(ctx: SkillContext, target: Combatant, durationMs?: number, more: Partial<CombatantStatus> = {}): void {
  const name = ctx.skill.status
  if (name === null) return
  const lasts = durationMs ?? ctx.skill.duration1[ctx.level - 1] ?? 0
  startStatus(ctx.step, target, name, { endsAtMs: ctx.nowMs + lasts, level: ctx.level, ...more })
}
