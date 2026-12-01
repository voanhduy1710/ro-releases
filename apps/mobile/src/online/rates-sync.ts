import type { Command, Settings } from '@ro-idle/game-core'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { OnlineBackend, ServerRates } from './backend.ts'

/** The rates a game uses when it never got the owner's: the real game (100% = ×1). */
export const DEFAULT_RATE = 100
/** The engine takes 0 to 100,000 percent; the server's table 1 to 100,000. Anything else from the server is ignored. */
const MAX_RATE = 100_000

const goodRate = (value: number): boolean => Number.isSafeInteger(value) && value >= 1 && value <= MAX_RATE

/** The server's rates when they are whole numbers the game can use and the time is 1 to 64 characters; else null. */
export function usableRates(rates: ServerRates | null): ServerRates | null {
  if (rates === null) return null
  if (!goodRate(rates.expRate) || !goodRate(rates.dropRate)) return null
  if (rates.updatedAt.length < 1 || rates.updatedAt.length > 64) return null
  return rates
}

/**
 * The `setRates` that brings the game to the owner's rates, or null when nothing needs doing. Pure.
 * - Rates from the server (usable): the game takes them, with `from` = their `updated_at`.
 * - None (never read, offline, a bad row): a game that once got the owner's rates keeps them (`settings.ratesFrom`
 *   set); a game that never did goes back to 100/100 (rates a player picked in an older build do not stay).
 */
export function ratesCommand(settings: Settings, server: ServerRates | null): Extract<Command, { kind: 'setRates' }> | null {
  const rates = usableRates(server)
  if (rates !== null) {
    if (settings.expRate === rates.expRate && settings.dropRate === rates.dropRate && settings.ratesFrom === rates.updatedAt) return null
    return { kind: 'setRates', expRate: rates.expRate, dropRate: rates.dropRate, from: rates.updatedAt }
  }
  if (settings.ratesFrom !== undefined) return null
  if (settings.expRate === DEFAULT_RATE && settings.dropRate === DEFAULT_RATE) return null
  return { kind: 'setRates', expRate: DEFAULT_RATE, dropRate: DEFAULT_RATE }
}

/** What More → Rates shows about the last read. */
export interface RatesStatus {
  /** Wall-clock time of the last read that worked; null: none in this run. */
  readAtMs: number | null
  /** Why the last read did not work (no network, …); null when it worked or none was tried. */
  problem: string | null
}

export interface RatesSyncDeps {
  /** null: no online project in this build (the game then stays at 100/100 or the last rates it got). */
  backend: OnlineBackend | null
  getSettings(): Settings
  /** True while the save loads or time away is being made up: rates wait, so the catch-up uses the save's own. */
  held(): boolean
  apply(command: Extract<Command, { kind: 'setRates' }>): void
  nowMs(): number
  log(line: string): void
}

export interface RatesSync {
  status: StoreApi<RatesStatus>
  /** Reads the owner's rates from the server (no sign-in needed) and applies them when the game is free. */
  refresh(): Promise<void>
  /** Applies what the last read gave (or the 100/100 default) if the game is free and differs; call it often. */
  applyPending(): void
}

export function createRatesSync(deps: RatesSyncDeps): RatesSync {
  const status = createStore<RatesStatus>()(() => ({ readAtMs: null, problem: null }))
  let latest: ServerRates | null = null
  let reading: Promise<void> | null = null

  function applyPending(): void {
    if (deps.held()) return
    const command = ratesCommand(deps.getSettings(), latest)
    if (command === null) return
    deps.log(`rates ${command.expRate}% exp / ${command.dropRate}% drop${command.from === undefined ? ' (default)' : ` (server, ${command.from})`}`)
    deps.apply(command)
  }

  async function read(): Promise<void> {
    if (deps.backend === null) return
    const result = await deps.backend.getRates()
    if (!result.ok) {
      deps.log(`rates read failed (${result.error.kind}): ${result.error.message}`)
      status.setState({ problem: result.error.kind === 'offline' ? 'no network' : result.error.kind === 'paused' ? 'the server is paused' : 'the server refused' })
      return
    }
    const usable = usableRates(result.value)
    if (result.value !== null && usable === null) deps.log(`rates row ignored: ${JSON.stringify(result.value)}`)
    if (usable !== null) latest = usable
    status.setState({ readAtMs: deps.nowMs(), problem: usable === null ? 'the server has no usable rates' : null })
  }

  return {
    status,
    async refresh() {
      reading ??= read().finally(() => {
        reading = null
      })
      await reading
      applyPending()
    },
    applyPending
  }
}
