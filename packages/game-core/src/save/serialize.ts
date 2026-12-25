import type { GameState } from '../state/types.ts'
import { dropRemovedArt } from './drop-removed-art.ts'
import { migrate, migrations } from './migrate.ts'
import type { Migrations } from './migrate.ts'
import { payOwedZeny } from './owed-zeny.ts'
import { packText, unpackText } from './pack.ts'
import { unstackGear } from './gear-stacks.ts'
import { freeThiefBags } from './thief-bags.ts'
import { shapeProblem } from './validate.ts'
import type { GameData } from '../data/game-data.ts'
import { openDraft } from '../engine/draft.ts'
import { settlePartyRewards } from '../background/apply.ts'

/** Why a save text could not be read. */
export type SaveError = 'notBase64' | 'notGzip' | 'notJson' | 'newerVersion' | 'invalid'

/**
 * `repairs`: what was taken out of an old save because the game no longer has it (`dropRemovedArt`), debts that were
 * paid (`payOwedZeny`), bags that were freed (`freeThiefBags`) and gear that lay in a stack (`unstackGear`);
 * left out when there was nothing.
 */
export type ParseSaveResult = { state: GameState; repairs?: string[] } | { error: SaveError; detail: string }

/**
 * The whole game as one line of text: JSON, gzipped, in base64. The same state object always gives the same
 * text. Keys are written in the order the state holds them and are not sorted: reading the text back gives
 * objects with the same key order, which the rules may walk, so a loaded game plays on exactly like the original.
 */
export function serializeSave(state: GameState): string {
  return packText(JSON.stringify(state))
}

/**
 * Reads a save text back: unpacks it, brings an older version up to date, and checks its shape. It never throws
 * and never returns a state that failed a step; `detail` says in a sentence what was wrong. White space in or
 * around the text is ignored. `table` is only passed by tests. `data` lets empty parties from old saves pay their
 * pending shared rewards before removal; a save needing that payout is refused without data, never discarded.
 */
export function parseSave(text: string, table: Migrations = migrations, data?: GameData): ParseSaveResult {
  if (typeof text !== 'string') return { error: 'notBase64', detail: 'the save is not text' }
  const unpacked = unpackText(text)
  if ('error' in unpacked) return unpacked

  let raw: unknown
  try {
    raw = JSON.parse(unpacked.text)
  } catch (thrown) {
    return { error: 'notJson', detail: thrown instanceof Error ? thrown.message : String(thrown) }
  }

  const migrated = migrate(raw, table)
  if ('error' in migrated) return migrated
  const dropped = payOwedZeny(dropRemovedArt(withoutRetiredBank(migrated.value)))
  const problem = shapeProblem(dropped.value)
  if (problem !== null) return { error: 'invalid', detail: problem }
  const draft = openDraft(dropped.value as GameState)
  for (const party of Object.values(draft.state.parties)) {
    if (party.members.length !== 0) continue
    // Keep malformed cross-references from silently orphaning a character.
    if (Object.values(draft.state.characters).some((character) => character.partyId === party.id)) {
      return { error: 'invalid', detail: `empty party ${party.id} is still referenced by a character` }
    }
    const bg = party.background
    const pending = bg !== undefined && (Object.values(bg.unrolledKills).some((kills) => kills > 0) || Math.trunc(bg.carry.zeny) !== 0 || (bg.chunk !== null && ((bg.rates?.zenyPerHour ?? 0) !== 0 || bg.rates?.stolenPerHour !== undefined || bg.rates?.stolenZenyPerHour !== undefined)) || bg.carry.stolen !== undefined)
    if (data === undefined && pending) {
      return { error: 'invalid', detail: `game data is required to settle empty party ${party.id}` }
    }
    if (data !== undefined) settlePartyRewards(draft, data, party)
    if (draft.state.parties === draft.base.parties) draft.state.parties = { ...draft.state.parties }
    delete draft.state.parties[party.id]
    dropped.repairs.push(`Removed empty party ${party.name} after settling its shared rewards`)
  }
  // Stolen things in a thief's bag (up to 0.3.0) move into the storage, and gear that lies there in a stack becomes
  // pieces; what an item is, only the data can tell.
  if (data !== undefined) dropped.repairs.push(...freeThiefBags(draft, data), ...unstackGear(draft, data))
  return dropped.repairs.length === 0
    ? { state: draft.state }
    : { state: draft.state, repairs: dropped.repairs }
}

/** Owner 2026-12-03: retired optional v4 fields are ignored, including malformed legacy values. */
function withoutRetiredBank(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return raw
  const save = raw as Record<string, unknown>
  const next = { ...save }
  for (const [section, field] of [['account', 'timeBank'], ['settings', 'bankZenyPercent']] as const) {
    const value = save[section]
    if (typeof value !== 'object' || value === null || Array.isArray(value) || !(field in value)) continue
    const cleaned = { ...value } as Record<string, unknown>
    delete cleaned[field]
    next[section] = cleaned
  }
  return next
}
