import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import type { Rng } from '../rng.ts'
import type { CharacterId, Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { approachMs, distanceCells } from './approach.ts'
import { isFrontLine, reachOf } from './line.ts'
import { canAttack, countAttackers, targetOf } from './targeting.ts'

/**
 * Whom a monster goes for in a party fight, after the reference's monster AI (`mob_ai_sub_hard`,
 * reference/src/map/mob.cpp:1936-1995, and `mob_can_changetarget`, 1229-1262), with the monster's real mode flags
 * from the data (`Mob.behavior`). The target is kept on the monster as `targetId`; `approachMs` is measured to that
 * member, so back-line members keep their free time.
 *
 * The reference's states, as positions are abstract here (design 6.2):
 * - `idle` (MSS_IDLE): it has no target. Whoever hits it becomes its target.
 * - `chase` (MSS_RUSH): it is still walking to its target. It turns to whoever hits it only with
 *   `changeTargetChase`; to whoever starts a cast on it with `castSensorChase`.
 * - `attack` (MSS_BERSERK): its target is within its reach. It turns only with `changeTargetMelee`, and only to a
 *   normal attack from within its reach plus one cell (battle.cpp:7423-7426 sets `norm_attacked_id`).
 * Provoke (`forceTarget`) overrides all of these until the monster dies (`tuning.provokeForcesTarget`).
 */

/** What hit a monster: a normal attack from close by (the reference's "normal attacked" event), or anything else. */
export type HitKind = 'normalMelee' | 'other'

export type MonsterState = 'idle' | 'chase' | 'attack'

/** What the target rules work with; a `FightStep` is one. */
export type TargetContext = { enc: Encounter; data: GameData; rng: Rng; atMs: number }

function mobOf(monster: Combatant, data: GameData): Mob | undefined {
  return monster.mobId === null ? undefined : data.mob(monster.mobId)
}

function livingPlayers(enc: Encounter): Combatant[] {
  return enc.players.filter((player) => player.hp > 0)
}

function livingPlayer(enc: Encounter, id: string | undefined): Combatant | undefined {
  if (id === undefined) return undefined
  const player = enc.players.find((fighter) => fighter.id === id)
  return player !== undefined && player.hp > 0 ? player : undefined
}

/** One of `pool` at random; no roll at all when there is only one, so a one-member party uses no random numbers. */
function pickOne(pool: readonly Combatant[], rng: Rng | null): Combatant | undefined {
  if (pool.length <= 1 || rng === null) return pool[0]
  return pool[rng.int(0, pool.length - 1)]
}

/**
 * The member a monster goes for when it enters the fight.
 * - `attacked`: the party attacked it first, so it goes for its first attacker: the member who reaches farthest
 *   (it strikes first, from where it stands), then the one whose first blow lands first, then the party's order.
 * - `joined` (it came by itself, aggressive): a random living front-line member (`isFrontLine`), or any living
 *   member when there is none - the abstract form of "the closest". Uses `rng` only with two or more to choose from.
 * Null when no member is alive.
 */
export function initialTarget(
  _monster: Combatant,
  enc: Encounter,
  rng: Rng | null,
  how: 'attacked' | 'joined' = 'attacked'
): CharacterId | null {
  const living = livingPlayers(enc)
  if (living.length === 0) return null
  if (how === 'joined') {
    const front = living.filter(isFrontLine)
    return pickOne(front.length > 0 ? front : living, rng)?.id ?? null
  }
  let first: Combatant | undefined
  for (const player of living) {
    if (first === undefined) {
      first = player
      continue
    }
    const reach = reachOf(player)
    const best = reachOf(first)
    const landsAt = player.id in enc.next ? (enc.next[player.id] as number) : Infinity
    const bestLandsAt = first.id in enc.next ? (enc.next[first.id] as number) : Infinity
    if (reach > best || (reach === best && landsAt < bestLandsAt)) first = player
  }
  return first?.id ?? null
}

/** The monster's state for the target rules: no target, walking to it, or within its reach of it. */
export function monsterState(ctx: TargetContext, monster: Combatant): MonsterState {
  if (targetOf(ctx.enc, monster) === null) return 'idle'
  const mob = mobOf(monster, ctx.data)
  if (mob === undefined) return 'attack'
  return distanceCells(ctx.enc, monster, ctx.atMs, ctx.data) > mob.attackRange ? 'chase' : 'attack'
}

/** True while a living provoker holds the monster. */
function heldByProvoke(enc: Encounter, monster: Combatant): boolean {
  return livingPlayer(enc, monster.provokedBy) !== undefined
}

/**
 * Turns the monster to a member: its target changes, and in a fight still at a distance its walk starts again
 * from that member's reach (a turn restarts `approachMs`). A monster that cannot reach the new target from where
 * it stands and cannot move keeps its place and schedule. Changes the encounter given; the attackers are counted
 * again for the Flee and defence penalties.
 */
/**
 * The monster goes for this fighter of the players' side from now on, whatever its flags say (`unit_changetarget_sub`:
 * Castling, homunculus_castling.cpp:15-21). A provoked monster is turned too, as in the reference.
 */
export function changeTarget(ctx: TargetContext, monster: Combatant, fighterId: string): void {
  if (monster.hp <= 0) return
  turnTo(ctx, monster, fighterId)
  countAttackers(ctx.enc, ctx.data, ctx.atMs)
}

function turnTo(ctx: TargetContext, monster: Combatant, characterId: CharacterId): void {
  const { enc, data, atMs } = ctx
  const target = livingPlayer(enc, characterId)
  if (target === undefined) return
  const changed = monster.targetId !== characterId
  monster.targetId = characterId
  const mob = mobOf(monster, data)
  if (changed && mob !== undefined && enc.engageCells !== undefined) {
    const cells = reachOf(target)
    const walk = approachMs(mob, cells)
    if (walk !== Infinity) {
      // A monster still on its way to the fight (stage 4 Task 3) starts this walk when it arrives.
      const fromMs = Math.max(atMs, monster.arrivesAtMs ?? atMs)
      monster.approach = { fromMs, cells }
      if (walk > 0 && canAttack(monster, data)) {
        enc.next[monster.id] = Math.max(enc.next[monster.id] ?? -Infinity, fromMs + walk + monster.attackMotionMs)
      }
    }
  }
  countAttackers(enc, data, atMs)
}

/**
 * A member hit the monster (`how`: a normal attack from close by, or anything else): the reference's change of
 * target (mob.cpp:1937-1990 with `mob_can_changetarget`). Nothing happens to a dead monster, to one that cannot
 * attack (the reference only looks when it has `MD_CANATTACK`), or when the attacker is its target already.
 */
export function onMonsterHit(ctx: TargetContext, monster: Combatant, attackerId: CharacterId, how: HitKind): void {
  if (monster.hp <= 0 || monster.targetId === attackerId || !canAttack(monster, ctx.data)) return
  if (livingPlayer(ctx.enc, attackerId) === undefined) return
  if (heldByProvoke(ctx.enc, monster)) return
  const mob = mobOf(monster, ctx.data)
  if (mob === undefined) return
  const state = monsterState(ctx, monster)
  const turns =
    state === 'idle' ||
    (state === 'chase' && mob.behavior.changeTargetChase) ||
    (state === 'attack' && mob.behavior.changeTargetMelee && how === 'normalMelee')
  if (turns) turnTo(ctx, monster, attackerId)
}

/**
 * A normal attack counts as "from close by" (the reference's normal attacked event, battle.cpp:7423-7426) when the
 * attacker's reach is within the monster's own attack range plus one cell.
 */
export function hitKindOf(attacker: Combatant, monster: Combatant, data: GameData): HitKind {
  const mob = mobOf(monster, data)
  return mob !== undefined && attacker.attackRangeCells <= mob.attackRange + 1 ? 'normalMelee' : 'other'
}

/**
 * A member began casting a skill on the monster (unit.cpp:2497-2516): with `castSensorIdle` an idle monster turns
 * to the caster, with `castSensorChase` a chasing one does. Only casts that take time count (unit.cpp:2490).
 */
export function onCastStart(ctx: TargetContext, monster: Combatant, casterId: CharacterId): void {
  if (monster.hp <= 0 || monster.targetId === casterId || heldByProvoke(ctx.enc, monster)) return
  const mob = mobOf(monster, ctx.data)
  if (mob === undefined || livingPlayer(ctx.enc, casterId) === undefined) return
  const state = monsterState(ctx, monster)
  if ((state === 'idle' && mob.behavior.castSensorIdle) || (state === 'chase' && mob.behavior.castSensorChase)) turnTo(ctx, monster, casterId)
}

/**
 * Provoke: the monster goes for this member and keeps to it until it dies, whatever its flags say
 * (`tuning.provokeForcesTarget`; with it false the reference's own rule decides, as for a hit by a skill).
 */
export function forceTarget(ctx: TargetContext, monster: Combatant, characterId: CharacterId): void {
  if (monster.hp <= 0 || livingPlayer(ctx.enc, characterId) === undefined) return
  if (!tuning.provokeForcesTarget) {
    onMonsterHit(ctx, monster, characterId, 'other')
    return
  }
  monster.provokedBy = characterId
  turnTo(ctx, monster, characterId)
}

/**
 * Before each of its attacks a monster with `randomTarget` picks a new random living member (`mob_randomtarget`,
 * mob.cpp:1270-1285, called from unit.cpp:2914) among those within its own attack range (`map_foreachinallrange`
 * over `status_get_range`, 1275-1281). With abstract positions that is its target, which it is attacking, and every
 * member who fights from no farther than the monster's attack range (`reachOf`); at close quarters (`closeIn`)
 * everyone. A monster with no target is not attacking and rolls nothing; a provoked one keeps its provoker. The
 * walk does not start again: every member picked is within reach.
 */
export function rollRandomTarget(ctx: TargetContext, monster: Combatant): void {
  const mob = mobOf(monster, ctx.data)
  if (mob === undefined || !mob.behavior.randomTarget || heldByProvoke(ctx.enc, monster)) return
  const current = targetOf(ctx.enc, monster)
  if (current === null) return
  const closeQuarters = ctx.enc.engageCells === undefined
  const pool = livingPlayers(ctx.enc).filter((player) => player === current || closeQuarters || reachOf(player) <= mob.attackRange)
  if (pool.length < 2) return
  const picked = pool[ctx.rng.int(0, pool.length - 1)] as Combatant
  if (picked.id === monster.targetId) return
  monster.targetId = picked.id
  countAttackers(ctx.enc, ctx.data, ctx.atMs)
}

/**
 * A member died: each monster that went for it loses its target (`mob_unlocktarget`). An aggressive monster looks
 * for a new one at once, as one that joined by itself does (`initialTarget` 'joined'); any other waits, idle,
 * until a member hits it. A monster provoked by the dead member is free again.
 */
export function onMemberDown(ctx: TargetContext, memberId: CharacterId): void {
  for (const monster of ctx.enc.monsters) {
    if (monster.provokedBy === memberId) delete monster.provokedBy
    if (monster.hp <= 0 || monster.targetId !== memberId) continue
    monster.targetId = null
    const mob = mobOf(monster, ctx.data)
    if (mob === undefined || !mob.behavior.aggressive) continue
    const next = initialTarget(monster, ctx.enc, ctx.rng, 'joined')
    if (next !== null) turnTo(ctx, monster, next)
  }
}

/**
 * Puts a monster into a fight already under way (stage 4 Task 3's joiners use this): it gets the next free `m`
 * id unless it has its own, empty damage records, a target (`initialTarget` with `how`), and its first action once
 * it has arrived at `arriveAtMs` and walked from its target's reach (`approachMs`). Arriving later than now, it
 * carries `arrivesAtMs` and is out of the fight until then. Changes the encounter given;
 * returns the monster as it is in the fight.
 */
export function addMonster(
  ctx: TargetContext,
  monster: Combatant,
  arriveAtMs: number,
  how: 'attacked' | 'joined' = 'joined'
): Combatant {
  const { enc, data } = ctx
  const joined: Combatant = { ...monster }
  // Until it arrives it takes no action, is not attacked and counts for nobody (`hasArrived`, fight/focus.ts).
  if (arriveAtMs > ctx.atMs) joined.arrivesAtMs = arriveAtMs
  const taken = (id: string): boolean => enc.monsters.some((fighter) => fighter.id === id)
  for (let n = enc.monsters.length + 1; taken(joined.id); n++) joined.id = `m${n}`
  enc.monsters.push(joined)
  enc.damageBy[joined.id] = {}
  enc.tankedBy[joined.id] = {}
  const targetId = initialTarget(joined, enc, ctx.rng, how)
  joined.targetId = targetId
  const target = livingPlayer(enc, targetId ?? undefined)
  const mob = mobOf(joined, data)
  const cells = target === undefined ? 1 : reachOf(target)
  const walk = mob === undefined ? 0 : approachMs(mob, cells)
  // A fight at close quarters stays so: the joiner walks in to its target's reach, which is its arrival.
  if (enc.engageCells !== undefined) joined.approach = { fromMs: arriveAtMs, cells }
  const at = enc.engageCells !== undefined ? walk : 0
  if (joined.hp > 0 && canAttack(joined, data) && at !== Infinity) enc.next[joined.id] = arriveAtMs + at + joined.attackMotionMs
  countAttackers(enc, data, ctx.atMs)
  return joined
}
