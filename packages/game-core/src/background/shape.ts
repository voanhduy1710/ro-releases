import { tuning } from '../tuning.ts'

/**
 * The shape check of `Party.background` (stage 4 Task 6) for a save being read: left out is fine (read as the empty
 * record); present, it must be the plain numbers and records `advance` relies on, within sane bounds, so that a
 * damaged save cannot pay a chunk from nonsense or hang the game. The check has no clock: a chunk that lies in the
 * past or reaches absurdly far is repaired when it is next advanced (background/apply.ts `backgroundRun`).
 */

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isWholeMs = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const isWholeMsOrNull = (value: unknown): boolean => value === null || isWholeMs(value)

/** A record of numbers, each within [min, max] (and whole if asked). */
function numbers(record: unknown, path: string, min: number, max: number, whole = false): string | null {
  if (!isObject(record)) return `${path}: expected an object`
  for (const [key, value] of Object.entries(record)) {
    if (!isNumber(value) || value < min || value > max || (whole && !Number.isInteger(value))) {
      return `${path}.${key}: expected a ${whole ? 'whole ' : ''}number from ${min} to ${max}`
    }
  }
  return null
}

function pairs(record: unknown, path: string, min: number, max: number): string | null {
  if (!isObject(record)) return `${path}: expected an object`
  for (const [key, value] of Object.entries(record)) {
    if (!isObject(value)) return `${path}.${key}: expected base and job numbers`
    const problem = numbers({ base: value.base, job: value.job }, `${path}.${key}`, min, max)
    if (problem !== null) return problem
  }
  return null
}

function nested(record: unknown, path: string, min: number, max: number): string | null {
  if (!isObject(record)) return `${path}: expected an object`
  for (const [key, value] of Object.entries(record)) {
    const problem = numbers(value, `${path}.${key}`, min, max)
    if (problem !== null) return problem
  }
  return null
}

/** A fraction carried over: a number of size under 1 (exp carries may be below 0: losses). */
const CARRY = 1

/** More whole bags than a sample of `measureMaxSimMs` on the map can hold at a second a bag. */
export const MAX_BAGS = 10_000

function ratesProblem(rates: unknown, path: string): string | null {
  if (rates === null) return null
  if (!isObject(rates)) return `${path}: expected an object or null`
  const count = tuning.maxCountPerHour
  const exp = tuning.maxExpPerHour
  if (!isWholeMs(rates.measuredAtMs)) return `${path}.measuredAtMs: expected a whole number of 0 or more`
  if (!isWholeMs(rates.sampleMs) || rates.sampleMs < 1) return `${path}.sampleMs: expected a whole number of 1 or more`
  if (!isNumber(rates.zenyPerHour) || rates.zenyPerHour > 0 || rates.zenyPerHour < -exp) return `${path}.zenyPerHour: expected a number from ${-exp} to 0`
  if (!isNumber(rates.deathsPerHour) || rates.deathsPerHour < 0 || rates.deathsPerHour > count) return `${path}.deathsPerHour: expected a number from 0 to ${count}`
  if (!isNumber(rates.tripsPerHour) || rates.tripsPerHour < 0 || rates.tripsPerHour > count) return `${path}.tripsPerHour: expected a number from 0 to ${count}`
  if (!isNumber(rates.fightShare) || rates.fightShare < 0 || rates.fightShare > 1) return `${path}.fightShare: expected a number from 0 to 1`
  for (const name of ['wipes', 'runOuts', 'runOutWipes']) {
    if (!isWholeMs(rates[name]) || (rates[name] as number) > count) return `${path}.${name}: expected a whole number from 0 to ${count}`
  }
  if ((rates.runOutWipes as number) > (rates.runOuts as number)) return `${path}.runOutWipes: expected at most runOuts`
  if (!isWholeMs(rates.fightMs) || rates.fightMs > rates.sampleMs) return `${path}.fightMs: expected a whole number from 0 to sampleMs`
  if (!isWholeMsOrNull(rates.standsAfterMs)) return `${path}.standsAfterMs: expected a whole number or null`
  const bags = rates.bagMs
  if (bags !== undefined && (!Array.isArray(bags) || bags.length > MAX_BAGS || !bags.every((ms) => isWholeMs(ms) && (ms as number) >= 1 && (ms as number) <= (rates.sampleMs as number)))) {
    return `${path}.bagMs: expected at most ${MAX_BAGS} whole numbers from 1 to sampleMs`
  }
  const cut = rates.cutBagMs
  if (cut !== undefined && (!Array.isArray(cut) || cut.length > MAX_BAGS || !cut.every((ms) => isWholeMs(ms) && (ms as number) >= 1 && (ms as number) <= (rates.sampleMs as number)))) {
    return `${path}.cutBagMs: expected at most ${MAX_BAGS} whole numbers from 1 to sampleMs`
  }
  const stretch = rates.stretch === undefined ? null : stretchProblem(rates.stretch, `${path}.stretch`)
  if (stretch !== null) return stretch
  return (
    (rates.stolenPerHour === undefined ? null : nested(rates.stolenPerHour, `${path}.stolenPerHour`, 0, count)) ??
    (rates.stolenZenyPerHour === undefined ? null : numbers({ stolenZenyPerHour: rates.stolenZenyPerHour }, path, 0, exp)) ??
    numbers(rates.killsPerHour, `${path}.killsPerHour`, 0, count) ??
    pairs(rates.expPerHour, `${path}.expPerHour`, -exp, exp) ??
    (rates.homunculusExpPerHour === undefined ? null : numbers(rates.homunculusExpPerHour, `${path}.homunculusExpPerHour`, 0, exp)) ??
    (rates.homunculusSample === undefined ? null : homunculusEvidenceProblem(rates.homunculusSample, `${path}.homunculusSample`, (rates.sampleMs as number) + tuning.measureHomunculusLifeMs, count)) ??
    (rates.mercenarySample === undefined ? null : homunculusEvidenceProblem(rates.mercenarySample, `${path}.mercenarySample`, (rates.sampleMs as number) + tuning.measureHomunculusLifeMs, count)) ??
    nested(rates.usedPerHour, `${path}.usedPerHour`, 0, count)
  )
}

/** Item 307: the record of a party measured in stretches (`RateStretch`). */
function stretchProblem(stretch: unknown, path: string): string | null {
  if (!isObject(stretch)) return `${path}: expected an object`
  if (!isWholeMs(stretch.untilMs)) return `${path}.untilMs: expected a whole number of 0 or more`
  if (typeof stretch.wipe !== 'boolean') return `${path}.wipe: expected true or false`
  if (!Array.isArray(stretch.downs) || stretch.downs.length > tuning.maxPartyMembers || !stretch.downs.every((id) => typeof id === 'string')) {
    return `${path}.downs: expected at most ${tuning.maxPartyMembers} character ids`
  }
  const most = Number.MAX_SAFE_INTEGER
  const pools = poolsProblem(stretch.poolsPerHour, `${path}.poolsPerHour`, -most)
  if (pools !== null) return pools
  if (!isObject(stretch.statuses)) return `${path}.statuses: expected an object`
  for (const [id, statuses] of Object.entries(stretch.statuses)) {
    if (!isObject(statuses)) return `${path}.statuses.${id}: expected an object`
    for (const [name, status] of Object.entries(statuses)) {
      const right =
        isObject(status) &&
        isNumber(status.endsAtMs) &&
        isNumber(status.level) &&
        (status.hitsLeft === undefined || isNumber(status.hitsLeft)) &&
        (status.sourceId === undefined || status.sourceId === null || typeof status.sourceId === 'string') &&
        (status.nextTickAtMs === undefined || isWholeMsOrNull(status.nextTickAtMs)) &&
        (status.vals === undefined || (Array.isArray(status.vals) && status.vals.every((value) => Number.isSafeInteger(value))))
      if (!right) return `${path}.statuses.${id}.${name}: expected a status`
    }
  }
  const { life, seen, whole } = stretch
  if (seen !== undefined && !isObject(seen)) return `${path}.seen: expected an object`
  if (whole !== undefined && (!isObject(whole) || !isWholeMs(whole.ms) || whole.ms < 1)) return `${path}.whole: expected an object with whole ms of 1 or more`
  return (
    (life === undefined ? null : lifeProblem(life, `${path}.life`)) ??
    (seen === undefined ? null : livesProblem(seen.lives, `${path}.seen.lives`) ?? lifeProblem(seen.sum, `${path}.seen.sum`) ?? poolsProblem(seen.lost, `${path}.seen.lost`, 0)) ??
    (whole === undefined ? null : livesProblem(whole.lives, `${path}.whole.lives`) ?? poolsProblem(whole.lost, `${path}.whole.lost`, 0))
  )
}

function poolsProblem(record: unknown, path: string, min: number): string | null {
  if (!isObject(record)) return `${path}: expected an object`
  for (const [id, pools] of Object.entries(record)) {
    if (!isObject(pools)) return `${path}.${id}: expected hp and sp numbers`
    const problem = numbers({ hp: pools.hp, sp: pools.sp }, `${path}.${id}`, min, Number.MAX_SAFE_INTEGER)
    if (problem !== null) return problem
  }
  return null
}

function livesProblem(lives: unknown, path: string): string | null {
  const right = Array.isArray(lives) && lives.length >= 1 && lives.length <= MAX_BAGS && lives.every((life) => isObject(life) && isWholeMs(life.ms) && life.ms >= 1 && typeof life.wiped === 'boolean')
  return right ? null : `${path}: expected 1 to ${MAX_BAGS} lives with whole ms of 1 or more and wiped true or false`
}

function lifeProblem(life: unknown, path: string): string | null {
  if (!isObject(life)) return `${path}: expected an object`
  const most = Number.MAX_SAFE_INTEGER
  return (
    numbers({ onMapMs: life.onMapMs, fightMs: life.fightMs, deaths: life.deaths }, path, 0, most) ??
    numbers({ zeny: life.zeny }, path, -most, 0) ??
    pairs(life.exp, `${path}.exp`, -most, most) ??
    numbers(life.homunculusExp, `${path}.homunculusExp`, 0, most) ??
    numbers(life.kills, `${path}.kills`, 0, most) ??
    nested(life.used, `${path}.used`, 0, most) ??
    (life.stolen === undefined ? null : nested(life.stolen, `${path}.stolen`, 0, most)) ??
    (life.stolenZeny === undefined ? null : numbers({ stolenZeny: life.stolenZeny }, path, 0, most))
  )
}

/** Final review F3: owner id to a whole `outMs` (1 to `maxOutMs`) and `deaths` (a number from 0 to `maxDeaths`). */
function homunculusEvidenceProblem(record: unknown, path: string, maxOutMs: number, maxDeaths: number): string | null {
  if (!isObject(record)) return `${path}: expected an object`
  for (const [key, value] of Object.entries(record)) {
    if (!isObject(value) || !isWholeMs(value.outMs) || value.outMs < 1 || value.outMs > maxOutMs || !isNumber(value.deaths) || value.deaths < 0 || value.deaths > maxDeaths) {
      return `${path}.${key}: expected whole outMs from 1 to ${maxOutMs} and deaths from 0 to ${maxDeaths}`
    }
  }
  return null
}

function chunkProblem(chunk: unknown, path: string): string | null {
  if (chunk === null) return null
  if (!isObject(chunk)) return `${path}: expected an object or null`
  for (const name of ['startMs', 'endMs', 'paidToMs']) {
    if (!isWholeMs(chunk[name])) return `${path}.${name}: expected a whole number of 0 or more`
  }
  const startMs = chunk.startMs as number
  const endMs = chunk.endMs as number
  const paidToMs = chunk.paidToMs as number
  if (!(startMs <= paidToMs && paidToMs <= endMs && endMs > startMs && endMs <= startMs + tuning.rateChunkMaxMs)) {
    return `${path}: expected startMs ≤ paidToMs ≤ endMs ≤ startMs + ${tuning.rateChunkMaxMs}, and endMs > startMs`
  }
  const wipeAtMs = chunk.wipeAtMs
  if (wipeAtMs !== null && (!isWholeMs(wipeAtMs) || wipeAtMs !== endMs)) return `${path}.wipeAtMs: expected null or endMs`
  const death = chunk.homunculusDeath
  if (death !== undefined && (!isObject(death) || typeof death.ownerId !== 'string' || death.atMs !== endMs)) {
    return `${path}.homunculusDeath: expected an owner id and atMs equal to endMs`
  }
  const mercenaryDeath = chunk.mercenaryDeath
  if (mercenaryDeath !== undefined && (!isObject(mercenaryDeath) || typeof mercenaryDeath.ownerId !== 'string' || mercenaryDeath.atMs !== endMs)) {
    return `${path}.mercenaryDeath: expected an owner id and atMs equal to endMs`
  }
  return null
}

/** The first thing wrong with a party's `background` record, as `path: what was expected`; null when nothing is. */
export function backgroundProblem(background: unknown, path: string, emptyParty = false): string | null {
  if (background === undefined) return null
  if (!isObject(background)) return `${path}: expected an object`
  if (typeof background.stale !== 'boolean') return `${path}.stale: expected true or false`
  if (!Number.isInteger(background.seed) || (background.seed as number) < 0 || (background.seed as number) > 0xffff_ffff) {
    return `${path}.seed: expected a whole number from 0 to 4294967295`
  }
  if (!isWholeMs(background.measures)) return `${path}.measures: expected a whole number of 0 or more`
  if (!isWholeMsOrNull(background.anchorMs)) return `${path}.anchorMs: expected a whole number or null`
  const scale = background.bagScale
  if (scale !== undefined && scale !== null && (!isNumber(scale) || !(scale > 0) || scale > MAX_BAGS)) return `${path}.bagScale: expected null or a number above 0 and at most ${MAX_BAGS}`
  const last = background.lastFight
  if (last !== undefined) {
    if (!isObject(last) || !isNumber(last.share) || last.share < 0 || last.share > 1) return `${path}.lastFight.share: expected a number from 0 to 1`
    const members = last.members
    if (!Array.isArray(members) || members.length > tuning.maxPartyMembers || !members.every((id) => typeof id === 'string')) {
      return `${path}.lastFight.members: expected at most ${tuning.maxPartyMembers} character ids`
    }
  }
  const evidence = background.wipeEvidence
  if (!isObject(evidence) || !['sampledFightMs', 'wipes', 'runOuts', 'runOutWipes'].every((name) => isWholeMs(evidence[name])) || (evidence.runOutWipes as number) > (evidence.runOuts as number)) {
    return `${path}.wipeEvidence: expected whole numbers sampledFightMs, wipes, runOuts and runOutWipes of 0 or more (runOutWipes at most runOuts)`
  }
  if (evidence.wholeCycles !== undefined && typeof evidence.wholeCycles !== 'boolean') {
    return `${path}.wipeEvidence.wholeCycles: expected true or false`
  }
  const carry = background.carry
  if (!isObject(carry)) return `${path}.carry: expected an object`
  // Old membership commands used withoutRates: an emptied party can retain a whole unpaid zeny balance.
  // Only empty parties may load it, for immediate settlement and removal; occupied parties keep the strict check.
  if (!isNumber(carry.zeny) || (emptyParty ? Math.abs(carry.zeny) > tuning.maxExpPerHour : Math.abs(carry.zeny) >= CARRY)) return `${path}.carry.zeny: expected ${emptyParty ? 'a bounded unpaid balance' : 'a fraction above -1 and below 1'}`
  if (!isNumber(carry.deaths) || carry.deaths < 0 || carry.deaths >= CARRY) return `${path}.carry.deaths: expected a fraction from 0 to below 1`
  const problem =
    pairs(carry.exp, `${path}.carry.exp`, -CARRY, CARRY) ??
    (carry.homunculusExp === undefined ? null : numbers(carry.homunculusExp, `${path}.carry.homunculusExp`, 0, CARRY)) ??
    numbers(carry.kills, `${path}.carry.kills`, 0, CARRY) ??
    nested(carry.used, `${path}.carry.used`, 0, CARRY) ??
    (carry.stolen === undefined ? null : nested(carry.stolen, `${path}.carry.stolen`, 0, tuning.maxUnrolledKills)) ??
    numbers(background.unrolledKills, `${path}.unrolledKills`, 0, tuning.maxUnrolledKills, true) ??
    (background.homunculusEvidence === undefined ? null : homunculusEvidenceProblem(background.homunculusEvidence, `${path}.homunculusEvidence`, Number.MAX_SAFE_INTEGER, tuning.maxCountPerHour)) ??
    (background.mercenaryEvidence === undefined ? null : homunculusEvidenceProblem(background.mercenaryEvidence, `${path}.mercenaryEvidence`, Number.MAX_SAFE_INTEGER, tuning.maxCountPerHour)) ??
    ratesProblem(background.rates, `${path}.rates`) ??
    chunkProblem(background.chunk, `${path}.chunk`)
  if (problem !== null) return problem
  if (background.chunk !== null && background.rates === null) return `${path}.chunk: an open chunk needs rates`
  return null
}
