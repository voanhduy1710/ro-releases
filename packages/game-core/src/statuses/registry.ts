import type { Stat, Stats,Skill,Element } from '@ro-idle/game-data'
import type { Combatant, CombatantStatus } from '../state/types.ts'
import type { FightStep } from '../fight/world.ts'
import type {ResolvedBonusEffect} from '../equipment/bonus-set.ts'

export type StatusEndReason = 'expired' | 'removed' | 'death' | 'replaced' | 'dispelled'
export type StatusContext = {
  step: FightStep
  self: Combatant
  name: string
  status: Readonly<CombatantStatus>
}
export type IncomingHit = { sourceId: string; amount: number; kind: 'weapon'|'magic'|'misc'; ranged: boolean; skillId: number|null;skillLevel?:number;element?:Element;websConsumed?:number; blocked: boolean }
export type OutgoingHit = { targetId: string; amount: number; kind: 'weapon'|'magic'|'misc'; skillId: number|null }

/**
 * What a status does, by the status's name in `statuses.json` (contract A5). A status is plain data on the
 * fighter (`Combatant.statuses`) and on the character (`Character.statuses`); the handler turns it into numbers
 * each time the fighter is worked out again. Stage 3 has only timed buffs; stage 5 adds hooks for ailments.
 */
export type StatusHandler = {
  blocks?(status:CombatantStatus,state:string):boolean
  onBeforeHit?(ctx:StatusContext,hit:IncomingHit):void
  onSkillResolved?(ctx:StatusContext,skill:Skill,target:Combatant,level:number,repeated:boolean):void
  onCastStart?(ctx:StatusContext,skill:import('@ro-idle/game-data').Skill):void
  onHpTaken?(ctx:StatusContext,source:Combatant,amount:number):void
  bonuses?(status:CombatantStatus):ResolvedBonusEffect[]
  priority?:number
  started?(ctx:StatusContext):void
  poolPercent?(status:CombatantStatus,pool:'hp'|'sp'):number
  weaponRatioBonus?(status:CombatantStatus):number
  /** Skill-ratio points for normal attacks (and Auto Counter) only. */
  normalRatioBonus?(status:CombatantStatus):number
  /** Additive ASPD rate changes and the mutually exclusive quicken family (status.cpp:8410-8472). */
  aspdRate?(status:CombatantStatus):{add?:number;quicken?:number}
  /** Before a normal attack rolls hit/critical/damage; true means the status handled it. */
  onNormalAttack?(ctx:StatusContext,source:Combatant):boolean
  replaceNormalAttack?(ctx:StatusContext,target:Combatant):boolean
  /**
   * The attacker's own statuses, after each normal attack it makes is worked out and dealt, hit, miss or blocked
   * alike (`battle_weapon_attack` after `battle_calc_attack`, battle.cpp:7489). Not after a Blade Stop catch or an
   * attack replaced by another skill, which leave that function earlier.
   */
  afterNormalAttack?(ctx:StatusContext,target:Combatant):void
  start?(ctx: StatusContext): number[]
  modify?(status: CombatantStatus, fighter: Combatant): void
  tickMs?: number | ((status:CombatantStatus)=>number)
  tick?(ctx: StatusContext): void
  end?(ctx: StatusContext, reason: StatusEndReason): void
  onDamageTaken?(ctx: StatusContext, hit: IncomingHit): IncomingHit
  /** Runs before Safety Wall / Pneuma (battle.cpp:1743,1820 in battle_calc_damage; Kyrie battle.cpp:1291 before 1440/1475). */
  beforeCellProtection?: boolean
  onAttackLanded?(ctx: StatusContext, hit: OutgoingHit): void
  /**
   * A player's stats: changes `stats` in place. It runs after job bonuses, passive skills and gear are in, in the
   * order the statuses were registered. `fromCards(stat)` is the part of a stat that cards give, which some
   * statuses leave out of a percentage.
   */
  stats?(status: CombatantStatus, stats: Stats, fromCards: (stat: Stat) => number): void
  /** A player's defences, after they are worked out from the stats: changes `values` in place. */
  defenses?(status: CombatantStatus, values: StatusDefenses): void
  /** A fighter that is not built from a character (a monster): changes its numbers in place. */
  fighter?(status: CombatantStatus, fighter: Combatant): void
  /** Percentage points added to the damage of the fighter's weapon attacks (`battle_get_atkpercent`). */
  attackPercent?(status: CombatantStatus): number
}

/** The derived values of a player that stage 3's statuses change. */
export type StatusDefenses = { def2: number; mdef: number }

type Statuses = Readonly<Record<string, CombatantStatus>>

const handlers = new Map<string, StatusHandler>()
/** Each handler's place in the registration order (a name registered again keeps its first place, as in `handlers`). */
const registrationOrder = new Map<string, number>()
const indexCache=new WeakMap<Statuses,Map<string,readonly [string,CombatantStatus]>>()
function indexed(statuses:Statuses):Map<string,readonly [string,CombatantStatus]> {
  let index=indexCache.get(statuses)
  if(index===undefined){index=new Map(Object.entries(statuses).map(([name,status])=>[name.toLowerCase(),[name,status] as const]));indexCache.set(statuses,index)}
  return index
}
/** True when there is no status at all: the common case, answered without building the name index. */
export function noStatuses(statuses:Statuses):boolean {
  for(const _name in statuses) return false
  return true
}
export function statusEntry(statuses:Statuses,name:string):readonly [string,CombatantStatus]|undefined {
  if(noStatuses(statuses)) return undefined
  return indexed(statuses).get(name.toLowerCase())
}
export function statusTickMs(handler:StatusHandler,status:CombatantStatus):number|null {
  const interval=typeof handler.tickMs==='function'?handler.tickMs(status):handler.tickMs
  return interval!==undefined && interval>0?interval:null
}
let revision=0
type ActiveEntry=[string,StatusHandler,CombatantStatus]
type ActiveHandlers={revision:number;entries:ActiveEntry[];normal:ActiveEntry[];replacements:ActiveEntry[];hpTaken:ActiveEntry[];beforeHit:ActiveEntry[];attackPercent:number;weaponRatio:number;normalRatio:number}
const EMPTY_ACTIVE:ActiveEntry[]=[]
const activeCache=new WeakMap<Statuses,ActiveHandlers>()
/** The handlers of no status at all (shared, never changed). */
const NO_ACTIVE:ActiveHandlers={revision:-1,entries:EMPTY_ACTIVE,normal:EMPTY_ACTIVE,replacements:EMPTY_ACTIVE,hpTaken:EMPTY_ACTIVE,beforeHit:EMPTY_ACTIVE,attackPercent:100,weaponRatio:0,normalRatio:0}

/** Adds a status. The order of registration is the order in which statuses change a player's stats. */
export function registerStatus(name: string, handler: StatusHandler): void {
  const key = name.toLowerCase()
  handlers.set(key, handler)
  if (!registrationOrder.has(key)) registrationOrder.set(key, registrationOrder.size)
  revision++
}

export function hasStatusHandler(name: string): boolean {
  return handlers.has(name.toLowerCase())
}

export function statusHandler(name: string): StatusHandler | undefined { return handlers.get(name.toLowerCase()) }

function activeFor(statuses:Statuses):ActiveHandlers {
  if(noStatuses(statuses)) return NO_ACTIVE
  let cached=activeCache.get(statuses)
  if(cached?.revision!==revision){
    const index=indexed(statuses)
    // The fighter's few statuses with a handler, in registration order, then (stable) by priority.
    const ranked:[number,ActiveEntry][]=[]
    for(const [key,entry] of index){const handler=handlers.get(key);if(handler!==undefined) ranked.push([registrationOrder.get(key)!,[entry[0],handler,entry[1]]])}
    ranked.sort((a,b)=>(a[1][1].priority ?? 0)-(b[1][1].priority ?? 0)||a[0]-b[0])
    const entries:ActiveEntry[]=ranked.map(([,entry])=>entry)
    let attackPercent=100,weaponRatio=0,normalRatio=0
    for(const [,handler,status] of entries){attackPercent+=handler.attackPercent?.(status) ?? 0;weaponRatio+=handler.weaponRatioBonus?.(status) ?? 0;normalRatio+=handler.normalRatioBonus?.(status) ?? 0}
    const beforeHit=entries.some(([,handler])=>handler.onBeforeHit!==undefined)?entries.filter(([,handler])=>handler.onBeforeHit!==undefined):EMPTY_ACTIVE
    cached={revision,entries,normal:entries.filter(([,handler])=>handler.onNormalAttack!==undefined),replacements:entries.filter(([,handler])=>handler.replaceNormalAttack!==undefined),hpTaken:entries.filter(([,handler])=>handler.onHpTaken!==undefined),beforeHit,attackPercent,weaponRatio,normalRatio};activeCache.set(statuses,cached)
  }
  return cached
}

/** Runs `use` for each active status that has a handler, in reference calculation order. */
function forEachActive(statuses: Statuses, use: (handler: StatusHandler, status: CombatantStatus, name:string) => void): void {
  for(const [name,handler,status] of activeFor(statuses).entries) use(handler,status,name)
}

export function visitNormalAttackHandlers(fighter:Combatant,use:(handler:StatusHandler,status:CombatantStatus,name:string)=>void):void {
  for(const [name,handler,status] of activeFor(fighter.statuses).normal) if(fighter.statuses[name]===status)use(handler,status,name)
}
export function visitAfterNormalAttack(fighter:Combatant,use:(handler:StatusHandler,status:CombatantStatus,name:string)=>void):void {
  for(const [name,handler,status] of activeFor(fighter.statuses).entries)if(handler.afterNormalAttack!==undefined&&fighter.statuses[name]===status)use(handler,status,name)
}
export function visitAttackReplacements(fighter:Combatant,use:(handler:StatusHandler,status:CombatantStatus,name:string)=>void):void {
  for(const [name,handler,status] of activeFor(fighter.statuses).replacements)if(fighter.statuses[name]===status)use(handler,status,name)
}

export function visitHpTakenHandlers(fighter:Combatant,use:(handler:StatusHandler,status:CombatantStatus,name:string)=>void):void {
  for(const [name,handler,status] of activeFor(fighter.statuses).hpTaken)if(fighter.statuses[name]===status)use(handler,status,name)
}

export function visitBeforeHitHandlers(fighter:Combatant,use:(handler:StatusHandler,status:CombatantStatus,name:string)=>void):void {
  for(const [name,handler,status] of activeFor(fighter.statuses).beforeHit)if(fighter.statuses[name]===status)use(handler,status,name)
}

/** Reuses derived handler lookup instead of allocating status lists on every incoming/outgoing hit. */
export function visitStatusHandlers(fighter:Combatant,use:(handler:StatusHandler,status:CombatantStatus,name:string)=>void):void {
  forEachActive(fighter.statuses,(handler,status,name)=>{if(fighter.statuses[name]===status) use(handler,status,name)})
}

export function applyStatusStats(statuses: Statuses, stats: Stats, fromCards: (stat: Stat) => number): void {
  forEachActive(statuses, (handler, status) => handler.stats?.(status, stats, fromCards))
}

export function statusAspdRate(statuses:Statuses):number {
  let add=0,quicken=0
  forEachActive(statuses,(handler,status)=>{const rate=handler.aspdRate?.(status);add+=rate?.add ?? 0;quicken=Math.max(quicken,rate?.quicken ?? 0)})
  return add-quicken
}

export function statusPoolPercent(statuses:Statuses,pool:'hp'|'sp'):number {
  let total=0;forEachActive(statuses,(handler,status)=>{total+=handler.poolPercent?.(status,pool) ?? 0});return total
}
export function statusBonuses(statuses:Statuses):ResolvedBonusEffect[] {
  const bonuses:ResolvedBonusEffect[]=[];forEachActive(statuses,(handler,status)=>{bonuses.push(...(handler.bonuses?.(status) ?? []))});return bonuses
}
export function statusWeaponRatioBonus(statuses:Statuses):number {
  return activeFor(statuses).weaponRatio
}

export function applyStatusDefenses(statuses: Statuses, values: StatusDefenses): void {
  forEachActive(statuses, (handler, status) => handler.defenses?.(status, values))
}

/** Applies the statuses of a fighter that was just built from its monster. Changes the fighter given. */
export function applyStatusesToFighter(fighter: Combatant): void {
  forEachActive(fighter.statuses, (handler, status) => handler.fighter?.(status, fighter))
  applyFinalStatusModifiers(fighter)
}

/** Final derived values, after the existing stat/defense hooks; applies to players and monsters alike. */
export function applyFinalStatusModifiers(fighter: Combatant): void {
  const criticalBefore=fighter.critical
  forEachActive(fighter.statuses, (handler,status)=>handler.modify?.(status,fighter))
  // The player's critical is already doubled by a katar (derived.ts); the status bonuses come before the doubling in
  // the reference (status.cpp:6146-6150), so the change they made counts twice.
  if(fighter.kind==='player'&&fighter.weapon.type==='Katar')fighter.critical=Math.min(32767,fighter.critical+fighter.critical-criticalBefore)
  fighter.hit=Math.max(1,Math.min(32767,fighter.hit))
  fighter.flee=Math.max(1,Math.min(32767,fighter.flee))
  fighter.def=Math.max(-128,Math.min(127,fighter.def))
  fighter.mdef=Math.max(-128,Math.min(127,fighter.mdef))
}

/** Damage of the fighter's weapon attacks in percent, 100 when no status changes it (battle.cpp:4355-4375). */
export function attackPercentOf(fighter: Combatant): number {
  return activeFor(fighter.statuses).attackPercent
}
export function statusNormalRatioBonus(statuses:Statuses):number {
  return activeFor(statuses).normalRatio
}
