import { withoutRates } from '../background/rates.ts'
import { healCompanionsInTown } from '../companions/combatant.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import { outOfStock } from '../party/activity.ts'
import { restockParty } from '../party/restock.ts'
import { holdAfterWipes } from '../party/wipe.ts'
import { routeForParty, routeToTown, travelling } from '../party/travel.ts'
import type { Character } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { searchMs } from '../world/crowding.ts'
import type { RoutePlan } from '../world/map-graph.ts'
import { townShops } from '../world/town.ts'
import { putCharacter, takeZeny, type Draft } from './draft.ts'
import { playerFighter } from './fighter.ts'
import type { PartyRun, Run } from './party-run.ts'
import { repairGear } from '../statuses/gear-break.ts'

/**
 * The part of `advance` that moves a party between its farming map and its town (design 6.4 to 6.6): out of a
 * restock item or dead, it walks to town, is healed and restocked there, and walks back. Every step ends at a
 * point in game time kept in the party's activity.
 */

/**
 * The one place a party on its map goes back to searching. A party with a member that has run out of an item on
 * its restock list goes to town instead.
 */
export function lookForNextFight(run: Run, partyRun: PartyRun, atMs: number): void {
  const party = partyRun.party
  if (party.targetMap === null) {
    party.activity = { kind: 'idle' }
    return
  }
  const state = run.draft.state
  const ranOut = party.members.some((id) => {
    const member = state.characters[id]
    return member !== undefined && member.hp > 0 && outOfStock(member).length > 0
  })
  if (ranOut) goToTown(run, partyRun, atMs, 'restock')
  else party.activity = { kind: 'fighting', nextEncounterAtMs: atMs + searchMs(run.data, party.targetMap) }
}

/** The party sets out for its town; the trip costs what the trip out from the town costs. */
export function goToTown(run: Run, partyRun: PartyRun, atMs: number, reason: 'restock' | 'death' | 'bossDone'): void {
  const party = partyRun.party
  const activity = travelling(routeToTown(run.data, party.location, party.town), 'town', atMs)
  party.activity = activity
  partyRun.events?.push({
    kind: 'travelStarted',
    atMs,
    partyId: party.id,
    from: party.location,
    route: activity.route,
    to: 'town',
    arriveAtMs: activity.arriveAtMs,
    reason,
    zeny: 0
  })
}

/**
 * Takes the zeny a route from `routeForParty` costs out of the purse, at the moment the trip starts, and returns
 * it (0 for a route on foot). The route was only chosen when the purse could pay for all of it.
 */
export function chargeRoute(draft: Draft, plan: RoutePlan): number {
  const cost = plan.cost
  if (cost > 0) takeZeny(draft, cost)
  return cost
}

/** The end of a route: on its map the party starts looking for monsters, in town it is served. */
export function arrive(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  if (party.activity.kind !== 'travelling') return
  const { route, arriveAtMs: atMs, to } = party.activity
  party.location = route[route.length - 1] ?? party.location
  partyRun.events?.push({ kind: 'arrived', atMs, partyId: party.id, map: party.location, at: to })
  if (to === 'town') party.activity = { kind: 'restocking', doneAtMs: atMs + tuning.townServiceMs }
  else lookForNextFight(run, partyRun, atMs)
}

/** Everyone back at full HP and SP; death removes ordinary buffs, respecting NoRemoveOnDead. */
function healInTown(run: Run, partyRun: PartyRun, atMs: number): void {
  let revived = false
  for (const id of partyRun.party.members) {
    const owner = run.draft.state.characters[id]
    // Stage 6 Task 4: the companions are healed too, and a homunculus that died stands up here (builder's call).
    if (owner !== undefined && (owner.homunculus != null || owner.mercenary != null)) {
      if (healCompanionsInTown(run.draft, run.data, owner, atMs)) revived = true
    }
  }
  if (revived) {
    // Its hunger ticks run again: `advance` works the next one out at its moment, and rates measured without it are stale.
    run.world.upkeepChanged?.()
    const party = partyRun.party
    const cleared = withoutRates(party).background
    if (cleared !== undefined) party.background = cleared
  }
  for (const id of partyRun.party.members) {
    const found = run.draft.state.characters[id]
    if (found === undefined) continue
    // Town service also repairs broken gear (plan default gearRepairsAtRest): a party that never sits still gets it.
    const known = repairGear(found)
    const wasDead = known.hp <= 0
    const sober: Character = wasDead && Object.keys(known.statuses).length > 0 ? {
      ...known,
      statuses: Object.fromEntries(Object.entries(known.statuses).filter(([name,status]) =>
        status.endsAtMs > atMs && run.data.status(name)?.flags.includes('NoRemoveOnDead')))
    } : known
    const full = playerFighter(sober, run.draft.state, run.data)
    if (!wasDead && sober.hp === full.maxHp && sober.sp === full.maxSp) { if (known !== found) putCharacter(run.draft, known); continue }
    putCharacter(run.draft, withFullHpSp(sober, full))
    partyRun.events?.push({
      kind: 'regen',
      atMs,
      partyId: partyRun.party.id,
      characterId: id,
      hpGained: full.maxHp - known.hp,
      spGained: full.maxSp - known.sp,
      hp: full.maxHp,
      sp: full.maxSp
    })
  }
}

/**
 * The town's service is done: the party is healed and restocked. A party that still has none of an item on a
 * restock list stays in town until the player does something about it, as does one that has just wiped for the
 * `wipesBeforeHold`th time in a row (held for `wipes`); one with a map to farm walks there; one without stays, idle.
 */
export function serveInTown(run: Run, partyRun: PartyRun): void {
  const party = partyRun.party
  if (party.activity.kind !== 'restocking') return
  const atMs = party.activity.doneAtMs
  healInTown(run, partyRun, atMs)
  const stock = restockParty(run.draft, run.data, party, townShops(run.data, party.location))
  // The bag is filled again: a background party draws a new bag scale for it (review L7). Watched or not, every
  // trip to town and every wipe ends here; in the background the scale was already cleared when the bag ran out.
  if (party.background !== undefined && (party.background.bagScale ?? null) !== null) party.background = { ...party.background, bagScale: null }
  partyRun.events?.push({ kind: 'restocked', atMs, partyId: party.id, town: party.location, bought: stock.lines, zenySpent: stock.zenySpent })

  // A failed restock is always reported, with what is missing, even when the wipes hold wins below.
  if (stock.missing.length > 0) partyRun.events?.push({ kind: 'restockFailed', atMs, partyId: party.id, missing: stock.missing })
  // Stage 4 Task 4: after `wipesBeforeHold` wipes in a row it does not set out again (party/wipe.ts).
  if (holdAfterWipes(partyRun, atMs)) return
  if (stock.missing.length > 0) {
    party.activity = { kind: 'held', reason: 'restockFailed' }
    return
  }
  const plan = party.targetMap === null ? null : routeForParty(run.draft.state, run.data, party, party.location, party.targetMap)
  if (plan === null) {
    party.activity = { kind: 'idle' }
    return
  }
  const route = plan.route
  const zeny = chargeRoute(run.draft, plan)
  const activity = travelling(route, 'map', atMs)
  party.activity = activity
  partyRun.events?.push({
    kind: 'travelStarted',
    atMs,
    partyId: party.id,
    from: party.location,
    route,
    to: 'map',
    arriveAtMs: activity.arriveAtMs,
    reason: 'toMap',
    zeny
  })
}
