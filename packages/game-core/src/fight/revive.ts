import type { Combatant } from '../state/types.ts'
import { firstActionAt } from './schedule.ts'
import { endStatuses } from './status-changes.ts'
import { canAttack, countAttackers } from './targeting.ts'
import type { FightStep } from './world.ts'

/**
 * A dead player fighter stands up in the fight with `percent` of its maximum HP, cut to a whole number and at
 * least 1 (`status_revive`, reference/src/map/status.cpp:1993-2000); its SP stays as it was. Death ended its
 * statuses (they are taken off now), and it rejoins the schedule. `sourceId` is who revived it. Changes the
 * encounter given.
 */
export function reviveFighter(step: FightStep, fighter: Combatant, percent: number, sourceId: string): void {
  if (fighter.hp > 0) return
  const hp = Math.max(Math.trunc((fighter.maxHp * percent) / 100), 1)
  fighter.hp = Math.min(hp, fighter.maxHp)
  step.events?.push({ kind: 'revived', atMs: step.atMs, partyId: step.partyId, sourceId, characterId: fighter.id, hp: fighter.hp, sp: fighter.sp })
  const statuses = Object.keys(fighter.statuses)
  if (statuses.length > 0) endStatuses(step, fighter, statuses)
  if (canAttack(fighter, step.data)) step.enc.next[fighter.id] ??= firstActionAt(fighter, step.atMs)
  countAttackers(step.enc, step.data, step.atMs)
  // Stage 6 Task 4: the member's companions come back with it (companions/combatant.ts, after this action).
  if (step.world?.companions !== undefined) step.companionsChanged = true
}
