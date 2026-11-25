import type { GameData } from '../data/game-data.ts'
import type { CommandResult } from '../engine/command-types.ts'
import type { GameState } from '../state/types.ts'
import type { CompanionCommand } from './command-types.ts'
import { createHomunculus, evolveHomunculus } from './homunculus.ts'
import { learnHomunculusSkill } from './homunculus-skills.ts'
import { dismissMercenary, hireMercenary } from './mercenary.ts'
import { assignPet, cancelTame, equipPetAccessory, orderTame } from './pets.ts'

/** The companions' commands, for `applyCommand`. */
export function applyCompanionCommand(state: GameState, data: GameData, command: CompanionCommand): CommandResult {
  switch (command.kind) {
    case 'orderTame':
      return orderTame(state, data, command)
    case 'cancelTame':
      return cancelTame(state, data, command)
    case 'assignPet':
      return assignPet(state, data, command)
    case 'equipPetAccessory':
      return equipPetAccessory(state, data, command)
    case 'hireMercenary':
      return hireMercenary(state, data, command)
    case 'dismissMercenary':
      return dismissMercenary(state, data, command)
    case 'createHomunculus':
      return createHomunculus(state, data, command)
    case 'evolveHomunculus':
      return evolveHomunculus(state, data, command)
    case 'learnHomunculusSkill':
      return learnHomunculusSkill(state, data, command)
  }
}
