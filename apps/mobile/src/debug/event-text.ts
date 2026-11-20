import type { GameData, GameEvent } from '@ro-idle/game-core'

/** Game time as `m:ss.s`. */
export function clockText(ms: number): string {
  const tenths = Math.floor(ms / 100)
  const seconds = Math.floor(tenths / 10) % 60
  return `${Math.floor(tenths / 600)}:${String(seconds).padStart(2, '0')}.${tenths % 10}`
}

/**
 * One event as a line of plain text for the debug log. A kind this screen has no words for (later stages add
 * kinds) is shown by its name alone.
 */
export function eventText(event: GameEvent, data: GameData): string {
  const mob = (id: number): string => data.mob(id)?.name ?? `monster ${id}`
  const item = (id: number): string => data.item(id)?.name ?? `item ${id}`
  switch (event.kind) {
    case 'encounterStart':
      return `meets ${event.monsters.map((monster) => `${mob(monster.mobId)} (${monster.id})`).join(', ')}`
    case 'attack':
      return event.damage > 0
        ? `${event.sourceId} hits ${event.targetId} for ${event.damage}${event.outcome === 'hit' ? '' : ` (${event.outcome})`}, ${event.targetHp} HP left`
        : `${event.sourceId} attacks ${event.targetId}: ${event.outcome}`
    case 'death':
      return `${event.id} dies`
    case 'encounterEnd':
      return `fight over: ${event.result}`
    case 'exp':
      return `${event.characterId} gains ${event.base} base exp, ${event.job} job exp`
    case 'expLoss':
      return `${event.characterId} loses ${event.base} base exp, ${event.job} job exp`
    case 'levelUp':
      return `${event.characterId} is now base level ${event.baseLevel}, job level ${event.jobLevel}`
    case 'drop':
      return `${mob(event.mobId)} drops ${event.amount} × ${item(event.itemId)}`
    case 'sat':
      return `${event.characterId} sits down at ${event.hp} HP`
    case 'stood':
      return `${event.characterId} stands up at ${event.hp} HP`
    case 'regen':
      return `${event.characterId} regains ${event.hpGained} HP, ${event.spGained} SP`
    case 'travelStarted':
      return `sets out from ${event.from} to ${event.route.at(-1) ?? '?'} (${event.reason})`
    case 'arrived':
      return `arrives at ${event.map}`
    default:
      return event.kind
  }
}
