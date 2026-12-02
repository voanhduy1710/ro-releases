import type { Spawn } from '@ro-idle/game-data'
import { advanceBossQueue } from './queue.ts'
import type { GameData } from '../data/game-data.ts'
import { invalid, refuse } from '../engine/command-kit.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { openDraft, putParty, type Draft } from '../engine/draft.ts'
import type { PartyRun, Run } from '../engine/party-run.ts'
import { chargeRoute, goToTown } from '../engine/trips.ts'
import { writeBackPlayers } from '../engine/write-back.ts'
import { loseFightOnChange } from '../account/party-admin.ts'
import { withoutRatesForNewMap } from '../background/rates.ts'
import type { GameEvent } from '../fight/events.ts'
import type { FightStep } from '../fight/world.ts'
import { placeOf } from '../party/activity.ts'
import { routeForParty, routeToTown, travelling } from '../party/travel.ts'
import type { BossOrder, BossTimer, Combatant, Encounter, GameState, Party, PartyActivity } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { isTown, townOf } from '../world/town.ts'
import { onBossDefeated } from './mvp-reward.ts'
import { bossIsUp, bossKey, bossSpawns, bossTimer } from './timers.ts'

/**
 * Boss hunts (stage 6 Task 3, design 6.8): `huntBoss` sends a party to a boss's map; there it fights the boss at a
 * fight start when the boss is alive, and farms the map as usual while it is not. After the kill it goes back to
 * the map it came from (`BossOrder.thenMap`), or with `auto` stays to fight the boss again at its next respawn.
 *
 * How it hooks into the engine:
 * - `huntedBoss` is asked at every fight start (`beginFight`, engine/party-step.ts): when it names a spawn, the
 *   fight is against that boss alone (no `pickEncounter` roll), fresh at full HP (`tuning.bossHealsBetweenFights`),
 *   marked with `Encounter.boss`; the map's other monsters may join by stage 4's rules (fight/joiners.ts).
 * - The boss's kill (`FightWorld.killed`, engine/fight-world.ts) runs `onBossDefeated` after the ordinary kill
 *   rewards (`bossKilledInFight`): the `bossDefeated` event, the MVP award, the timer. Its respawn time is handed to
 *   `advance`, which ends the call's main loop there and does the rest after the respawn (engine/advance.ts), so a
 *   boss killed inside one step comes back at the same moment as when the time is cut into many steps.
 * - The fight's end (`endFight`) sends the party back (`afterBossFight`). A wipe is any wipe (design 6.4): in town
 *   at once, back to the boss's map after the service, held after three in a row (party/wipe.ts).
 * - A party nobody watches (background/apply.ts) goes over to rates as usual while it waits for the boss, but not
 *   while the boss is due (`huntIsDue`): then it searches, rests and fights blow by blow, as a watched party does,
 *   with the game's random source (rule 0 of background/apply.ts), until the boss fight is over.
 *
 * Not built here (they need stage 5's monster skills and status engine, owned by other workers): the boss's slaves,
 * which come through its own skills (NPC_SUMMONSLAVE), and the boss immunity audit of the 29 skill files. A boss
 * fight is the boss's normal attacks only until monster skills reach fights.
 */

/** The party's boss hunt, or null. A party made before stage 6 Task 3 has no field: none. */
export function bossOrderOf(party: Party): BossOrder | null {
  return party.bossOrder ?? null
}

/** The spawn of the party's boss hunt; undefined when it has none or its key is no boss spawn of the data. */
function orderedSpawn(data: GameData, party: Party): Spawn | undefined {
  const order = bossOrderOf(party)
  return order === null ? undefined : bossSpawns(data).get(order.key)
}

/**
 * The boss the party fights at a fight start at `atMs`: the spawn of its hunt when the party is on that map, farms
 * it, and the boss is alive at that moment. Null otherwise (the party farms the map as usual).
 */
export function huntedBoss(state: GameState, data: GameData, party: Party, atMs: number): Spawn | null {
  const spawn = orderedSpawn(data, party)
  if (spawn === undefined || party.targetMap !== spawn.map || party.location !== spawn.map) return null
  const timer = bossTimer(state, data, bossKey(spawn.map, spawn.mobId))
  return timer !== undefined && bossIsUp(timer, atMs) ? spawn : null
}

/** True while the party's next fight on its map would be against the boss of its hunt (see `huntedBoss`). */
export function huntIsDue(state: GameState, data: GameData, party: Party, atMs: number): boolean {
  return huntedBoss(state, data, party, atMs) !== null
}

/**
 * Marks a fight just begun as the boss fight of `spawn`: the boss is the first of its monsters (the only one the
 * party met; joiners come after it).
 */
export function markBossFight(enc: Encounter, spawn: Spawn): void {
  const boss = enc.monsters.find((monster) => monster.mobId === spawn.mobId)
  if (boss !== undefined) enc.boss = { key: bossKey(spawn.map, spawn.mobId), monsterId: boss.id }
}

/**
 * On a map whose only monsters are bosses (none in the data today), a hunting party waits for its boss instead of
 * stopping: the moment its next search ends, the boss's respawn. Null when that does not apply.
 */
export function waitForBossAt(state: GameState, data: GameData, party: Party): number | null {
  const spawn = orderedSpawn(data, party)
  if (spawn === undefined || party.targetMap !== spawn.map || party.location !== spawn.map) return null
  const at = bossTimer(state, data, bossKey(spawn.map, spawn.mobId))?.respawnAtMs
  return typeof at === 'number' && Number.isFinite(at) ? Math.ceil(at) : null
}

/**
 * The boss of a hunt has just died in the fight of `step` (after its ordinary exp and drops were paid): the
 * `bossDefeated` event, the MVP award to the living member with the most damage dealt plus taken, and the timer
 * (`onBossDefeated`, bosses/mvp-reward.ts). Returns the new timer, or null when nothing happened (the boss was not
 * alive by its timer, or no such spawn). `monster` is the boss's fighter.
 */
export function bossKilledInFight(draft: Draft, data: GameData, step: FightStep, party: Party, monster: Combatant): BossTimer | null {
  const boss = step.enc.boss
  if (boss === undefined || boss.monsterId !== monster.id) return null
  const done = onBossDefeated(draft, data, step.rng, {
    key: boss.key,
    encounter: step.enc,
    party,
    monsterId: monster.id,
    atMs: step.atMs,
    events: step.events
  })
  return done === null ? null : done.timer
}

/**
 * The fight of a boss hunt is over at `atMs` (`won`: the party won; otherwise it wiped). When the boss died in it
 * and the hunt is not `auto`, the hunt is done: the party's map becomes `thenMap` again. A party that won leaves at
 * once - to `thenMap` by `routeForParty` (Kafra when it uses them and the purse pays), or to its town when a member
 * is down or there is no map to go back to - and true is returned. Otherwise false: the caller goes on as after any
 * fight (a wipe sends the party to its town, whose service sends it on to `thenMap`; an `auto` hunt or a party that
 * was already farming the boss's map rests or searches there).
 */
export function afterBossFight(run: Run, partyRun: PartyRun, enc: Encounter, won: boolean, atMs: number): boolean {
  const boss = enc.boss
  const party = partyRun.party
  const order = bossOrderOf(party)
  if (boss === undefined || order === null || order.key !== boss.key || order.auto) return false
  const killed = enc.monsters.some((monster) => monster.id === boss.monsterId && monster.hp <= 0)
  if (!killed) return false
  if (party.bossQueue?.active) {
    advanceBossQueue(run, partyRun, atMs, true)
    return partyRun.party.activity.kind !== 'fighting'
  }
  party.bossOrder = null
  const thenMap = order.thenMap
  if (thenMap === party.targetMap) return false
  party.targetMap = thenMap
  party.town = thenMap === null ? party.town : (townOf(run.data, thenMap) ?? party.town)
  if (!won) return false
  const state = run.draft.state
  const someoneDown = party.members.some((id) => (state.characters[id]?.hp ?? 1) <= 0)
  const plan = thenMap === null || someoneDown ? null : routeForParty(state, run.data, party, party.location, thenMap)
  if (plan === null) {
    goToTown(run, partyRun, atMs, someoneDown ? 'death' : 'bossDone')
    return true
  }
  const zeny = chargeRoute(run.draft, plan)
  const activity = travelling(plan.route, 'map', atMs)
  party.activity = activity
  const event: GameEvent = {
    kind: 'travelStarted',
    atMs,
    partyId: party.id,
    from: party.location,
    route: plan.route,
    to: 'map',
    arriveAtMs: activity.arriveAtMs,
    reason: 'bossDone',
    zeny
  }
  partyRun.events?.push(event)
  return true
}

// Commands

/**
 * The party sent to `map` now, as `setPartyMap` sends it (engine/command-party.ts), but with the route of
 * `routeForParty` and its Kafra fee charged (`chargeRoute`): a fight in progress is lost (owner decision O2: deaths,
 * wipe streak + 1, sent on from its town once served), a party in town is served first, one with a member down goes
 * to the town of `map` first. `map` null sends it home. Null when no route leads there.
 */
function sendParty(draft: Draft, data: GameData, sentParty: Party, map: string | null): Party | null {
  const atMs = draft.state.clockMs
  const here = placeOf(sentParty, atMs)
  // A route must exist from wherever the party is, as setPartyMap checks before anything else.
  const plan = map === null ? null : routeForParty(draft.state, data, sentParty, here, map)
  if (map !== null && plan === null) return null
  // Owner decision O2 (2026-11-30): sent away in a fight, the party loses it as `setPartyMap` makes it
  // (account/party-admin.ts `loseFightOnChange`); it sets out from its town once served.
  const party = loseFightOnChange(draft, data, sentParty)
  // The fight is written back first, so that members who died in it count as down (stage 3 H2 order).
  if (party.encounter !== null) writeBackPlayers(draft, party.encounter)
  const state = draft.state
  const inTown = party.activity.kind !== 'travelling' && isTown(data, party.location)
  const town = map === null ? party.town : (townOf(data, map) ?? party.town)
  const someoneDown = party.members.some((id) => (state.characters[id]?.hp ?? 1) <= 0)
  let activity: PartyActivity
  if (inTown) {
    activity =
      party.activity.kind === 'restocking'
        ? party.activity
        : map === null
          ? { kind: 'idle' }
          : { kind: 'restocking', doneAtMs: atMs + tuning.townServiceMs }
  } else if (map === null || someoneDown) {
    activity = travelling(routeToTown(data, here, town), 'town', atMs)
  } else if (plan !== null) {
    chargeRoute(draft, plan)
    activity = travelling(plan.route, 'map', atMs)
  } else return null
  // The old map's rates and their share of time in fights mean nothing for the new map (owner decision O3).
  return { ...withoutRatesForNewMap(party), targetMap: map, town, location: party === sentParty ? here : party.location, activity, encounter: null }
}

function partyOf(state: GameState, partyId: unknown): Party | undefined {
  return typeof partyId === 'string' && Object.hasOwn(state.parties, partyId) ? state.parties[partyId] : undefined
}

function unknownParty(state: GameState, partyId: unknown): CommandResult {
  return refuse(state, { kind: 'unknownParty', partyId: String(partyId), message: `There is no party ${String(partyId)}.` })
}

/**
 * `huntBoss` (stage 6 Task 3): the party is sent to the boss's map and hunts it there (see the top of this file).
 * `thenMap` is the map it farms now (kept from the first order when it is sent on from one hunt to another). Sending
 * it again with the same key only changes `auto`. The player acted for the party, so a wipe streak returns to 0 (as
 * after `setPartyMap`). Refused with `unknownParty`, `unknownBoss`, `invalidInput` (`auto` not true or false),
 * `rule: bossHunted` when another party already hunts that boss, `noRoute` when no route leads to its map.
 */
export function huntBoss(state: GameState, data: GameData, command: Extract<Command, { kind: 'huntBoss' }>): CommandResult {
  const party = partyOf(state, command.partyId)
  if (party === undefined) return unknownParty(state, command.partyId)
  if (party.members.length === 0) return refuse(state, { kind: 'rule', rule: 'emptyParty', message: `${party.name} has no members.` })
  const key: unknown = command.key
  const spawn = typeof key === 'string' ? bossSpawns(data).get(key) : undefined
  if (spawn === undefined) {
    return refuse(state, { kind: 'unknownBoss', key: String(key), message: `There is no MVP boss spawn ${String(key)}.` })
  }
  if (typeof command.auto !== 'boolean') return invalid(state, 'auto', 'Auto is on or off.')
  const name = key as string
  const rival = Object.values(state.parties).find((other) => other.id !== party.id && bossOrderOf(other)?.key === name)
  if (rival !== undefined) {
    return refuse(state, { kind: 'rule', rule: 'bossHunted', message: `${rival.name} already hunts this boss.` })
  }
  const order = bossOrderOf(party)
  const draft = openDraft(state)
  if (order !== null && order.key === name && party.targetMap === spawn.map) {
    if (order.auto === command.auto) return { state, error: null }
    putParty(draft, { ...party, bossOrder: { ...order, auto: command.auto } })
    return { state: draft.state, error: null }
  }
  const thenMap = order !== null ? order.thenMap : party.targetMap
  const bossOrder: BossOrder = { key: name, thenMap, auto: command.auto }
  const waiting = party.activity.kind === 'idle' || party.activity.kind === 'held'
  if (party.targetMap === spawn.map && !waiting) {
    // Already farming the boss's map: it hunts from its next fight start.
    putParty(draft, { ...party, bossOrder })
    return { state: draft.state, error: null }
  }
  const sent = sendParty(draft, data, party, spawn.map)
  if (sent === null) {
    const from = placeOf(party, state.clockMs)
    return refuse(state, { kind: 'noRoute', from, map: spawn.map, message: `No route leads from ${from} to ${spawn.map}.` })
  }
  // The player acted for the party, so its wipe streak returns to 0, unless sending it lost a fight (owner decision
  // O2): that loss counts as a wipe, as for a member leaving.
  const lost = sent.wipeStreak > party.wipeStreak
  putParty(draft, lost ? { ...sent, bossOrder } : { ...sent, bossOrder, wipeStreak: 0, wipeFreeFightMs: 0 })
  return { state: draft.state, error: null }
}

/**
 * `cancelBossHunt` (stage 6 Task 3): the hunt is called off and the party goes back to `thenMap` as `huntBoss` sent
 * it out (a fight in progress is lost, owner decision O2). A party already farming `thenMap` just forgets the hunt. Refused with
 * `unknownParty`, `rule: notHunting` for a party with no hunt, `noRoute` when no route leads back.
 */
export function cancelBossHunt(state: GameState, data: GameData, command: Extract<Command, { kind: 'cancelBossHunt' }>): CommandResult {
  const party = partyOf(state, command.partyId)
  if (party === undefined) return unknownParty(state, command.partyId)
  const order = bossOrderOf(party)
  if (order === null) return refuse(state, { kind: 'rule', rule: 'notHunting', message: `${party.name} is not hunting a boss.` })
  const draft = openDraft(state)
  // An empty party (an order saved before final review F9) is not sent anywhere: no one travels, and no free trip.
  if (party.targetMap === order.thenMap || party.members.length === 0) {
    putParty(draft, { ...party, targetMap: order.thenMap, bossOrder: null })
    return { state: draft.state, error: null }
  }
  const sent = sendParty(draft, data, party, order.thenMap)
  if (sent === null) {
    const from = placeOf(party, state.clockMs)
    const map = String(order.thenMap)
    return refuse(state, { kind: 'noRoute', from, map, message: `No route leads from ${from} to ${map}.` })
  }
  putParty(draft, { ...sent, bossOrder: null })
  return { state: draft.state, error: null }
}

/**
 * Called by `applyCommand` after every command carried out: a party whose map the player changed by `setPartyMap`
 * away from the boss's map has given up its hunt (the order is dropped, so it cannot wake up later). The very same
 * state when nothing changed.
 */
export function dropHuntsAfterCommand(before: GameState, after: GameState, data: GameData): GameState {
  if (before.parties === after.parties) return after
  let parties: Record<string, Party> | null = null
  for (const [id, party] of Object.entries(after.parties)) {
    const order = bossOrderOf(party)
    if (order === null || before.parties[id] === party) continue
    const spawn = bossSpawns(data).get(order.key)
    if (spawn !== undefined && party.targetMap === spawn.map) continue
    parties ??= { ...after.parties }
    parties[id] = { ...party, bossOrder: null }
  }
  return parties === null ? after : { ...after, parties }
}
