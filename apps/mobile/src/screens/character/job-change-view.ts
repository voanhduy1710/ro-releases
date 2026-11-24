import { REBIRTH_JOB, jobChangeRows, jobChangeTable, type Character, type Command, type GameData, type GameState } from '@ro-idle/game-core'

/** Game time as "3 h 12 min" (whole minutes, rounded up so "0 min" is never shown before the end). */
export function waitText(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`
}

/** The line Status shows while a job change waits; null when none does. */
export function waitingLine(character: Character, clockMs: number, data: GameData): string | null {
  const change = character.jobChange ?? null
  if (change === null) return null
  const job = data.job(change.toJob)?.displayName ?? change.toJob
  return `Becoming ${job}: ready in ${waitText(change.readyAtMs - clockMs)}. Away from any party until then.`
}

/**
 * What a job change asks for, one line each, with what the storage holds (`jobChangeRows` says what is short; an
 * item that is not short is held in full).
 */
export function requirementLines(character: Character, toJob: string, state: GameState, data: GameData): string[] {
  const offer = jobChangeRows(character, data, state).find((candidate) => candidate.row.toJob === toJob)
  const row = offer?.row ?? jobChangeTable(data).find((candidate) => candidate.toJob === toJob)
  if (row === undefined) return []
  const lines: string[] = []
  if (row.minBaseLevel > 1) lines.push(`Base level ${row.minBaseLevel}`)
  lines.push(`Job level ${row.minJobLevel}, every skill point spent`)
  for (const need of row.items) {
    const short = offer?.missing.find((line) => line.kind === 'item' && line.itemId === need.itemId)
    const have = offer === undefined ? 0 : short?.kind === 'item' ? short.have : need.amount
    lines.push(`${need.amount} ${data.item(need.itemId)?.name ?? `item ${need.itemId}`} (${Math.min(have, need.amount)}/${need.amount})`)
  }
  if (row.zeny > 0) lines.push(`${row.zeny.toLocaleString('en-US')} zeny`)
  lines.push(row.waitMs > 0 ? `Then wait ${waitText(row.waitMs)}` : 'No wait')
  return lines
}

/** The command that starts the change: Rebirth for High Novice, `startJobChange` for the rest. */
export function startCommand(characterId: string, toJob: string): Command {
  return toJob === REBIRTH_JOB ? { kind: 'rebirth', characterId } : { kind: 'startJobChange', characterId, toJob }
}
