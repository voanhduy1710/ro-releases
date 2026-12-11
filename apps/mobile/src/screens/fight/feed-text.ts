import type { GameData, GameEvent } from '@ro-idle/game-core'
import type { FeedEntry } from '../../store/feed.ts'

/** How a log line is coloured: kills and deaths red, exp blue, loot and level ups green, the rest plain. */
export type LogTone = 'normal' | 'bad' | 'good' | 'info'

export interface LogLine {
  seq: number
  atMs: number
  text: string
  tone: LogTone
  /** Shows this item's icon before the text. */
  itemId?: number
}

/** The names the log needs that the data does not hold: the account's characters, and the client's map names. */
export interface LogNames {
  character(id: string): string
  map(map: string): string
}

/** How many lines the log keeps; the newest first. */
export const LOG_LIMIT = 30

/**
 * The game clock starts at 0, so a log line's real time is now minus how long ago it happened (`clockMs - atMs`);
 * shown as local `HH:MM` (24 h).
 */
export function clockText(atMs: number, clockMs: number, nowMs: number = Date.now()): string {
  return new Date(nowMs - (clockMs - atMs)).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })
}

/** A length of time as `m:ss`. */
export function minutesText(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

type Line = Pick<LogLine, 'text' | 'tone' | 'itemId'>

/**
 * One event as a line of the log, or null for events the log does not mention (single blows, casts, HP ticks).
 * `death` and `exp` do not name the monster, so `monsters` (combatant id → monster id, from the last
 * `encounterStart`) turns `m1` into a name. A kind this does not know is left out.
 */
export function feedText(event: GameEvent, data: GameData, monsters: Readonly<Record<string, number>>, names: LogNames): Line | null {
  const item = (id: number): string => data.item(id)?.name ?? `item ${id}`
  switch (event.kind) {
    case 'death': {
      const mobId = monsters[event.id]
      if (mobId !== undefined) return { text: `${data.mob(mobId)?.name ?? 'Monster'} died`, tone: 'bad' }
      const who = names.character(event.id)
      // An unknown monster combatant id (`m1`) comes back from `names.character` unchanged; never show it raw.
      return { text: `${who === event.id && /^m\d+$/.test(event.id) ? 'A monster' : who} died`, tone: 'bad' }
    }
    case 'exp':
      return { text: `Base exp +${event.base}, job exp +${event.job}`, tone: 'info' }
    case 'expLoss':
      return { text: `${names.character(event.characterId)} lost ${event.base} base exp and ${event.job} job exp`, tone: 'bad' }
    case 'levelUp':
      return { text: `${names.character(event.characterId)} is now base level ${event.baseLevel}, job level ${event.jobLevel}`, tone: 'good' }
    case 'drop':
      return { text: `Got ${item(event.itemId)} ×${event.amount}`, tone: 'good', itemId: event.itemId }
    case 'itemUsed':
      return { text: `${names.character(event.characterId)} used ${item(event.itemId)}`, tone: 'normal', itemId: event.itemId }
    case 'sat':
      return { text: `${names.character(event.characterId)} sits down to rest`, tone: 'normal' }
    case 'travelStarted': {
      const where = event.to === 'town' ? 'town' : names.map(event.route.at(-1) ?? event.from)
      const why = event.reason === 'restock' ? ' to restock' : event.reason === 'death' ? ' after a defeat' : ''
      return { text: `Travelling to ${where}${why} (${minutesText(event.arriveAtMs - event.atMs)})`, tone: 'normal' }
    }
    case 'arrived':
      return { text: `Arrived at ${names.map(event.map)}`, tone: 'normal' }
    case 'restocked':
      return {
        text: event.bought.length === 0 ? `Served in ${names.map(event.town)}` : `Restocked in ${names.map(event.town)} for ${event.zenySpent}z`,
        tone: 'normal'
      }
    case 'restockFailed':
      return { text: `Could not restock: ${event.missing.map((one) => item(one.itemId)).join(', ')} missing`, tone: 'bad' }
    default:
      return null
  }
}

/**
 * The log of a feed: the lines worth reading, newest first, at most `LOG_LIMIT`. `initialMonsters` (combatant id →
 * monster id, from the running encounter) names monsters whose `encounterStart` is not in the feed, as after a reload.
 */
export function buildLog(
  feed: readonly FeedEntry[],
  data: GameData,
  names: LogNames,
  initialMonsters: Readonly<Record<string, number>> = {}
): LogLine[] {
  const monsters: Record<string, number> = { ...initialMonsters }
  const lines: LogLine[] = []
  for (const entry of feed) {
    if (entry.event.kind === 'encounterStart') {
      for (const one of entry.event.monsters) monsters[one.id] = one.mobId
      continue
    }
    // A monster that joins the fight (a summon, a slave) is named from its join event.
    if (entry.event.kind === 'monsterJoined') monsters[entry.event.combatantId] = entry.event.mobId
    const line = feedText(entry.event, data, monsters, names)
    if (line !== null) lines.push({ seq: entry.seq, atMs: entry.atMs, ...line })
  }
  return lines.slice(-LOG_LIMIT).reverse()
}
