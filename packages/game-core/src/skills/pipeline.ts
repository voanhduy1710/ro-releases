import {skillLevel} from './level.ts'
import type { Element, Skill } from '@ro-idle/game-data'
import { rollToHit } from '../combat/hit.ts'
import { magicalDamage } from '../combat/magical.ts'
import { physicalDamageByHand } from '../combat/physical.ts'
import type { SkillUse } from '../combat/skill-use.ts'
import type { GameData } from '../data/game-data.ts'
import { bonusValue, grantedSkillLevel, hasBonus, modifierExactly } from '../equipment/bonus-set.ts'
import { inReach } from '../fight/approach.ts'
import { hurt, reportDeath } from '../fight/damage.ts'
import { endStatuses,refit } from '../fight/status-changes.ts'
import { isOnPlayerSide, pickTarget } from '../fight/targeting.ts'
import type { FightStep } from '../fight/world.ts'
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
  // skill_castfix returns int32 before skill_castfix_sc applies player status modifiers.
  time=Math.max(Math.trunc(time),0)
  if(caster.kind==='monster')return time
  const slow=ignoreStatus?undefined:statusValue(caster,'Slowcast',0)
  if (slow !== undefined) time += time * slow / 100
  const suffragium=ignoreStatus?undefined:statusValue(caster,'Suffragium',0)
  if (suffragium !== undefined) time -= time * suffragium / 100
  return Math.max(Math.trunc(time), 0)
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
  return {sp,hp,zeny:skill.requires.zenyCost[at] ?? 0}
}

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

/** Whom a rule's skill goes at: what the rule says, else the enemy for attack and ground skills and oneself for the rest. */
export function aimOf(skill: Skill, action: SkillAction): 'self' | 'enemy' {
  if (action.target !== undefined) return action.target
  if(skill.targetType==='Ground'&&skill.unit?.flags.includes('NoEnemy'))return 'self'
  return skill.targetType === 'Attack' || skill.targetType === 'Ground' ? 'enemy' : 'self'
}

/** The level at which the fighter knows a skill: learned, or lent by gear, whichever is higher. */
function knownLevel(character: Character, caster: Combatant, skillId: number): number {
  return Math.max(character.skills[skillId] ?? 0, grantedSkillLevel(caster.bonuses, skillId))
}

/**
 * Why the fighter cannot start this skill now, as one word; null when it can. These are the checks of
 * `skill_check_condition_castbegin` (skill.cpp:9300-9520) that have a meaning here: known, in this version, SP,
 * HP, zeny, weapon and ammunition, weight, cooldown, and a target in reach.
 */
/** The gem stones (item group GEMSTONE, db/pre-re/item_group_db.yml): Yellow, Red and Blue Gemstone. */
const GEMSTONES:ReadonlySet<number>=new Set([715,716,717])
const HOCUS_POCUS=290,GANBANTEIN=483

/**
 * The items a skill takes at this level, as both the check and the payment use them (`skill_get_requirement`,
 * skill.cpp:9936-9946). With the Mistress card (`bNoGemStone`) or under Into the Abyss a gem stone costs nothing,
 * except for Hocus Pocus and Ganbantein, which take one fewer, at least one.
 */
export function itemRequirements(skill:Skill,level:number,caster:Combatant):{itemId:number;amount:number}[] {
  const noGems=hasBonus(caster.bonuses,'noGemstones')||hasStatus(caster,'Intoabyss')
  const items:{itemId:number;amount:number}[]=[]
  for(const item of skill.requires.items){
    if(item.level!==null&&item.level!==level)continue
    let amount=item.amount
    if(noGems&&GEMSTONES.has(item.itemId))amount=skill.id===HOCUS_POCUS||skill.id===GANBANTEIN?Math.max(amount-1,1):0
    if(amount>0)items.push({itemId:item.itemId,amount})
  }
  return items
}

export function skillProblem(
  character: Character,
  caster: Combatant,
  action: SkillAction,
  enc: Encounter,
  data: GameData,
  zeny: number,
  castTarget?: Combatant,
  onFailure?:(skillId:number)=>void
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
  if (hasStatus(caster,'Hiding') && !skill.flags.includes('AllowWhenHidden')) return 'state'
  if (hasStatus(caster,'Dancing') && !skill.flags.includes('AllowWhenPerforming') && (!hasStatus(caster,'Longing')||skill.flags.includes('IsSong')||skill.flags.includes('IsEnsemble'))) return 'state'
  if (skill.flags.includes('IsEnsemble') && ensemblePartner({enc,data},caster,skill.id)===null) return 'state'

  const cost = skillCost(skill, level, caster)
  if (caster.sp < cost.sp) return 'sp'
  // The reference refuses a skill whose HP cost would leave nothing (skill.cpp:9496).
  if (cost.hp > 0 && caster.hp <= cost.hp) return 'hp'
  if (zeny < cost.zeny) return 'zeny'
  if ((caster.cooldowns?.[skill.id] ?? 0) > enc.nowMs) return 'cooldown'

  const requires = skill.requires
  const spheres=requires.spiritSphereCost[Math.min(level,13)-1] ?? 0
  if ((caster.spheres ?? 0)<(spheres<0?1:spheres)) return 'spheres'
  if (requires.statuses.some(name=>!hasStatus(caster,name))) return 'status'
  if (itemRequirements(skill,level,caster).some(item=>(character.carried[item.itemId] ?? 0)<item.amount)) return 'item'
  const hpLimit=requires.maxHpTrigger[Math.min(level,13)-1] ?? 0
  if (hpLimit>0 && Math.trunc(caster.hp*100/caster.maxHp)>hpLimit) return 'hp'
  if (requires.state==='Shield' && (character.equipment.leftHand===undefined || character.equipment.leftHand===character.equipment.rightHand || caster.leftWeapon!==null)) return 'state'
  const rental=requires.state==='Cart'?'MC_PUSHCART':requires.state==='Riding'?'KN_RIDING':requires.state==='Falcon'?'HT_FALCON':null
  if (rental!==null && (!tuning.rentalsFree || (character.skills[data.skillByName(rental)?.id ?? -1] ?? 0)<=0)) return 'state'
  if (requires.state==='Water' && tuning.waterBallNeedsWater) return 'state'
  if (requires.weapons !== null && !requires.weapons.includes(caster.weapon.type)) return 'weapon'
  if (requires.ammo !== null) {
    const ammo = character.ammo === null ? undefined : data.item(character.ammo)
    if (ammo === undefined || ammo.ammoType === null || !requires.ammo.includes(ammo.ammoType)) return 'ammo'
  }

  if (aimOf(skill, action) === 'self') {
    try{return handler.usableOn?.(caster,caster,level,action.selectedSkillId,data)===false?'wrongTarget':null}
    catch{onFailure?.(skill.id);return 'handlerFailed'}
  }
  const target = castTarget ?? pickTarget(enc, caster, data, isArea(skill,level))
  if (target === null) return 'noTarget'
  if(!canBeTargeted(enc,caster,target,(skillLevel(skill.splashArea,level) ?? 0)!==0 || skill.unit!==null,data)) return 'noTarget'
  if(handler.usableOn!==undefined){
    try {if(!handler.usableOn(caster,target,level,action.selectedSkillId,data)) return 'wrongTarget'}
    catch {onFailure?.(skill.id);return 'handlerFailed'}
  }
  return inReach(enc, target, skillReachCells(skill, level, caster), enc.nowMs, data) ? null : 'outOfReach'
}

/**
 * The fighter starts a skill at `step.atMs`: a skill with a cast time lands when the cast ends (the fighter's
 * entry in `Encounter.next`), one without lands at once. The caller has checked `skillProblem`.
 */
export function beginSkill(step: FightStep, caster: Combatant, character: Character, action: SkillAction): void {
  const skill = step.data.skill(action.skillId)
  if (skill === undefined || skillProblem(character,caster,action,step.enc,step.data,step.world?.zeny() ?? 0,undefined,id=>disableSkill(step,id))!==null) {
    step.enc.next[caster.id]=step.atMs+Math.max(caster.attackDelayMs,MIN_SKILL_DELAY_MS)
    return
  }
  const targetId = aimOf(skill, action) === 'self' ? caster.id : (pickTarget(step.enc, caster,step.data,isArea(skill,action.level))?.id ?? caster.id)
  const castMs = castMsOf(caster, skill, action.level)
  const cast:PendingCast = { skillId: skill.id, level: action.level, targetId, startedAtMs: step.atMs, defenseReduction:skill.castDefenseReduction,...(action.selectedSkillId===undefined?{}:{selectedSkillId:action.selectedSkillId}) }
  runSkillHandler(step,skill.id,()=>visitStatusHandlers(caster,(handler,status,name)=>handler.onCastStart?.({step,self:caster,status,name},skill)))
  // The reference consumes these at cast start even if the eventual cast is interrupted; skill_castfix_sc returns
  // before Suffragium for monsters (skill.cpp:10210-10228).
  if(caster.kind!=='monster')endStatuses(step,caster,['Suffragium'])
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
  const action: SkillAction = { kind: 'skill', skillId: cast.skillId, level: cast.level, target: selfAimed ? 'self' : 'enemy',...(cast.selectedSkillId===undefined?{}:{selectedSkillId:cast.selectedSkillId}) }

  const freeAt = Math.max(cast.startedAtMs + caster.attackMotionMs + FASTEST_SWING_MS, cast.startedAtMs + MIN_SKILL_DELAY_MS)
  const failed =
    skill === undefined ||
    handler === undefined ||
    world === null ||
    target === undefined ||
    target.hp <= 0 ||
    skillProblem(character, caster, action, enc, data, world.zeny(), target,id=>disableSkill(step,id)) !== null
  const fogFailed=!failed&&!selfAimed&&skill.targetType==='Attack'&&enc.players.includes(caster)!==enc.players.includes(target)&&hasStatus(target,'Fogwall')&&step.rng.int(0,99)<75
  if (failed||fogFailed) {
    enc.next[caster.id] = Math.max(freeAt, atMs + MIN_SKILL_DELAY_MS)
    step.events?.push({ kind: 'castCancel', atMs, partyId: step.partyId, sourceId: caster.id, skillId: cast.skillId })
    return
  }

  const cost = skillCost(skill, cast.level, caster)
  caster.sp -= cost.sp
  caster.hp -= cost.hp
  if (cost.zeny > 0) world.spendZeny(cost.zeny)
  const spheres=skill.requires.spiritSphereCost[Math.min(cast.level,13)-1] ?? 0
  if(spheres!==0) caster.spheres=spheres<0?0:(caster.spheres ?? 0)-spheres
  for(const item of itemRequirements(skill,cast.level,caster)) world.takeCarried(caster.id,item.itemId,item.amount)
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

  runSkillHandler(step,skill.id,()=>handler.use({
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
    step
  }))

  const nextAt = Math.max(atMs + afterCastDelayMs(caster, skill, cast.level), freeAt,caster.skillReadyAtMs ?? 0)
  caster.attackReadyAtMs = Math.max(caster.attackReadyAtMs ?? 0,cast.startedAtMs + caster.attackDelayMs, nextAt)
  if (caster.hp > 0) enc.next[caster.id] = nextAt
}

// --- What handlers build their effects from -----------------------------------------------------------------------

function isArea(skill:Skill,level:number):boolean {return (skillLevel(skill.splashArea,level) ?? 0)!==0 || skill.unit!==null}

/** The living fighters on the other side from the caster: whom an area skill hits (design 6.2: every monster in the fight). */
export function enemiesOf(ctx: SkillContext): Combatant[] {
  const side = isOnPlayerSide(ctx.enc, ctx.caster) ? ctx.enc.monsters : ctx.enc.players
  return side.filter((fighter) => fighter.hp > 0)
}

/** The skill's attacking element at the level used; `Weapon` is the element of what the caster holds or shoots. */
function elementOf(ctx: SkillContext): Element {
  const listed = skillLevel(ctx.skill.element,ctx.level)
  return listed === undefined || listed === 'Weapon' || listed === 'Endowed' || listed === 'Random' ? ctx.caster.weapon.element : listed
}

function hitCountOf(ctx: SkillContext): number {
  return skillLevel(ctx.skill.hitCount,ctx.level) ?? 1
}

export function reportSkillDamage(ctx: SkillContext, target: Combatant, hit: boolean, damage: number, kind?:IncomingHit['kind'],websConsumed?:number): number {
  const alive=target.hp>0
  if(statusEntry(ctx.caster.statuses,'Gravitation')?.[1].vals?.[1]===1&&ctx.skill.id!==484&&ctx.autocast!==true)damage=0
  const area=(skillLevel(ctx.skill.splashArea,ctx.level) ?? 0)!==0 || ctx.skill.unit!==null
  if(area && hit) reveal(ctx.step,target)
  const incoming:IncomingHit={sourceId:ctx.caster.id,amount:damage,kind:kind ?? (ctx.skill.type==='Magic'?'magic':ctx.skill.type==='Misc'?'misc':'weapon'),ranged:skillReachCells(ctx.skill,ctx.level,ctx.caster)>3,skillId:ctx.skill.id,skillLevel:ctx.level,...(!hit||ctx.skill.damageFlags.includes('IgnoreElement')||ctx.skill.type==='Magic'&&target.mobId!==null&&ctx.data.mob(target.mobId)?.immunities.magic?{}:{element:elementOf(ctx)}),blocked:false}
  if(websConsumed!==undefined){incoming.websConsumed=websConsumed;if(websConsumed>0)incoming.element='Fire'}
  hurt(ctx.step, ctx.caster, target, damage,incoming)
  damage=incoming.amount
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
  if(alive&&target.hp<=0&&damage>0)passiveSkillKill(ctx,target)
  if(ctx.caster.hp>0)runSkillHandler(ctx.step,ctx.skill.id,()=>visitStatusHandlers(ctx.caster,(handler,status,name)=>handler.onSkillResolved?.({step:ctx.step,self:ctx.caster,status,name},ctx.skill,target,ctx.level,ctx.repeated===true)))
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
  options: { ratioPercent: number; hitPercent?: number; flatBonus?: number;fixedDamage?:number;defenseBeforeRatio?:boolean;matkBase?:boolean;hitAfterCap?:number;constantAddition?:SkillUse['constantAddition'];ratioTimes?:number;kind?:IncomingHit['kind'] }
): number {
  const hit = rollToHit(ctx.caster, target, ctx.rng, {skill:true,...(options.hitPercent===undefined?{}:{percent:options.hitPercent}),...(options.hitAfterCap===undefined?{}:{afterCap:options.hitAfterCap})})
  const use: SkillUse = {
    skillId: ctx.skill.id,
    level: ctx.level,
    ratioPercent: options.ratioPercent,
    hits: hitCountOf(ctx),
    element: elementOf(ctx),
    ...(options.flatBonus === undefined ? {} : { flatBonus: options.flatBonus }),
    ...(options.fixedDamage===undefined?{}:{fixedDamage:options.fixedDamage}),
    ...(options.defenseBeforeRatio===undefined?{}:{defenseBeforeRatio:options.defenseBeforeRatio}),
    ...(options.matkBase===undefined?{}:{matkBase:options.matkBase}),
    ...(options.constantAddition===undefined?{}:{constantAddition:options.constantAddition}),
    ...(options.ratioTimes===undefined?{}:{ratioTimes:options.ratioTimes})
  }
  const dealsOnMiss = options.flatBonus !== undefined
  const result = hit || dealsOnMiss ? physicalDamageByHand(ctx.caster, target, { critical: false, skill: use, missed: !hit }, ctx.rng, ctx.data) : undefined
  return reportSkillDamage(ctx, target, hit, result?.right ?? 0,options.kind,result?.websConsumed)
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
