import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { killExp } from '../rewards/exp.ts'
import type { CharacterId, Encounter, GameState, Party } from '../state/types.ts'
import { isHomunculusKey, ownerKey } from '../companions/ids.ts'
import { tuning } from '../tuning.ts'

/** Exp each character gets from one kill. */
export type ExpShares = Record<CharacterId, { base: number; job: number }>

/**
 * One killed monster: what it is, the damage each character dealt it, the damage it dealt each character with normal
 * attacks, and who was alive when it died.
 */
export type Kill = {
  mob: Mob
  damageBy: Readonly<Record<CharacterId, number>>
  /**
   * Damage the monster dealt to each fighter (`Encounter.tankedBy`), under the same log keys as `damageBy`. Being hit
   * makes a damage-log entry with 0 dealt (status.cpp:1669-1672, "This counts as exp tap"). Left out: none.
   */
  tankedBy?: Readonly<Record<CharacterId, number>>
  /** The characters alive at the moment of the kill; left out: those whose HP in `state` is above 0. */
  living?: readonly CharacterId[]
  /**
   * Stage 5: Rich Man Kim's bonus on the monster when it died, in percent (`SC_RICHMANKIM` val2, mob.cpp:3086-3088,
   * Pre-Renewal); it raises every attacker's exp (3157-3158). Left out: 0.
   */
  expBonusPercent?: number
}

/**
 * The exp of one kill shared out as the reference does (`mob_dead`, reference/src/map/mob.cpp:2986-3229, and
 * `party_exp_share`, party.cpp:1238-1295). The monster's exp is the rated one (`killExp`, as `md->db->base_exp`
 * is rated when the database loads, mob.cpp:5077).
 *
 * 1. Every damage-log entry counts as an attacker, dead or alive (`count`, mob.cpp:3005 counts before the dead are
 *    skipped at 3006): a character that dealt damage, and one the monster hit (a 0-dealt entry, status.cpp:1669-1672),
 *    whose part is then 0 raised to the floor of 1 exp. A homunculus entry whose homunculus is dead is skipped after
 *    it counted (`hom_is_active`, mob.cpp:3013-3018). Each living attacker's part is `damage ÷ total damage` (a double, at most 1),
 *    raised by `per × ((count − 1) × 25) ÷ 100` with `count` at most 12 (3119-3131), times the monster's exp, then
 *    at least 1 and cut to a whole number (`cap_value(exp, 1, MAX_EXP)` then the cast to `t_exp`, 3158-3161). A dead
 *    attacker's part is lost: it still counted in the total damage and in `count`.
 * 2. If the party's highest and lowest base level differ by `PARTY_SHARE_LEVEL` (15) or less, or it has one member
 *    (`party_check_exp_share`, int_party.cpp:341), the parts of its members are added up and divided among its
 *    living members with integer division (party.cpp:1252-1261), each getting the same; a member who dealt nothing
 *    gets a share too. `party_even_share_bonus` is 0.
 * 3. Otherwise every attacker keeps its own part (mob.cpp:3208-3221).
 *
 * The level-difference penalty of Renewal (`RENEWAL_EXP`) does not apply in Pre-Renewal. Characters that are not
 * members of `party` keep their own part.
 */
export function shareExp(kill: Kill, party: Party, state: GameState, _data: GameData): ExpShares {
  const exp = killExp(kill.mob, state.settings)
  const alive = (id: CharacterId): boolean =>
    kill.living !== undefined ? kill.living.includes(id) : (state.characters[id]?.hp ?? 0) > 0

  const { attackers, total, count } = damageLog(kill)

  const shares: ExpShares = {}
  const add = (id: CharacterId, base: number, job: number): void => {
    const held = shares[id] ?? { base: 0, job: 0 }
    shares[id] = { base: held.base + base, job: held.job + job }
  }

  const even = evenShare(party, state)
  let poolBase = 0
  let poolJob = 0
  for (const [key, damage] of attackers) {
    // Stage 6 Task 5: a homunculus's entry (`c1:hom`) is its owner's: alive with it, and its share goes to it
    // (mob.cpp:2692-2698, `tmpsd[i]` is the master), its job exp lost in Pre-Renewal (mob.cpp:3166-3168).
    const id = ownerKey(key)
    if (!alive(id) || !entryActive(key, state)) continue
    const base = partOf(exp.base, perOf(damage, total, count), kill.expBonusPercent)
    const job = isHomunculusKey(key) ? 0 : partOf(exp.job, perOf(damage, total, count), kill.expBonusPercent)
    if (even && party.members.includes(id)) {
      poolBase += base
      poolJob += job
    } else {
      add(id, base, job)
    }
  }
  if (!even) return shares

  const sharers = party.members.filter(alive)
  if (sharers.length === 0) return shares
  let base = Math.floor(poolBase / sharers.length)
  let job = Math.floor(poolJob / sharers.length)
  const bonus = tuning.partyEvenShareBonusPercent
  if (bonus > 0 && sharers.length > 1) {
    const percent = 100 + bonus * (sharers.length - 1)
    base = Math.trunc((base * percent) / 100)
    job = Math.trunc((job * percent) / 100)
  }
  for (const id of sharers) add(id, base, job)
  return shares
}

/**
 * The monster's damage log as `mob_dead` reads it (mob.cpp:2986-3005): every entry that dealt damage or was hit by
 * the monster, each entry's dealt damage, the total dealt, and the attacker `count` (at most
 * `expBonusMaxAttackers`, mob.cpp:3123-3124).
 */
function damageLog(kill: Kill): { attackers: [string, number][]; total: number; count: number } {
  const attackers: [string, number][] = []
  const seen = new Set<string>()
  for (const [key, damage] of Object.entries(kill.damageBy)) {
    if (!(damage > 0)) continue
    attackers.push([key, damage])
    seen.add(key)
  }
  for (const [key, tanked] of Object.entries(kill.tankedBy ?? {})) {
    if (!(tanked > 0) || seen.has(key)) continue
    attackers.push([key, 0])
    seen.add(key)
  }
  let total = 0
  for (const [, damage] of attackers) total += damage
  return { attackers, total, count: Math.min(attackers.length, tuning.expBonusMaxAttackers) }
}

/** False for a homunculus entry whose homunculus is not alive (`hom_is_active`, mob.cpp:3013-3018). */
function entryActive(key: string, state: GameState): boolean {
  if (!isHomunculusKey(key)) return true
  return state.characters[ownerKey(key)]?.homunculus?.alive === true
}

/**
 * One damage-log entry's part of the monster (mob.cpp:3113-3131): its damage ÷ the total, at most 1, raised by
 * `expBonusAttackerPercent` for each attacker after the first. A total of 0 gives 0 (the reference then divides by
 * the monster's max HP, mob.cpp:3115, which is also 0 for 0 dealt).
 */
function perOf(damage: number, total: number, count: number): number {
  let per = total > 0 ? damage / total : 0
  if (per > 1) per = 1
  if (count > 1 && tuning.expBonusAttackerPercent > 0) per += (per * ((count - 1) * tuning.expBonusAttackerPercent)) / 100
  return per
}

/**
 * Stage 6 Task 5: the base exp each homunculus gets from a kill (`hom_gainexp(tmpsd[i]->hd, base_exp)` for an
 * `MDLF_HOMUN` entry, mob.cpp:3205-3206, Pre-Renewal): its own entry's part (`c1:hom`), worked out as every entry's
 * (`perOf`), when its owner is alive. Owner id to exp; null when no homunculus damaged the monster.
 */
export function homunculusExpShares(kill: Kill, state: GameState): Record<CharacterId, number> | null {
  let shares: Record<CharacterId, number> | null = null
  for (const key of [...Object.keys(kill.damageBy), ...Object.keys(kill.tankedBy ?? {})]) {
    if (!isHomunculusKey(key)) continue
    const exp = killExp(kill.mob, state.settings)
    const alive = (id: CharacterId): boolean =>
      kill.living !== undefined ? kill.living.includes(id) : (state.characters[id]?.hp ?? 0) > 0
    const { attackers, total, count } = damageLog(kill)
    for (const [entry, damage] of attackers) {
      const owner = ownerKey(entry)
      if (!isHomunculusKey(entry) || !alive(owner) || !entryActive(entry, state)) continue
      const base = partOf(exp.base, perOf(damage, total, count), kill.expBonusPercent)
      if (base > 0) (shares ??= {})[owner] = (shares[owner] ?? 0) + base
    }
    break
  }
  return shares
}

/**
 * One attacker's part of a kind of exp: `exp × per` in double precision (`apply_rate2(exp, per, 1)`; the rate and
 * map multipliers that follow are 100%), at least 1 and cut to a whole number. A monster with none of this kind
 * gives none (mob.cpp:3155, 3164).
 */
function partOf(exp: number, per: number, bonusPercent = 0): number {
  if (exp <= 0) return 0
  let value = per === 1 ? exp : exp * per
  // `apply_rate(exp, bonus)` (mob.cpp:3157-3158, 3167-3168) with bonus = 100 + Rich Man Kim's.
  if (bonusPercent !== 0) value = (value * (100 + bonusPercent)) / 100
  return Math.trunc(Math.max(value, 1))
}

/**
 * The party as a fight shares its exp: without the members who joined after the fight began (owner answer
 * 2026-11-30: they get nothing from it and, by their level, do not switch its even share off). The very same object
 * when every member is in the fight.
 */
export function partyInFight(party: Party, encounter: Encounter): Party {
  const members = party.members.filter((id) => encounter.players.some((fighter) => fighter.id === id))
  return members.length === party.members.length ? party : { ...party, members }
}

/**
 * True when the party's exp is pooled and split evenly: it has fewer than two members, or its highest and lowest
 * base level differ by `PARTY_SHARE_LEVEL` or less (`party_check_exp_share`, reference/src/char/int_party.cpp:341;
 * `party_share_level: 15`, conf/inter_athena.conf:13).
 *
 * Builder's call (review L3): the reference turns even share off when the gap grows past 15 and leaves it off
 * until the leader turns it on again; here it is worked out at each kill, so it comes back by itself once the
 * levels are close again. An idle game has no leader to press the button.
 */
export function evenShare(party: Party, state: GameState): boolean {
  if (party.members.length < 2) return true
  let lowest = Infinity
  let highest = -Infinity
  for (const id of party.members) {
    const level = state.characters[id]?.baseLevel
    if (level === undefined) continue
    lowest = Math.min(lowest, level)
    highest = Math.max(highest, level)
  }
  return highest - lowest <= tuning.partyShareLevel
}
