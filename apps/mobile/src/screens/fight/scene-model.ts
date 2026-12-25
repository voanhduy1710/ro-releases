import { type Encounter, type GameEvent, type PartyId, focusTarget } from '@ro-idle/game-core'
import type { FeedEntry } from '../../store/feed.ts'

/**
 * What the Fight scene shows, worked out from the event feed alone. Pure: no React, no clock of its own (the
 * caller passes `nowMs` on the sprite clock, `spriteNowMs()`), so tests can run a fight by hand.
 *
 * An event starts an action at the moment it is read. The game's own `atMs` is not used: events arrive in
 * the frame they happened in, and the sprite clock is the one the renderer times its frames on.
 */

/** What the scene needs to know that an event does not say. The screen builds it from the data and the state. */
export interface SceneContext {
  /** A monster's full HP. */
  mobHp(mobId: number): number
  /** How long a monster's attack animation takes. */
  mobAttackMs(mobId: number): number
  /** How long a monster is stunned by a hit. */
  mobHurtMs(mobId: number): number
  /** How long a character's swing takes. */
  swingMs(characterId: string): number
  /** The attack action the character's body plays with the weapon held (`attack1` … `attack3`). */
  attackGroup(characterId: string): string
  /**
   * Display classification, never a combat rule: true for a member the game puts on the back line (its weapon or a
   * ranged skill in its rule list reaches more than 3 cells: archers and casters), who stays home in the picture.
   */
  staysAtRange?(characterId: string): boolean
}

/** Speed of the death animation and how long a dead monster stays before it is taken off the scene. */
export const MONSTER_DIE_MS = 700
/** A hit character flinches this long. */
export const MEMBER_HURT_MS = 350
/** A skill's damage arrives at the end of its cast; a cast pose that ended this recently still counts as the cast. */
const CAST_END_SLACK_MS = 250
/** A number older than this is dropped even if its own fade did not report back. */
export const NUMBER_LIFE_MS = 1600
/**
 * The screen may hold back the first number of a melee attacker that is still walking up to its target, at most
 * this long (display only); numbers are kept this much longer so a held one is not cut off.
 */
export const NUMBER_HOLD_MAX_MS = 800

export type NumberKind = 'normal' | 'critical' | 'miss' | 'heal' | 'taken'

/** An action being played. After `untilMs` the actor goes back to the pose its activity gives. */
export interface Pose {
  group: string
  startedAtMs: number
  /** Stretches one pass of the action; null plays it at its own speed. */
  durationMs: number | null
  /** Infinity for a pose that stays (dead). */
  untilMs: number
}

export interface SceneMonster {
  enteredAtMs?: number
  /** The member it goes for; it stops beside that one (`stage.ts`). */
  targetId?: string | null
  /** How long the fight lets it walk before it can strike, known when it came in. */
  walkMs?: number
  id: string
  mobId: number
  hp: number
  maxHp: number
  pose: Pose | null
  /** Set when it died: the time the body leaves the scene. */
  removeAtMs: number | null
}

export interface SceneMember {
  /**
   * From its class (`staysAtRange`), set on each swing and cast: a melee attacker stands next to its target (where is
   * the screen's business), others stay home. It stays set between encounters, so a melee member keeps its spot.
   */
  melee?: boolean
  id: string
  /** Last HP and SP an event gave; null until one does (the character's own numbers are right then). */
  hp: number | null
  sp: number | null
  pose: Pose | null
  /** Combatant id of the last thing it hit, and the skill it is casting, for the line of text. */
  targetId: string | null
  skillId: number | null
}

export interface SceneNumber {
  critical?: boolean
  id: number
  kind: NumberKind
  value: number
  /** The combatant the number rises from. */
  targetId: string
  /** Who dealt the blow, when a blow made the number. */
  sourceId?: string
  startedAtMs: number
}

export interface Scene {
  partyId: PartyId | null
  /** `seq` of the newest event read; -1 before the first look at the feed. */
  lastSeq: number
  monsters: SceneMonster[]
  /** The monster the whole party goes for, by the game's own rule. */
  focusId?: string | null
  members: Record<string, SceneMember>
  numbers: SceneNumber[]
  nextNumberId: number
}

export function emptyScene(partyId: PartyId | null): Scene {
  return { partyId, lastSeq: -1, monsters: [], members: {}, numbers: [], nextNumberId: 1 }
}

const isMonsterId = (id: string): boolean => /^m\d+$/.test(id)

function memberOf(scene: Scene, id: string): SceneMember {
  return scene.members[id] ?? { id, hp: null, sp: null, pose: null, targetId: null, skillId: null }
}

function withMember(scene: Scene, member: SceneMember): Scene {
  return { ...scene, members: { ...scene.members, [member.id]: member } }
}

function withMonster(scene: Scene, monster: SceneMonster): Scene {
  return { ...scene, monsters: scene.monsters.map((old) => (old.id === monster.id ? monster : old)) }
}

function playing(group: string, nowMs: number, durationMs: number | null, holds = false): Pose {
  return { group, startedAtMs: nowMs, durationMs, untilMs: holds ? Infinity : nowMs + (durationMs ?? 600) }
}

function addNumber(scene: Scene, kind: NumberKind, value: number, targetId: string, nowMs: number, critical = false, sourceId?: string): Scene {
  const made: SceneNumber = { id: scene.nextNumberId, kind, value, targetId, ...(sourceId === undefined ? {} : { sourceId }), startedAtMs: nowMs, ...(critical ? { critical: true } : {}) }
  return { ...scene, numbers: [...scene.numbers, made], nextNumberId: scene.nextNumberId + 1 }
}

/** The number a blow shows over its target: damage, a critical, a miss, or what a party member took. */
function blowNumber(scene: Scene, sourceId: string, targetId: string, outcome: string, damage: number, nowMs: number): Scene {
  if (outcome === 'miss' || outcome === 'perfectDodge') return addNumber(scene, 'miss', 0, targetId, nowMs, false, sourceId)
  const kind: NumberKind = isMonsterId(targetId) ? (outcome === 'critical' ? 'critical' : 'normal') : 'taken'
  return addNumber(scene, kind, damage, targetId, nowMs, outcome === 'critical', sourceId)
}

/** The target of a blow flinches and its HP drops to what the event says. */
function landBlow(scene: Scene, ctx: SceneContext, targetId: string, damage: number, hp: number, killed: boolean, nowMs: number): Scene {
  if (isMonsterId(targetId)) {
    const monster = scene.monsters.find((one) => one.id === targetId)
    if (monster === undefined) return scene
    const hurt = damage > 0 && !killed ? playing('hurt', nowMs, ctx.mobHurtMs(monster.mobId)) : monster.pose
    return withMonster(scene, { ...monster, hp, pose: hurt })
  }
  const member = memberOf(scene, targetId)
  return withMember(scene, { ...member, hp, pose: damage > 0 && !killed ? playing('hurt', nowMs, MEMBER_HURT_MS) : member.pose })
}

/**
 * Whether a member fights next to its monster: by its class, the way the game places it (front line), never by the
 * kind of its last event, so a caster that swings or fires an instant skill still stays home.
 */
const meleeOf = (ctx: SceneContext, id: string): boolean => !(ctx.staysAtRange?.(id) ?? false)

/** The attacker plays its attack action. */
function swing(scene: Scene, ctx: SceneContext, sourceId: string, targetId: string, nowMs: number): Scene {
  if (isMonsterId(sourceId)) {
    const monster = scene.monsters.find((one) => one.id === sourceId)
    return monster === undefined ? scene : withMonster(scene, { ...monster, targetId, pose: playing('attack', nowMs, ctx.mobAttackMs(monster.mobId)) })
  }
  // Every swing plays in place. A melee attacker walks up to its target once and stays there (the screen places it,
  // `melee-stand.ts`); it no longer runs from home and back on each swing, which read as a jump (2026-12-11).
  const member = memberOf(scene, sourceId)
  return withMember(scene, { ...member, targetId, melee: meleeOf(ctx, sourceId), pose: playing(ctx.attackGroup(sourceId), nowMs, ctx.swingMs(sourceId)) })
}

function newMonster(id: string, mobId: number, ctx: SceneContext, nowMs: number): SceneMonster {
  return { id, mobId, hp: ctx.mobHp(mobId), maxHp: ctx.mobHp(mobId), pose: null, removeAtMs: null, enteredAtMs: nowMs }
}

function startFight(scene: Scene, event: Extract<GameEvent, { kind: 'encounterStart' }>, ctx: SceneContext, nowMs: number): Scene {
  const monsters = event.monsters.map((one) => newMonster(one.id, one.mobId, ctx, nowMs))
  // Whatever pose the last fight left is over. Who is still down from it lies on: the state says so (`memberPose`).
  const members = Object.fromEntries(Object.entries(scene.members).map(([id, member]) => [id, { ...member, pose: null, targetId: null, skillId: null }]))
  return { ...scene, monsters, members }
}

/** A fallen member stays down this long after the party sets out for town, so the fall is seen. */
export const DEATH_LINGER_MS = 1800

function leaveForRoad(member: SceneMember, nowMs: number): SceneMember {
  const lying = member.pose?.group === 'die' ? { ...member.pose, untilMs: nowMs + DEATH_LINGER_MS } : null
  return { ...member, pose: lying, hp: null, sp: null }
}

/** Takes one event into the scene. An event kind the scene has no use for leaves it as it was. */
export function applyEvent(scene: Scene, event: GameEvent, ctx: SceneContext, nowMs: number): Scene {
  switch (event.kind) {
    case 'encounterStart':
      return startFight(scene, event, ctx, nowMs)
    case 'monsterJoined':
      // One that joined while the party sat is in the list of the fight's start already.
      if (scene.monsters.some((one) => one.id === event.combatantId)) return scene
      return { ...scene, monsters: [...scene.monsters, newMonster(event.combatantId, event.mobId, ctx, nowMs)] }
    case 'attack': {
      const swung = swing(scene, ctx, event.sourceId, event.targetId, nowMs)
      const landed = landBlow(swung, ctx, event.targetId, event.damage, event.targetHp, event.killed, nowMs)
      return blowNumber(landed, event.sourceId, event.targetId, event.outcome, event.damage, nowMs)
    }
    case 'skillDamage': {
      // A caster has just finished its cast pose; a skill with no cast time swings like a normal attack.
      const caster = isMonsterId(event.sourceId) ? undefined : scene.members[event.sourceId]
      const justCast = caster?.pose?.group === 'cast' && caster.pose.untilMs > nowMs - CAST_END_SLACK_MS
      const swung = justCast ? scene : swing(scene, ctx, event.sourceId, event.targetId, nowMs)
      const landed = landBlow(swung, ctx, event.targetId, event.damage, event.targetHp, event.killed, nowMs)
      return blowNumber(landed, event.sourceId, event.targetId, event.outcome, event.damage, nowMs)
    }
    case 'castStart': {
      if (isMonsterId(event.sourceId)) return scene
      const member = memberOf(scene, event.sourceId)
      return withMember(scene, { ...member, targetId: event.targetId, skillId: event.skillId, melee: meleeOf(ctx, event.sourceId), pose: playing('cast', nowMs, Math.max(event.castMs, 200)) })
    }
    case 'castCancel': {
      if (isMonsterId(event.sourceId)) return scene
      const member = memberOf(scene, event.sourceId)
      return withMember(scene, { ...member, skillId: null, pose: null })
    }
    case 'skillUsed': {
      if (isMonsterId(event.sourceId)) return scene
      const member = memberOf(scene, event.sourceId)
      return withMember(scene, { ...member, hp: event.hp, sp: event.sp, skillId: null })
    }
    case 'heal': {
      const scened = addNumber(scene, 'heal', event.amount, event.targetId, nowMs)
      if (isMonsterId(event.targetId)) return scened
      return withMember(scened, { ...memberOf(scened, event.targetId), hp: event.hp })
    }
    case 'itemUsed': {
      const member = { ...memberOf(scene, event.characterId), hp: event.hp, sp: event.sp }
      const used = withMember(scene, member)
      return event.hpGained > 0 ? addNumber(used, 'heal', event.hpGained, event.characterId, nowMs) : used
    }
    case 'sat':
    case 'stood':
    case 'regen': {
      // The town heals whoever fell with the others: from then on it is up, also in the picture.
      const member = memberOf(scene, event.characterId)
      const healed = event.hp > 0 && member.pose?.group === 'die'
      return withMember(scene, { ...member, hp: event.hp, sp: event.sp, pose: healed ? null : member.pose })
    }
    case 'death': {
      if (isMonsterId(event.id)) {
        const monster = scene.monsters.find((one) => one.id === event.id)
        if (monster === undefined) return scene
        return withMonster(scene, { ...monster, hp: 0, pose: playing('die', nowMs, MONSTER_DIE_MS, true), removeAtMs: nowMs + MONSTER_DIE_MS })
      }
      return withMember(scene, { ...memberOf(scene, event.id), hp: 0, pose: playing('die', nowMs, null, true) })
    }
    case 'revived':
      return withMember(scene, { ...memberOf(scene, event.characterId), hp: event.hp, sp: event.sp, pose: null })
    case 'encounterEnd':
      // Whatever monster is still standing (a timeout) leaves; the state now holds the party's real HP and SP.
      return {
        ...scene,
        monsters: scene.monsters.filter((one) => one.removeAtMs !== null),
        members: Object.fromEntries(Object.entries(scene.members).map(([id, member]) => [id, { ...member, hp: null, sp: null }]))
      }
    case 'travelStarted':
      // A party on the road is on its feet again; one that fell lies there a moment before it sets out.
      return { ...scene, monsters: [], members: Object.fromEntries(Object.entries(scene.members).map(([id, member]) => [id, leaveForRoad(member, nowMs)])) }
    case 'arrived':
      return { ...scene, monsters: [], members: Object.fromEntries(Object.entries(scene.members).map(([id, member]) => [id, { ...member, pose: null, hp: null, sp: null }])) }
    default:
      return scene
  }
}

/** A scene that already holds the fight a party is in the middle of: what the first look at a running fight shows. */
export function sceneFromEncounter(partyId: PartyId | null, lastSeq: number, encounter: Encounter | null, ctx: SceneContext): Scene {
  const scene: Scene = { ...emptyScene(partyId), lastSeq }
  if (encounter === null) return scene
  const monsters = encounter.monsters
    .filter((one) => one.hp > 0 && one.mobId !== null)
    .map((one): SceneMonster => ({ id: one.id, mobId: one.mobId ?? 0, hp: one.hp, maxHp: ctx.mobHp(one.mobId ?? 0), pose: null, removeAtMs: null, targetId: one.targetId ?? null }))
  const members = Object.fromEntries(
    encounter.players.map((one): [string, SceneMember] => [one.id, { id: one.id, hp: one.hp, sp: one.sp, pose: null, targetId: null, skillId: null }])
  )
  return { ...scene, monsters, members, focusId: focusTarget(encounter) }
}

/**
 * Takes over whom each monster goes for from the running fight: no event says it before the first blow, and by then
 * the monster should already stand there. The time until that blow, without the blow itself, is its time to walk.
 */
function withTargets(scene: Scene, encounter: Encounter | null, ctx: SceneContext): Scene {
  if (encounter === null) return scene
  const focusId = focusTarget(encounter)
  let changed = focusId !== scene.focusId
  const monsters = scene.monsters.map((one) => {
    const fighter = one.hp > 0 ? encounter.monsters.find((other) => other.id === one.id) : undefined
    if (fighter === undefined) return one
    const targetId = fighter.targetId ?? null
    const next = encounter.next[one.id]
    const walkMs = one.walkMs ?? (one.enteredAtMs === undefined || next === undefined ? 0 : Math.max(0, next - encounter.nowMs - ctx.mobAttackMs(one.mobId)))
    if (targetId === (one.targetId ?? null) && walkMs === one.walkMs) return one
    changed = true
    return { ...one, targetId, walkMs }
  })
  return changed ? { ...scene, monsters, focusId } : scene
}

/**
 * Brings the scene up to the feed. On the first look, for another party, when events were dropped in between or when
 * the feed was emptied (time away, a save opened), the old events are not replayed: the scene is taken from the fight in
 * progress instead, so a screen opened mid-fight does not play two hundred blows at once.
 */
export function syncScene(scene: Scene, feed: readonly FeedEntry[], partyId: PartyId | null, encounter: Encounter | null, ctx: SceneContext, nowMs: number): Scene {
  const newest = feed.at(-1)?.seq ?? scene.lastSeq
  const fresh = feed.filter((entry) => entry.seq > scene.lastSeq)
  const missedSome = scene.lastSeq >= 0 && fresh.length > 0 && (fresh[0]?.seq ?? 0) > scene.lastSeq + 1
  if (scene.partyId !== partyId || scene.lastSeq < 0 || missedSome || feed.length === 0) return sceneFromEncounter(partyId, Math.max(newest, 0), encounter, ctx)
  if (fresh.length === 0) return scene
  const played = fresh.reduce((now, entry) => applyEvent(now, entry.event, ctx, nowMs), scene)
  return { ...withTargets(played, encounter, ctx), lastSeq: newest }
}

/** Whether a monster is still to be drawn: a dead one leaves the picture when its death animation is over. */
export function monsterShown(monster: SceneMonster, nowMs: number): boolean {
  return monster.removeAtMs === null || monster.removeAtMs > nowMs
}

/**
 * Takes off what has run its course: numbers that outlived their fade, and dead monsters once their last number
 * is gone (a dead monster is hidden at once but kept a while, so the numbers over it keep their place and the
 * others in the row do not shift).
 */
export function pruneScene(scene: Scene, nowMs: number): Scene {
  const monsters = scene.monsters.filter((one) => one.removeAtMs === null || one.removeAtMs + NUMBER_LIFE_MS > nowMs)
  const numbers = scene.numbers.filter((one) => nowMs - one.startedAtMs < NUMBER_LIFE_MS + NUMBER_HOLD_MAX_MS)
  if (monsters.length === scene.monsters.length && numbers.length === scene.numbers.length) return scene
  return { ...scene, monsters, numbers }
}

/** A number that has faded out on its own. */
export function dropNumber(scene: Scene, id: number): Scene {
  return scene.numbers.some((one) => one.id === id) ? { ...scene, numbers: scene.numbers.filter((one) => one.id !== id) } : scene
}

/** The soonest time after `nowMs` at which something in the scene changes by itself, or null: when to look again. */
export function nextWakeMs(scene: Scene, nowMs: number): number | null {
  const times: number[] = []
  for (const monster of scene.monsters) {
    if (monster.pose !== null && monster.pose.untilMs > nowMs && monster.pose.untilMs !== Infinity) times.push(monster.pose.untilMs)
    if (monster.removeAtMs !== null && monster.removeAtMs > nowMs) times.push(monster.removeAtMs)
    if (monster.removeAtMs !== null && monster.removeAtMs + NUMBER_LIFE_MS > nowMs) times.push(monster.removeAtMs + NUMBER_LIFE_MS)
  }
  for (const member of Object.values(scene.members)) {
    if (member.pose !== null && member.pose.untilMs > nowMs && member.pose.untilMs !== Infinity) times.push(member.pose.untilMs)
  }
  return times.length === 0 ? null : Math.min(...times)
}

/** Lying there already: the pose of a member who is down whose fall was not seen. */
const LYING: Pose = { group: 'die', startedAtMs: 0, durationMs: null, untilMs: Infinity }

/**
 * The pose of a member, given whether it is down (`isDown`, from the game's state). The events only add how it got
 * there: a fall that was seen plays from its moment. A fall the state no longer knows of is over, except while a party
 * that sets out lets it be seen (`leaveForRoad`, a pose with an end).
 */
export function memberPose(member: SceneMember | undefined, down: boolean): Pose | null {
  const pose = member?.pose ?? null
  const fallen = pose?.group === 'die' && pose.untilMs === Infinity
  if (down) return fallen ? pose : LYING
  return fallen ? null : pose
}

/** The action to draw now: the one an event started if it is still running, else the resting pose the activity gives. */
export function poseAt(pose: Pose | null, restingGroup: string, nowMs: number): { group: string; startedAtMs: number; durationMs: number | null } {
  if (pose !== null && nowMs < pose.untilMs) return { group: pose.group, startedAtMs: pose.startedAtMs, durationMs: pose.durationMs }
  return { group: restingGroup, startedAtMs: 0, durationMs: null }
}
