import { parseSave, serializeSave, textChecksum, type GameState } from '@ro-idle/game-core'
import { getGameData } from '../data/game-data.ts'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { OnlineLink } from '../save/envelope.ts'
import { clockText } from '../save/when-text.ts'
import type { OnlineBackend, OnlineError, SessionInfo } from './backend.ts'
import { isUploadStop, madeOn, pausedText, reasonOf, tooSoonText, UPDATE_FIRST, UPLOAD_PAUSE_MS, UPLOAD_STOPS, type UploadStop } from './online-messages.ts'
import { saveSummary, type SaveSummary } from './save-summary.ts'
import type { SessionStore } from './session-store.ts'
import { NOTHING_KEPT, readOnlineMemory, writeOnlineMemory, type OnlineMemory, type OnlineStop, type StopKind } from './stop-store.ts'
import { decideSync, type OnlineMeta } from './sync-decision.ts'

/** What More → Online save and the start-of-app offer show. */
export interface OnlineStatus {
  /** False when this build has no Supabase URL and key: nothing online is shown or called. */
  configured: boolean
  /** Who is signed in on this device; null: signed out. */
  signedIn: SessionInfo | null
  /** The online save as last seen (by an upload, a download or a check); null: none, or not looked yet. */
  remote: OnlineMeta | null
  /** Wall-clock time of this device's last upload that worked. */
  lastUploadAtMs: number | null
  /** Set while automatic upload is paused (another device uploaded, a newer format, or a game the server or this app will not take): the banner text. */
  autoPaused: string | null
  /** One line about the last online action: "Last online save 14:02 — 14:22 failed: no network". */
  statusLine: string | null
  /** True while a call is under way: the buttons are off. */
  busy: boolean
  /** What the call under way is, for the state line ("Signing in…"); null when none. */
  doing: OnlineDoing | null
  /** The start-of-app offer: a newer online save exists. */
  offer: { remote: OnlineMeta; local: SaveSummary } | null
  /**
   * Wall-clock time this device and the online save were last known to be the same game (an upload or a load
   * that worked, or a check that found the revision this device descends from). Null: not in this run.
   */
  syncedAtMs: number | null
  /**
   * The online save was changed elsewhere and this device has changed since too: the player must choose which to
   * keep. Nothing is overwritten while it is set. Cleared by an upload or a load that works.
   */
  conflict: OnlineMeta | null
  /** Set while the game is not saved online by itself although the player wants it to be; kept over a restart. */
  stop: OnlineStop | null
}

export type OnlineDoing = 'signingIn' | 'signingUp' | 'signingOut' | 'saving' | 'loading' | 'resetting'

export function createOnlineStatus(configured: boolean): StoreApi<OnlineStatus> {
  return createStore<OnlineStatus>()(() => ({
    configured,
    signedIn: null,
    remote: null,
    lastUploadAtMs: null,
    autoPaused: null,
    statusLine: null,
    busy: false,
    doing: null,
    offer: null,
    syncedAtMs: null,
    conflict: null,
    stop: null
  }))
}

/** The one state More → Online save shows on top. */
export type OnlineState =
  | { kind: 'notSetUp' }
  | { kind: 'signedOut' }
  | { kind: 'working'; doing: OnlineDoing }
  | { kind: 'conflict'; remote: OnlineMeta }
  | { kind: 'synced'; atMs: number }
  | { kind: 'notSynced' }

export function onlineState(status: OnlineStatus): OnlineState {
  if (!status.configured) return { kind: 'notSetUp' }
  if (status.doing !== null) return { kind: 'working', doing: status.doing }
  if (status.signedIn === null) return { kind: 'signedOut' }
  if (status.conflict !== null) return { kind: 'conflict', remote: status.conflict }
  if (status.syncedAtMs !== null) return { kind: 'synced', atMs: status.syncedAtMs }
  return { kind: 'notSynced' }
}

/** The local save, as much of it as online save needs (`LocalSave` from `save/local-save.ts` fits). */
export interface LocalSide {
  hardReset?(): Promise<Done>
  onlineLink(): OnlineLink | null
  setOnlineLink(link: OnlineLink | null): Promise<unknown>
  replaceWithOnline(state: GameState, link: OnlineLink, gapMs: number): Promise<{ ok: true } | { ok: false; message: string }>
}

/** A short fingerprint of a save text: enough to recognise this device's own upload on the server. */
export const fingerprint = (text: string): string => `${text.length}:${textChecksum(text)}`

export interface OnlineSaveDeps {
  /** null: online save is not set up in this build. */
  backend: OnlineBackend | null
  local: LocalSide
  getState(): GameState
  /** A reason not to upload or load now (the save is loading, time away is being worked out), or null. */
  heldBy(): string | null
  /** Hands the loop game time to make up, measured by the server's clock (`server_now − updated_at`). */
  catchUp(gapMs: number): void
  /** The save version this app writes (`CURRENT_SAVE_VERSION`). */
  appSaveVersion: number
  appVersion: string
  /** "phone", "exe" or "browser": shown on the other device. */
  device: string
  /** The wall clock, for status lines only: no decision uses it. */
  nowMs(): number
  /** For the one more try after an upload that came too soon. */
  setTimer(callback: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
  status: StoreApi<OnlineStatus>
  /** Where the device keeps that online saving has stopped (`stop-store.ts`), next to the session. */
  memory: SessionStore
  /** Told what every look at the online save came to (start, sign-in, `lookAgain`): one without an answer is worth repeating. */
  looked?(result: LookResult): void
  log(line: string): void
}

export type UploadOutcome =
  | { kind: 'uploaded'; revision: number }
  /** The online save was changed on another device: ask before replacing it (then `uploadNow({ overwriteRevision })`). */
  | { kind: 'confirmOverwrite'; remote: OnlineMeta }
  /** The last upload was accepted less than a minute ago. Not a failure: nothing was sent over it, nothing is lost. */
  | { kind: 'tooSoon'; message: string }
  | { kind: 'failed'; message: string }

export type DownloadOutcome = { kind: 'loaded'; gapMs: number } | { kind: 'failed'; message: string }

export type Done = { ok: true } | { ok: false; message: string }

/**
 * What a look at the online save came to: `answered` (the app knows how it stands), `noAnswer` (no network, the server is
 * down: worth asking again), `notNow` (nobody is signed in: nothing was asked).
 */
export type LookResult = 'answered' | 'noAnswer' | 'notNow'

export interface OnlineSave {
  /** Serializes a local reset after pending uploads; no backend or session operation is performed. */
  hardResetLocal(): Promise<Done>
  status: StoreApi<OnlineStatus>
  /** Reads the session kept on this device; then, if signed in, looks at the online save (`checkOnStart`). */
  init(): Promise<LookResult>
  signIn(email: string, password: string, keep?: boolean): Promise<Done>
  /**
   * Makes an account and signs in with it. With no online save yet, this device's game is uploaded at once; an
   * existing one is never replaced without asking (the same checks as signing in).
   */
  signUp(email: string, password: string, keep?: boolean): Promise<Done & { confirmEmail?: boolean }>
  signOut(): Promise<void>
  /**
   * "Save online". Uploads over the revision this device descends from, or over `force.overwriteRevision` once
   * the player agreed to replace it. A refused upload goes through the decision table again with fresh data.
   */
  uploadNow(force?: { overwriteRevision: number }): Promise<UploadOutcome>
  /** "Load online": the online save replaces this device's game (kept as `before-online-load`). */
  downloadNow(): Promise<DownloadOutcome>
  /** The automatic upload: quiet, one status line on failure, pauses itself on a conflict and on an `UploadStop`. */
  autoUpload(): Promise<void>
  /** At the start (and after signing in): offers the online save when it is not the one this device descends from. */
  checkOnStart(): Promise<LookResult>
  /**
   * The app came back to the front, or the network is there again: the same look, asked with the revision alone. The
   * offer opens once for each revision another device uploaded.
   */
  lookAgain(): Promise<LookResult>
  /** Wall-clock time of the last answer that told how the online save stands to this device; null: none in this run. */
  answeredAtMs(): number | null
  /** The offer is on screen from now on: it compares with this device's game as it is at this moment. */
  offerOpened(): void
  /** The player has read that online saving has stopped: no window opens for it again. */
  stopTold(): void
  /** After the server signed this device out: the player wants it so, and nothing marks it any more. */
  staySignedOut(): void
  /** "Keep this device's": the offer goes away; nothing is uploaded by it. */
  dismissOffer(): void
}

const NOT_SET_UP = 'Online save is not set up in this build.'

/**
 * The fingerprints of uploads sent whose answer has not come, kept in `OnlineLink.unanswered` as one text, space
 * separated, the last `MAX_PENDING` (an upload sent after a lost answer may itself be the one that commits).
 */
const MAX_PENDING = 3

/** Added to the wait the server names, so that the one more try does not come a moment too early. */
const RETRY_MARGIN_MS = 1_000
/** The one more try is due but the game is held (time away is being worked out): looked at again after this, with no request. */
const HELD_RECHECK_MS = 5_000

const pendingList = (kept: string | null): string[] => (kept === null ? [] : kept.split(' ').filter((one) => one !== ''))
function withPending(kept: string | null, added: string): string {
  const list = pendingList(kept).filter((one) => one !== added)
  list.push(added)
  return list.slice(-MAX_PENDING).join(' ')
}

/** True for a local write that says it failed (`SaveResult` `{ kind: 'failed' }`, or `{ ok: false }`). */
function isFailedWrite(result: unknown): boolean {
  if (typeof result !== 'object' || result === null) return false
  const value = result as { kind?: unknown; ok?: unknown }
  return value.kind === 'failed' || value.ok === false
}

/** Online save: upload, download, the automatic upload and the offer at the start, on top of an `OnlineBackend`. */
export function createOnlineSave(deps: OnlineSaveDeps): OnlineSave {
  const { status, backend, local } = deps
  /** The account signed in now (its user id), or null. */
  const account = (): string | null => status.getState().signedIn?.userId ?? null
  /** The device's link to the online save of the account signed in now; a link to another account counts as none. */
  const link = (): OnlineLink | null => {
    const kept = local.onlineLink()
    return kept !== null && kept.account === account() ? kept : null
  }
  /** The online revision the game descends from, for the account signed in now (revisions of another do not count). */
  const baseRevision = (): number | null => link()?.baseRevision ?? null
  // One online action at a time: an automatic upload never runs across a manual one.
  let queue: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work)
    queue = run.catch(() => undefined)
    return run
  }

  /**
   * The one more try waiting for its time, or null. What is owed is not kept here but on the device: the
   * fingerprint in `OnlineLink.unanswered` stays until an upload is accepted, so the next start of the app sees it
   * (`check`). While a try waits, automatic uploads send nothing: they would only be refused again.
   */
  let retry: unknown = null
  const callOffRetry = (): void => {
    if (retry !== null) deps.clearTimer(retry)
    retry = null
  }
  /** `lastTry`: a try refused as too soon again sets no other. False only at a start, where the wait is a guess. */
  function retryAfter(ms: number, lastTry: boolean): void {
    callOffRetry()
    retry = deps.setTimer(() => {
      retry = null
      void inTurn(async () => {
        if (status.getState().signedIn === null || status.getState().autoPaused !== null || (link()?.unanswered ?? null) === null) return
        if (deps.heldBy() !== null) retryAfter(HELD_RECHECK_MS, lastTry)
        else await upload('auto', undefined, lastTry)
      }).catch(() => undefined)
    }, ms)
  }

  const set = (patch: Partial<OnlineStatus>): void => status.setState(patch)

  let kept: OnlineMemory = NOTHING_KEPT
  let writing: Promise<unknown> = Promise.resolve()
  /** Keeps the account and the stop on the device. A failed write is only logged: the mark is there in this run. */
  function keep(patch: Partial<OnlineMemory>): void {
    const next = { ...kept, ...patch }
    if (next.account === kept.account && next.stop?.kind === kept.stop?.kind && next.stop?.told === kept.stop?.told) return
    kept = next
    if (status.getState().stop !== next.stop) set({ stop: next.stop })
    writing = writing.then(() => writeOnlineMemory(deps.memory, next)).catch((error: unknown) => deps.log(`the state of online saving was not kept: ${String(error)}`))
  }
  /**
   * Online saving has stopped. The player hears of each cause once: `told` when the answer to their own action, or a
   * window of its own, says it already. The same cause found again (after a restart) tells nothing new.
   */
  function stop(kind: StopKind, told = false): void {
    const { doing, offer: open } = status.getState()
    const answersPlayer = (doing === 'saving' || doing === 'loading') && open === null
    keep({ stop: { kind, told: told || answersPlayer || (kept.stop?.kind === kind && kept.stop.told) } })
  }
  const working = (): void => keep({ stop: null })
  /** A look found the online save as this device knows it, or none at all: what a look can find wrong is over. */
  function lookedFine(): void {
    const kind = kept.stop?.kind
    if (kind === 'otherDevice' || kind === 'tooOld') set({ autoPaused: null })
    if (kind === 'otherDevice' || kind === 'tooOld' || (kind === 'reset' && status.getState().autoPaused === null)) working()
  }

  let answeredAt: number | null = null
  const answered = (): void => void (answeredAt = deps.nowMs())
  /** The revision the player was last asked about, so that the same one opens no second window in this run. */
  let askedFor: number | null = null

  /** Another device uploaded: nothing is replaced until the player chooses. The window opens once for each revision. */
  function offer(remote: OnlineMeta): void {
    set({ conflict: remote })
    stop('otherDevice', true)
    if (askedFor === remote.revision) return
    askedFor = remote.revision
    set({ offer: { remote, local: saveSummary(deps.getState()) } })
  }

  /** A failed call: one status line, and a sign-out when the server no longer knows the session. */
  function failed(error: OnlineError, what: string): string {
    const now = deps.nowMs()
    const last = status.getState().lastUploadAtMs
    const reason = reasonOf(error)
    deps.log(`${what} failed (${error.kind}): ${error.message}`)
    const lead = what === 'online save' ? `Last online save ${last === null ? 'none yet' : clockText(last)} — ${clockText(now)}` : `${clockText(now)} ${what}`
    if (error.kind === 'expired' && status.getState().signedIn !== null) {
      stop('signedOut')
      set({ signedIn: null, offer: null, conflict: null, autoPaused: null })
    }
    set({ statusLine: `${lead} failed: ${reason}` })
    return `The ${what} did not work: ${reason}.`
  }

  /** The same game would be refused again: automatic upload pauses until an upload or a load works. */
  function stopped(kind: UploadStop, detail: string): UploadOutcome {
    failed({ kind, message: detail }, 'online save')
    // A game that would not load again is not saved on the device either, and that has its own message.
    stop(kind, kind === 'unloadable')
    set({ autoPaused: `Automatic online save is paused. ${UPLOAD_STOPS[kind]}` })
    return { kind: 'failed', message: UPLOAD_STOPS[kind] }
  }

  /**
   * Refused because the last upload was accepted a moment ago. The online save is good and only a little old: no
   * error, no pause. The newer game goes up in one more try after the wait, unless this was that try (then the
   * next ordinary upload does it) or the player was replacing another device's save (only they decide that).
   *
   * It also ends a pause of automatic upload: the app has just seen that the game loads, and the server says "too
   * soon" only after the size, the format and the revision were right, so whatever paused it is over.
   */
  function tooSoon(error: OnlineError, lastTry: boolean, replacing: boolean): UploadOutcome {
    const waitMs = error.retryAfterMs ?? UPLOAD_PAUSE_MS
    deps.log(`online save: too soon after the last one, ${waitMs} ms left`)
    if (!replacing) {
      const { remote } = status.getState()
      set({ autoPaused: null })
      working()
      // Also takes away the line of an upload whose answer was lost, once it is known to have arrived.
      if (remote !== null) set({ statusLine: `Saved online at ${clockText(Date.parse(remote.updatedAt))}.` })
      if (!lastTry) retryAfter(waitMs + RETRY_MARGIN_MS, true)
    }
    return { kind: 'tooSoon', message: tooSoonText(waitMs) }
  }

  async function succeeded(revision: number, uploadedAtMs: number, summary: SaveSummary): Promise<UploadOutcome> {
    callOffRetry()
    answered()
    working()
    // If this write fails, the fingerprint written before the upload stays, so the next start still knows the
    // revision for this device's own (`adoptOwnUpload`) instead of offering it as another device's (review L6).
    const written = await local.setOnlineLink({ account: account()!, baseRevision: revision, unanswered: null })
    if (isFailedWrite(written)) deps.log(`online save: revision ${revision} uploaded, but the local link was not written`)
    set({
      lastUploadAtMs: uploadedAtMs,
      remote: {
        revision,
        updatedAt: new Date(uploadedAtMs).toISOString(),
        device: deps.device,
        appVersion: deps.appVersion,
        saveVersion: deps.appSaveVersion,
        summary
      },
      autoPaused: null,
      offer: null,
      conflict: null,
      syncedAtMs: uploadedAtMs,
      statusLine: `Saved online at ${clockText(uploadedAtMs)}.`
    })
    return { kind: 'uploaded', revision }
  }

  /**
   * True when the online save is this device's own last upload whose answer never came (its text matches the
   * fingerprint kept before sending): the device then descends from that revision, and the fingerprint is cleared.
   */
  async function adoptOwnUpload(row: { save: string; meta: OnlineMeta }): Promise<boolean> {
    const own = link()
    if (own === null || !pendingList(own.unanswered).includes(fingerprint(row.save))) return false
    deps.log(`an unanswered upload had arrived as revision ${row.meta.revision}`)
    await local.setOnlineLink({ account: own.account, baseRevision: row.meta.revision, unanswered: null })
    set({ lastUploadAtMs: Date.parse(row.meta.updatedAt), syncedAtMs: Date.parse(row.meta.updatedAt), conflict: null, offer: null, autoPaused: null })
    working()
    return true
  }

  async function upload(trigger: 'auto' | 'manualSave', force?: { overwriteRevision: number }, lastTry = false): Promise<UploadOutcome> {
    if (backend === null) return { kind: 'failed', message: NOT_SET_UP }
    const held = deps.heldBy()
    if (held !== null) return { kind: 'failed', message: held }
    if (account() === null) return { kind: 'failed', message: failed({ kind: 'expired', message: 'not signed in' }, 'online save') }
    let expected = force?.overwriteRevision ?? baseRevision()
    let replacing = force !== undefined
    // At most: the first try, one retry after an answer that never came, one after "no online save any more".
    for (let attempt = 0; attempt < 3; attempt++) {
      const state = deps.getState()
      const text = serializeSave(state)
      // The check the local save makes before it writes (`save-file.ts`): a game that would not load again must
      // not replace the good one online, nor push the good copies out of its history.
      const check = parseSave(text, undefined, getGameData())
      if ('error' in check) return stopped('unloadable', `${check.error}: ${check.detail}`)
      const summary = saveSummary(state)
      // Kept with the save BEFORE sending: if the answer is lost, the app is closed or killed while it waits, or a
      // 5xx comes after the server committed, the next try or the next start can tell this upload from another
      // device's (review M3). Cleared when the upload's answer arrives.
      const pending = withPending(link()?.unanswered ?? null, fingerprint(text))
      if (pending !== (link()?.unanswered ?? null)) await local.setOnlineLink({ account: account()!, baseRevision: baseRevision(), unanswered: pending })
      const result = await backend.uploadSave(
        { save: text, saveVersion: deps.appSaveVersion, gameClockMs: state.clockMs, device: deps.device, appVersion: deps.appVersion, summary },
        expected
      )
      if (result.ok) return succeeded(result.value.revision, deps.nowMs(), summary)
      const { error } = result
      // The server says these only after it compared the revisions.
      if (error.kind === 'older_format' || error.kind === 'conflict' || error.kind === 'upload_too_soon') answered()
      if (error.kind === 'older_format') {
        stop('tooOld')
        set({ statusLine: UPDATE_FIRST, ...(trigger === 'auto' && { autoPaused: `Automatic online save is paused. ${UPDATE_FIRST}` }) })
        return { kind: 'failed', message: UPDATE_FIRST }
      }
      if (error.kind === 'upload_too_soon') return tooSoon(error, lastTry, replacing)
      if (isUploadStop(error.kind)) return stopped(error.kind, error.message)
      if (error.kind !== 'conflict') return { kind: 'failed', message: failed(error, 'online save') }

      // Refused: the online save is not the one expected. Look at it and decide again.
      const fresh = await backend.getSave()
      if (!fresh.ok) return { kind: 'failed', message: failed(fresh.error, 'online save') }
      const row = fresh.value.row
      set({ remote: row?.meta ?? null })
      if (row !== null && (await adoptOwnUpload(row))) {
        // An earlier upload whose answer was lost did arrive: that revision is ours. Upload what is new since. That
        // replaces nobody else's save, and no reason for a pause is left: the game loaded, and the server looked at
        // its size before it said `conflict`. A new reason found by the next request pauses again.
        expected = row.meta.revision
        replacing = false
        set({ autoPaused: null })
        continue
      }
      const decision = decideSync({ baseRevision: baseRevision(), remote: row?.meta ?? null, appSaveVersion: deps.appSaveVersion, trigger })
      if (decision === 'upload') {
        expected = row?.meta.revision ?? null
        continue
      }
      if (decision === 'warnBeforeOverwrite' && row !== null) {
        // The caller asks about this revision now: no second window for it.
        askedFor = row.meta.revision
        stop('otherDevice', true)
        set({ conflict: row.meta, offer: null })
        return { kind: 'confirmOverwrite', remote: row.meta }
      }
      if (decision === 'blockedNewerFormat') {
        stop('tooOld')
        set({ statusLine: UPDATE_FIRST })
        return { kind: 'failed', message: UPDATE_FIRST }
      }
      // pauseAuto: another device uploaded (or a newer format). Nothing is overwritten until the player chooses.
      const banner = row === null ? 'Automatic online save is paused.' : row.meta.saveVersion > deps.appSaveVersion ? `Automatic online save is paused. ${UPDATE_FIRST}` : pausedText(row.meta, deps.nowMs())
      set({ autoPaused: banner, statusLine: `${clockText(deps.nowMs())} automatic online save paused.` })
      if (row !== null && row.meta.saveVersion > deps.appSaveVersion) stop('tooOld')
      else if (row !== null) offer(row.meta)
      return { kind: 'failed', message: banner }
    }
    return { kind: 'failed', message: failed({ kind: 'conflict', message: 'the online save kept changing' }, 'online save') }
  }

  async function download(): Promise<DownloadOutcome> {
    if (backend === null) return { kind: 'failed', message: NOT_SET_UP }
    const held = deps.heldBy()
    if (held !== null) return { kind: 'failed', message: held }
    const fresh = await backend.getSave()
    if (!fresh.ok) return { kind: 'failed', message: failed(fresh.error, 'online load') }
    const { row, serverNow } = fresh.value
    answered()
    set({ remote: row?.meta ?? null })
    if (row === null) return { kind: 'failed', message: 'There is no online save yet.' }
    if (account() === null) return { kind: 'failed', message: failed({ kind: 'expired', message: 'not signed in' }, 'online load') }
    const decision = decideSync({ baseRevision: baseRevision(), remote: row.meta, appSaveVersion: deps.appSaveVersion, trigger: 'manualLoad' })
    if (decision === 'blockedNewerFormat') {
      set({ statusLine: UPDATE_FIRST })
      return { kind: 'failed', message: UPDATE_FIRST }
    }
    const parsed = parseSave(row.save, undefined, getGameData())
    if ('error' in parsed) {
      deps.log(`online save refused (${parsed.error}): ${parsed.detail}`)
      const message = parsed.error === 'newerVersion' ? UPDATE_FIRST : 'The online save could not be read, so nothing was changed.'
      set({ statusLine: message })
      return { kind: 'failed', message }
    }
    // Both times come from the server, so a wrong clock on this device cannot invent or lose time.
    const gapMs = Math.max(0, Date.parse(serverNow) - Date.parse(row.meta.updatedAt))
    const replaced = await local.replaceWithOnline(parsed.state, { account: account()!, baseRevision: row.meta.revision, unanswered: null }, gapMs)
    if (!replaced.ok) {
      set({ statusLine: replaced.message })
      return { kind: 'failed', message: replaced.message }
    }
    callOffRetry()
    working()
    deps.catchUp(gapMs)
    set({ autoPaused: null, offer: null, conflict: null, syncedAtMs: deps.nowMs(), statusLine: `Loaded the online save from ${madeOn(row.meta, deps.nowMs())}.` })
    return { kind: 'loaded', gapMs }
  }

  /**
   * Looks at the online save and offers it when it is not the one this device descends from. The save itself is asked
   * for only when an upload of this device is unanswered: its text tells whether the online save is that upload.
   */
  async function lookAt(): Promise<LookResult> {
    if (backend === null || status.getState().signedIn === null) return 'notNow'
    const owes = (link()?.unanswered ?? null) !== null
    const fresh = owes ? await backend.getSave() : await backend.getMeta()
    if (!fresh.ok) {
      failed(fresh.error, 'online check')
      return fresh.error.kind === 'expired' ? 'notNow' : 'noAnswer'
    }
    answered()
    const whole = fresh.value !== null && 'row' in fresh.value ? fresh.value : null
    const meta = whole === null ? (fresh.value as OnlineMeta | null) : (whole.row?.meta ?? null)
    set({ remote: meta })
    // This device's own upload whose answer never came (closed, killed, a 5xx after the commit) is not "newer".
    if (whole?.row != null) await adoptOwnUpload(whole.row)
    const decision = decideSync({ baseRevision: baseRevision(), remote: meta, appSaveVersion: deps.appSaveVersion, trigger: 'start' })
    if (decision === 'offerDownload' && meta !== null) offer(meta)
    if (meta !== null && meta.revision === baseRevision()) set({ syncedAtMs: deps.nowMs() })
    // In step again, or there is no online save any more: nothing is left to choose, and automatic upload goes on.
    if ((meta === null || meta.revision === baseRevision()) && status.getState().conflict !== null) set({ conflict: null, offer: null, autoPaused: null })
    // An upload was sent from this device and never accepted (too soon, no network), and the app was closed before it
    // could try again: the newer game is here, so it goes up now, or as soon as the online save is old enough.
    if (whole?.row != null && decision === 'nothing' && (link()?.unanswered ?? null) !== null) {
      const ageMs = Math.max(0, Date.parse(whole.serverNow) - Date.parse(whole.row.meta.updatedAt))
      // The pause may be set longer than the app expects: if this try is refused, one more follows when the server said.
      retryAfter(Math.max(0, UPLOAD_PAUSE_MS - ageMs) + RETRY_MARGIN_MS, false)
    }
    if (decision === 'nothing') lookedFine()
    if (decision === 'blockedNewerFormat') {
      stop('tooOld')
      set({ statusLine: UPDATE_FIRST, autoPaused: `Automatic online save is paused. ${UPDATE_FIRST}` })
    }
    return 'answered'
  }

  /** `lookAt` for a running app: first the revision alone, and nothing more while it is the one this app knows. */
  async function lookAtRevision(): Promise<LookResult> {
    if (backend === null || status.getState().signedIn === null) return 'notNow'
    const fresh = await backend.getRevision()
    if (!fresh.ok) {
      failed(fresh.error, 'online check')
      return fresh.error.kind === 'expired' ? 'notNow' : 'noAnswer'
    }
    answered()
    const { remote, conflict } = status.getState()
    if (fresh.value !== null && fresh.value === baseRevision() && conflict === null) {
      set({ syncedAtMs: deps.nowMs() })
      lookedFine()
      return 'answered'
    }
    // The player knows about this one already (asked at the start, by a refused upload or in More).
    if (fresh.value !== null && fresh.value === askedFor && fresh.value === conflict?.revision) return 'answered'
    if (fresh.value === null && remote === null) {
      lookedFine()
      return 'answered'
    }
    return lookAt()
  }

  async function check(look = lookAt): Promise<LookResult> {
    const result = await look()
    deps.looked?.(result)
    return result
  }

  /** Runs an action with the buttons off; `doing` names it for the state line. */
  const busy = <T>(doing: OnlineDoing, work: () => Promise<T>): Promise<T> =>
    inTurn(async () => {
      set({ busy: true, doing })
      try {
        return await work()
      } finally {
        set({ busy: false, doing: null })
      }
    })

  return {
    status,

    async init() {
      if (backend === null) return 'notNow'
      kept = await readOnlineMemory(deps.memory)
      set({ stop: kept.stop })
      const session = await backend.session()
      set({ signedIn: session })
      if (session !== null) keep({ account: session.userId, ...((kept.stop?.kind === 'signedOut' || (kept.account !== null && kept.account !== session.userId)) && { stop: null }) })
      // The server ended the session while the app was closed, or just before it was: nobody has signed out here.
      else if (kept.account !== null) stop('signedOut')
      // Not signed in by choice: nothing else can be wrong with online saving.
      else if (kept.stop?.kind !== 'signedOut') working()
      return session === null ? 'notNow' : inTurn(() => check())
    },

    signIn: (email, password, stay = true) =>
      busy('signingIn', async (): Promise<Done> => {
        if (backend === null) return { ok: false, message: NOT_SET_UP }
        await backend.setRememberSession?.(stay)
        const result = await backend.signIn(email.trim(), password)
        if (!result.ok) {
          const message = result.error.kind === 'wrongLogin' ? 'Wrong email or password.' : `Could not sign in: ${reasonOf(result.error)}.`
          deps.log(`sign-in failed (${result.error.kind}): ${result.error.message}`)
          set({ statusLine: message })
          return { ok: false, message }
        }
        askedFor = null
        keep({ account: stay ? result.value.userId : null, stop: null })
        set({ signedIn: result.value, autoPaused: null, conflict: null, syncedAtMs: null, statusLine: `Signed in as ${result.value.email}.` })
        await check()
        return { ok: true }
      }),

    signUp: (email, password, stay = true) =>
      busy('signingUp', async (): Promise<Done & { confirmEmail?: boolean }> => {
        if (backend === null) return { ok: false, message: NOT_SET_UP }
        await backend.setRememberSession?.(stay)
        const result = await backend.signUp(email.trim(), password)
        if (!result.ok) {
          const message = result.error.kind === 'refused' ? result.error.message : `Could not make the account: ${reasonOf(result.error)}.`
          deps.log(`sign-up failed (${result.error.kind}): ${result.error.message}`)
          set({ statusLine: message })
          return { ok: false, message }
        }
        if (result.value.kind === 'confirmEmail') {
          set({ statusLine: 'Account made. Open the link in the email the server sent you, then sign in here.' })
          return { ok: true, confirmEmail: true }
        }
        const session = result.value.session
        askedFor = null
        keep({ account: stay ? session.userId : null, stop: null })
        set({ signedIn: session, autoPaused: null, conflict: null, syncedAtMs: null, statusLine: `Account made. Signed in as ${session.email}.` })
        await check()
        // A new account has no online save: put this device's game there now (nothing can be replaced by it).
        const now = status.getState()
        if (now.signedIn !== null && now.remote === null && now.conflict === null && deps.heldBy() === null) await upload('manualSave')
        return { ok: true }
      }),

    signOut: () =>
      busy('signingOut', async () => {
        callOffRetry()
        keep({ account: null, stop: null })
        await backend?.signOut()
        set({ signedIn: null, offer: null, autoPaused: null, conflict: null, syncedAtMs: null, remote: null, statusLine: 'Signed out. The game on this device is unchanged.' })
      }),

    hardResetLocal: () => busy('resetting', async () => {
      if (local.hardReset === undefined) return { ok: false, message: 'Local reset is unavailable.' }
      const result = await local.hardReset()
      // The save it does not descend from any more is no other device's: no window comes up for it in this run.
      if (result.ok) askedFor = status.getState().remote?.revision ?? null
      if (result.ok && status.getState().signedIn !== null) stop('reset', true)
      if (result.ok) set({ autoPaused: 'Automatic online save is paused after a local reset. Load online or confirm Save online to resume.', offer: null, conflict: null, syncedAtMs: null })
      return result
    }),

    uploadNow: (force) => busy('saving', () => upload('manualSave', force)),
    downloadNow: () => busy('loading', download),

    autoUpload: () =>
      inTurn(async () => {
        const now = status.getState()
        if (backend === null || now.signedIn === null || now.autoPaused !== null || retry !== null) return
        // Known to be another device's: the whole game would only be sent to be refused.
        if (now.conflict !== null && now.conflict.revision !== baseRevision()) return set({ autoPaused: pausedText(now.conflict, deps.nowMs()) })
        // A game being loaded or caught up is behind the clock: it waits for the next interval.
        if (deps.heldBy() !== null) return
        await upload('auto')
      }),

    checkOnStart: () => inTurn(() => check()),
    lookAgain: () => inTurn(() => check(lookAtRevision)),
    answeredAtMs: () => answeredAt,

    offerOpened() {
      const { offer: open } = status.getState()
      if (open !== null) set({ offer: { remote: open.remote, local: saveSummary(deps.getState()) } })
    },

    stopTold() {
      if (kept.stop !== null) keep({ stop: { ...kept.stop, told: true } })
    },

    staySignedOut() {
      if (kept.stop?.kind === 'signedOut') keep({ account: null, stop: null })
    },

    dismissOffer() {
      set({ offer: null })
    }
  }
}
