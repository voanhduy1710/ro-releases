import { giveZeny, openDraft, putParty, takeZeny, type Draft } from '../engine/draft.ts'
import { mixSeed } from '../rng.ts'
import type { GameEvent } from '../fight/events.ts'
import type { GameState, Party, PartyBackground, PartyId, PartyRates, RateCarry, WipeEvidence } from '../state/types.ts'
import { bagScaleOf, carryAt } from './chunk.ts'

export type { PartyBackground, PartyRates, RateCarry, RateChunk, WipeEvidence } from '../state/types.ts'

/** Nothing owed. */
export function emptyCarry(): RateCarry {
  return { exp: {}, kills: {}, used: {}, zeny: 0, deaths: 0 }
}

/** No wipe seen yet. */
export function noEvidence(): WipeEvidence {
  return { sampledFightMs: 0, wipes: 0, runOuts: 0, runOutWipes: 0, wholeCycles: true }
}

/** The record of a party that was never advanced by rates, with its own seed. */
export function emptyBackground(seed: number): PartyBackground {
  return {
    rates: null,
    stale: false,
    carry: emptyCarry(),
    chunk: null,
    unrolledKills: {},
    anchorMs: null,
    wipeEvidence: noEvidence(),
    seed: seed >>> 0,
    measures: 0
  }
}

/** A 32-bit number for a party id (FNV-1a over its characters), to tell parties' seeds apart. */
export function partyHash(partyId: PartyId): number {
  let hash = 0x811c9dc5
  for (let at = 0; at < partyId.length; at++) hash = Math.imul(hash ^ partyId.charCodeAt(at), 0x01000193)
  return hash >>> 0
}

/**
 * What a background party's own random source is used for. Each purpose mixes its own salt into the seed, so two
 * uses at the same moment (a measurement and the drop roll of a chunk ending then, say) never share their rolls.
 */
export const SEED_PURPOSE = {
  measure: 0x6d656173,
  drops: 0x64726f70,
  dropsOnLeaving: 0x6c656176,
  wipe: 0x77697065,
  finishFight: 0x66696768,
  runOut: 0x72756e6f,
  bag: 0x62616773,
  /** Item 307: which of the lives seen a new one is as long as. */
  life: 0x6c696665,
  /** Final review F3: the level-up rolls of a homunculus paid by rates. */
  homunculus: 0x686f6d75,
  /** Final review F3: the draw of a homunculus death in a chunk. */
  homunculusDeath: 0x686f6d64,
  /** Owner 2026-12-11: the draw of a mercenary death in a chunk. */
  mercenaryDeath: 0x6d657264,
  /** Owner decision L3: whether a party fighting by rates is inside a fight when its membership changes. */
  membership: 0x6d656d62
} as const

/** The seed of one use of a background party's random source: its own seed, its id, the moment and the purpose. */
export function backgroundSeed(seed: number, partyId: PartyId, atMs: number, purpose: number): number {
  const base = mixSeed(seed, partyHash(partyId))
  return mixSeed(mixSeed(mixSeed(base, atMs % 0x1_0000_0000), Math.floor(atMs / 0x1_0000_0000)), purpose)
}

/**
 * True for a party that fights by measured rates (stage 4 Task 6): it has a `background` record, no encounter, and
 * the activity `fighting` with no search under way. A party worked out blow by blow is never in this shape: when it
 * fights it either has an encounter or is searching (`nextEncounterAtMs` set). This shape is how `advance` tells,
 * from the state alone, that a party which is watched now was in the background before.
 */
export function isRateFighting(party: Party): boolean {
  return (
    party.background !== undefined &&
    party.encounter === null &&
    party.activity.kind === 'fighting' &&
    party.activity.nextEncounterAtMs === null
  )
}

/** How many times the party's rates were measured (0 for a party never in the background). */
export function measureCount(state: GameState, partyId: PartyId): number {
  return state.parties[partyId]?.background?.measures ?? 0
}

/**
 * The party with no rates: an open chunk is closed where it was paid to (its fractions and the zeny it owes go into
 * the carry, the kills not yet rolled stay to be rolled at the next chunk's end), and the next chunk measures them
 * again. The party changed, so the wipes its old samples saw no longer count, and the reuse window starts again
 * from the next measurement (`anchorMs`). The very same object when it had nothing of that.
 *
 * The bag's scale (`bagScale`) is kept (review L7): the party still carries the same, partly used bag, which is only
 * filled again by a trip to town or a wipe in the background (background/apply.ts clears the scale there). A bag of
 * scale s uses its items at `usedPerHour ÷ s` and lasts s times the mean bag, so the items come out at `usedPerHour`
 * on average only while the time spent at a scale grows with that scale. A scale drawn afresh after every change
 * holds for a stretch of time that does not depend on it, and the items then average `usedPerHour` × the mean of
 * 1 ÷ s, above `usedPerHour` for any spread of bag lengths (about 1.1 times for the 4 to 12 minute bags of a level 30
 * Swordman on pay_dun00): a party changed often used more items than one left alone. The scale is a share of the
 * rates' mean bag, so it holds for the rates measured next as well.
 */
export function withoutRates(party: Party): Party {
  const bg = party.background
  if (bg === undefined) return party
  const evidence = bg.wipeEvidence
  const noEvidenceYet = evidence.wipes === 0 && evidence.sampledFightMs === 0 && evidence.runOuts === 0 && evidence.runOutWipes === 0 && bg.homunculusEvidence === undefined && bg.mercenaryEvidence === undefined
  if (bg.rates === null && bg.chunk === null && bg.anchorMs === null && noEvidenceYet) return party
  const carry = bg.chunk !== null && bg.rates !== null ? carryAt(bg.carry, bg.rates, bg.chunk, bg.chunk.paidToMs, bagScaleOf(bg)) : bg.carry
  // Final review F3: the homunculi's evidence goes with the wipes'.
  const { homunculusEvidence: _thrown, mercenaryEvidence: _mercThrown, ...kept } = bg
  // Owner decision O3: the share of time in fights outlives the rates, for the in-fight check of a member leaving.
  const lastFight = bg.rates !== null ? { share: bg.rates.fightShare, members: Object.keys(bg.rates.expPerHour) } : bg.lastFight
  const thrown = { ...kept, rates: null, stale: false, chunk: null, carry, anchorMs: null, wipeEvidence: noEvidence() }
  return { ...party, background: lastFight === undefined ? thrown : { ...thrown, lastFight } }
}

/**
 * `withoutRates` for a party sent to another map (owner decision O3): the share of time in fights of the old map's
 * rates says nothing about the new one, so `lastFight` goes too.
 */
export function withoutRatesForNewMap(party: Party): Party {
  const cleared = withoutRates(party)
  if (cleared.background?.lastFight === undefined) return cleared
  const { lastFight: _old, ...background } = cleared.background
  return { ...cleared, background }
}

/**
 * Contract A9: marks a party's measured rates stale at once (they are thrown away and measured again before the
 * party is next advanced by rates). The state given is not changed; it comes back as it was when the party has no
 * rates.
 */
export function invalidateRates(state: GameState, partyId: PartyId): GameState {
  const party = state.parties[partyId]
  if (party === undefined) return state
  const cleared = withoutRates(party)
  return cleared === party ? state : { ...state, parties: { ...state.parties, [partyId]: cleared } }
}

/**
 * Repair after 0.3.0: pays the whole zeny a party is owed or owes (`carry.zeny`) once its chunk is closed, so that only
 * the fraction stays (never below 0 in the purse, as at a chunk's end). `withoutRates` keeps the whole sum, and the save
 * check refuses that ("expected a fraction above -1 and below 1"): the app then saved nothing until the debt was paid.
 * `events` is given where this happens inside `advance`: a `backgroundProgress` event tells the away summary what was
 * paid (`advance` drops it unless it was asked for).
 */
export function withOwedZenyPaid(draft: Draft, party: Party, events: GameEvent[] | null = null): Party {
  const bg = party.background
  if (bg === undefined || bg.chunk !== null) return party
  const whole = Math.trunc(bg.carry.zeny)
  if (whole === 0) return party
  const paid = Math.max(whole, -Math.max(0, draft.state.account.zeny))
  if (paid > 0) giveZeny(draft, paid)
  else takeZeny(draft, -paid)
  if (paid !== 0) {
    const atMs = draft.state.clockMs
    events?.push({ kind: 'backgroundProgress', atMs, partyId: party.id, fromMs: atMs, kills: {}, exp: {}, used: {}, deaths: 0, zeny: paid, drops: {}, pieces: [], autoSoldZeny: 0, travelZeny: 0, townTrips: 0 })
  }
  return { ...party, background: { ...bg, carry: { ...bg.carry, zeny: bg.carry.zeny - whole } } }
}

/** `invalidateRates` inside a draft, for code that changes a party's fighting numbers outside a command. */
export function invalidateRatesInDraft(draft: Draft, partyId: PartyId | null | undefined, events: GameEvent[] | null = null): void {
  if (partyId === null || partyId === undefined) return
  const party = draft.state.parties[partyId]
  if (party === undefined) return
  const cleared = withoutRates(party)
  if (cleared !== party) putParty(draft, withOwedZenyPaid(draft, cleared, events))
}

/**
 * Called by `applyCommand` after every command that was carried out, with the state before and after it, next to
 * the wipe-streak reset: a party's rates are thrown away when the command touched the party itself (any change to
 * its record: map, members, options, a hold released), any of its members (gear, ammunition, stats, skills, rule
 * list, restock list, carried items, job, build plan, pet or companions - every such change puts a new character
 * object), a worn piece of a member (refine, card: the piece changes even when the character object does not), the
 * pet out with a member (its accessory), or the exp or drop rate of the game (every party). Gives back `after`
 * itself when nothing was thrown away.
 */
export function invalidateRatesAfterCommand(before: GameState, after: GameState): GameState {
  if (before === after) return after
  const everyone = before.settings.expRate !== after.settings.expRate || before.settings.dropRate !== after.settings.dropRate
  let parties: Record<PartyId, Party> | null = null
  for (const [id, party] of Object.entries(after.parties)) {
    if (withoutRates(party) === party) continue
    if (!everyone && !touched(before, after, id, party)) continue
    parties ??= { ...after.parties }
    parties[id] = withoutRates(party)
  }
  const state = parties === null ? after : { ...after, parties }
  // The commands themselves throw rates away too (another map, a new member): every party the command left owed is paid.
  let draft: Draft | null = null
  for (const party of Object.values(state.parties)) {
    if (party === before.parties[party.id] || party.members.length === 0 || party.background === undefined || party.background.chunk !== null || Math.trunc(party.background.carry.zeny) === 0) continue
    draft ??= openDraft(state)
    putParty(draft, withOwedZenyPaid(draft, party))
  }
  return draft === null ? state : draft.state
}

function touched(before: GameState, after: GameState, id: PartyId, party: Party): boolean {
  const old = before.parties[id]
  if (old === undefined || old !== party) return true
  const beforePieces = before.account.storage.pieces
  const afterPieces = after.account.storage.pieces
  const beforePets = before.account.pets
  const afterPets = after.account.pets
  for (const memberId of party.members) {
    const is = after.characters[memberId]
    if (before.characters[memberId] !== is) return true
    if (is === undefined) continue
    if (beforePieces !== afterPieces) {
      for (const pieceId of Object.values(is.equipment)) {
        if (pieceId !== undefined && beforePieces[pieceId] !== afterPieces[pieceId]) return true
      }
    }
    const petId = is.petId
    if (petId !== undefined && petId !== null && beforePets !== afterPets && beforePets?.[petId] !== afterPets?.[petId]) return true
  }
  return false
}

/** Zero rates measured at `atMs`, for a party that has nothing to fight. */
export function zeroRates(atMs: number, sampleMs: number): PartyRates {
  return {
    measuredAtMs: atMs,
    sampleMs,
    killsPerHour: {},
    expPerHour: {},
    usedPerHour: {},
    zenyPerHour: 0,
    deathsPerHour: 0,
    fightShare: 0,
    wipes: 0,
    runOuts: 0,
    runOutWipes: 0,
    fightMs: 0,
    tripsPerHour: 0,
    standsAfterMs: null,
    bagMs: [],
    cutBagMs: []
  }
}
