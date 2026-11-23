import type { SaveSummary } from './save-summary.ts'
import type { OnlineMeta } from './sync-decision.ts'

/**
 * Why a call to the online save did not work. Each kind has its own sentence on screen (`online-messages.ts`):
 * - `conflict`: the online save is not the revision this device said it descends from (database refused).
 * - `older_format`: this device's save is in an older format than the online one (database refused).
 * - `wrongLogin`: email or password wrong.
 * - `offline`: no answer at all (no network, a dropped connection, a timeout).
 * - `paused`: the free project is paused (HTTP 540 / 503); it must be resumed in the dashboard.
 * - `expired`: not signed in any more (the session ran out and could not be renewed, or there is none).
 * - `other`: anything else; `message` says what.
 */
export type OnlineErrorKind = 'conflict' | 'older_format' | 'wrongLogin' | 'offline' | 'paused' | 'expired' | 'other'

export type OnlineError = { kind: OnlineErrorKind; message: string }

export type OnlineResult<T> = { ok: true; value: T } | { ok: false; error: OnlineError }

/** The online save as the server holds it. */
export type RemoteSave = { save: string; gameClockMs: number; meta: OnlineMeta }

/** What `get_save()` gives: the row (null when there is no online save yet) and the server's clock. */
export type GetSaveResult = { row: RemoteSave; serverNow: string } | { row: null; serverNow: null }

/** One upload: the save text and what is kept beside it to describe it. */
export type UploadParams = {
  save: string
  saveVersion: number
  gameClockMs: number
  device: string
  appVersion: string
  summary: SaveSummary
}

/** Who is signed in: the email for the screens, the user id to tell one account's online save from another's. */
export type SessionInfo = { email: string; userId: string }

/**
 * The online save service, as the app sees it. The real one is Supabase (`supabase-backend.ts`); tests use
 * `FakeOnlineServer` (`fake-backend.ts`). No call throws: every failure comes back as an `OnlineError`.
 */
export interface OnlineBackend {
  signIn(email: string, password: string): Promise<OnlineResult<SessionInfo>>
  /** Forgets the session on this device (and tells the server when it can). Never fails. */
  signOut(): Promise<void>
  /** The session kept on this device, if any (read from storage on the first call). */
  session(): Promise<SessionInfo | null>
  getSave(): Promise<OnlineResult<GetSaveResult>>
  /**
   * Writes the online save when it is still at `expectedRevision` (null: when there is none yet). Resolves with
   * the new revision, or `conflict` / `older_format` from the database.
   */
  uploadSave(params: UploadParams, expectedRevision: number | null): Promise<OnlineResult<{ revision: number }>>
}
