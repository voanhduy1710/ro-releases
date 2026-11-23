import { CURRENT_SAVE_VERSION, textChecksum } from '@ro-idle/game-core'

/** The envelope format this build writes and the newest it reads. */
export const ENVELOPE_FORMAT = 1

/**
 * What a save file holds: the save text and what is needed to judge the file before unpacking it. Written as
 * one line of JSON.
 */
export type SaveEnvelope = {
  format: 1
  /** The wall clock when the game was saved: on the next start, the time since then is time away. */
  savedAtWallMs: number
  /** The app that wrote it, for the log and for the player's eyes. */
  appVersion: string
  /** The save version of `save`, so a save from a newer game is recognised without unpacking it. */
  saveVersion: number
  /** Checksum of every other field (see `checksumOf`): a file cut short or changed on disk does not match. */
  checksum: number
  /** The game itself, as `serializeSave` gives it. This is also the export text. */
  save: string
  /**
   * How this save stands to the online save (stage 7); null: never synced. Written to the file only when set, so
   * a never-synced save is byte for byte what earlier builds wrote, with the same checksum.
   */
  online: OnlineLink | null
}

/**
 * The online save this game descends from: `baseRevision` of the online save of `account` (the user id that was
 * signed in); null when nothing was uploaded or loaded yet. `unanswered`: a fingerprint of an upload whose answer
 * never came (the server may hold it), so that it is recognised as this device's own even after a restart.
 */
export type OnlineLink = { account: string; baseRevision: number | null; unanswered: string | null }

export type EnvelopeResult = { envelope: SaveEnvelope } | { problem: 'damaged' | 'newer'; detail: string }

/** The checksum of an envelope's fields: FNV-1a over all of them joined, so no field can change unnoticed. */
function checksumOf(savedAtWallMs: number, appVersion: string, saveVersion: number, save: string, online: OnlineLink | null): number {
  // The online link joins the checksum only when there is one: older and never-synced files keep their checksum.
  const link = online === null ? '' : `|online:${online.account}|${online.baseRevision ?? ''}|${online.unanswered ?? ''}`
  return textChecksum(`${savedAtWallMs}|${appVersion}|${saveVersion}|${save}${link}`)
}

/** A revision the online save can have: a whole number from 1 up. */
const isRevision = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1
const isShortText = (value: unknown, max: number): value is string => typeof value === 'string' && value.length > 0 && value.length <= max

/** The online link as written in a file, checked field by field; `bad` when it is there and not a link. */
function readLink(raw: unknown): OnlineLink | null | 'bad' {
  if (raw === undefined) return null
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return 'bad'
  const { account, baseRevision, unanswered } = raw as Record<string, unknown>
  if (!isShortText(account, 200)) return 'bad'
  if (baseRevision !== null && !isRevision(baseRevision)) return 'bad'
  if (unanswered !== null && !isShortText(unanswered, 100)) return 'bad'
  return { account, baseRevision, unanswered }
}

/** The file text for a save made now. `online`: the online save the game descends from, if any. */
export function wrapSave(save: string, savedAtWallMs: number, appVersion: string, online: OnlineLink | null = null): string {
  const checksum = checksumOf(savedAtWallMs, appVersion, CURRENT_SAVE_VERSION, save, online)
  const fields: Omit<SaveEnvelope, 'online'> & { online?: OnlineLink } = {
    format: ENVELOPE_FORMAT,
    savedAtWallMs,
    appVersion,
    saveVersion: CURRENT_SAVE_VERSION,
    checksum,
    save
  }
  if (online !== null) fields.online = { account: online.account, baseRevision: online.baseRevision, unanswered: online.unanswered }
  return JSON.stringify(fields)
}

/**
 * Reads a file's text back. Never throws. `newer` means a later version of the game wrote the file (a newer
 * envelope, or a newer save inside): it must be left alone. `damaged` means the file is not a whole, unchanged
 * envelope. An intact envelope is returned without unpacking the save inside.
 */
export function readEnvelope(text: string): EnvelopeResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { problem: 'damaged', detail: 'the file is cut short or is not a save file' }
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { problem: 'damaged', detail: 'the file is not a save file' }
  const { format, savedAtWallMs, appVersion, saveVersion, checksum, save, online: rawOnline } = raw as Record<string, unknown>
  // A later format may keep its fields and checksum differently, so it is judged by the format number alone.
  if (typeof format === 'number' && Number.isInteger(format) && format > ENVELOPE_FORMAT) {
    return { problem: 'newer', detail: `the file has format ${format}; this build reads up to ${ENVELOPE_FORMAT}` }
  }
  if (
    format !== ENVELOPE_FORMAT ||
    typeof savedAtWallMs !== 'number' ||
    !Number.isFinite(savedAtWallMs) ||
    typeof appVersion !== 'string' ||
    typeof saveVersion !== 'number' ||
    typeof checksum !== 'number' ||
    typeof save !== 'string'
  ) {
    return { problem: 'damaged', detail: 'the file lacks a field of a save file' }
  }
  const online = readLink(rawOnline)
  if (online === 'bad') return { problem: 'damaged', detail: 'the online link in the file is not readable' }
  if (checksum !== checksumOf(savedAtWallMs, appVersion, saveVersion, save, online)) {
    return { problem: 'damaged', detail: 'the checksum does not match: the file was cut short or changed' }
  }
  if (saveVersion > CURRENT_SAVE_VERSION) {
    return { problem: 'newer', detail: `the save is version ${saveVersion} (app ${appVersion}); this build reads up to ${CURRENT_SAVE_VERSION}` }
  }
  return { envelope: { format: ENVELOPE_FORMAT, savedAtWallMs, appVersion, saveVersion, checksum, save, online } }
}
