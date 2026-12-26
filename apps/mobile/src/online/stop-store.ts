import type { UploadStop } from './online-messages.ts'
import type { SessionStore } from './session-store.ts'

/**
 * Why the game is no longer saved online by itself: signed out by the server, another device uploaded, the online save
 * comes from a newer version of the game, a reset of this device, or a refusal that sending the game again cannot cure.
 */
export type StopKind = 'signedOut' | 'otherDevice' | 'tooOld' | 'reset' | UploadStop

const KINDS: Record<StopKind, true> = { signedOut: true, otherDevice: true, tooOld: true, reset: true, unloadable: true, save_too_large: true, too_many_saves: true }

/** `told`: the player has read about it, so no window opens for it again. */
export interface OnlineStop {
  kind: StopKind
  told: boolean
}

/** What the device keeps about online saving besides the session, so that a stop is still known after a restart. */
export interface OnlineMemory {
  /** The account this device stays signed in to (its user id): with no session at the start, the server ended it. */
  account: string | null
  stop: OnlineStop | null
}

export const NOTHING_KEPT: OnlineMemory = { account: null, stop: null }

/** Never throws: a file that is missing or cannot be read counts as nothing kept. */
export async function readOnlineMemory(store: SessionStore): Promise<OnlineMemory> {
  try {
    const kept = JSON.parse((await store.read()) ?? 'null') as { v?: unknown; account?: unknown; stop?: { kind?: unknown; told?: unknown } | null } | null
    if (kept?.v !== 1) return NOTHING_KEPT
    const kind = kept.stop?.kind
    return {
      account: typeof kept.account === 'string' ? kept.account : null,
      stop: typeof kind === 'string' && Object.hasOwn(KINDS, kind) ? { kind: kind as StopKind, told: kept.stop?.told === true } : null
    }
  } catch {
    return NOTHING_KEPT
  }
}

export const writeOnlineMemory = (store: SessionStore, memory: OnlineMemory): Promise<void> => store.write(JSON.stringify({ v: 1, ...memory }))
