import {skillLevel} from './level.ts'
import { ELEMENTS, type Element, type Skill } from '@ro-idle/game-data'
import { rollToHit } from '../combat/hit.ts'
import { magicalDamage } from '../combat/magical.ts'
import { physicalDamageByHand } from '../combat/physical.ts'
import type { SkillUse } from '../combat/skill-use.ts'
import type { GameData } from '../data/game-data.ts'
import { bonusValue, grantedSkillLevel, hasBonus, modifierExactly } from '../equipment/bonus-set.ts'
import { inReach } from '../fight/approach.ts'
import { hurt, reportDeath } from '../fight/damage.ts'
import { onCastStart, onMonsterHit } from '../fight/monster-target.ts'
import { endStatuses,refit,startStatus } from '../fight/status-changes.ts'
import { hasArrived } from '../fight/focus.ts'
import { isOnPlayerSide, pickTarget } from '../fight/targeting.ts'
import { enemyPicked } from '../fight/row-pick.ts'
import type { FightStep, FightWorld } from '../fight/world.ts'
import type { Character, Combatant, CombatantStatus, Encounter, RuleAction,PendingCast } from '../state/types.ts'
import { SKILL } from './ids.ts'
import { skillHandler } from './registry.ts'
import type { SkillContext } from './registry.ts'
import { applyStatus, hasStatus, statusBlocks } from '../statuses/engine.ts'
import { tuning } from '../tuning.ts'
import { statusEntry, visitStatusHandlers, type IncomingHit } from '../statuses/registry.ts'
import {passiveSkillKill} from './passives.ts'
import { canBeTargeted, reveal } from './hiding.ts'
import { ensemblePartner } from './performance.ts'
import {disableSkill,runSkillHandler,skillDisabled} from './failure.ts'
import {copiedLevel,plagiarize} from './plagiarism.ts'
import {paySpheres} from './spheres.ts'
import {monsterEvent} from './monster-ai.ts'

/**
 * The small skill pipeline: what a skill costs, how long its cast and its delay are, whether it can be used now,
 * and the steps of one use - cast, pay, effect, wait. The effect itself is the skill's handler (one file per job
 * line); the helpers at the end are what handlers build effects from.
 */

/** `castrate_dex_scale` (conf/battle/skill.conf:51): DEX at which every cast is instant. */
const CAST_DEX_SCALE = 150
/** `min_skill_delay_limit` (skill.conf:25): the shortest time a skill blocks the next one (unit.cpp:1983). */
export const MIN_SKILL_DELAY_MS = 100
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
  if(skill.castTimeFlags?.includes('IgnoreDex'))return skillLevel(skill.castTime,level) ?? 0
  const scale = CAST_DEX_SCALE - dex
  if (scale <= 0) return 0
  return Math.trunc(((skillLevel(skill.castTime,level) ?? 0) * scale) / CAST_DEX_SCALE)
}

/**
 * Cast time of this caster, with gear (skill.cpp:10141-10180): after DEX, the bonus for this one skill is added
 * as a percentage of the time, then the general cast time bonus scales the result. The reference does the last
 * step in single precision, and so does this.
 */
export function castMsOf(caster: Combatant, skill: Skill, level: number): number {
  const flags=skill.castTimeFlags ?? [],ignoreStatus=flags.includes('IgnoreStatus')
  const scale = flags.includes('IgnoreDex')?CAST_DEX_SCALE:CAST_DEX_SCALE - caster.stats.dex
  if (scale <= 0) return 0
  let time = ((skillLevel(skill.castTime,level) ?? 0) * scale) / CAST_DEX_SCALE
  let general=0
  if (caster.kind === 'player') {
    time += (time * modifierExactly(caster.bonuses, 'castTimePercent', skill.id)) / 100
    general = (flags.includes('IgnoreItemBonus')?0:modifierExactly(caster.bonuses, 'castTimePercent', 'All')) - (ignoreStatus?0:statusValue(caster,'Poembragi',0) ?? 0)
  }
  if (!ignoreStatus&&memorizeApplies(caster,skill)) time -= time * 50 / 100
  if (general !== 0) time *= Math.fround(1 - Math.fround(-general / 100))
  // skill_castfix returns int32; unit_skilluse_id2 then applies the skill's own change (unit.cpp:2373-2460) before
  // skill_castfix_sc, which returns first for a forced instant cast and for monsters (skill.cpp:10207-10211).
  time=Math.max(Math.trunc(time),0)
  const own=skillHandler(skill.id)?.castMs
  if (own !== undefined) time = own(caster, level, time)
  if(time<0)return 0
  if(caster.kind==='monster')return time
  const slow=ignoreStatus?undefined:statusValue(caster,'Slowcast',0)
  if (slow !== undefined) time += time * slow / 100
  const suffragium=ignoreStatus?undefined:statusValue(caster,'Suffragium',0)
  if (suffragium !== undefined) time -= time * suffragium / 100
  return Math.max(Math.trunc(time), 0)
}

/** The skill's own cast rule forces an instant cast (`casttime = -1`, unit.cpp:2386-2391: Asura Strike in a combo). */
function forcedInstant(caster:Combatant,skill:Skill,level:number):boolean {
  return (skillHandler(skill.id)?.castMs?.(caster,level,0) ?? 0)<0
}

/** skill.cpp:10140,10172: only learned player skills consume Foresight; DEX-instant casts return first. */
function memorizeApplies(caster:Combatant,skill:Skill):boolean {
  return hasStatus(caster,'Memorize')&&(caster.kind!=='player'||(caster.skills?.[skill.id] ?? 0)>0)&&
    (skill.castTimeFlags?.includes('IgnoreDex')===true||caster.stats.dex<CAST_DEX_SCALE)
}

/**
 * After-cast delay of this caster (`skill_delayfix`, skill.cpp:10385-10493). A monster's is always
 * `min_skill_delay_limit` (100 ms), whatever the data says (`no_skill_delay: 2`, conf/battle/skill.conf:48,
 * skill.cpp:10392-10393). A player's is the skill's own, straight from the data - DEX and AGI do not shorten it
 * (`delay_dependon_dex: no`, skill.conf:20-21); a negative value is added to the attack motion (:10397) - scaled by
 * the gear's delay bonus, which can take off 100% at most, and never below 0 (:10493). The 100 ms floor belongs to
 * the next cast's start (`freeAt`, unit.cpp:1983), not here.
 */
export function afterCastDelayMs(caster: Combatant, skill: Skill, level: number): number {
  if (caster.kind === 'monster') return MIN_SKILL_DELAY_MS
  let time = skillLevel(skill.afterCastDelay,level) ?? 0
  if (time < 0) time = -time + caster.attackMotionMs
  const own=skillHandler(skill.id)?.delayMs
  if (own !== undefined) time = own(caster, level, time)
  // delaynodex (skill.cpp:10450-10475): IgnoreStatus (2) skips Poem of Bragi, IgnoreItemBonus (4) skips bDelayRate.
  // IgnoreDex (1) only matters with delay_dependon_dex/agi, both off (conf/battle/skill.conf:20-21). No pre-renewal
  // item has bSkillDelay, so that bonus has no home.
  const flags=skill.castDelayFlags ?? []
  const change = (flags.includes('IgnoreItemBonus')||caster.kind!=='player'?0:bonusValue(caster.bonuses, 'skillDelayPercent')) -
    (flags.includes('IgnoreStatus')?0:statusValue(caster,'Poembragi',1) ?? 0)
  if (change !== 0) time *= Math.fround(1 - Math.fround(Math.min(-change, 100) / 100))
  return Math.max(Math.trunc(time), 0)
}

/** What one use costs, straight from `skills.json` (`Skill.requires`). */
export function skillCost(skill: Skill, level: number, caster?: Combatant): { sp: number; hp: number; zeny: number } {
  // battlechant.cpp:17-22: cancelling one's own Gospel sets SKILL_NOCONSUME_REQ.
  if(skill.id===369&&caster!==undefined&&statusValue(caster,'Gospel',0)===1)return {sp:0,hp:0,zeny:0}
  // skill_get_requirement caps actual costs, unlike the extrapolating metadata getters (skill.cpp:9757).
  const at = Math.min(level,13) - 1
  let sp=skill.requires.spCost[at] ?? 0,hp=skill.requires.hpCost[at] ?? 0
  if (caster !== undefined) {
    const hpRate=skill.requires.hpRateCost[at] ?? 0,spRate=skill.requires.spRateCost[at] ?? 0
    hp+=Math.trunc((hpRate>0?caster.hp*hpRate:caster.maxHp*-hpRate)/100)
    sp+=Math.trunc((spRate>0?caster.sp*spRate:caster.maxSp*-spRate)/100)
    if(caster.kind==='player'){
      sp=Math.trunc(sp*(100+bonusValue(caster.bonuses,'spCostPercent'))/100)
      sp-=modifierExactly(caster.bonuses,'skillSpCostReduction',skill.id)
      sp=Math.max(0,Math.min(32767,sp))
    }
  }
  let zeny=skill.requires.zenyCost[at] ?? 0
  // ref: skill.cpp:9960-9967. Pre-renewal Unfair Trick (Dubious Salesmanship) takes 10% off Mammonite's zeny.
  if(skill.id===SKILL.MC_MAMMONITE && caster?.kind==='player' && (caster.skills?.[1012] ?? 0)>0) zeny-=Math.trunc(zeny*10/100)
  return {sp,hp,zeny}
}

/**
 * The items one use needs. Potion Pitcher, Slim Potion Pitcher and Plant Cultivation take only the item at index
 * `level % 11 - 1` of their list (skill.cpp:9871-9879); others take every item listed for the level.
 */
export function requiredItems(skill: Skill, level: number): Skill['requires']['items'] {
  if (skill.aegisName==='AM_POTIONPITCHER'||skill.aegisName==='CR_SLIMPITCHER'||skill.aegisName==='CR_CULTIVATION') {
    const item=skill.requires.items[level%11-1]
    return item===undefined?[]:[item]
  }
  // Plan default: Throw Stone may be thrown without a stone (tuning.throwStoneNeedsStone).
  if (skill.aegisName==='TF_THROWSTONE'&&!tuning.throwStoneNeedsStone) return []
  return skill.requires.items.filter(item=>item.level===null||item.level===level)
}

/** db/pre-re/item_group_db.yml:4963-4976 (IG_GEMSTONE): Yellow, Red and Blue Gemstone. */
const GEMSTONES = new Set([715, 716, 717])
/**
 * How many of a required item a player really needs (skill.cpp:9936-9949): gemstones are free under Into the Abyss
 * or a no-gemstone card, except that Abracadabra and Ganbantein still need one less, at least one.
 */
export function itemNeed(caster: Combatant, skill: Skill, itemId: number, amount: number): number {
  if (caster.kind !== 'player') return amount
  return gemstoneNeed(hasStatus(caster, 'Intoabyss') || hasBonus(caster.bonuses, 'noGemstones'), skill, itemId, amount)
}

/** `itemNeed` once it is known whether the caster's gemstones are free (Into the Abyss or a no-gemstone card). */
export function gemstoneNeed(free: boolean, skill: Skill, itemId: number, amount: number): number {
  if (!free || !GEMSTONES.has(itemId)) return amount
  return skill.aegisName === 'SA_ABRACADABRA' || skill.aegisName === 'HW_GANBANTEIN' ? Math.max(1, amount - 1) : 0
}

/**
 * Spirit spheres one use needs and pays: the listed cost, or the skill's own rule (`SkillHandler.sphereCost`). Like
 * the other requirements it is read at level 13 at most (skill_get_requirement, skill.cpp:9757).
 */
export function sphereCost(caster: Combatant, skill: Skill, level: number): number {
  const listed=skill.requires.spiritSphereCost[Math.min(level,13)-1] ?? 0
  return skillHandler(skill.id)?.sphereCost?.(caster,level,listed) ?? listed
}

/** ref: status.cpp:2122-2142: under Blade Stop only these skills, one more per level from level 2, may be used. */
const BLADE_STOP_SKILLS = ['MO_FINGEROFFENSIVE', 'MO_INVESTIGATE', 'MO_CHAINCOMBO', 'MO_EXTREMITYFIST']

/** Handler vals are zero-based reference val2/val3 values; status level remains the separate level field. */
function statusValue(caster:Combatant,name:string,index:number):number|undefined {
  return statusEntry(caster.statuses,name)?.[1].vals?.[index]
}

/**
 * How far the skill reaches, in cells (`skill_get_range2`, skill.cpp:330-346): a negative range in the data is
 * that many cells (`range *= -1`; the weapon's range is used instead only with `skillrange_from_weapon`, which is
 * off, conf/battle/skill.conf:83), never above 14; skills marked for it gain a cell per level of Vulture's Eye.
 */
export function skillReachCells(skill: Skill, level: number, caster: Combatant): number {
  const listed=skillLevel(skill.range,level) ?? 0
  let reach = Math.min(Math.abs(listed), MAX_SKILL_RANGE)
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
  if(skill.targetType==='Ground'&&skill.unit?.flags.includes('NoEnemy'))return 'self'
  // A support skill that cannot target its user (Devotion, Providence; unit.cpp:2214-2215) goes at an ally.
  if (skill.targetType === 'Support' && skill.flags.includes('NoTargetSelf')) return 'ally'
  return skill.targetType === 'Attack' || skill.targetType === 'Ground' ? 'enemy' : 'self'
}

/** The level at which the fighter knows a skill: learned, lent by gear or copied by Plagiarism, whichever is highest. */
function knownLevel(character: Character, caster: Combatant, skillId: number): number {
  return Math.max(character.skills[skillId] ?? 0, grantedSkillLevel(caster.bonuses, skillId), copiedLevel(character, skillId))
}

/** The items one use really takes at this level, after `itemNeed`'s gem stone waiver; what a refund gives back. */
export function itemRequirements(skill:Skill,level:number,caster:Combatant):{itemId:number;amount:number}[] {
  return requiredItems(skill,level).map(item=>({itemId:item.itemId,amount:itemNeed(caster,skill,item.itemId,item.amount)})).filter(item=>item.amount>0)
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
  castTarget?: Combatant,
  onFailure?:(skillId:number)=>void,
  world?: FightWorld
): string | null {
  const skill = data.skill(action.skillId)
  const handler = skillHandler(action.skillId)
  if (skill === undefined || handler === undefined) return 'notInThisVersion'
  if(skillDisabled(enc,skill.id)) return 'handlerFailed'
  const level = action.level
  if (!Number.isInteger(level) || level < 1 || level > knownLevel(character, caster, skill.id)) return 'notLearned'
  if (caster.overweight === true) return 'overweight'
  if (caster.hp<=0) return 'state'
  if(castTarget===undefined&&(caster.skillReadyAtMs ?? 0)>enc.nowMs)return 'delay'
  if (hasStatus(caster,'Silence')) return 'silenced'
  if (statusBlocks(caster,data,'NoCast')) return 'state'
  const bladeStop=statusEntry(caster.statuses,'Bladestop')?.[1]
  if (bladeStop!==undefined && !BLADE_STOP_SKILLS.slice(0,Math.max(0,bladeStop.level-1)).includes(skill.aegisName)) return 'state'
  if (hasStatus(caster,'Hiding') && !skill.flags.includes('AllowWhenHidden')) return 'state'
  // ref: status.cpp:2210: nothing but Chase Walk itself while chase walking.
  if (hasStatus(caster,'Chasewalk') && skill.aegisName!=='ST_CHASEWALK') return 'state'
  if (hasStatus(caster,'Dancing') && !skill.flags.includes('AllowWhenPerforming') && (!hasStatus(caster,'Longing')||skill.aegisName==='BD_ENCORE'||skill.flags.includes('IsSong')||skill.flags.includes('IsEnsemble'))) return 'state'
  // status.cpp:2178-2179: a Marionette caster may only cast Marionette again; its target may not cast it.
  if ((hasStatus(caster,'Marionette') && skill.aegisName!=='CG_MARIONETTE') || (hasStatus(caster,'Marionette2') && skill.aegisName==='CG_MARIONETTE')) return 'state'
  // B.S. Sacramenti is flagged as an ensemble but checks its own partners (skill.cpp:7919-7951; second/priest.ts).
  if (skill.flags.includes('IsEnsemble') && skill.aegisName!=='PR_BENEDICTIO' && ensemblePartner({enc,data},caster,skill.id)===null) return 'state'

  const cost = skillCost(skill, level, caster)
  // A homunculus or mercenary needs SP strictly above the cost (skill.cpp:3605-3609, re-run at the cast end :5063).
  if (caster.kind === 'homunculus' || caster.kind === 'mercenary' ? cost.sp > 0 && caster.sp <= cost.sp : caster.sp < cost.sp) return 'sp'
  // The reference refuses a skill whose HP cost would leave nothing (skill.cpp:9496).
  if (cost.hp > 0 && caster.hp <= cost.hp) return 'hp'
  if (zeny < cost.zeny) return 'zeny'
  if ((caster.cooldowns?.[skill.id] ?? 0) > enc.nowMs) return 'cooldown'

  const requires = skill.requires
  const spheres=sphereCost(caster,skill,level)
  if ((caster.spheres ?? 0)<(spheres<0?1:spheres)) return 'spheres'
  if (requires.statuses.some(name=>!hasStatus(caster,name))) return 'status'
  if (requiredItems(skill,level).some(item=>(character.carried[item.itemId] ?? 0)<itemNeed(caster,skill,item.itemId,item.amount))) return 'item'
  const hpLimit=requires.maxHpTrigger[Math.min(level,13)-1] ?? 0
  if (hpLimit>0 && Math.trunc(caster.hp*100/caster.maxHp)>hpLimit) return 'hp'
  // A homunculus's or mercenary's skill asks HP, SP and items only (`skill_check_condition_mercenary`,
  // skill.cpp:3552-3640: no weapon, ammunition or state such as a shield; ST_MOVE_ENABLE has no meaning here).
  if (caster.kind === 'homunculus' || caster.kind === 'mercenary') return targetProblem(skill, handler, character, caster, action, enc, data, level, allyId, castTarget, onFailure, world)
  // A stripped or broken shield is unequipped in the reference (status.cpp:10396-10410, skill.cpp:2014-2040), so the
  // ST_SHIELD check (sd.status.shield, skill.cpp:9062-9066) no longer finds it.
  if (requires.state==='Shield' && (character.equipment.leftHand===undefined || character.equipment.leftHand===character.equipment.rightHand || caster.leftWeapon!==null
    || hasStatus(caster,'Stripshield') || hasStatus(caster,'BrokenShield'))) return 'state'
  const rental=requires.state==='Cart'?'MC_PUSHCART':requires.state==='Riding'?'KN_RIDING':requires.state==='Falcon'?'HT_FALCON':null
  if (rental!==null && (!tuning.rentalsFree || (character.skills[data.skillByName(rental)?.id ?? -1] ?? 0)<=0)) return 'state'
  if (requires.state==='Water' && tuning.waterBallNeedsWater) return 'state'
  if (requires.weapons !== null && !requires.weapons.includes(caster.weapon.type)) return 'weapon'
  if (requires.ammo !== null) {
    const ammo = character.ammo === null ? undefined : data.item(character.ammo)
    if (ammo === undefined || ammo.ammoType === null || !requires.ammo.includes(ammo.ammoType)) return 'ammo'
  }
  return targetProblem(skill, handler, character, caster, action, enc, data, level, allyId, castTarget, onFailure, world)
}

/** The target checks of `skillProblem`: who the skill goes at, whether its handler takes it, and reach. */
function targetProblem(
  skill: Skill,
  handler: NonNullable<ReturnType<typeof skillHandler>>,
  character: Character,
  caster: Combatant,
  action: SkillAction,
  enc: Encounter,
  data: GameData,
  level: number,
  allyId: string | null,
  castTarget: Combatant | undefined,
  onFailure: ((skillId: number) => void) | undefined,
  world: FightWorld | undefined
): string | null {
  const aim = aimOf(skill, action)
  if (aim === 'self') {
    try{return handler.usableOn?.(caster,caster,enc,level,action.selectedSkillId,data,character,world)===false?'wrongTarget':null}
    catch{onFailure?.(skill.id);return 'handlerFailed'}
  }
  if (aim === 'ally') {
    const ally = allyId === null ? undefined : enc.players.find((player) => player.id === allyId)
    if (ally === undefined || (ally.hp <= 0 && handler.fallenAllies !== true)) return 'noTarget'
    // ref: unit.cpp:2214-2215: a NoTargetSelf skill (Devotion, Providence) is never cast on its user.
    if (ally.id === caster.id && skill.flags.includes('NoTargetSelf')) return 'wrongTarget'
    try{return handler.usableOn?.(caster,ally,enc,level,action.selectedSkillId,data,character,world)===false?'wrongTarget':null}
    catch{onFailure?.(skill.id);return 'handlerFailed'}
  }
  const target = castTarget ?? enemyTarget(enc, caster, action, data, isArea(skill,level))
  if (target === null) return 'noTarget'
  if(!canBeTargeted(enc,caster,target,(skillLevel(skill.splashArea,level) ?? 0)!==0 || skill.unit!==null,data)) return 'noTarget'
  if(handler.usableOn!==undefined){
    try {if(!handler.usableOn(caster,target,enc,level,action.selectedSkillId,data,character,world)) return 'wrongTarget'}
    catch {onFailure?.(skill.id);return 'handlerFailed'}
  }
  return inReach(enc, target, skillReachCells(skill, level, caster), enc.nowMs, data) ? null : 'outOfReach'
}

/**
 * The fighter starts a skill at `step.atMs`: a skill with a cast time lands when the cast ends (the fighter's
 * entry in `Encounter.next`), one without lands at once. The caller has checked `skillProblem` (with the same
 * `allyId` for a skill aimed at an ally). A monster a cast is aimed at may turn to the caster (`onCastStart`).
 */
export function beginSkill(step: FightStep, caster: Combatant, character: Character, action: SkillAction, allyId: string | null = null): void {
  const skill = step.data.skill(action.skillId)
  if (skill === undefined || skillProblem(character,caster,action,step.enc,step.data,step.world?.zeny() ?? 0,allyId,undefined,id=>disableSkill(step,id),step.world ?? undefined)!==null) {
    step.enc.next[caster.id]=step.atMs+Math.max(caster.attackDelayMs,MIN_SKILL_DELAY_MS)
    return
  }
  const aim = aimOf(skill, action)
  const targetId = aim === 'self' ? caster.id : aim === 'ally' ? (allyId ?? caster.id) : (enemyTarget(step.enc, caster, action, step.data, isArea(skill,action.level))?.id ?? caster.id)
  const castMs = castMsOf(caster, skill, action.level)
  const cast:PendingCast = { skillId: skill.id, level: action.level, targetId, startedAtMs: step.atMs, defenseReduction:skill.castDefenseReduction,...(action.selectedSkillId===undefined?{}:{selectedSkillId:action.selectedSkillId}) }
  runSkillHandler(step,caster,skill.id,()=>visitStatusHandlers(caster,(handler,status,name)=>handler.onCastStart?.({step,self:caster,status,name},skill)))
  // The reference consumes these at cast start even if the eventual cast is interrupted; skill_castfix_sc returns
  // before Suffragium for monsters and for a forced instant cast (skill.cpp:10207-10228).
  if(caster.kind!=='monster'&&!forcedInstant(caster,skill,action.level))endStatuses(step,caster,['Suffragium'])
  // ref: unit.cpp:2544-2546: starting any other skill ends Cloaking.
  if(skill.aegisName!=='AS_CLOAKING') endStatuses(step,caster,['Cloaking'])
  const memorize=Object.entries(caster.statuses).find(([name])=>name.toLowerCase()==='memorize')
  if(memorize!==undefined&&memorizeApplies(caster,skill)){
    const [name,status]=memorize,left=(status.vals?.[0] ?? 0)-1
    if(left<=0) endStatuses(step,caster,[name])
    else caster.statuses={...caster.statuses,[name]:{...status,vals:[left,...(status.vals?.slice(1) ?? [])]}}
  }
  if (castMs <= 0) {
    landSkill(step, caster, character, cast)
    return
  }
  caster.casting = cast
  step.enc.next[caster.id] = step.atMs + castMs
  const aimedAt = step.enc.monsters.find((monster) => monster.id === targetId)
  if (aimedAt !== undefined && isOnPlayerSide(step.enc, caster)) onCastStart(step, aimedAt, caster.id)
  if((caster.skills?.[278] ?? 0)>0){
    caster.casting={...cast,endsAtMs:step.atMs+castMs};refit(step,caster)
    step.enc.next[caster.id]=Math.min(step.atMs+castMs,Math.max(caster.attackReadyAtMs ?? 0,step.atMs+caster.attackMotionMs))
  }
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
  // unit.cpp:2488-2495 (pre-renewal): a player's cast with a cast time at a monster is its "cast targeted" event.
  const aimed = step.enc.monsters.find((m) => m.id === targetId)
  if (aimed !== undefined && aimed !== caster) monsterEvent(step, aimed, { kind: 'castTargeted' })
}

/** The cast the fighter began has run its time: the skill lands now. */
export function finishCast(step: FightStep, caster: Combatant, character: Character): void {
  const cast = caster.casting
  if (cast === undefined) return
  delete caster.casting
  if((caster.skills?.[278] ?? 0)>0)refit(step,caster)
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
  cast: PendingCast
): void {
  const { enc, data, atMs } = step
  const skill = data.skill(cast.skillId)
  const handler = skillHandler(cast.skillId)
  const world = step.world
  const selfAimed = cast.targetId === caster.id
  const target = selfAimed ? caster : (enc.monsters.find((m) => m.id === cast.targetId) ?? enc.players.find((p) => p.id === cast.targetId))
  const onAlly = !selfAimed && target !== undefined && isOnPlayerSide(enc, target) === isOnPlayerSide(enc, caster)
  const action: SkillAction = { kind: 'skill', skillId: cast.skillId, level: cast.level, target: selfAimed ? 'self' : onAlly ? 'ally' : 'enemy',...(cast.selectedSkillId===undefined?{}:{selectedSkillId:cast.selectedSkillId}) }

  const freeAt = Math.max(cast.startedAtMs + caster.attackMotionMs + FASTEST_SWING_MS, cast.startedAtMs + MIN_SKILL_DELAY_MS)
  const failed =
    skill === undefined ||
    handler === undefined ||
    world === null ||
    target === undefined ||
    (target.hp <= 0 && !(onAlly && handler?.fallenAllies === true)) ||
    skillProblem(character, caster, action, enc, data, world.zeny(), onAlly ? target.id : null, onAlly ? undefined : target,id=>disableSkill(step,id),world) !== null
  const fogFailed=!failed&&!selfAimed&&skill.targetType==='Attack'&&enc.players.includes(caster)!==enc.players.includes(target)&&hasStatus(target,'Fogwall')&&step.rng.int(0,99)<75
  if (failed||fogFailed) {
    enc.next[caster.id] = Math.max(freeAt, atMs + MIN_SKILL_DELAY_MS)
    step.events?.push({ kind: 'castCancel', atMs, partyId: step.partyId, sourceId: caster.id, skillId: cast.skillId })
    if (skill !== undefined && handler?.castFailed !== undefined) handler.castFailed(step, caster, skill, cast.level)
    return
  }

  const cost = skillCost(skill, cast.level, caster)
  caster.sp -= cost.sp
  // ref: skill.cpp:3531-3541 (`skill_consume_hpspap`, also the player path at :9627): Magnum Break, the player's and
  // the mercenary's, asks its HP but does not take it.
  if (skill.aegisName !== 'MS_MAGNUM' && skill.aegisName !== 'SM_MAGNUM') caster.hp -= cost.hp
  if (cost.zeny > 0) world.spendZeny(cost.zeny)
  const spheres=sphereCost(caster,skill,cast.level),heldSpheres=caster.spheres ?? 0
  const paidSpheres=spheres<0?heldSpheres:Math.min(spheres,heldSpheres),paidEnds=(caster.sphereEndsAtMs ?? []).slice(0,paidSpheres)
  if(spheres!==0) paySpheres(caster,paidSpheres)
  for(const item of requiredItems(skill,cast.level)){const amount=itemNeed(caster,skill,item.itemId,item.amount);if(amount>0)world.takeCarried(caster.id,item.itemId,amount)}
  const cooldown = skillLevel(skill.cooldown,cast.level) ?? 0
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

  runSkillHandler(step,caster,skill.id,()=>handler.use({
    enc,
    data,
    rng: step.rng,
    caster,
    target,
    skill,
    level: cast.level,
    nowMs: atMs,
    emit: (event) => step.events?.push(event),
    refundItem:(itemId,amount)=>world.giveCarried?.(caster.id,itemId,amount),
    ...(cast.selectedSkillId===undefined?{}:{selectedSkillId:cast.selectedSkillId}),
    step,
    ...(spheres===0?{}:{spheresPaid:spheres<0?heldSpheres:spheres}),
    ...(paidEnds.length===0?{}:{spheresPaidEndsAtMs:paidEnds})
  }))
  // skill.cpp:4608: a skill that does no damage tells the monster it was used on it.
  if (target !== caster && target.kind === 'monster' && skill.damageFlags.includes('NoDamage')) monsterEvent(step, target, { kind: 'skill', skillId: skill.id, damage: 0, ground: false })

  const nextAt = Math.max(atMs + afterCastDelayMs(caster, skill, cast.level), freeAt,caster.skillReadyAtMs ?? 0)
  // Attack delays only ever grow (unit.cpp:1969-1972): a combo the handler started keeps its own.
  caster.attackReadyAtMs = Math.max(caster.attackReadyAtMs ?? 0,cast.startedAtMs + caster.attackDelayMs, nextAt)
  if (caster.hp > 0) enc.next[caster.id] = nextAt
}

// --- What handlers build their effects from -----------------------------------------------------------------------

/** The monster a skill aimed at the enemy goes at: the usual target, or one of the row the rule picks (fight/row-pick.ts). */
function enemyTarget(enc: Encounter, caster: Combatant, action: SkillAction, data: GameData, area: boolean): Combatant | null {
  return enemyPicked(action.pick, enc, caster, area, data, () => pickTarget(enc, caster, data, area))
}

function isArea(skill:Skill,level:number):boolean {return (skillLevel(skill.splashArea,level) ?? 0)!==0 || skill.unit!==null}

/** The living fighters on the other side from the caster: whom an area skill hits (design 6.2: every monster in the fight). */
export function enemiesOf(ctx: SkillContext): Combatant[] {
  const side = isOnPlayerSide(ctx.enc, ctx.caster) ? ctx.enc.monsters : ctx.enc.players
  return side.filter((fighter) => fighter.hp > 0 && hasArrived(fighter, ctx.nowMs))
}

/** The skill's attacking element at the level used; `Weapon` is the element of what the caster holds or shoots. */
const rolledElements = new WeakMap<SkillContext, Element>()
function elementOf(ctx: SkillContext): Element {
  const listed = skillLevel(ctx.skill.element,ctx.level)
  // battle.cpp:3491-3492, 3537-3538: a random element is rolled for each use (NPC_RANDOMATTACK); the hit then
  // reports the element its damage used.
  if (listed === 'Random') {
    const element = ELEMENTS[ctx.rng.int(0, ELEMENTS.length - 1)]!
    rolledElements.set(ctx, element)
    return element
  }
  return listed === undefined || listed === 'Weapon' || listed === 'Endowed' ? ctx.caster.weapon.element : listed
}

function hitCountOf(ctx: SkillContext): number {
  return skillLevel(ctx.skill.hitCount,ctx.level) ?? 1
}

/**
 * BF_LONG or BF_SHORT (battle_range_type, battle.cpp:2671-2745): a player's by the skill's reach, a monster's by how
 * far it stands (`skillrange_by_distance: 14`, skill.conf:78), which is its attack reach here.
 */
export function skillIsRanged(ctx: Pick<SkillContext,'caster'|'skill'|'level'>): boolean {
  return ctx.caster.kind === 'player' ? skillReachCells(ctx.skill, ctx.level, ctx.caster) > 3 : ctx.caster.attackRangeCells > 3
}

export function reportSkillDamage(ctx: SkillContext, target: Combatant, hit: boolean, damage: number, kind?:IncomingHit['kind'],websConsumed?:number, hits?:number): number {
  const alive=target.hp>0
  if(statusEntry(ctx.caster.statuses,'Gravitation')?.[1].vals?.[1]===1&&ctx.skill.id!==484&&ctx.autocast!==true)damage=0
  const area=(skillLevel(ctx.skill.splashArea,ctx.level) ?? 0)!==0 || ctx.skill.unit!==null
  if(area && hit) reveal(ctx.step,target)
  const incoming:IncomingHit={sourceId:ctx.caster.id,amount:damage,kind:kind ?? (ctx.skill.type==='Magic'?'magic':ctx.skill.type==='Misc'?'misc':'weapon'),ranged:skillIsRanged(ctx),skillId:ctx.skill.id,skillLevel:ctx.level,...(!hit||ctx.skill.damageFlags.includes('IgnoreElement')||ctx.skill.type==='Magic'&&target.mobId!==null&&ctx.data.mob(target.mobId)?.immunities.magic?{}:{element:rolledElements.get(ctx) ?? elementOf(ctx)}),blocked:false}
  rolledElements.delete(ctx)
  if(websConsumed!==undefined){incoming.websConsumed=websConsumed;if(websConsumed>0)incoming.element='Fire'}
  hurt(ctx.step, ctx.caster, target, damage,incoming)
  damage=incoming.amount
  plagiarize(ctx.step,target,ctx.skill.id,ctx.level,damage)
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
    hits: Math.abs(hits ?? hitCountOf(ctx)),
    targetHp: target.hp,
    killed: target.hp <= 0
  })
  reportDeath(ctx.step, target)
  if(alive&&target.hp<=0&&damage>0)passiveSkillKill(ctx,target)
  if(ctx.caster.hp>0)runSkillHandler(ctx.step,ctx.caster,ctx.skill.id,()=>visitStatusHandlers(ctx.caster,(handler,status,name)=>handler.onSkillResolved?.({step:ctx.step,self:ctx.caster,status,name},ctx.skill,target,ctx.level,ctx.repeated===true)))
  // ref: skill.cpp:2410-2430 (skill_combo from skill_attack): any skill attack of the caster, ground units aside, ends
  // the combo window it was used in; a combo skill opens its next window after this.
  if(ctx.skill.unit===null && hasStatus(ctx.caster,'Combo')) endStatuses(ctx.step,ctx.caster,['Combo'])
  // A monster that lives through a skill that connected may turn to the member who used it (stage 4 Task 2); a miss
  // or a hit of no damage raises no attacked event (battle.cpp:345-362, 6763-6767).
  const connected = hit && damage > 0
  if (connected && target.hp > 0 && target.kind === 'monster' && isOnPlayerSide(ctx.enc, ctx.caster)) onMonsterHit(ctx.step, target, ctx.caster.id, 'other')
  return damage
}

/**
 * One target takes the skill as a weapon attack: the hit roll (skills are never critical and are not dodged by
 * luck, battle.cpp:3028-3050, 5424), then `physicalDamage` with the skill's ratio, hit count and element.
 * `hitPercent` is the skill's own bonus to the hit chance, a percentage of the chance; `flatBonus` see `SkillUse`.
 */
export function weaponHit(
  ctx: SkillContext,
  target: Combatant,
  options: { ratioPercent: number; hitPercent?: number; flatBonus?: number;fixedDamage?:number;defenseBeforeRatio?:boolean;matkBase?:boolean;ignoreFlee?:boolean;outcome?:{hit:boolean};usesAmmo?:boolean
    /** Hit count in place of the skill's listed one (Finger Offensive: one per sphere paid). */
    hits?: number
    /** Skill parts of the damage rules (`SkillUse`): Monk skills, Shield Chain's constant addition, Joint Beat's ×2. */
    extra?: Pick<SkillUse,'constantAddition'|'pierceFactor'|'sphereDamage'|'ratioTimes'>
    /** Points added to the hit chance after its limits (Shield Chain's +20, battle.cpp:3314-3315). */
    hitAfterCap?: number
    /** How the hit counts for the target's protections, in place of the skill type (monster Spiral Pierce: misc). */
    kind?: IncomingHit['kind'] }
): number {
  // An `ignoreFlee` skill lands after the perfect-hit roll (battle.cpp:3242-3253, NK_IGNOREFLEE).
  const hit = rollToHit(ctx.caster, target, ctx.rng, {skill:true,...(options.hitPercent===undefined?{}:{percent:options.hitPercent}),...(options.ignoreFlee === true ? { always: true } : {}),...(options.hitAfterCap===undefined?{}:{afterCap:options.hitAfterCap})})
  if(options.outcome!==undefined) options.outcome.hit=hit
  const use: SkillUse = {
    skillId: ctx.skill.id,
    level: ctx.level,
    ratioPercent: options.ratioPercent,
    hits: options.hits ?? hitCountOf(ctx),
    element: elementOf(ctx),
    ...options.extra,
    ...(options.flatBonus === undefined ? {} : { flatBonus: options.flatBonus }),
    ...(options.fixedDamage===undefined?{}:{fixedDamage:options.fixedDamage}),
    ...(options.defenseBeforeRatio===undefined?{}:{defenseBeforeRatio:options.defenseBeforeRatio}),
    ...(options.matkBase===undefined?{}:{matkBase:options.matkBase}),
    ...(options.usesAmmo===true?{usesAmmo:true}:{})
  }
  const dealsOnMiss = options.flatBonus !== undefined
  const result = hit || dealsOnMiss ? physicalDamageByHand(ctx.caster, target, { critical: false, skill: use, missed: !hit }, ctx.rng, ctx.data) : undefined
  return reportSkillDamage(ctx, target, hit, result?.right ?? 0,options.kind,result?.websConsumed,use.hits)
}

/** One target takes the skill as magic, which always hits: `magicalDamage` with the skill's ratio, hit count and element. */
export function magicHit(
  ctx: SkillContext,
  target: Combatant,
  options: { ratioPercent: number; splitAmong?: number; fixedDamage?: number;flatBonus?:number }
): number {
  const use: SkillUse = {
    skillId: ctx.skill.id,
    level: ctx.level,
    ratioPercent: options.ratioPercent,
    hits: hitCountOf(ctx),
    element: elementOf(ctx),
    ...(options.splitAmong === undefined ? {} : { splitAmong: options.splitAmong }),
    ...(options.fixedDamage === undefined ? {} : { fixedDamage: options.fixedDamage }),
    ...(options.flatBonus===undefined?{}:{magicFlatBonus:options.flatBonus})
  }
  return reportSkillDamage(ctx, target, true, magicalDamage(ctx.caster, target, use, ctx.rng, ctx.data))
}

/** Gives HP back to a fighter, up to its maximum (`status_heal`, status.cpp:1820-1840). */
export function healFighter(ctx: SkillContext, target: Combatant, amount: number): void {
  if(hasStatus(target,'Berserk')) return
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
  const lasts = durationMs ?? skillLevel(ctx.skill.duration1,ctx.level) ?? 0
  const applied=applyStatus(ctx.step,target,name,{source:ctx.caster,level:ctx.level,durationMs:lasts,ratePer10000:10000,noRateDef:true,noTickDef:true,...(more.vals===undefined?{}:{vals:more.vals})})
  if(applied && more.hitsLeft!==undefined){
    const status=target.statuses[name]
    if(status!==undefined) target.statuses={...target.statuses,[name]:{...status,hitsLeft:more.hitsLeft}}
  }
}
