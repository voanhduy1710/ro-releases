import type { GameData } from '../data/game-data.ts'
import { withFullCompanions } from '../companions/combatant.ts'
import { homunculusMaxPools } from '../companions/homunculus.ts'
import { homunculusFighterId } from '../companions/ids.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import { openDraft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import type { PartyRun, Run } from '../engine/party-run.ts'
import { doNext, dueAtOf } from '../engine/party-step.ts'
import type { FightWorld } from '../fight/world.ts'
import { outOfStock } from '../party/activity.ts'
import { restockParty } from '../party/restock.ts'
import { createRng, mixSeed } from '../rng.ts'
import { stealChances } from '../skills/thief.ts'
import type { Character, CharacterId, ExpPair, GameState, Party, PartyId, PartyRates, RateStretch } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { searchMs } from '../world/crowding.ts'
import { HOUR_MS } from './chunk.ts'
import { backgroundSeed, SEED_PURPOSE, zeroRates } from './rates.ts'

/**
 * Stage 4 Task 6: a background party's rates, measured from a hidden run of its REAL fights (the very step
 * functions `advance` uses for a watched party, engine/party-step.ts), never from formulas of their own.
 *
 * The party and its members are copied into a scratch state at the party's map, looking for their first monster:
 * the living at full HP and SP with no statuses, a member who is down stays down (it stands up at the sample's first
 * rest, or in town, by the normal rules: `standsAfterMs`). The scratch purse is the account's, its auto-sell rules
 * are off. Rest, monsters joining, deaths (with their exp cost) and revives are simply part of the sample.
 *
 * Review fix (stage 4 Task 6): the sample is a stretch of the party's real life, not of its best part.
 * - Items are TAKEN out of what the members carry, as in a watched fight, so the last fights with a nearly empty bag
 *   (where parties wipe) are in it. When the real rules send the party to town (a member out of an item of its
 *   restock list), the real trip code runs inside the scratch state: the walk, the town's service (full HP and SP,
 *   the restock) and the walk back; the storage of the scratch state holds plenty of every item of a restock list,
 *   so the restock never fails (the real one may: that is worked out in the background by the real code). The trip
 *   is counted (`tripsPerHour`).
 * - It runs THROUGH wipes: the real wipe code (party/wipe.ts) sends the scratch party to town, it is served and
 *   walks back, and the sample goes on; the scratch party's streak is set back to 0 at each wipe, so it is never
 *   held. The wipes and the time inside fights are kept (`wipes`, `fightMs`).
 * - Item 307 (owner 2026-12-24, away = watched): it runs over whole cycles, from full HP and SP to full again. It ends
 *   after `tuning.measureMinKills` kills at the moment the party is refilled (a rest done, a trip to town, a wipe),
 *   once that has happened `tuning.measureMinRefills` times, or its bag was emptied often enough; or, with no refill
 *   at all, between two fights while every living member still has `tuning.measureFullPoolPercent` of its HP and SP (a
 *   party that hardly uses them). It used to end at the 60th kill: a party that uses its SP up was then paid
 *   the first minutes of its full SP for the whole time away. At most `tuning.measureMaxSimMs` of time on the map.
 * - Every per-hour number is per hour ON THE MAP (`sampleMs`): the time of trips and returns is left out, because in the
 *   background the party makes those trips by the real code, in real time. Exp and kills are therefore net of the
 *   wipes' death penalties but not diluted by their walks.
 *
 * The scratch random source is seeded from `(seed, partyId, clockMs, 'measure')`, where the seed is the party's own
 * (`background.seed`) or, for a party never in the background, the state's `rngState`. The state given is not
 * changed (the same object, the same `rngState`), and the same state gives the same rates.
 */
export function measureRates(state: GameState, data: GameData, partyId: PartyId): PartyRates {
  const party = state.parties[partyId]
  if (party === undefined) return zeroRates(state.clockMs, tuning.measureMaxSimMs)
  return measureAt(state, data, party, state.clockMs)
}

/** The seed of a measurement of `party` at `atMs` (its own seed, else the state's). */
export function measureSeed(state: GameState, party: Party, atMs: number): number {
  return backgroundSeed(party.background?.seed ?? state.rngState, party.id, atMs, SEED_PURPOSE.measure)
}

/** Restock items the scratch storage holds: always enough for every restock of the sample. */
const PLENTY = 1_000_000_000

/** A bound on the steps of a homunculus's follow (`measureAt`), in case a party's next action never moves on. */
const FOLLOW_MAX_STEPS = 100_000

/** `measureRates` for `party` as given (it may be a working copy), at game time `atMs`; a party that drinks from its restock list empties its bags `bags` times. */
export function measureAt(state: GameState, data: GameData, party: Party, atMs: number, bags: number = tuning.measureRunOuts): PartyRates {
  return sample(state, data, party, atMs, bags, false).rates
}

/**
 * Item 307 (review finding 2): the rates of a party paid in the background from `atMs` on. A party with no sit rule
 * whose sample saw no refill (`tuning.measureSlowAfterMs`), or that is measured in stretches already, gets the rates of
 * its next stretch: a sample from the HP, SP, statuses and items it really has, and how far ahead it holds.
 */
export function measureNext(state: GameState, data: GameData, party: Party, atMs: number, bags: number): PartyRates {
  if (party.background?.rates?.stretch === undefined || canSit(state, party)) {
    const { rates, slow } = sample(state, data, party, atMs, bags, false)
    if (!slow) return rates
  }
  return sample(state, data, party, atMs, bags, true).rates
}

/** A living member has a rule to sit down: the party rests, so it is refilled now and then. */
function canSit(state: GameState, party: Party): boolean {
  return party.members.some((id) => {
    const member = state.characters[id]
    return member !== undefined && member.hp > 0 && member.skillRules.some((rule) => rule.then.kind === 'sit')
  })
}

function sample(state: GameState, data: GameData, party: Party, atMs: number, bags: number, inStretch: boolean): { rates: PartyRates; slow: boolean } {
  const map = party.targetMap
  if (map === null) return { rates: zeroRates(atMs, tuning.measureMaxSimMs), slow: false }

  const start: Record<CharacterId, Character> = {}
  const down = new Set<CharacterId>()
  const stacks = { ...state.account.storage.stacks }
  for (const id of party.members) {
    const known = state.characters[id]
    if (known === undefined) continue
    if (known.hp <= 0) {
      down.add(id)
      start[id] = known
    } else {
      const calm: Character = inStretch ? known : { ...known, statuses: {} }
      // Stage 6 Task 4: its companions fight in the sample, at full HP and SP as it is.
      start[id] = withFullCompanions(inStretch ? calm : withFullHpSp(calm, playerFighter(calm, state, data)), data)
    }
    for (const rule of known.restock) stacks[rule.itemId] = PLENTY
  }
  const scratchParty: Party = {
    ...party,
    location: map,
    encounter: null,
    activity: { kind: 'fighting', nextEncounterAtMs: atMs + searchMs(data, map) },
    wipeStreak: 0,
    wipeFreeFightMs: 0,
    // Stage 6 Task 3: the rates are those of the map's ordinary monsters; a boss fight is never fought by rates.
    bossOrder: null
  }
  const scratch: GameState = {
    ...state,
    clockMs: atMs,
    characters: { ...start },
    parties: { [party.id]: scratchParty },
    account: { ...state.account, autoSellRules: [], storage: { ...state.account.storage, stacks } }
  }

  const draft = openDraft(scratch)
  // Every sample begins where a cycle of the bag begins: topped up by the real restock (out of the scratch storage).
  // A stretch goes on with the bag the party has.
  if (!inStretch) restockParty(draft, data, scratchParty, [])
  const inner = worldOver(draft, data)
  const kills: Record<number, number> = {}
  const used: Record<CharacterId, Record<number, number>> = {}
  let killCount = 0
  let deaths = 0
  /**
   * A member ran out of a restock item in the action just taken; `branchNow`: a restock item of a member came down to
   * the last part of its bag (`inLastPart`) in it; `replayed`: this bag's run-out was replayed already.
   */
  let ranOutNow = false
  let branchNow = false
  let replayed = false
  let zenySpent = 0
  let zenyStolen = 0
  const stolen: Record<number, Record<number, number>> = {}
  const world: FightWorld = {
    ...inner,
    spendZeny(amount) {
      zenySpent += amount
      inner.spendZeny(amount)
    },
    giveZeny(amount) {
      zenyStolen += amount
      inner.giveZeny?.(amount)
    },
    // What was stolen is counted by the chance of each try (`PartyRates.stolenPerHour`); the scratch storage needs none of it.
    stole() {},
    stealTried(mob, rate) {
      const own = (stolen[mob.id] ??= {})
      for (const [itemId, chance] of stealChances(mob, rate, data)) own[itemId] = (own[itemId] ?? 0) + chance
    },
    takeCarried(characterId, itemId, amount) {
      // Taken, as in a watched fight, and counted.
      const own = (used[characterId] ??= {})
      own[itemId] = (own[itemId] ?? 0) + amount
      inner.takeCarried(characterId, itemId, amount)
      const member = draft.state.characters[characterId]
      if (member !== undefined && (member.carried[itemId] ?? 0) <= 0 && member.restock.some((rule) => rule.itemId === itemId && rule.amount > 0)) ranOutNow = true
      if (member !== undefined && inLastPart(member, itemId)) branchNow = true
    },
    died(characterId) {
      deaths++
      return inner.died?.(characterId) ?? null
    },
    killed(step, monster, living) {
      const paid = inner.killed?.(step, monster, living) ?? false
      if (paid && monster.mobId !== null) {
        kills[monster.mobId] = (kills[monster.mobId] ?? 0) + 1
        killCount++
      }
      return paid
    }
  }
  const run: Run = { draft, data, rng: createRng(measureSeed(state, party, atMs)), world }
  const partyRun: PartyRun = { party: { ...scratchParty }, dueAt: 0, events: null }

  // The whole scratch run may not go on forever, trips included (a party that only walks).
  const hardEndMs = atMs + 4 * tuning.measureMaxSimMs
  let onMapMs = 0
  let lastMs = atMs
  let fightMs = 0
  let wipes = 0
  /** Members killed by the sample's wipes: left out of `deathsPerHour`, as background parties count a wipe's deaths at the wipe. */
  let wipeDeaths = 0
  let runOuts = 0
  let runOutWipes = 0
  /** Run-outs the sample itself went through (not counting replays). */
  let bagsEmptied = 0
  /** Time on the map of each whole bag (`PartyRates.bagMs`), and the time on the map when the bag in use was full. */
  const bagMs: number[] = []
  /** Item 307: times the party was refilled: a rest done, a trip to town begun, a wipe. */
  let refills = 0
  /** Time on the map of each bag cut short by a plain wipe or by the sample's end (`PartyRates.cutBagMs`). */
  const cutBagMs: number[] = []
  let bagFromMs = 0
  let trips = 0
  let standsAfterMs: number | null = null
  let stopAt = atMs
  // Final review F3: time on the map each homunculus was out (alive, its owner standing), and its deaths.
  const homOutMs: Record<CharacterId, number> = {}
  const homDeaths: Record<CharacterId, number> = {}
  const homOut = (id: CharacterId): boolean => {
    const owner = draft.state.characters[id]
    const h = owner?.homunculus ?? null
    return owner !== undefined && owner.hp > 0 && h !== null && h.alive
  }
  // Out as the sample began: such a homunculus has a rate even when the sample spent no time on the map (else the
  // background would measure again at every chunk, apply.ts `lacksHomunculusExp`).
  const outAtStart = new Set(party.members.filter(homOut))
  // Owner 2026-12-11: likewise each mercenary's time on the map out (its owner standing; see `mercExposed`) and its deaths. The sample
  // runs no upkeep (no contract ends in it), so a mercenary that is gone, or replaced by a new contract at a fight start
  // (`autoRenew`), after a step has died in it.
  const mercOutMs: Record<CharacterId, number> = {}
  const mercDeaths: Record<CharacterId, number> = {}
  const mercOut = (id: CharacterId): boolean => {
    const owner = draft.state.characters[id]
    return owner !== undefined && owner.hp > 0 && (owner.mercenary ?? null) !== null
  }
  const mercOutAtStart = new Set(party.members.filter(mercOut))
  // Time a mercenary's death chance is read over. With an `autoRenew` order, all the owner's standing time on the map,
  // its mercenary out or waiting for the next fight start to be hired again: by rates a new one is hired at once (at
  // the next chunk start), so its deaths per hour must be those of the whole time, gaps included, as in a watched fight.
  const mercExposed = (id: CharacterId): boolean => {
    const owner = draft.state.characters[id]
    if (owner === undefined || owner.hp <= 0) return false
    if (!mercOutAtStart.has(id)) return false
    // The wait counts only while a hire can be made: a failed one stops the order's upkeep (`upkeepStopped`).
    return (owner.mercenary ?? null) !== null || (owner.mercenaryOrder?.autoRenew === true && owner.mercenaryOrder.upkeepStopped === null)
  }
  const contracts = (): (number | null)[] => party.members.map((id) => draft.state.characters[id]?.mercenary?.contractEndsAtMs ?? null)
  const countMercDeaths = (before: (number | null)[], only: Set<CharacterId> | null): void => {
    party.members.forEach((id, index) => {
      const was = before[index]
      if (was === null || was === undefined || !mercOutAtStart.has(id) || (only !== null && !only.has(id))) return
      if ((draft.state.characters[id]?.mercenary?.contractEndsAtMs ?? null) !== was) mercDeaths[id] = (mercDeaths[id] ?? 0) + 1
    })
  }
  const countHomOut = (ms: number): void => {
    if (!(ms > 0)) return
    for (const id of party.members) {
      if (homOut(id)) homOutMs[id] = (homOutMs[id] ?? 0) + ms
      // Only for a mercenary out at the start (one hired in the sample's middle may not be hired by the real party).
      if (mercExposed(id)) mercOutMs[id] = (mercOutMs[id] ?? 0) + ms
    }
  }
  // A party seen to come through enough run-outs with no wipe at all is safe at them: more bags and replays would only
  // cost time (`tuning.measureSafeRunOuts`). The party's pooled evidence counts, so later samples are short at once.
  const evidence = party.background?.wipeEvidence
  const safeAtRunOuts = (): boolean =>
    wipes + runOutWipes + (evidence?.wipes ?? 0) + (evidence?.runOutWipes ?? 0) === 0 && runOuts + (evidence?.runOuts ?? 0) >= tuning.measureSafeRunOuts
  const sits = canSit(state, party)
  const stretchMs = Math.max(tuning.stretchSampleMinMs, (tuning.stretchSampleMs * tuning.stretchSampleMembers) / Math.max(tuning.stretchSampleMembers, party.members.length))
  let slow = false
  // Item 307: the HP and SP each member lost in a stretch, a level up's refill left out.
  const lost: Record<CharacterId, { hp: number; sp: number }> = {}
  let wiped = false
  for (;;) {
    const party = partyRun.party
    const due = dueAtOf(party)
    const kind = party.activity.kind
    const onMap = kind === 'fighting' || kind === 'resting'
    if (due === Infinity || due > hardEndMs || (kind !== 'fighting' && kind !== 'resting' && kind !== 'travelling' && kind !== 'restocking')) {
      // Idle (nothing to fight), held (a restock that failed): the sample ends here.
      stopAt = lastMs
      break
    }
    if (onMap && onMapMs + (due - lastMs) >= tuning.measureMaxSimMs) {
      countHomOut(tuning.measureMaxSimMs - onMapMs)
      stopAt = lastMs + (tuning.measureMaxSimMs - onMapMs)
      onMapMs = tuning.measureMaxSimMs
      break
    }
    if (onMap) {
      onMapMs += due - lastMs
      countHomOut(due - lastMs)
    }
    lastMs = due
    const enc = party.encounter
    const streak = party.wipeStreak
    ranOutNow = false
    branchNow = false
    const homAlive = party.members.filter((id) => draft.state.characters[id]?.homunculus?.alive === true)
    const mercsBefore = contracts()
    const before = inStretch ? party.members.map((id) => draft.state.characters[id]) : null
    doNext(run, partyRun)
    countMercDeaths(mercsBefore, null)
    if (before !== null) countLost(lost, before, draft.state)
    for (const id of homAlive) if (draft.state.characters[id]?.homunculus?.alive !== true) homDeaths[id] = (homDeaths[id] ?? 0) + 1
    const after = partyRun.party
    if (branchNow && !replayed && !inStretch && !safeAtRunOuts()) {
      // The bag of this cycle is down to its last part: from this very moment the party's life up to the end of the
      // fight in which it runs out is played again `runOutReplays` times with other random seeds, so that the chance
      // of a wipe at a run-out rests on several outcomes, not one. The sample itself goes on with its own outcome.
      replayed = true
      const outcomes = replayRunOut(draft.state, data, after, measureSeed(state, party, due))
      runOuts += outcomes.runs
      runOutWipes += outcomes.wipes
    }
    if (enc !== null && after.encounter === null) fightMs += enc.nowMs - enc.startedAtMs
    const wentToTown = onMap && after.activity.kind === 'travelling' && after.activity.to === 'town'
    const refilled = (kind === 'resting' && after.activity.kind !== 'resting') || after.wipeStreak > streak || wentToTown
    if (refilled) refills++
    if (after.wipeStreak > streak) wiped = true
    if (after.wipeStreak > streak) {
      wipeDeaths += after.members.length
      // A wipe: the real code sent the party to town; it is served and walks back, never held. A wipe in the fight
      // in which a member ran out of a restock item counts as that run-out's outcome, and so does one in the last part
      // of a bag that was replayed: the replays counted such wipes as run-out outcomes, so they are not plain wipes.
      if (someoneRanOut(draft.state, after) || replayed) {
        runOuts++
        runOutWipes++
        bagsEmptied++
        if (onMapMs > bagFromMs) bagMs.push(onMapMs - bagFromMs)
      } else {
        // A plain wipe: the town fills the bag before it ran out. It lasted at least this long (review L7).
        wipes++
        if (onMapMs > bagFromMs) cutBagMs.push(onMapMs - bagFromMs)
      }
      bagFromMs = onMapMs
      after.wipeStreak = 0
      replayed = false
    } else if (wentToTown) {
      trips++
      runOuts++
      bagsEmptied++
      if (onMapMs > bagFromMs) bagMs.push(onMapMs - bagFromMs)
      bagFromMs = onMapMs
      replayed = false
    }
    if (standsAfterMs === null && down.size > 0) {
      for (const id of down) {
        if ((draft.state.characters[id]?.hp ?? 0) > 0) {
          standsAfterMs = onMapMs
          break
        }
      }
    }
    // A party that drinks from its restock list goes on past its kills until it has emptied its bag
    // `measureRunOuts` times (whole cycles from a full bag), so that the sample holds several fights with an empty
    // bag, where parties wipe. Any sample ends where a cycle of HP and SP ends (item 307, the head of this file).
    if (inStretch) {
      // Between two fights once it is long enough or somebody died in it, or at a wipe or a trip to town.
      const died = party.members.some((id) => (start[id]?.hp ?? 0) > 0 && (draft.state.characters[id]?.hp ?? 0) <= 0)
      if (refilled || (after.encounter === null && (died || onMapMs >= stretchMs))) {
        stopAt = due
        break
      }
    } else if (!sits && refills === 0 && onMapMs >= tuning.measureSlowAfterMs && !usesRestockItems(used, draft.state, after)) {
      slow = true
      stopAt = due
      break
    } else if (killCount >= tuning.measureMinKills) {
      const enough = usesRestockItems(used, draft.state, after)
        ? refilled && bagsEmptied >= (safeAtRunOuts() ? Math.min(bags, tuning.measureSafeBags) : bags)
        : refills > 0
          ? refilled && refills >= tuning.measureMinRefills
          : after.encounter === null && poolsNearlyFull(draft.state, data, after)
      if (enough) {
        stopAt = due
        break
      }
    }
  }
  // A party with no sit rule that ended its sample with no refill at all only goes down, however slowly: also one that
  // happens to be at full HP and SP after its first minutes.
  if (!sits && !inStretch && refills === 0 && killCount > 0) slow = true
  const open = partyRun.party.encounter
  if (open !== null) fightMs += Math.max(0, Math.min(stopAt, open.nowMs) - open.startedAtMs)
  // The bag in use when the sample ends (its time on the map ran out first) was cut short too.
  if (onMapMs > bagFromMs) cutBagMs.push(onMapMs - bagFromMs)

  const sampleMs = Math.max(1, onMapMs)
  const perHour = (amount: number): number => (amount === 0 ? 0 : (amount * HOUR_MS) / sampleMs)
  const killsPerHour: Record<number, number> = {}
  for (const [mobId, count] of Object.entries(kills)) killsPerHour[Number(mobId)] = perHour(count)
  const expPerHour: Record<CharacterId, ExpPair> = {}
  for (const [id, before] of Object.entries(start)) {
    const after = draft.state.characters[id] ?? before
    expPerHour[id] = {
      base: perHour(totalExp(after, 'base', data) - totalExp(before, 'base', data)),
      job: perHour(totalExp(after, 'job', data) - totalExp(before, 'job', data))
    }
  }
  // Final review F3: the exp each homunculus gained (it never loses exp), per hour it was out in the sample.
  let homunculusExpPerHour: Record<CharacterId, number> | undefined
  const sampleOutMs: Record<CharacterId, number> = {}
  for (const [id, before] of Object.entries(start)) {
    const outMs = Math.round(homOutMs[id] ?? 0)
    if (!(outMs >= 1) && !outAtStart.has(id)) continue
    sampleOutMs[id] = outMs
    const after = draft.state.characters[id] ?? before
    const gained = Math.max(0, homunculusTotalExp(after, data) - homunculusTotalExp(before, data))
    // Within the bounds of the save's shape check (background/shape.ts), however short the time out.
    ;(homunculusExpPerHour ??= {})[id] = gained === 0 || !(outMs >= 1) ? 0 : Math.min(tuning.maxExpPerHour, (gained * HOUR_MS) / outMs)
  }
  const usedPerHour: Record<CharacterId, Record<number, number>> = {}
  for (const [id, items] of Object.entries(used)) {
    const own: Record<number, number> = {}
    for (const [itemId, amount] of Object.entries(items)) own[Number(itemId)] = perHour(amount)
    usedPerHour[id] = own
  }
  const wholeFightMs = Math.min(sampleMs, Math.max(0, Math.round(fightMs)))
  const zenyPerHour = -perHour(zenySpent) + 0
  const stolenPerHour = Object.fromEntries(
    Object.entries(stolen).map(([mobId, items]) => [mobId, Object.fromEntries(Object.entries(items).map(([itemId, amount]) => [itemId, perHour(amount)]))])
  )
  const stolenZenyPerHour = perHour(zenyStolen)
  const deathsPerHour = perHour(Math.max(0, deaths - wipeDeaths))

  // Owner 2026-12-11 (offline = online, homunculus drift): a homunculus that was out from the start and is still
  // alive when the sample ends is followed on in the same scratch run until it dies, or until it has been out
  // `tuning.measureHomunculusLifeMs` more on the map. The sample's few minutes used to leave its death unseen, and its
  // chance of dying was then read from its HP at that last moment alone (`homunculusWear`): just after a heal that is
  // nearly nothing, and such a homunculus lived for an hour by rates where it lives minutes blow by blow. Following it
  // gives its evidence a whole life (out time up to its death), so its life by rates is as long as blow by blow on
  // average. Only its death evidence is taken from this stretch: every other rate is the sample's, as before.
  // The wear of each homunculus that is not followed is read here, at the sample's end, before the follow changes the
  // scratch state (review of the follow, 2026-12-11).
  // The members as the sample ends (the follow goes on changing them).
  const atEnd = { ...draft.state.characters }
  const sampledToCap = onMapMs >= tuning.measureMaxSimMs
  // Followed only while the party's pooled evidence for it holds less than `measureHomunculusLifeMs` of time out
  // (2026-12-11, cost): a sturdy homunculus is then followed once, not at every measurement (an Amistr on pay_dun00
  // made an 8-hour catch-up 24 times slower). Later samples add their plain time out and deaths: they do not stop at
  // a death, so they read its chance of dying without a bias.
  const pooledOut = (id: CharacterId): number => party.background?.homunculusEvidence?.[id]?.outMs ?? 0
  const followed = sampledToCap ? [] : party.members.filter((id) => outAtStart.has(id) && (homDeaths[id] ?? 0) === 0 && homOut(id) && pooledOut(id) < tuning.measureHomunculusLifeMs)
  const followedIds = new Set(followed)
  const wearAtEnd: Record<CharacterId, number> = {}
  for (const id of Object.keys(sampleOutMs)) {
    const after = draft.state.characters[id] ?? start[id]
    // No wear after a whole sample of `measureMaxSimMs` on the map either: its time out is long already.
    // Nor when the pooled evidence holds enough time out already.
    if (after !== undefined && !followedIds.has(id) && !sampledToCap && pooledOut(id) < tuning.measureHomunculusLifeMs) wearAtEnd[id] = homunculusWear(after, partyRun.party.encounter)
  }
  const homAlive = (id: CharacterId): boolean => draft.state.characters[id]?.homunculus?.alive === true
  // A followed homunculus is followed up to its first death only; the town may stand it up again while a mercenary
  // is still followed, and that second life is not counted.
  const homFollowed = new Set(followed)
  // Owner 2026-12-11: mercenaries out from the start are followed too. With an `autoRenew` order each death is
  // followed by a new hire, so what counts by rates is its deaths per hour: it is followed for the whole
  // `measureHomunculusLifeMs`, every death counted (deaths over a fixed time; following up to a death would read its
  // rate as 1 ÷ one life, about 15% too high on average for a grade 1 mercenary on pay_dun00). Without one, only its
  // first death counts (it leaves for good): it is followed up to it, as a homunculus is.
  // As a homunculus, only while the party's pooled evidence for it holds less than `measureHomunculusLifeMs` of time out.
  const renewing = (id: CharacterId): boolean => draft.state.characters[id]?.mercenaryOrder?.autoRenew === true
  const mercFollowable = (id: CharacterId): boolean => !sampledToCap && mercOutAtStart.has(id) && (party.background?.mercenaryEvidence?.[id]?.outMs ?? 0) < tuning.measureHomunculusLifeMs
  const mercRenewFollowed = new Set(party.members.filter((id) => mercFollowable(id) && renewing(id) && mercExposed(id)))
  const mercFollowed = new Set(party.members.filter((id) => mercFollowable(id) && !renewing(id) && (mercDeaths[id] ?? 0) === 0 && mercOut(id)))
  const mercFollowedAtStart = [...mercFollowed]
  let followedMs = 0
  let followFrom = lastMs
  const followEndMs = followFrom + 4 * tuning.measureHomunculusLifeMs
  // The follow goes on while a followed homunculus is alive, its owner down or not: an owner's death or a wipe does
  // not kill its homunculus (it leaves the fight, and the town heals it), so it is followed on after the town; only
  // its time out on the map with its owner standing counts.
  for (let guard = 0; guard < FOLLOW_MAX_STEPS && (homFollowed.size > 0 || mercFollowed.size > 0 || mercRenewFollowed.size > 0) && followedMs < tuning.measureHomunculusLifeMs; guard++) {
    const now = partyRun.party
    const due = dueAtOf(now)
    const kind = now.activity.kind
    if (due === Infinity || due > followEndMs || (kind !== 'fighting' && kind !== 'resting' && kind !== 'travelling' && kind !== 'restocking')) break
    if (kind === 'fighting' || kind === 'resting') {
      const span = Math.min(due - followFrom, tuning.measureHomunculusLifeMs - followedMs)
      for (const id of homFollowed) if (homOut(id) && span > 0) homOutMs[id] = (homOutMs[id] ?? 0) + span
      for (const id of mercFollowed) if (mercOut(id) && span > 0) mercOutMs[id] = (mercOutMs[id] ?? 0) + span
      for (const id of mercRenewFollowed) if (mercExposed(id) && span > 0) mercOutMs[id] = (mercOutMs[id] ?? 0) + span
      followedMs += Math.max(0, span)
      if (followedMs >= tuning.measureHomunculusLifeMs) break
    }
    followFrom = due
    const alive = [...homFollowed].filter(homAlive)
    const mercsBefore = contracts()
    doNext(run, partyRun)
    for (const id of alive) {
      if (homAlive(id)) continue
      homDeaths[id] = (homDeaths[id] ?? 0) + 1
      homFollowed.delete(id)
    }
    const deathsBefore = { ...mercDeaths }
    countMercDeaths(mercsBefore, new Set([...mercFollowed, ...mercRenewFollowed]))
    for (const id of mercFollowedAtStart) if ((mercDeaths[id] ?? 0) !== (deathsBefore[id] ?? 0)) mercFollowed.delete(id)
    // A wipe sends the party to town as in the sample; it is never held.
    partyRun.party.wipeStreak = 0
  }

  // Final review F3: each homunculus's time out and deaths (with the wear of one still alive at the sample's end that
  // was not followed). One that was followed has none (2026-12-11): its time out is long now (up to the sample plus
  // `measureHomunculusLifeMs`), and its HP at the last moment is only a moment of a life it was seen to live. With the
  // wear a sturdy homunculus that is nearly never killed (an Amistr on pay_dun00: 2 of 100 killed in an hour blow by
  // blow) was killed by rates in 34 of 100 hours, and earned 22% less.
  let homunculusSample: Record<CharacterId, { outMs: number; deaths: number }> | undefined
  for (const id of Object.keys(sampleOutMs)) {
    const outMs = Math.round(homOutMs[id] ?? 0)
    if (!(outMs >= 1)) continue
    if ((draft.state.characters[id] ?? start[id]) === undefined) continue
    const died = (homDeaths[id] ?? 0) + (wearAtEnd[id] ?? 0)
    ;(homunculusSample ??= {})[id] = { outMs, deaths: Math.min(tuning.maxCountPerHour, died) }
  }
  // Owner 2026-12-11: each mercenary's time out and deaths (no wear: a mercenary followed has a long time out, and
  // one that came out in the sample's middle is seen as long as it was out). Present, maybe empty, whenever one was out
  // at the start, so that `lacksMercenaryEvidence` (apply.ts) does not measure again and again.
  let mercenarySample: Record<CharacterId, { outMs: number; deaths: number }> | undefined = mercOutAtStart.size > 0 ? {} : undefined
  for (const [id, ms] of Object.entries(mercOutMs)) {
    const outMs = Math.round(ms)
    if (!(outMs >= 1)) continue
    ;(mercenarySample ??= {})[id] = { outMs, deaths: Math.min(tuning.maxCountPerHour, mercDeaths[id] ?? 0) }
  }
  let stretch: RateStretch | undefined
  if (inStretch) {
    const downs = party.members.filter((id) => (start[id]?.hp ?? 0) > 0 && (atEnd[id]?.hp ?? 0) <= 0)
    const leapMs = wiped || refills > 0 || downs.length > 0 ? 0 : leapAfter(atMs, sampleMs, start, atEnd, state, data, party, lost, used)
    const poolsPerHour: RateStretch['poolsPerHour'] = {}
    for (const [id, pools] of Object.entries(lost)) poolsPerHour[id] = { hp: -perHour(pools.hp) + 0, sp: -perHour(pools.sp) + 0 }
    const statuses: RateStretch['statuses'] = {}
    // At least a second, so that a sample that could not go on is not taken again and again.
    const untilMs = atMs + Math.max(1_000, Math.round(sampleMs) + leapMs)
    for (const id of party.members) {
      const own = atEnd[id]?.statuses
      if (own !== undefined && !wiped && !downs.includes(id) && Object.keys(own).length > 0) statuses[id] = statusesLater(own, stopAt, untilMs)
    }
    stretch = { untilMs, poolsPerHour, downs: wiped ? [] : downs, wipe: wiped, statuses }
  }
  const rates: PartyRates = {
    measuredAtMs: atMs,
    sampleMs,
    killsPerHour,
    expPerHour,
    ...(homunculusExpPerHour === undefined ? {} : { homunculusExpPerHour, homunculusSample: homunculusSample ?? {} }),
    ...(mercenarySample === undefined ? {} : { mercenarySample }),
    usedPerHour,
    zenyPerHour,
    ...(Object.keys(stolenPerHour).length === 0 ? {} : { stolenPerHour }),
    ...(stolenZenyPerHour > 0 ? { stolenZenyPerHour } : {}),
    deathsPerHour,
    fightShare: wholeFightMs / sampleMs,
    wipes,
    runOuts,
    runOutWipes,
    fightMs: wholeFightMs,
    tripsPerHour: perHour(trips),
    standsAfterMs,
    bagMs,
    // With no whole bag the cut ones say nothing (no bag scale is drawn): left out, to keep the save small.
    cutBagMs: bagMs.length > 0 ? cutBagMs : [],
    ...(stretch === undefined ? {} : { stretch, bagMs: [], cutBagMs: [] })
  }
  return { rates, slow }
}

/** Adds the HP and SP each member lost in one step to `lost`; a step in which it levelled up (and was refilled) is left out. */
function countLost(lost: Record<CharacterId, { hp: number; sp: number }>, before: (Character | undefined)[], state: GameState): void {
  for (const was of before) {
    if (was === undefined || was.hp <= 0) continue
    const is = state.characters[was.id]
    if (is === undefined || is === was || is.baseLevel !== was.baseLevel || (is.hp === was.hp && is.sp === was.sp)) continue
    const own = (lost[was.id] ??= { hp: 0, sp: 0 })
    own.hp += was.hp - is.hp
    own.sp += was.sp - is.sp
  }
}

/**
 * How long after its sample a stretch still holds (`tuning.stretchLeapMaxMs` and the lines after it): not so long that a
 * member's HP or SP moves far from where it was measured, so nobody can die in it, nor an item run out.
 */
function leapAfter(
  atMs: number,
  sampleMs: number,
  start: Record<CharacterId, Character>,
  atEnd: Record<CharacterId, Character>,
  state: GameState,
  data: GameData,
  party: Party,
  lost: Record<CharacterId, { hp: number; sp: number }>,
  used: Record<CharacterId, Record<number, number>>
): number {
  const background = party.background
  const sinceMs = Math.max(0, atMs - (background?.anchorMs ?? atMs)) + sampleMs
  // The time over which the party went from full to where it is.
  const lifeMs = (background?.rates?.stretch?.life?.onMapMs ?? sinceMs) + sampleMs
  let leap = Math.max(tuning.stretchLeapMaxMs, sinceMs * tuning.stretchLeapGrowth)
  for (const id of party.members) {
    const member = atEnd[id]
    if (member === undefined || member.hp <= 0) continue
    const { maxHp, maxSp } = playerFighter(member, state, data)
    const own = lost[id] ?? { hp: 0, sp: 0 }
    const pools: [gone: number, left: number, max: number][] = [[own.hp, member.hp, maxHp]]
    // SP that was empty all through the sample only goes up and down there.
    if (Math.max(member.sp, start[id]?.sp ?? 0) * 100 > maxSp * tuning.stretchEmptySpPercent) pools.push([own.sp, member.sp, maxSp])
    for (const [gone, left, max] of pools) {
      // A few minutes may happen to see no hit at all: never slower than on the way from full to here.
      const perMs = Math.max(gone / sampleMs, (max - left) / lifeMs)
      if (!(perMs > 0)) continue
      const room = Math.min((tuning.stretchPoolPercent * max) / 100, (tuning.stretchLeftPercent * left) / 100) / perMs
      leap = Math.min(leap, gone > 0 ? room : Math.max(room, tuning.stretchLeapMaxMs))
    }
    for (const [itemId, amount] of Object.entries(used[id] ?? {})) {
      if (amount > 0) leap = Math.min(leap, (Math.max(0, (member.carried[Number(itemId)] ?? 0) - 1) * sampleMs) / amount)
    }
  }
  // A leap shorter than the sample says that much changes: the next stretch is measured at once.
  return leap < sampleMs ? 0 : Math.floor(leap)
}

/** `statuses` as they are at `fromMs`, with their times moved so that as much of each is left at `toMs`. */
function statusesLater(statuses: Character['statuses'], fromMs: number, toMs: number): Character['statuses'] {
  const by = toMs - fromMs
  return Object.fromEntries(
    Object.entries(statuses)
      .filter(([, status]) => status.endsAtMs > fromMs)
      .map(([name, status]) => [name, { ...status, endsAtMs: status.endsAtMs + by, ...(typeof status.nextTickAtMs === 'number' ? { nextTickAtMs: status.nextTickAtMs + by } : {}) }])
  )
}

/**
 * The party's life from the moment a restock item came down to the last part of its bag (`inLastPart`), played again
 * `tuning.runOutReplays` times up to the end of the fight in which a member runs out of an item of its restock list
 * (a copy of the scratch state; the real fight code; seeds mixed from `seed` and the replay number). Returns how many
 * replays came to such an end and how many of them ended in a wipe; a replay that wipes before the run-out counts as
 * a wipe at it (the bag was nearly empty), one that leaves the map without running out as no wipe, and one that
 * comes to neither (the party stops, or `measureMaxSimMs` passes) is not counted.
 *
 * Review fix (integration-s5, drift of the level 30 pay_dun00 scenario): the replays used to start at the run-out
 * itself. Their outcome was then nearly settled by the state at that moment (HP left, monsters in the fight): of 104
 * bags, 42 replayed 0 of 8 wipes and 25 replayed 8 of 8, so one bag weighed as nine and a measurement's chance of a
 * wipe at a run-out swung from 10% to over 90%. A party held after three wipes in a row is convex in that chance, so
 * the noise alone made background parties held far more often than watched ones (10 seeds of 20 against 7, exp 21.6%
 * short). Starting the replays earlier lets the fights before the run-out differ too.
 */
export function replayRunOut(state: GameState, data: GameData, party: Party, seed: number): { runs: number; wipes: number } {
  const enc = party.encounter
  const frozen = enc === null ? null : structuredClone(enc)
  const storage = state.account.storage
  const snapshot: GameState = {
    ...state,
    characters: { ...state.characters },
    account: { ...state.account, storage: { ...storage, stacks: { ...storage.stacks }, pieces: { ...storage.pieces } } }
  }
  let wipes = 0
  let runs = 0
  for (let replay = 1; replay <= tuning.runOutReplays; replay++) {
    const copy: Party = { ...party, encounter: structuredClone(frozen) }
    const draft = openDraft({ ...snapshot, parties: { ...snapshot.parties, [party.id]: copy } })
    const inner = worldOver(draft, data)
    let ranOut = false
    const world: FightWorld = {
      ...inner,
      takeCarried(characterId, itemId, amount) {
        inner.takeCarried(characterId, itemId, amount)
        const member = draft.state.characters[characterId]
        if (member !== undefined && (member.carried[itemId] ?? 0) <= 0 && member.restock.some((rule) => rule.itemId === itemId && rule.amount > 0)) ranOut = true
      }
    }
    if (someoneRanOut(draft.state, party)) ranOut = true
    const run: Run = { draft, data, rng: createRng(mixSeed(seed, replay)), world }
    const partyRun: PartyRun = { party: copy, dueAt: 0, events: null }
    // A party with nothing due (Infinity) has no outcome to replay: the end is then before any step.
    const fromMs = party.encounter?.nowMs ?? dueAtOf(party)
    const endMs = Number.isFinite(fromMs) ? fromMs + tuning.measureMaxSimMs : -Infinity
    let outcome: 'wipe' | 'safe' | null = null
    for (let step = 0; step < 100_000; step++) {
      const now = partyRun.party
      const kind = now.activity.kind
      if ((kind !== 'fighting' && kind !== 'resting') || (ranOut && now.encounter === null)) {
        outcome = 'safe'
        break
      }
      if (dueAtOf(now) > endMs) break
      doNext(run, partyRun)
      if (partyRun.party.wipeStreak > party.wipeStreak) {
        outcome = 'wipe'
        break
      }
    }
    if (outcome === null) continue
    runs++
    if (outcome === 'wipe') wipes++
  }
  return { runs, wipes }
}

/**
 * The member's bag of `itemId` (an item of its restock list) is down to its last part: at most
 * `floor(amount × tuning.runOutBranchShare)` left. A small bag's last part is empty: the run-out itself.
 */
function inLastPart(member: Character, itemId: number): boolean {
  const have = member.carried[itemId] ?? 0
  return member.restock.some((rule) => rule.itemId === itemId && rule.amount > 0 && have <= Math.floor(rule.amount * tuning.runOutBranchShare))
}

/** A member of the party is out of an item of its restock list. */
function someoneRanOut(state: GameState, party: Party): boolean {
  return party.members.some((id) => {
    const member = state.characters[id]
    return member !== undefined && outOfStock(member).length > 0
  })
}

/** A member used an item of its restock list in the sample: the party can run out of it. */
function usesRestockItems(used: Record<CharacterId, Record<number, number>>, state: GameState, party: Party): boolean {
  return party.members.some((id) => {
    const member = state.characters[id]
    const own = used[id]
    return member !== undefined && own !== undefined && member.restock.some((rule) => rule.amount > 0 && (own[rule.itemId] ?? 0) > 0)
  })
}

/** Every living member has at least `tuning.measureFullPoolPercent` of its HP and of its SP (between two fights). */
function poolsNearlyFull(state: GameState, data: GameData, party: Party): boolean {
  return party.members.every((id) => {
    const member = state.characters[id]
    if (member === undefined || member.hp <= 0) return true
    const { maxHp, maxSp } = playerFighter(member, state, data)
    return member.hp * 100 >= maxHp * tuning.measureFullPoolPercent && member.sp * 100 >= maxSp * tuning.measureFullPoolPercent
  })
}

/** All the exp of one track a character has gathered: the exp of every level below its own plus its bar. */
export function totalExp(character: Character, kind: 'base' | 'job', data: GameData): number {
  const table = data.expTable(character.job, kind)?.exp ?? []
  const level = kind === 'base' ? character.baseLevel : character.jobLevel
  let sum = kind === 'base' ? character.baseExp : character.jobExp
  for (let below = 1; below < level; below++) sum += table[below - 1] ?? 0
  return sum
}

/**
 * Final review F3: how near to dying the homunculus is at the end of the sample, as part of a death: the share of its
 * maximum HP it has lost (its HP in the fight still open, else its record's), 0 when it is down. A sample is a few
 * minutes long; a homunculus that is hit hard but did not happen to die in it then still counts as likely to.
 */
function homunculusWear(owner: Character, enc: Party['encounter']): number {
  const h = owner.homunculus ?? null
  if (h === null || !h.alive) return 0
  const { maxHp } = homunculusMaxPools(h)
  if (!(maxHp > 0)) return 0
  const fighter = enc?.players.find((player) => player.id === homunculusFighterId(owner.id))
  const hp = Math.min(maxHp, Math.max(0, fighter === undefined ? h.hp : fighter.hp))
  return (maxHp - hp) / maxHp
}

/** All the exp a character's homunculus has gathered: the exp of every level below its own plus its bar (0 with none). */
export function homunculusTotalExp(character: Character, data: GameData): number {
  const h = character.homunculus ?? null
  if (h === null) return 0
  const table = data.homunculus.expTable.exp
  let sum = h.exp
  for (let below = 1; below < h.level; below++) sum += table[below - 1] ?? 0
  return sum
}
