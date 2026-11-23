import type { Mob } from '@ro-idle/game-data'
import type { GameData } from '../data/game-data.ts'
import { storeItem } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { giveExp } from '../engine/grant-exp.ts'
import type { GameEvent, MvpEvent } from '../fight/events.ts'
import type { Rng } from '../rng.ts'
import { applyAutoSell } from '../storage/auto-sell.ts'
import type { BossTimer, CharacterId, Encounter, Party, Settings } from '../state/types.ts'
import { ownerKey } from '../companions/ids.ts'
import { tuning } from '../tuning.ts'
import { bossIsUp, bossSpawns, markBossKilled } from './timers.ts'

/**
 * The MVP award of a boss kill (stage 6 Task 3), as `mob_dead` gives it (mob.cpp:3437-3538). Ordinary exp and drops
 * of the boss are the ordinary kill rewards and not part of this.
 */

/** What one boss's fight records hold: damage each character dealt to it, and damage it dealt to each character. */
export type BossRecords = {
  damageBy: Readonly<Record<CharacterId, number>>
  tankedBy: Readonly<Record<CharacterId, number>>
}

/** The records of one monster of an encounter (empty when it has none). */
export function bossRecords(encounter: Pick<Encounter, 'damageBy' | 'tankedBy'>, monsterId: string): BossRecords {
  return { damageBy: encounter.damageBy[monsterId] ?? {}, tankedBy: encounter.tankedBy[monsterId] ?? {} }
}

const amount = (value: number | undefined): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

/**
 * The characters of the records in the order they first touched the boss on each side: the reference keeps one
 * damage log in order of first contact (mob.cpp:2747-2771), the encounter keeps two records (dealt, tanked) whose
 * interleaving is not kept, so here the dealers come first, in their order, then those who only tanked.
 */
function inLogOrder(records: BossRecords): CharacterId[] {
  const ids: CharacterId[] = []
  const seen = new Set<CharacterId>()
  for (const record of [records.damageBy, records.tankedBy]) {
    for (const id of Object.keys(record)) {
      if (seen.has(id)) continue
      seen.add(id)
      ids.push(id)
    }
  }
  return ids
}

/**
 * The MVP, as `get_mvp_player` picks it (mob.cpp:2907-2927): of the living characters (`livingMemberIds`; dead ones
 * and anyone not in the fight are skipped, mob.cpp:2913-2918), the one with the most damage dealt plus damage tanked
 * from the boss. Only a strictly higher total takes the lead (`if (mvp_damage >= dmg + dmg_tanked) continue`,
 * mob.cpp:2920), so a tie goes to the one earlier in the log, and a total of 0 never makes an MVP. Null when nobody
 * qualifies (a party of dead members).
 */
export function pickMvp(records: BossRecords, livingMemberIds: readonly CharacterId[]): CharacterId | null {
  const living = new Set(livingMemberIds)
  let best = 0
  let mvp: CharacterId | null = null
  for (const id of inLogOrder(records)) {
    // Stage 6 Task 4: a homunculus's entry (`c1:hom`) stands for its owner, as the log's entry names the master
    // (mob.cpp:2692-2698, 2910); a mercenary's damage is on its owner's own entry already.
    const owner = ownerKey(id)
    if (!living.has(owner)) continue
    const total = amount(records.damageBy[id]) + amount(records.tankedBy[id])
    if (best >= total) continue
    best = total
    mvp = owner
  }
  return mvp
}

/** `exp_bonus_attacker: 25` and `exp_bonus_max_attacker: 12` (conf/battle/exp.conf:42, 46). */
const EXP_BONUS_PER_ATTACKER = 25
const EXP_BONUS_MAX_ATTACKERS = 12

/**
 * How many characters count as attackers of the boss: everyone in its records, alive or dead (mob.cpp:2988-3005
 * counts every log entry of a player on the map before it skips the dead). Tanking makes an entry too
 * (status.cpp:1669-1672).
 */
export function attackerCount(records: BossRecords): number {
  let count = 0
  for (const id of inLogOrder(records)) if (amount(records.damageBy[id]) + amount(records.tankedBy[id]) > 0) count++
  return count
}

/**
 * The MVP exp of a boss: `MvpExp × mvp_exp_rate / 100` (mob.cpp:5095, `tuning.mvpExpRatePercent`), then the game's
 * exp rate setting as for any kill, then `exp_bonus_attacker` % more for each attacker after the first, at most 12
 * counted (mob.cpp:3454-3460, integer maths), and at least 1 (mob.cpp:3462). 0 for a boss without MVP exp
 * (mob.cpp:3445) or at an exp rate of 0.
 */
export function mvpExp(mob: Mob, settings: Settings, attackers = 1): number {
  if (!(mob.mvpExp > 0)) return 0
  const loaded = Math.floor((mob.mvpExp * tuning.mvpExpRatePercent) / 100)
  let exp = Math.floor((loaded * settings.expRate) / 100)
  if (!(exp > 0)) return 0
  let count = Math.floor(attackers)
  if (EXP_BONUS_PER_ATTACKER > 0 && count > 1) {
    if (count > EXP_BONUS_MAX_ATTACKERS) count = EXP_BONUS_MAX_ATTACKERS
    exp += Math.floor((exp * (EXP_BONUS_PER_ATTACKER * (count - 1))) / 100)
  }
  return Math.max(exp, 1)
}

const MAX_RATE = 10000

/**
 * The chance of one MVP drop line, out of 10,000: `mob_drop_adjust(rate, item_rate_mvp, 1, 10000)` (mob.cpp:4808-4820,
 * 6790-6802), linear, kept between `item_drop_mvp_min` 1 and `item_drop_mvp_max` 10,000 (conf/battle/drops.conf:93-95).
 * 0 when the line is dropped at load (a rate of 0, or `item_rate_mvp` 0: mob.cpp:6785-6799).
 */
export function mvpDropChance(rate: number): number {
  if (!(rate > 0) || !(tuning.mvpItemRatePercent > 0)) return 0
  return Math.min(Math.max(Math.floor((rate * tuning.mvpItemRatePercent) / 100), 1), MAX_RATE)
}

/**
 * The one MVP item, if any: the boss's MVP drops in their order (`item_drop_mvp_mode: 0`, conf/battle/drops.conf:96,
 * so not shuffled, mob.cpp:3473), each line rolled on its own (`rnd() % 10000 >= rate` misses, mob.cpp:3497-3502; a
 * line at 10,000 is not rolled at all), and the first that drops ends the rolling (mode 0 is not 2, mob.cpp:3531).
 * Lines with item 0 or an item the data does not know are skipped without a roll (mob.cpp:3483-3489, 6809-6812).
 */
export function rollMvpItem(mob: Mob, data: GameData, rng: Rng): number | null {
  for (const line of mob.mvpDrops) {
    if (line.itemId === 0 || data.item(line.itemId) === undefined) continue
    const chance = mvpDropChance(line.rate)
    if (chance <= 0) continue
    if (chance !== MAX_RATE && !rng.chance(chance)) continue
    return line.itemId
  }
  return null
}

/**
 * Gives the MVP award of `mob` to character `mvpId` inside a draft: the MVP exp through the ordinary exp code (level
 * ups, build plan; `exp` / `levelUp` / `pointsSpent` events), and the MVP item into the shared storage like any loot
 * (equipment as a piece; a plain item may be sold at once by an auto-sell rule). The reference gives the exp
 * (mob.cpp:3445-3466) before it rolls the items (3468-3535); the exp uses no roll, so rolling first here uses the
 * random source the same way. Pushes the `mvp` event first (then the exp events) to `events` and returns it.
 * `attackers`: for the exp bonus, see `attackerCount`.
 */
export function mvpReward(
  draft: Draft,
  data: GameData,
  rng: Rng,
  mob: Mob,
  mvpId: CharacterId,
  atMs: number,
  attackers = 1,
  events: GameEvent[] | null = null
): MvpEvent {
  const exp = mvpExp(mob, draft.state.settings, attackers)
  const itemId = rollMvpItem(mob, data, rng)
  const event: MvpEvent = { kind: 'mvp', atMs, characterId: mvpId, mobId: mob.id, exp, itemId }
  events?.push(event)
  if (exp > 0) giveExp(draft, data, mvpId, exp, 0, atMs, events)
  if (itemId !== null) {
    const pieces = storeItem(draft, data, itemId, 1)
    if (pieces.length === 0) {
      const sold = applyAutoSell(draft, data, itemId, atMs)
      if (sold !== null) events?.push(sold)
    }
  }
  return event
}

export type BossDefeat = {
  /** The boss spawn's key, `${map}:${mobId}`. */
  key: string
  /** The won fight the boss died in. */
  encounter: Encounter
  party: Party
  /** The boss's combatant id in the fight; left out, the first monster of the spawn's kind. */
  monsterId?: string
  /** When it died; left out, the encounter's `nowMs`. */
  atMs?: number
  events?: GameEvent[] | null
}

/**
 * Everything a boss kill does besides the ordinary kill rewards: a `bossDefeated` event, the MVP award to the
 * living party member with the most dealt plus tanked damage (none when every member is dead), then the respawn
 * timer (rolled after the award, as `mob_setdelayspawn` comes at the end of `mob_dead`, mob.cpp:3652). Returns the
 * MVP (or null) and the new timer; null, with nothing changed and nothing rolled, when the key is no boss spawn,
 * the boss was not alive at that moment, or the encounter holds no such monster.
 *
 * Boss spawns are left out of ordinary fights (`effectiveCount`, world/crowding.ts); a boss meets a party only in
 * the fight of a boss hunt, whose kill calls this (`bossKilledInFight`, bosses/hunt.ts, from `FightWorld.killed`).
 */
export function onBossDefeated(
  draft: Draft,
  data: GameData,
  rng: Rng,
  defeat: BossDefeat
): { mvpId: CharacterId | null; timer: BossTimer } | null {
  const spawn = bossSpawns(data).get(defeat.key)
  if (spawn === undefined) return null
  const { encounter, party } = defeat
  const atMs = defeat.atMs ?? encounter.nowMs
  const stored = draft.state.bosses[defeat.key]
  if (stored !== undefined && !bossIsUp(stored, atMs)) return null
  const monster = encounter.monsters.find((fighter) =>
    defeat.monsterId === undefined ? fighter.mobId === spawn.mobId : fighter.id === defeat.monsterId
  )
  const mob = monster?.mobId === null || monster === undefined ? undefined : data.mob(monster.mobId)
  if (monster === undefined || mob === undefined) return null

  const events = defeat.events ?? null
  events?.push({ kind: 'bossDefeated', atMs, key: defeat.key, partyId: party.id })
  const records = bossRecords(encounter, monster.id)
  const living = encounter.players.filter((fighter) => fighter.hp > 0 && party.members.includes(fighter.id)).map((fighter) => fighter.id)
  const mvpId = pickMvp(records, living)
  if (mvpId !== null) mvpReward(draft, data, rng, mob, mvpId, atMs, attackerCount(records), events)
  const timer = markBossKilled(draft, data, rng, defeat.key, mvpId, atMs)
  return timer === null ? null : { mvpId, timer }
}
