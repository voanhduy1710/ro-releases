import type { OnlineError } from './backend.ts'
import type { SaveSummary } from './save-summary.ts'
import type { OnlineMeta } from './sync-decision.ts'

/** The sentence a player reads for a newer online format (Review Focus 4). */
export const UPDATE_FIRST = 'The online save was made by a newer version of the game: update this app first.'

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
