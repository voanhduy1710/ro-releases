import { bossIsUp, bossOrderOf, bossTimers, mvpExp, type GameData, type GameState, type PartyId } from '@ro-idle/game-core'
import { durationText } from '../../store/away.ts'

/** One line of the Bosses screen, worked out from the engine's timers (`bossTimers`, `bossIsUp`). */
export interface BossRow {
  /** `${map}:${mobId}`, the key `watchBoss` and `huntBoss` take. */
  key: string
  mobId: number
  name: string
  level: number
  /** "Prontera Maze 3 (prt_maze03)". */
  mapText: string
  up: boolean
  /** "Alive" or "Back in 1 h 02 min". */
  statusText: string
  /** "Last MVP: Aldric", "Killed, no MVP", "Never killed". */
  lastMvpText: string
  /** MVP exp at the game's exp rate, for one attacker. */
  mvpExp: number
  watched: boolean
  /** The party hunting this boss, if any. */
  hunt: { partyId: PartyId; partyName: string; auto: boolean } | null
}

/** Every MVP timer (45 in the data), sorted by boss name, then by map. `mapName` writes a map as "Name (code)". */
export function bossRows(state: GameState, data: GameData, mapName: (code: string) => string): BossRow[] {
  const hunts = new Map<string, BossRow['hunt']>()
  for (const party of Object.values(state.parties)) {
    if (party.members.length === 0) continue
    const order = bossOrderOf(party)
    if (order !== null) hunts.set(order.key, { partyId: party.id, partyName: party.name, auto: order.auto })
  }
  const rows: BossRow[] = []
  for (const [key, timer] of Object.entries(bossTimers(state, data))) {
    const mob = data.mob(timer.mobId)
    const up = bossIsUp(timer, state.clockMs)
    const mvp = timer.lastMvp === null ? null : (state.characters[timer.lastMvp]?.name ?? 'a character no longer here')
    rows.push({
      key,
      mobId: timer.mobId,
      name: mob?.name ?? `monster ${timer.mobId}`,
      level: mob?.level ?? 0,
      mapText: mapName(timer.map),
      up,
      statusText: up ? 'Alive' : `Back in ${durationText(Math.max(0, (timer.respawnAtMs ?? 0) - state.clockMs))}`,
      lastMvpText: mvp !== null ? `Last MVP: ${mvp}` : timer.lastKilledAtMs !== null ? 'Killed, no MVP' : 'Never killed',
      mvpExp: mob === undefined ? 0 : mvpExp(mob, state.settings),
      watched: timer.watched,
      hunt: hunts.get(key) ?? null
    })
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.mapText.localeCompare(b.mapText))
}

/** The account's parties for the hunt picker, by name. */
export function partyChoices(state: GameState): { key: PartyId; label: string }[] {
  return Object.values(state.parties)
    .filter((party) => party.members.length > 0)
    .map((party) => ({ key: party.id, label: party.name }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.key.localeCompare(b.key))
}
