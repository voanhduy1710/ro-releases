import { resolveNormalAttack } from '../combat/physical.ts'
import type { GameData } from '../data/game-data.ts'
import { itemHealing } from '../items/consumables.ts'
import type { Rng } from '../rng.ts'
import { revivePercent } from '../items/revive.ts'
import { chooseTurn, usesSkills } from '../rules/skill-rules.ts'
import { beginSkill, FASTEST_SWING_MS, finishCast } from '../skills/pipeline.ts'
import type { Character, Combatant, Encounter, PartyId } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { closeIn, distanceCells, inReach, inReachAt } from './approach.ts'
import { hurt, reportDeath } from './damage.ts'
import { encounterOutcome, openEncounter } from './encounter.ts'
import type { EncounterResult, GameEvent } from './events.ts'
import { chooseMonsterSkill, tickStatuses, tickZones } from './hooks.ts'
import { hitKindOf, onMonsterHit, rollRandomTarget } from './monster-target.ts'
import { reviveFighter } from './revive.ts'
import { fightEndsAt, followingActionAt, joinCheckDue, nextActionAt, nextActorId } from './schedule.ts'
import { recheckJoiners } from './joiners.ts'
import { refit } from './status-changes.ts'
import { canAttack, countAttackers, isOnPlayerSide, pickTarget } from './targeting.ts'
import { nextStatusAt } from '../statuses/due.ts'
import { nextZoneAt } from '../skills/zones.ts'
import type { IncomingHit } from '../statuses/registry.ts'
import { endStatuses } from './status-changes.ts'
import type { FightStep, FightWorld } from './world.ts'
import {disableSkill} from '../skills/failure.ts'
import {noStatuses,visitNormalAttackHandlers,visitAttackReplacements,visitAfterNormalAttack} from '../statuses/registry.ts'
import {runAttackReplacements,runNormalHitEffects} from '../skills/passives.ts'

export type StepOptions = {
  /** False to leave `events` empty: for long background runs whose blow-by-blow nobody reads. Default true. */
  collectEvents?: boolean
  /** Written on the attack and death events, so a listener with several fights can tell them apart. */
  partyId?: PartyId
  /** The characters behind the players. Left out, the players only make normal attacks. */
  world?: FightWorld
}

export type StepResult = { encounter: Encounter; events: GameEvent[]; result: EncounterResult }

/**
 * Runs every action of the fight that is due up to and including game time `untilMs`, in time order. The
 * encounter given is not changed; when nothing was due it is handed back as it is. One call over a long time and
 * many calls over short times give the same encounter, the same events and use the same random rolls.
 */
export function stepEncounter(enc: Encounter, untilMs: number, rng: Rng, data: GameData, options: StepOptions = {}): StepResult {
  const events: GameEvent[] = []
  const decided = encounterOutcome(enc)
  if (decided !== 'ongoing' || nextActionAt(enc) > untilMs) return { encounter: enc, events, result: decided }

  const sink = options.collectEvents === false ? null : events
  const working = openEncounter(enc)
  let result: EncounterResult = 'ongoing'
  while (result === 'ongoing' && nextActionAt(working) <= untilMs) {
    result = takeNextAction(working, rng, data, sink, options.partyId ?? null, options.world ?? null)
  }
  return { encounter: working, events, result }
}

/**
 * Does the one next thing of the fight - the earliest fighter's action, a roll for monsters wandering in
 * (stage 4 Task 3), or the time limit - and moves `nowMs`
 * to it. CHANGES the encounter given: only call it on a copy made by `openEncounter` or on a fresh
 * `startEncounter`. `events` null means nobody is listening; `partyId` is written on the events. With a `world`
 * the players follow their characters' rule lists (skills, items); without one they only attack.
 */
export function takeNextAction(
  enc: Encounter,
  rng: Rng,
  data: GameData,
  events: GameEvent[] | null,
  partyId: PartyId | null = null,
  world: FightWorld | null = null
): EncounterResult {
  const decided = encounterOutcome(enc)
  if (decided !== 'ongoing') return decided

  // Stage 4 Task 3: the roll for monsters wandering in is part of the fight's schedule; at a tie it comes first.
  if (joinCheckDue(enc) && enc.joinCheck !== undefined) {
    const atMs = enc.joinCheck.atMs
    enc.nowMs = atMs
    recheckJoiners({ enc, rng, data, atMs, partyId, events, world })
    return encounterOutcome(enc)
  }

  const id = nextActorId(enc)
  const limit = fightEndsAt(enc)
  const atMs = Math.min(id === null ? Infinity : enc.next[id] as number,nextStatusAt(enc),nextZoneAt(enc))
  if (atMs >= limit) {
    enc.nowMs = limit
    return 'timeout'
  }
  enc.nowMs = atMs
  const step: FightStep = { enc, rng, data, atMs, partyId, events, world }
  // A monster whose walk has ended by now attacks, and so counts for the Flee and defence penalties (unit.cpp:2944).
  countAttackers(enc, data, atMs)

  // The hooks of contract A9, in the agreed order.
  tickStatuses(enc, atMs, step)
  tickZones(enc, atMs, step)

  if (id === null || enc.next[id] !== atMs) return settle(step)

  const actor = fighterById(enc, id)
  if (actor === undefined || actor.hp <= 0) {
    delete enc.next[id]
    return settle(step)
  }

  const character = actor.kind === 'player' ? world?.character(actor.id) : undefined
  if (world !== null && character !== undefined) {
    playerTurn(step, world, actor)
    return settle(step)
  }
  // Stage 6 Task 4: a homunculus or mercenary fights like a member with no rule list: normal attacks at the focus.
  // Stage 6 Tasks 5 and 6: a homunculus or a mercenary first looks at its own skills (`FightWorld.homunculusTurn`,
  // `FightWorld.mercenaryTurn`).
  if (world !== null && (actor.kind === 'homunculus' || actor.kind === 'mercenary')) {
    const turn = actor.kind === 'homunculus' ? world.homunculusTurn?.(step, actor) : world.mercenaryTurn?.(step, actor)
    if (turn?.acted !== true) attackTurn(step, actor, turn?.skills === true)
    return settle(step)
  }

  enc.next[id] = followingActionAt(actor, atMs)
  if (actor.kind === 'monster' && chooseMonsterSkill(enc, actor, rng, data, step)) return settle(step)
  if (actor.kind === 'monster') rollRandomTarget(step, actor)

  const target = pickTarget(enc, actor, data)
  if (target !== null) normalAttack(step, actor, target)
  return settle(step)
}

/**
 * The end of an action: when a player-side fighter died or stood up in it, the companions leave or come back
 * (stage 6 Task 4, `FightWorld.companions`); then who has won, if anyone.
 */
function settle(step: FightStep): EncounterResult {
  if (step.companionsChanged === true) {
    step.companionsChanged = false
    step.world?.companions?.(step)
  }
  return encounterOutcome(step.enc)
}

function fighterById(enc: Encounter, id: string): Combatant | undefined {
  for (const fighter of enc.players) if (fighter.id === id) return fighter
  for (const fighter of enc.monsters) if (fighter.id === id) return fighter
  return undefined
}

/** One `onSkillFailure` callback per step, made once (a closure per turn costs an allocation, and `__name` under esbuild). */
const failureHandlers = new WeakMap<FightStep, (skillId: number) => void>()
function failureHandler(step: FightStep): (skillId: number) => void {
  let handler = failureHandlers.get(step)
  if (handler === undefined) {
    handler = (skillId) => disableSkill(step, skillId)
    failureHandlers.set(step, handler)
  }
  return handler
}

/**
 * One turn of a player that has a character: the skill it was casting lands, or it follows its rule list. Items
 * take no time, so after using one the list is asked again, up to `itemUsesPerTurn` items; a skill or an attack
 * ends the turn.
 */
function playerTurn(step: FightStep, world: FightWorld, actor: Combatant): void {
  let itemsUsed = 0
  for (;;) {
    // Asked for again after every item: what is carried has changed.
    const character = world.character(actor.id)
    if (character === undefined) return
    if (actor.casting !== undefined) {
      const end=actor.casting.endsAtMs
      if(end!==undefined&&end>step.atMs&&(actor.skills?.[278] ?? 0)>0){
        attackTurn(step,actor,usesSkills(character))
        if(actor.hp>0&&actor.casting!==undefined)step.enc.next[actor.id]=Math.min(end,step.enc.next[actor.id] ?? end)
        return
      }
      finishCast(step, actor, character)
      return
    }
    if (character.skillRules.length === 0) {
      attackTurn(step, actor, usesSkills(character))
      return
    }
    const { action, allyId } = chooseTurn(character, actor, step.enc, step.data, {
      zeny: world.zeny(),
      world,
      onSkillFailure:failureHandler(step),
      items: itemsUsed < tuning.itemUsesPerTurn
    })
    if (action.kind === 'item') {
      const ally = allyId === null ? undefined : step.enc.players.find((player) => player.id === allyId)
      if (ally !== undefined && ally.hp <= 0) reviveWithItem(step, world, actor, character, action.itemId, ally)
      else useItem(step, world, actor, character, action.itemId)
      itemsUsed++
      continue
    }
    if (action.kind === 'skill') beginSkill(step, actor, character, action, allyId)
    else attackTurn(step, actor, usesSkills(character))
    return
  }
}

/**
 * A reviving item (Yggdrasil Leaf: `itemskill ALL_RESURRECTION,1`) used on a dead ally: it stands up with the
 * share of its maximum HP the item's Resurrection level gives (resurrection.cpp:47-55, `status_revive`), its
 * statuses gone as death ends them. Like every item, no time passes.
 */
function reviveWithItem(step: FightStep, world: FightWorld, actor: Combatant, character: Character, itemId: number, ally: Combatant): void {
  const item = step.data.item(itemId)
  const percent = item === undefined ? 0 : revivePercent(item)
  if (percent <= 0) return
  world.takeCarried(actor.id, itemId, 1)
  step.events?.push({
    kind: 'itemUsed',
    atMs: step.atMs,
    partyId: step.partyId,
    characterId: actor.id,
    itemId,
    hpGained: 0,
    spGained: 0,
    hp: actor.hp,
    sp: actor.sp,
    left: (character.carried[itemId] ?? 1) - 1
  })
  reviveFighter(step, ally, percent, actor.id)
}

/**
 * The player makes a normal attack if it can do so now, and its next turn is set.
 *
 * - Carrying 90% of its weight limit or more it can do nothing but use items, so it waits one attack delay.
 * - After a skill, the next attack has its own earliest time (`attackReadyAtMs`): the turn moves there.
 * - A target that is still walking up is waited for; one that will not come closer is walked up to, at the
 *   walking pace of a player, and the fight is at close quarters from then on.
 * - A character with skills in its list (`skills`) gets its next turn as soon as a skill could follow the attack (one swing
 *   plus 100 ms, unit.cpp:1893-1897); that turn moves on to the next attack when no skill is used.
 */
function attackTurn(step: FightStep, actor: Combatant, skills: boolean): void {
  const { enc, atMs, data } = step
  const id = actor.id
  const delay = Math.max(actor.attackDelayMs, 1)
  const target = pickTarget(enc, actor, data)
  if (actor.overweight === true || !canAttack(actor, data) || target === null) {
    enc.next[id] = atMs + delay
    return
  }
  const ready = actor.attackReadyAtMs ?? 0
  if (atMs < ready) {
    enc.next[id] = ready
    return
  }
  if (!inReach(enc, target, actor.attackRangeCells, atMs, data)) {
    const arrives = inReachAt(enc, target, actor.attackRangeCells, data)
    if (arrives !== null && arrives > atMs) {
      enc.next[id] = arrives
      return
    }
    const walkMs = Math.max(distanceCells(enc, target, atMs, data) - actor.attackRangeCells, 1) * tuning.searchWalkMsPerCell
    if(actor.casting!==undefined){enc.next[id]=actor.casting.endsAtMs ?? atMs+delay;return}
    closeIn(enc, atMs + walkMs, data)
    enc.next[id] = atMs + walkMs
    return
  }

  normalAttack(step, actor, target)
  if(actor.hp<=0)return
  // A skill that took the attack's place (Triple Attack) may have set later times: delays only ever grow (unit.cpp:1969-1972).
  actor.attackReadyAtMs = Math.max(atMs + delay, actor.attackReadyAtMs ?? 0)
  enc.next[id] = Math.max(skills ? Math.min(atMs + delay, Math.max(actor.skillReadyAtMs ?? 0, atMs + actor.attackMotionMs + FASTEST_SWING_MS)) : atMs + delay, enc.next[id] ?? 0)
}

/** Uses one carried item: its healing goes to the fighter, the item is gone. An item is no action, so no time passes. */
function useItem(step: FightStep, world: FightWorld, actor: Combatant, character: Character, itemId: number): void {
  const item = step.data.item(itemId)
  if (item === undefined) return
  const healing = itemHealing(item, actor, character, step.rng, step.data)
  const hpGained = Math.min(healing.hp, actor.maxHp - actor.hp)
  const spGained = Math.min(healing.sp, actor.maxSp - actor.sp)
  actor.hp += hpGained
  actor.sp += spGained
  world.takeCarried(actor.id, itemId, 1)
  step.events?.push({
    kind: 'itemUsed',
    atMs: step.atMs,
    partyId: step.partyId,
    characterId: actor.id,
    itemId,
    hpGained,
    spGained,
    hp: actor.hp,
    sp: actor.sp,
    left: (character.carried[itemId] ?? 1) - 1
  })
  // Using an item makes the load lighter, which may lift the 90% weight limit.
  if (actor.overweight === true) refit(step, actor)
}

function normalAttack(step: FightStep, actor: Combatant, target: Combatant): void {
  // Fighters without statuses skip the status visits (the common case: this runs on every swing).
  if(!noStatuses(actor.statuses)) endStatuses(step,actor,['Cloaking','Chasewalk'])
  let intercepted=false
  if(!noStatuses(target.statuses)) visitNormalAttackHandlers(target,(handler,status,name)=>{
    if(!intercepted) intercepted=handler.onNormalAttack?.({step,self:target,name,status},actor)===true
  })
  if(intercepted){
    step.events?.push({kind:'attack',atMs:step.atMs,partyId:step.partyId,sourceId:actor.id,targetId:target.id,outcome:'miss',damage:0,hits:1,leftHandDamage:0,targetHp:target.hp,killed:target.hp<=0})
    return
  }
  // ref: battle.cpp:7267-7285: Triple Attack is rolled after the target's interceptions and before Sacrifice.
  if(runAttackReplacements(step,actor,target)) return
  let replaced=false
  if(!noStatuses(actor.statuses)) visitAttackReplacements(actor,(handler,status,name)=>{if(!replaced)replaced=handler.replaceNormalAttack?.({step,self:actor,name,status},target)===true})
  if(replaced)return
  const attack = resolveNormalAttack(actor, target, step.rng, step.data)
  const plant=target.mobId===null?undefined:step.data.mob(target.mobId)?.immunities
  const incoming:IncomingHit={sourceId:actor.id,amount:attack.damage+attack.leftHandDamage,kind:'weapon',ranged:actor.attackRangeCells>3,skillId:null,...(actor.kind==='player'&&(attack.damage>0||attack.connected===true)&&!(actor.attackRangeCells>3?plant?.ranged:plant?.melee)?{element:actor.weapon.element}:{}),blocked:false}
  if(attack.websConsumed!==undefined){incoming.websConsumed=attack.websConsumed;if(attack.websConsumed>0)incoming.element='Fire'}
  hurt(step, actor, target, incoming.amount,incoming)
  const damage=incoming.amount
  // A monster that lives through a blow that connected may turn to its attacker (stage 4 Task 2). A miss, a perfect
  // dodge or a blow that did nothing raises no attacked event (battle.cpp:345-362 needs `dmg_lv > ATK_BLOCK`; a
  // blow of no damage is turned into ATK_MISS at 6763-6767).
  const connected = attack.outcome === 'hit' || attack.outcome === 'critical'
  if (connected && target.hp > 0 && target.kind === 'monster' && isOnPlayerSide(step.enc, actor)) {
    onMonsterHit(step, target, actor.id, hitKindOf(actor, target, step.data))
  }

  const killed = target.hp <= 0
  step.events?.push({
    kind: 'attack',
    atMs: step.atMs,
    partyId: step.partyId,
    sourceId: actor.id,
    targetId: target.id,
    outcome: incoming.blocked?'miss':attack.outcome,
    damage,
    hits: attack.hits,
    leftHandDamage: incoming.blocked?0:Math.trunc(attack.leftHandDamage*incoming.amount/Math.max(attack.damage+attack.leftHandDamage,1)),
    targetHp: target.hp,
    killed
  })
  // skill_additional_effect (skill.cpp:1290-1360): a connecting normal attack on a living target (auto Blitz Beat).
  if (!killed && actor.hp > 0 && !incoming.blocked && (attack.outcome === 'hit' || attack.outcome === 'critical')) runNormalHitEffects(step, actor, target)
  // battle.cpp:7489: Auto Spell rolls after every normal attack, a miss included.
  visitAfterNormalAttack(actor,(handler,status,name)=>handler.afterNormalAttack?.({step,self:actor,name,status},target))
  // Whoever was attacking a dead fighter turns to someone else, and the dead one attacks nobody.
  if (killed) reportDeath(step, target)
}
