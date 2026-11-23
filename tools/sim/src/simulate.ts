import { advance, applyCommand, computeDerived } from '@ro-idle/game-core'
import type { GameData, GameState } from '@ro-idle/game-core'
import { buildCharacter, buildParty, CHARACTER_ID, PARTY_ID } from './build-character.ts'
import type { SimOptions } from './options.ts'
import { summarize } from './report.ts'
import type { ReportNumbers } from './report.ts'

const HOUR_MS = 3_600_000

/**
 * What the loot of a run is worth: everything in the shared storage that an NPC buys is sold with the `sell`
 * command - plain items except those on the restock list, and equipment nobody wears - and the zeny it brought
 * is returned. Nothing sells loot during the run (auto-sell rules come in stage 4).
 */
function sellLoot(state: GameState, data: GameData, keep: ReadonlySet<number>): number {
  const before = state.account.zeny
  const worn = new Set(Object.values(state.characters).flatMap((character) => Object.values(character.equipment)))
  for (const [id, amount] of Object.entries(state.account.storage.stacks)) {
    if (!keep.has(Number(id))) state = applyCommand(state, data, { kind: 'sell', itemId: Number(id), amount }).state
  }
  for (const pieceId of Object.keys(state.account.storage.pieces)) {
    if (!worn.has(pieceId)) state = applyCommand(state, data, { kind: 'sell', pieceId }).state
  }
  return state.account.zeny - before
}

/** What these characters carry, added together: item id to amount. */
function carriedByAll(state: GameState, ids: readonly string[]): Record<number, number> {
  const total: Record<number, number> = {}
  for (const id of ids) {
    for (const [itemId, amount] of Object.entries(state.characters[id]?.carried ?? {})) {
      total[Number(itemId)] = (total[Number(itemId)] ?? 0) + amount
    }
  }
  return total
}

/**
 * Builds the character, plays the hours with `advance`, and reads the result from the events and from the state
 * before and after. `nowMs` is the caller's clock; only the calculation itself is timed, not the building.
 */
export function simulate(
  data: GameData,
  options: SimOptions,
  nowMs: () => number,
  /** A party run (`--party`): one options per member, `c1` first. Left out: one character from `options`. */
  members?: readonly SimOptions[]
): { numbers: ReportNumbers; calcMs: number } {
  const before = members === undefined ? buildCharacter(data, options) : buildParty(data, members)
  const start = before.characters[CHARACTER_ID]
  if (start === undefined) throw new Error('the built game has no character')

  const startedAt = nowMs()
  const { state: after, events } = advance(before, data, options.hours * HOUR_MS)
  const calcMs = nowMs() - startedAt

  const end = after.characters[CHARACTER_ID]
  if (end === undefined) throw new Error('the character vanished during the run')
  const d = computeDerived(end, after, data)
  const baseTable = data.expTable(end.job, 'base')
  const needed = baseTable?.exp[end.baseLevel - 1]
  const party = after.parties[PARTY_ID]
  const numbers = summarize({
    data,
    startsInTown: before.parties[PARTY_ID]?.activity.kind === 'restocking',
    endsAs: party === undefined ? 'idle' : party.activity.kind === 'held' ? `held (${party.activity.reason})` : party.activity.kind,
    zenyAtStart: before.account.zeny,
    zenyAtEnd: after.account.zeny,
    lootZeny: sellLoot(after, data, new Set(end.restock.map((rule) => rule.itemId))),
    map: options.map,
    hours: options.hours,
    events,
    characterId: CHARACTER_ID,
    derived: { maxHp: d.maxHp, baseAtk: d.baseAtk, weaponAtk: d.weaponAtk, hit: d.hit, flee: d.flee, aspd: d.aspd, def: d.def, def2: d.def2 },
    baseLevelsGained: end.baseLevel - start.baseLevel,
    jobLevelsGained: end.jobLevel - start.jobLevel,
    baseExpMissing: needed === undefined ? null : Math.max(0, needed - end.baseExp),
    carried: carriedByAll(after, party?.members ?? [CHARACTER_ID]),
    ...(members === undefined
      ? {}
      : {
          members: (party?.members ?? []).map((id) => {
            const was = before.characters[id]
            const is = after.characters[id]
            return { id, job: is?.job ?? '', levelAtStart: was?.baseLevel ?? 0, levelAtEnd: is?.baseLevel ?? 0 }
          })
        })
  })
  return { numbers, calcMs }
}
