import type { SaveSummary } from './save-summary.ts'
import type { OnlineMeta } from './sync-decision.ts'

/**
 * Why a call to the online save did not work. Each kind has its own sentence on screen (`online-messages.ts`):
 * - `conflict`: the online save is not the revision this device said it descends from (database refused).
 * - `older_format`: this device's save is in an older format than the online one (database refused).
 * - `save_too_large`: the save is over the size limit of the online save (database refused).
 * - `too_many_saves`: this account has no online save yet and the most there may be are taken (database refused).
 * - `upload_too_soon`: this account's last upload was accepted less than a minute ago (database refused); `retryAfterMs`
 *   is how long to wait. Not a failure: the game goes up after the wait.
 * - `unloadable`: the game on this device would not load again, so this app did not send it (no call was made).
 * - `wrongLogin`: email or password wrong.
 * - `offline`: no answer at all (no network, a dropped connection, a timeout).
 * - `paused`: the free project is paused (HTTP 540 / 503); it must be resumed in the dashboard.
 * - `expired`: not signed in any more (the session ran out and could not be renewed, or there is none).
 * - `refused`: the sign-up server said no for a reason the player can fix (email taken, password too short, sign-ups
 *   off); `message` is the sentence to show.
 * - `other`: anything else; `message` says what.
 */
export type OnlineErrorKind = 'conflict' | 'older_format' | 'save_too_large' | 'too_many_saves' | 'upload_too_soon' | 'unloadable' | 'wrongLogin' | 'offline' | 'paused' | 'expired' | 'refused' | 'other'

export type OnlineError = { kind: OnlineErrorKind; message: string; retryAfterMs?: number }

export type OnlineResult<T> = { ok: true; value: T } | { ok: false; error: OnlineError }

/** The online save as the server holds it. */
export type RemoteSave = { save: string; gameClockMs: number; meta: OnlineMeta }

/** What `ragnarok_get_save()` gives: the row (null when there is no online save yet) and the server's clock. */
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
/**
 * The owner's rates from `public.ragnarok_game_settings` (percent, 100 = the real game) and when they were last changed
 * (the server's `updated_at` text, kept in the save as `settings.ratesFrom`).
 */
export type ServerRates = { expRate: number; dropRate: number; updatedAt: string }

/** A sign-up that worked: signed in at once, or (if the project asks for it) waiting for the email to be confirmed. */
export type SignUpResult = { kind: 'signedIn'; session: SessionInfo } | { kind: 'confirmEmail' }

export interface OnlineBackend {
  setRememberSession?(keep: boolean): Promise<void>
  signIn(email: string, password: string): Promise<OnlineResult<SessionInfo>>
  /** Makes an account with email and password; signs in at once when the project does not ask for a confirmation. */
  signUp(email: string, password: string): Promise<OnlineResult<SignUpResult>>
  /** The owner's rates; null when the row is missing. Needs no sign-in. */
  getRates(): Promise<OnlineResult<ServerRates | null>>
  /** Forgets the session on this device (and tells the server when it can). Never fails. */
  signOut(): Promise<void>
  /** The session kept on this device, if any (read from storage on the first call). */
  session(): Promise<SessionInfo | null>
  getSave(): Promise<OnlineResult<GetSaveResult>>
  /** Only the revision of the online save (null: there is none): a few bytes, for asking again and again whether it changed. */
  getRevision(): Promise<OnlineResult<number | null>>
  /** What the online save says about itself, without the save (null: there is none). */
  getMeta(): Promise<OnlineResult<OnlineMeta | null>>
  /**
   * Writes the online save when it is still at `expectedRevision` (null: when there is none yet). Resolves with
   * the new revision, or `conflict` / `older_format` / `save_too_large` / `too_many_saves` / `upload_too_soon` from
   * the database.
   */
  uploadSave(params: UploadParams, expectedRevision: number | null): Promise<OnlineResult<{ revision: number }>>
}
