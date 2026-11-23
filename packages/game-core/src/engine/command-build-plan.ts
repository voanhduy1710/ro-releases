import { checkBuildPlan, spendByPlan } from '../character/build-plan.ts'
import type { GameData } from '../data/game-data.ts'
import type { Character, GameState } from '../state/types.ts'
import { characterOf, invalid, putChangedCharacter, unknownCharacter } from './command-kit.ts'
import type { Command, CommandResult } from './command-types.ts'
import { openDraft } from './draft.ts'

/** Stage 4's build plan commands. Points already waiting are spent at once, by the same rule as at a level up. */

type Of<K extends Command['kind']> = Extract<Command, { kind: K }>

function store(state: GameState, data: GameData, changed: Character): CommandResult {
  const draft = openDraft(state)
  putChangedCharacter(draft, data, spendByPlan(changed, data).character)
  return { state: draft.state, error: null }
}

export function setBuildPlan(state: GameState, data: GameData, command: Of<'setBuildPlan'>): CommandResult {
  const character = characterOf(state, command.characterId)
  if (character === undefined) return unknownCharacter(state, command.characterId)
  const checked = checkBuildPlan(command.plan)
  if ('problem' in checked) return invalid(state, 'plan', checked.problem)
  return store(state, data, { ...character, buildPlan: checked.plan })
}

export function copyBuildPlan(state: GameState, data: GameData, command: Of<'copyBuildPlan'>): CommandResult {
  const from = characterOf(state, command.fromCharacterId)
  if (from === undefined) return unknownCharacter(state, command.fromCharacterId)
  const to = characterOf(state, command.toCharacterId)
  if (to === undefined) return unknownCharacter(state, command.toCharacterId)
  const plan = {
    stats: from.buildPlan.stats.map((step) => ({ ...step })),
    skills: from.buildPlan.skills.map((step) => ({ ...step }))
  }
  return store(state, data, { ...to, buildPlan: plan })
}
