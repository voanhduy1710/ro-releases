import { stillWearable } from '../character/job-change.ts'
import { pointsSpent } from '../character/stat-points.ts'
import type { GameData } from '../data/game-data.ts'
import { withFullHpSp } from '../derive/hp-sp.ts'
import type { Character, GameState } from '../state/types.ts'
import type { Command, CommandResult } from './command-types.ts'
import { tuning } from '../tuning.ts'
import { characterOf, invalid, isWhole, putChangedCharacter, refuse, ruleRefusal, unknownCharacter } from './command-kit.ts'
import { openDraft, storeItem } from './draft.ts'
import { playerFighter } from './fighter.ts'

type GiveItem = Extract<Command, { kind: 'debugGiveItem' }>
type SetLevel = Extract<Command, { kind: 'debugSetLevel' }>

/** The reference's highest refine level. */
const MAX_REFINE = 10
/** Most items one debug command hands out. */
const MAX_GIVEN = 30_000

const debugOff = (state: GameState): CommandResult =>
  refuse(state, { kind: 'debugOff', message: 'Debug commands are switched off.' })

export function debugGiveItem(state: GameState, data: GameData, command: GiveItem): CommandResult {
  if (!state.settings.debug) return debugOff(state)
  const amount = command.amount ?? 1
  const refine = command.refine ?? 0
  const cards = command.cards ?? []
  if (!isWhole(command.itemId, 0, Number.MAX_SAFE_INTEGER) || data.item(command.itemId) === undefined) {
    return refuse(state, { kind: 'unknownItem', itemId: Number(command.itemId), message: `There is no item ${String(command.itemId)}.` })
  }
  if (!isWhole(amount, 1, MAX_GIVEN)) return invalid(state, 'amount', `The amount must be 1 to ${MAX_GIVEN}.`)
  if (!isWhole(refine, 0, MAX_REFINE)) return invalid(state, 'refine', `The refine level must be 0 to ${MAX_REFINE}.`)
  if (!Array.isArray(cards) || cards.some((id) => data.item(id)?.type !== 'Card')) {
    return invalid(state, 'cards', 'Every card must be the id of a card.')
  }

  const draft = openDraft(state)
  storeItem(draft, data, command.itemId, amount, refine, cards)
  return { state: draft.state, error: null }
}

export function debugSetLevel(state: GameState, data: GameData, command: SetLevel): CommandResult {
  if (!state.settings.debug) return debugOff(state)
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)

  const jobName = command.job ?? character.job
  const job = typeof jobName === 'string' ? data.job(jobName) : undefined
  if (job === undefined) return refuse(state, { kind: 'unknownJob', job: String(jobName), message: `There is no job ${String(jobName)}.` })
  const pending = character.jobChange ?? null
  if (command.job !== undefined && pending !== null) {
    // The paid change would overwrite this job when it falls due.
    return ruleRefusal(state, { kind: 'alreadyChanging', message: `${character.name} is already becoming ${pending.toJob}.` })
  }
  const changesJob = job.name !== character.job
  const jobLevel = command.jobLevel ?? (changesJob ? 1 : Math.min(character.jobLevel, job.maxJobLevel))
  if (!isWhole(command.baseLevel, 1, job.maxBaseLevel)) {
    return invalid(state, 'baseLevel', `The base level of a ${job.name} is 1 to ${job.maxBaseLevel}.`)
  }
  if (!isWhole(jobLevel, 1, job.maxJobLevel)) {
    return invalid(state, 'jobLevel', `The job level of a ${job.name} is 1 to ${job.maxJobLevel}.`)
  }

  // A transcendent job earns 52 more at every level (tuning.transcendentStatPoints, conf/battle/player.conf:125).
  const bonus = job.tier === 'transcendent' ? tuning.transcendentStatPoints : 0
  const earned = (data.statPoints.points[command.baseLevel - 1] ?? 0) + bonus
  const spent = pointsSpent(character.stats)
  const keepsStats = spent <= earned
  const inNewJob: Character = {
    ...character,
    job: job.name,
    baseLevel: command.baseLevel,
    jobLevel,
    baseExp: 0,
    jobExp: 0,
    stats: keepsStats ? character.stats : { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 },
    statPoints: keepsStats ? earned - spent : earned,
    skillPoints: changesJob ? jobLevel - 1 : Math.max(0, character.skillPoints + jobLevel - character.jobLevel)
  }
  // As in a real job change: what the new job may not wear (a Mage's Knife is fine, an Acolyte's is not) comes off.
  const levelled = changesJob ? { ...inNewJob, equipment: stillWearable(inNewJob, state, data) } : inNewJob

  const draft = openDraft(state)
  putChangedCharacter(draft, data, withFullHpSp(levelled, playerFighter(levelled, draft.state, data)))
  return { state: draft.state, error: null }
}
