import type { OnlineError, OnlineErrorKind } from './backend.ts'
import type { SaveSummary } from './save-summary.ts'
import type { StopKind } from './stop-store.ts'
import type { OnlineMeta } from './sync-decision.ts'

/** The sentence a player reads for a newer online format (Review Focus 4). */
export const UPDATE_FIRST = 'The online save was made by a newer version of the game: update this app first.'

/**
 * The database's pause between two uploads of one account, as it is set up (`private.ragnarok_save_limits`). Only a
 * first guess: a refusal says how long is really left.
 */
export const UPLOAD_PAUSE_MS = 60_000

/** "Save online" pressed too soon after the last upload. It may have been another device's, so it does not say whose. */
export function tooSoonText(waitMs: number): string {
  const minutes = Math.ceil(waitMs / 60_000)
  return `The online save was made only a moment ago. Try again in ${minutes <= 1 ? 'a minute' : `${minutes} minutes`}.`
}

/** The refusals that sending the same game again cannot cure: automatic upload pauses on them. */
export type UploadStop = 'unloadable' | 'save_too_large' | 'too_many_saves'

/** What the player reads when an upload is stopped by one of them: what happened, what is safe, what to do. */
export const UPLOAD_STOPS: Record<UploadStop, string> = {
  unloadable:
    'The game on this device has a problem and would not load again, so it was not saved online. An online save you already have is kept. Close the game and open it again to go back to the last good save on this device.',
  save_too_large:
    'The game is too large to be saved online. It is still saved on this device, and an online save you already have is kept. Sell equipment you do not need, then choose "Save online".',
  too_many_saves:
    'The online save server has no room for another player. The game is still saved on this device. Ask the game owner for a place, then choose "Save online".'
}

/** Why the game is no longer saved online by itself, in the window that says so once and under More → Online save. */
export const STOP_TEXTS: Record<StopKind, string> = {
  ...UPLOAD_STOPS,
  signedOut: 'You were signed out, so the game is no longer saved online. It is still saved on this device. Sign in again to go on.',
  otherDevice: 'Another device has saved online since. Nothing is replaced until you choose which game to keep.',
  tooOld: 'The online save was made by a newer version of the game. Update this app to save online again. The game is still saved on this device.',
  reset: 'This device was reset. Choose "Load online" or "Save online" to go on.'
}

export const isUploadStop = (kind: OnlineErrorKind): kind is UploadStop => Object.hasOwn(UPLOAD_STOPS, kind)

/** Why an online call failed, as the end of a status line ("… failed: no network"). */
export function reasonOf(error: OnlineError): string {
  switch (error.kind) {
    case 'offline':
      return 'no network'
    case 'paused':
      return 'the online save server is paused (resume the project in the Supabase dashboard)'
    case 'wrongLogin':
      return 'wrong email or password'
    case 'expired':
      return 'you were signed out, sign in again'
    case 'older_format':
      return 'the online save is from a newer version of the game, update this app first'
    case 'conflict':
      return 'the online save was changed on another device'
    case 'save_too_large':
      return 'the game is too large'
    case 'too_many_saves':
      return 'the server has no room for another player'
    case 'upload_too_soon':
      return 'the online save was made only a moment ago'
    case 'unloadable':
      return 'the game has a problem and would not load again'
    case 'refused':
      return error.message
    case 'other':
      return `the server refused (${error.message})`
  }
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** "14:02", in the device's own time zone. */
export function clockText(ms: number): string {
  const date = new Date(ms)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** "today 14:02", "yesterday 09:10" or "21 Nov 14:02", judged against `nowMs`. */
export function whenText(ms: number, nowMs: number): string {
  const day = (value: number): string => new Date(value).toDateString()
  if (day(ms) === day(nowMs)) return `today ${clockText(ms)}`
  if (day(ms) === day(nowMs - 86_400_000)) return `yesterday ${clockText(ms)}`
  const date = new Date(ms)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${date.getDate()} ${months[date.getMonth()]} ${clockText(ms)}`
}

/** "exe, today 14:02": which device made the online save, and when. */
export function madeOn(remote: OnlineMeta, nowMs: number): string {
  return `${remote.device}, ${whenText(Date.parse(remote.updatedAt), nowMs)}`
}

const counts = (summary: SaveSummary): string => `${summary.characters} characters, total level ${summary.totalBaseLevels}`

/** The start-of-app offer (plan Task 5, dialog texts). */
export function offerText(remote: OnlineMeta, local: SaveSummary, nowMs: number): string {
  return `A newer online save exists — ${madeOn(remote, nowMs)}, ${counts(remote.summary)}. This device: ${counts(local)}.`
}

/** The warning before "Save online" replaces a save this device has not seen. */
export function overwriteText(remote: OnlineMeta, nowMs: number): string {
  return `This will replace the online save from ${madeOn(remote, nowMs)}.`
}

/** The banner while automatic upload is paused because another device uploaded. */
export function pausedText(remote: OnlineMeta, nowMs: number): string {
  return `Automatic online save is paused: the online save was changed on ${madeOn(remote, nowMs)}. Choose "Save online" to replace it or "Load online" to load it.`
}
