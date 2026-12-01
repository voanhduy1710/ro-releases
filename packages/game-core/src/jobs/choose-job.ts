import type { GameData } from '../data/game-data.ts'
import { characterOf, refuse, ruleRefusal, unknownCharacter } from '../engine/command-kit.ts'
import { warpPartyToTown } from '../engine/command-party.ts'
import type { Command, CommandResult } from '../engine/command-types.ts'
import { openDraft, putCharacter } from '../engine/draft.ts'
import type { GameState } from '../state/types.ts'
import { jobChangeRows } from './job-change.ts'
import { jobChangeTable } from './job-change-table.ts'
import { jobGuild } from './job-guilds.ts'
import { cityAccessProblem } from '../world/city-access.ts'

/**
 * `chooseJob` (owner's start of the game, 2026-11-30, point 6): the character picks the job it works toward, and its
 * party is warped to the town of that job's guild at once and for free, as Hanson warps a novice to the guild of the
 * job it chose (npc/pre-re/jobs/novice/novice.txt:3376-3728). The whole party goes with it (a party is in one place);
 * the choice is town-only (or a Novice's first choice in the training grounds), between fights (owner 2026-12-01).
 * Only the job's fixed conditions are checked here
 * (a row leads there from the character's job, gender, the Rebirth path); levels, items and zeny are the checklist,
 * paid by `startJobChange`.
 */
export function chooseJob(state: GameState, data: GameData, command: Extract<Command, { kind: 'chooseJob' }>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const pending = character.jobChange ?? null
  if (pending !== null) {
    return refuse(state, {
      kind: 'alreadyChanging',
      toJob: pending.toJob,
      readyAtMs: pending.readyAtMs,
      message: `${character.name} is already becoming ${pending.toJob}.`
    })
  }
  const toJob: unknown = command.toJob
  const party = character.partyId === null ? undefined : state.parties[character.partyId]
  const blocked = cityAccessProblem(data, party, character)
  if (blocked !== null) return ruleRefusal(state, { kind: 'townOnly', message: blocked })
  if (toJob === null) {
    if ((character.jobGoal ?? null) === null) return { state, error: null }
    const draft = openDraft(state)
    putCharacter(draft, { ...character, jobGoal: null })
    return { state: draft.state, error: null }
  }
  if (typeof toJob !== 'string' || data.job(toJob) === undefined) {
    return refuse(state, { kind: 'unknownJob', job: String(toJob), message: `There is no job ${String(toJob)}.` })
  }
  if (!jobChangeTable(data).some((row) => row.toJob === toJob)) return ruleRefusal(state, { kind: 'noJobChange', message: `No job change leads to ${toJob}.` })
  const offer = jobChangeRows(character, data).find((candidate) => candidate.row.toJob === toJob)
  if (offer === undefined) return ruleRefusal(state, { kind: 'wrongJob', message: `A ${character.job} cannot become ${toJob}.` })
  for (const line of offer.missing) {
    if (line.kind === 'gender') return ruleRefusal(state, { kind: 'wrongGender', message: `Only ${line.need.toLowerCase()} characters can become ${toJob}.` })
    if (line.kind === 'rebirthPath') return ruleRefusal(state, { kind: 'wrongRebirthPath', message: `${character.name}'s Rebirth path does not lead to ${toJob}.` })
  }
  const guild = jobGuild(toJob, data)
  if (guild === undefined) return ruleRefusal(state, { kind: 'noJobChange', message: `No guild takes ${toJob}.` })

  const draft = openDraft(state)
  if (party !== undefined) warpPartyToTown(draft, data, party, guild.town)
  const current = draft.state.characters[character.id] ?? character
  if ((current.jobGoal ?? null) !== toJob) putCharacter(draft, { ...current, jobGoal: toJob })
  return { state: draft.state, error: null }
}
