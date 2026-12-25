import type { Pet as PetRow } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { characterOf, putChangedCharacter, refuse, ruleRefusal, unknownCharacter } from '../engine/command-kit.ts'
import type { CommandResult } from '../engine/command-types.ts'
import { changeStack, openDraft } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import type { Rng } from '../rng.ts'
import type { Character, GameState } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import type { CompanionCommand } from './command-types.ts'
import type { GameEvent } from '../fight/events.ts'
import type { TameTriedEvent } from './events.ts'
import { ownerOfPet, petIdOf, petsOf, putPet, putTameOrders, tameOrdersOf } from './fields.ts'
import { intimacyCuts, petBonusKey } from './pet-bonus.ts'
import { foodAvailable, takeFood } from './supplies.ts'
import type { Pet, TameOrder, UpkeepStopReason } from './types.ts'
import { dueTime, ticksUpTo, stopUpkeep } from './upkeep-kit.ts'
import { invalidateRatesInDraft } from '../background/rates.ts'
import type { UpkeepActor, UpkeepRun } from './upkeep-kit.ts'

/**
 * Pets (stage 6 Task 4b). A pet does not fight (`tuning.petsFight`); while a character has it out, the character
 * gets the bonuses of its script (`collectBonuses`, through the `petIntimacy` operand), and its hunger and
 * intimacy run on game time (`upkeep`).
 */

// ref: src/map/pet.hpp:81-82
/** Loyal from here (`PET_INTIMATE_LOYAL`). */
export const PET_INTIMACY_LOYAL = 910
/** Highest intimacy (`PET_INTIMATE_MAX`). */
export const PET_INTIMACY_MAX = 1000
/** Lowest intimacy here: the reference loses the pet at 0 (pet.cpp:649-650); `tuning.companionsCanLeave` is false. */
export const PET_INTIMACY_MIN = 1
// ref: src/map/pet.hpp:89-91
const PET_HUNGRY_NEUTRAL = 75
const PET_HUNGRY_SATISFIED = 90
const PET_HUNGRY_STUFFED = 100
// ref: src/map/pet.cpp:875 `interval = 20000; // While starving, it's every 20 seconds`
export const PET_STARVING_INTERVAL_MS = 20_000
// ref: conf/battle/pet.conf `pet_catch_rate: 100`, `pet_hungry_delay_rate: 100`, `pet_friendly_rate: 100`
const PET_CATCH_RATE = 100
const PET_HUNGRY_DELAY_RATE = 100
const PET_FRIENDLY_RATE = 100

/**
 * Chance out of 10,000 that a taming item catches a monster at `hpPercent` of its HP, the default formula
 * (`pet_legacy_formula: no`, conf/battle/pet.conf): the plain capture rate at full HP, up to double near 0.
 */
export function tameChance(captureRate: number, hpPercent: number): number {
  // ref: src/map/pet.cpp:1332
  let rate = captureRate + Math.trunc(((100 - hpPercent) * captureRate) / 100)
  // ref: src/map/pet.cpp:1335-1336
  if (rate < 1) rate = 1
  // ref: src/map/pet.cpp:1338-1339
  if (PET_CATCH_RATE !== 100) rate = Math.trunc((rate * PET_CATCH_RATE) / 100)
  return rate
}

/** A free pet id: `pet1`, `pet2` … (pets are never deleted, but a gap from a hand-edited save is skipped). */
function newPetId(state: GameState): string {
  const pets = petsOf(state)
  let n = Object.keys(pets).length + 1
  while (Object.hasOwn(pets, `pet${n}`)) n++
  return `pet${n}`
}

/**
 * Uses the taming item of `order` on its monster, now (the item was taken from the storage when the order was
 * made, so nothing more is paid): the order is dropped, the roll is made with `rng`, and on success a pet with the
 * data's starting intimacy and hunger 100 (pet.cpp:1349) joins the account, out with the character when it had
 * none. To be called by the fight start of the ordering character's party against `order.mobId` with
 * `tuning.tameAtHpPercent`: the fight start of engine/party-step.ts (`tameAtFightStart`), at `atMs`.
 */
export function tryTame(
  draft: Draft,
  data: GameData,
  rng: Rng,
  order: TameOrder,
  hpPercent: number,
  atMs: number = draft.state.clockMs
): TameTriedEvent {
  putTameOrders(draft, tameOrdersOf(draft.state).filter((o) => o.mobId !== order.mobId))
  const row = data.pet(order.mobId)
  if (row === undefined) return { kind: 'tameTried', atMs, mobId: order.mobId, success: false, petId: null }
  // ref: src/map/pet.cpp:1341 `rnd_chance(pet_catch_rate, 10000)`
  if (!rng.chance(tameChance(row.captureRate, hpPercent))) return { kind: 'tameTried', atMs, mobId: order.mobId, success: false, petId: null }

  const id = newPetId(draft.state)
  const owner = draft.state.characters[order.characterId]
  const goesOut = owner !== undefined && petIdOf(owner) === null
  // ref: src/map/pet.cpp:1349 `intif_create_pet(…, pet->intimate, 100, …)`: start intimacy and hunger 100
  putPet(draft, {
    id,
    mobId: row.mobId,
    name: data.mob(row.mobId)?.name ?? `Pet ${row.mobId}`,
    intimacy: clampIntimacy(row.intimacyStart),
    hunger: PET_HUNGRY_STUFFED,
    accessory: false,
    nextHungerAtMs: goesOut ? atMs + hungryDelayMs(row) : null,
    upkeepStopped: null
  })
  if (goesOut) putChangedCharacter(draft, data, { ...owner, petId: id })
  return { kind: 'tameTried', atMs, mobId: order.mobId, success: true, petId: id }
}

/**
 * The owner died: its pet out loses `intimacyOwnerDie` (−20 in the data; pc.cpp:9839-9843, skipped there on maps
 * with `noexppenalty`, which this game does not have), never below 1.
 */
export function onOwnerDied(draft: Draft, data: GameData, characterId: string): void {
  const owner = draft.state.characters[characterId]
  if (owner === undefined) return
  const id = petIdOf(owner)
  const pet = id === null ? undefined : petsOf(draft.state)[id]
  const row = pet === undefined ? undefined : data.pet(pet.mobId)
  if (pet === undefined || row === undefined) return
  const intimacy = clampIntimacy(pet.intimacy + row.intimacyOwnerDie)
  if (intimacy !== pet.intimacy) putPet(draft, { ...pet, intimacy })
}

/** Milliseconds between two hunger ticks (pet.cpp:857-860). */
export function hungryDelayMs(row: PetRow): number {
  // ref: src/map/pet.cpp:857-860
  const delay = PET_HUNGRY_DELAY_RATE !== 100 ? Math.trunc((row.hungryDelaySeconds * 1000 * PET_HUNGRY_DELAY_RATE) / 100) : row.hungryDelaySeconds * 1000
  // ref: src/map/pet.cpp:884 `interval = max(interval, 1)`
  return Math.max(delay, 1)
}

function clampIntimacy(value: number): number {
  // ref: src/map/pet.cpp:643 `cap_value(value, PET_INTIMATE_NONE, PET_INTIMATE_MAX)`, floored at 1 here
  return Math.min(Math.max(Math.trunc(value), PET_INTIMACY_MIN), PET_INTIMACY_MAX)
}

/** Intimacy a feeding gives at `hunger` (pet.cpp:1652-1671): full up to 75, half above, the overfeeding penalty above 90. */
export function feedingIntimacy(row: PetRow, hunger: number): number {
  // ref: src/map/pet.cpp:1652-1653
  if (hunger > PET_HUNGRY_SATISFIED) return row.intimacyOverfed
  // ref: src/map/pet.cpp:1660-1663
  let k = PET_FRIENDLY_RATE !== 100 ? Math.trunc((row.intimacyFed * PET_FRIENDLY_RATE) / 100) : row.intimacyFed
  // ref: src/map/pet.cpp:1665-1668
  if (hunger > PET_HUNGRY_NEUTRAL) k = Math.max(Math.trunc(k / 2), 1)
  return k
}

/**
 * The hunger ticks of one pet out with `characterId`, for `upkeep`. A tick (pet.cpp:852-884): hunger falls by
 * `fullness`; below 0 it is 0, intimacy changes by `intimacyHungry` and the next tick is in 20 s; then the engine
 * feeds when hunger is `tuning.petFeedAtHunger` or less. The owner's HP is not read: the engine feeds, not the
 * owner, and in the reference a dead owner's pet keeps getting hungry.
 */
export function petActor(characterId: string, petId: string): UpkeepActor {
  return {
    dueAt: (run) => {
      const pet = petsOf(run.draft.state)[petId]
      return pet === undefined ? Infinity : dueTime(pet.nextHungerAtMs)
    },
    step: (run, t) => petTick(run, characterId, petId, t)
  }
}

/** Ticks from the pet's next one that only lower hunger, staying above the feeding point (all of them when `fullness` is 0 or less). */
function plainTicks(pet: Pet, row: PetRow): number {
  const feedAt = tuning.petFeedAtHunger
  if (row.fullness <= 0) return Infinity
  return pet.hunger > feedAt ? Math.floor((pet.hunger - feedAt - 1) / row.fullness) : 0
}

/**
 * For `advanceAcrossUpkeep`: the game time of the pet's next tick that is not a plain one (a feeding, or a try
 * at one, which reads the shared food; or a change of intimacy, which may change the owner's bonuses). Infinity
 * when there is none.
 */
export function petExchangeAt(pet: Pet, data: GameData): number {
  const row = data.pet(pet.mobId)
  const t = dueTime(pet.nextHungerAtMs)
  if (row === undefined || t === Infinity) return t
  const plain = plainTicks(pet, row)
  return plain === Infinity ? Infinity : t + plain * hungryDelayMs(row)
}

/**
 * How many ticks that each change intimacy by `perTick` leave the owner's bonuses as they are (Infinity: all of
 * them): the next tick after those crosses a value the pet's script tests (`intimacyCuts`).
 */
function ticksKeepingBonuses(data: GameData, mobId: number, intimacy: number, perTick: number): number {
  if (perTick === 0) return Infinity
  const cuts = intimacyCuts(data, mobId)
  if (cuts === 'all') return clampIntimacy(intimacy + perTick) === intimacy ? Infinity : 0
  if (perTick < 0) {
    // The highest cut at or below the intimacy that it can fall below (it never goes under PET_INTIMACY_MIN).
    let cut = -Infinity
    for (const c of cuts) if (c <= intimacy && c > PET_INTIMACY_MIN) cut = c
    return cut === -Infinity ? Infinity : Math.floor((intimacy - cut) / -perTick)
  }
  let cut = Infinity
  for (const c of cuts) if (c > intimacy && c <= PET_INTIMACY_MAX && c < cut) cut = c
  return cut === Infinity ? Infinity : Math.ceil((cut - intimacy) / perTick) - 1
}

function petTick(run: UpkeepRun, characterId: string, petId: string, t: number): void {
  const { draft, data, toMs } = run
  const pet = petsOf(draft.state)[petId]
  let owner = draft.state.characters[characterId]
  const row = pet === undefined ? undefined : data.pet(pet.mobId)
  if (pet === undefined || owner === undefined) return
  if (row === undefined) {
    // A pet whose monster is gone from the data never gets hungry; its ticks stop.
    putPet(draft, { ...pet, nextHungerAtMs: null })
    return
  }
  const delay = hungryDelayMs(row)
  let stopped: UpkeepStopReason | null = pet.upkeepStopped
  const feedAt = tuning.petFeedAtHunger
  const fullness = row.fullness
  // Ticks that only lower hunger, staying above the feeding point, are counted at once.
  const plain = plainTicks(pet, row)
  if (plain > 0) {
    const n = Math.min(plain, ticksUpTo(t, toMs, delay))
    putPet(draft, { ...pet, hunger: fullness <= 0 ? pet.hunger : pet.hunger - n * fullness, nextHungerAtMs: t + n * delay, upkeepStopped: stopped })
    return
  }
  const food = row.foodItemId
  if (pet.hunger === 0 && stopped === 'noFood' && (food === null || foodAvailable(draft, owner, food) === 0)) {
    // Starving with no food anywhere: every 20 s the same loss, counted at once (food cannot appear inside one
    // call), up to the tick that changes the owner's bonuses, which is taken alone below so that the owner's fighter
    // is worked out again at its moment.
    const n = Math.min(ticksUpTo(t, toMs, PET_STARVING_INTERVAL_MS), ticksKeepingBonuses(data, pet.mobId, pet.intimacy, row.intimacyHungry))
    if (n > 0) {
      const intimacy = clampIntimacy(pet.intimacy + n * row.intimacyHungry)
      putPet(draft, { ...pet, intimacy, nextHungerAtMs: t + n * PET_STARVING_INTERVAL_MS })
      return
    }
  }

  const before = petBonusKey(owner, draft.state, data)
  let { hunger, intimacy } = pet
  let interval = delay
  // ref: src/map/pet.cpp:862
  hunger -= fullness
  // ref: src/map/pet.cpp:864-876
  if (hunger < 0) {
    hunger = 0
    intimacy = clampIntimacy(intimacy + row.intimacyHungry)
    interval = PET_STARVING_INTERVAL_MS
  }
  // ref: src/map/pet.cpp:880-881 (autofeed, at `tuning.petFeedAtHunger` here)
  if (hunger <= feedAt) {
    const fed = food === null ? null : takeFood(draft, owner, food)
    if (fed !== null) {
      owner = fed
      const wasLoyal = intimacy >= PET_INTIMACY_LOYAL
      intimacy = clampIntimacy(intimacy + feedingIntimacy(row, hunger))
      // ref: src/map/pet.cpp:1674
      hunger = Math.min(hunger + row.hungerIncrease, PET_HUNGRY_STUFFED)
      stopped = null
      if (!wasLoyal && intimacy >= PET_INTIMACY_LOYAL) run.events?.push({ kind: 'petLoyal', atMs: t, petId })
    } else {
      stopped = stopUpkeep(run, stopped, 'noFood', characterId, 'pet', t)
    }
  }
  // ref: src/map/pet.cpp:884
  putPet(draft, { ...pet, hunger, intimacy, nextHungerAtMs: t + Math.max(interval, 1), upkeepStopped: stopped })
  if (intimacy !== pet.intimacy) refreshIfBonusChanged(draft, data, owner, before, run.events)
}

/**
 * The owner is worked out again (its fighter too, when it is in a fight, keeping HP and SP) when the pet's intimacy
 * changed what the owner gets, as `status_calc_pc` does in the reference; the measured rates of its party are
 * thrown away then (stage 4 Task 6).
 */
function refreshIfBonusChanged(draft: Draft, data: GameData, owner: Character, before: { mobId: number; band: number }, events: GameEvent[] | null): void {
  const current = draft.state.characters[owner.id] ?? owner
  const after = petBonusKey(current, draft.state, data)
  if (after.mobId === before.mobId && after.band === before.band) return
  putChangedCharacter(draft, data, current)
  // Stage 4 Task 6: the owner's numbers changed (a pet crossing loyal, outside any command): its party's rates are stale.
  invalidateRatesInDraft(draft, current.partyId, events)
}

// Commands

type Of<K extends CompanionCommand['kind']> = Extract<CompanionCommand, { kind: K }>

const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value)

export function orderTame(state: GameState, data: GameData, command: Of<'orderTame'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const row = isInt(command.mobId) ? data.pet(command.mobId) : undefined
  if (row === undefined || row.tameItemId === null) {
    return ruleRefusal(state, { kind: 'notAPet', message: `Monster ${String(command.mobId)} cannot be tamed.` })
  }
  if (tameOrdersOf(state).some((order) => order.mobId === row.mobId)) {
    return ruleRefusal(state, { kind: 'alreadyOrdered', message: `A taming item is already set aside for monster ${row.mobId}.` })
  }
  const have = state.account.storage.stacks[row.tameItemId] ?? 0
  if (have < 1) {
    const name = data.item(row.tameItemId)?.name ?? `item ${row.tameItemId}`
    return refuse(state, { kind: 'notEnoughInStorage', itemId: row.tameItemId, have, message: `The storage has no ${name}.` })
  }
  const draft = openDraft(state)
  changeStack(draft, row.tameItemId, -1)
  putTameOrders(draft, [...tameOrdersOf(state), { mobId: row.mobId, characterId: character.id }])
  return { state: draft.state, error: null }
}

export function cancelTame(state: GameState, data: GameData, command: Of<'cancelTame'>): CommandResult {
  const order = tameOrdersOf(state).find((o) => o.mobId === command.mobId)
  if (order === undefined) return ruleRefusal(state, { kind: 'noTameOrder', message: `No taming item is set aside for monster ${String(command.mobId)}.` })
  const draft = openDraft(state)
  dropTameOrders(draft, data, (o) => o === order)
  return { state: draft.state, error: null }
}

/** Drops the taming orders `which` picks, each one's reserved taming item going back to the storage. */
export function dropTameOrders(draft: Draft, data: GameData, which: (order: TameOrder) => boolean): void {
  const orders = tameOrdersOf(draft.state)
  if (!orders.some(which)) return
  for (const order of orders) {
    const item = which(order) ? (data.pet(order.mobId)?.tameItemId ?? null) : null
    if (item !== null) changeStack(draft, item, 1)
  }
  putTameOrders(draft, orders.filter((o) => !which(o)))
}

/** The pet goes back into its egg: its hunger stops (`assignPet(…, null)`, and a deleted owner's pet). */
export function putPetInEgg(draft: Draft, pet: Pet): void {
  putPet(draft, { ...pet, nextHungerAtMs: null, upkeepStopped: null })
}

export function assignPet(state: GameState, data: GameData, command: Of<'assignPet'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const petId = command.petId
  const pets = petsOf(state)
  if (petId !== null && (typeof petId !== 'string' || !Object.hasOwn(pets, petId))) {
    return ruleRefusal(state, { kind: 'unknownPet', message: `There is no pet ${String(petId)}.` })
  }
  const current = petIdOf(character)
  if (current === petId) return { state, error: null }

  const draft = openDraft(state)
  // The character's pet goes back into its egg: its hunger stops.
  const old = current === null ? undefined : pets[current]
  if (old !== undefined) putPetInEgg(draft, old)
  if (petId !== null) {
    const other = ownerOfPet(state, petId)
    if (other !== undefined) putChangedCharacter(draft, data, { ...(draft.state.characters[other.id] ?? other), petId: null })
    const pet = pets[petId] as Pet
    const row = data.pet(pet.mobId)
    const next = other !== undefined ? pet.nextHungerAtMs : row === undefined ? null : state.clockMs + hungryDelayMs(row)
    putPet(draft, { ...pet, nextHungerAtMs: next, upkeepStopped: other !== undefined ? pet.upkeepStopped : null })
  }
  putChangedCharacter(draft, data, { ...(draft.state.characters[character.id] ?? character), petId })
  return { state: draft.state, error: null }
}

export function equipPetAccessory(state: GameState, data: GameData, command: Of<'equipPetAccessory'>): CommandResult {
  const petId = command.petId
  const pets = petsOf(state)
  const pet = typeof petId === 'string' && Object.hasOwn(pets, petId) ? pets[petId] : undefined
  if (pet === undefined) return ruleRefusal(state, { kind: 'unknownPet', message: `There is no pet ${String(petId)}.` })
  const item = data.pet(pet.mobId)?.equipItemId ?? null
  if (item === null) return ruleRefusal(state, { kind: 'noAccessory', message: `${pet.name} has no accessory to wear.` })
  if (pet.accessory) return ruleRefusal(state, { kind: 'alreadyWorn', message: `${pet.name} already wears its accessory.` })
  const have = state.account.storage.stacks[item] ?? 0
  if (have < 1) {
    return refuse(state, { kind: 'notEnoughInStorage', itemId: item, have, message: `The storage has no ${data.item(item)?.name ?? `item ${item}`}.` })
  }
  const draft = openDraft(state)
  changeStack(draft, item, -1)
  putPet(draft, { ...pet, accessory: true })
  const owner = ownerOfPet(state, pet.id)
  if (owner !== undefined) putChangedCharacter(draft, data, draft.state.characters[owner.id] ?? owner)
  return { state: draft.state, error: null }
}

