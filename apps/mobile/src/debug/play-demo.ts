import type { Command, CommandError, GameState } from '@ro-idle/game-core'
import type { Stat } from '@ro-idle/game-data'

/** Where the demo character farms. */
export const DEMO_MAP = 'prt_fild08'

/**
 * How the demo spends a new Novice's 48 stat points. With every stat at 1 it loses its first fight on
 * `prt_fild08` every time; with these it wins most.
 */
const DEMO_RAISES: [Stat, number][] = [['str', 10], ['vit', 8], ['dex', 6]]

/**
 * Makes a playable character out of nothing through ordinary commands, as a player would by hand: a new Novice,
 * its stat points spent, a rule to sit when hurt, and the order to farm `DEMO_MAP`. Stops at the first command
 * that is refused and returns its error; null when all went through.
 */
export function playDemo(
  name: string,
  dispatch: (command: Command) => CommandError | null,
  readState: () => GameState
): CommandError | null {
  const characterId = `c${readState().nextIds.character}`
  const created = dispatch({ kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 1 } })
  if (created !== null) return created
  const partyId = readState().characters[characterId]?.partyId
  if (partyId === undefined || partyId === null) return { kind: 'unknownCharacter', characterId, message: 'The new character has no party.' }

  const commands: Command[] = [
    ...DEMO_RAISES.flatMap(([stat, times]) => Array.from({ length: times }, (): Command => ({ kind: 'raiseStat', characterId, stat }))),
    { kind: 'setSkillRules', characterId, rules: [{ id: 'rest', when: { kind: 'selfHpBelow', percent: 50 }, then: { kind: 'sit' } }] },
    { kind: 'setPartyMap', partyId, map: DEMO_MAP }
  ]
  for (const command of commands) {
    const error = dispatch(command)
    if (error !== null) return error
  }
  return null
}
