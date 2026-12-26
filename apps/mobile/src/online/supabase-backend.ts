import type { GetSaveResult, OnlineBackend, OnlineError, OnlineResult, RemoteSave, SessionInfo, UploadParams } from './backend.ts'
import { UPLOAD_PAUSE_MS } from './online-messages.ts'
import type { SaveSummary } from './save-summary.ts'
import type { OnlineMeta } from './sync-decision.ts'
import type { SessionStore } from './session-store.ts'

/**
 * The online save on Supabase, spoken to with plain `fetch` (no client library): GoTrue for signing in
 * (`/auth/v1/token`) and PostgREST for the two database functions (`/rest/v1/rpc/ragnarok_get_save`, `ragnarok_upload_save`)
 * and for the player's own row without the save in it (`/rest/v1/ragnarok_saves?select=revision`).
 * See `supabase/migrations/*_saves.sql` for the functions and `docs/online-save.md` for the project.
 */
export interface SupabaseBackendDeps {
  /** The project URL, `https://<ref>.supabase.co` (from app.json `extra.supabaseUrl`). */
  url: string
  /** The publishable (anon) key (from app.json `extra.supabaseAnonKey`). Not a secret. */
  anonKey: string
  fetch: typeof fetch
  sessionStore: SessionStore
  /** The wall clock, for the session's expiry only. */
  nowMs(): number
  /** A request with no answer after this long counts as `offline`. Default 30 s. */
  timeoutMs?: number
}

/** The session as kept on the device. */
type StoredSession = { accessToken: string; refreshToken: string; expiresAtMs: number; email: string; userId: string }

/** Renew the access token when it has less than this left. */
const REFRESH_MARGIN_MS = 60_000

type Answer = { status: number; body: unknown }

const err = (kind: OnlineError['kind'], message: string): { ok: false; error: OnlineError } => ({ ok: false, error: { kind, message } })

const field = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>)[name] : undefined
const textField = (body: unknown, name: string): string | null => {
  const value = field(body, name)
  return typeof value === 'string' ? value : null
}

/** A paused free project answers 540 (its own code) or 503 while it is down. */
const isPaused = (status: number): boolean => status === 540 || status === 503

/** The server's own words about an error, for the log line and the "other" message. */
function describe(answer: Answer): string {
  const words =
    textField(answer.body, 'message') ??
    textField(answer.body, 'error_description') ??
    textField(answer.body, 'msg') ??
    textField(answer.body, 'error') ??
    (typeof answer.body === 'string' && answer.body.length > 0 ? answer.body.slice(0, 200) : null)
  return words === null ? `HTTP ${answer.status}` : `HTTP ${answer.status}: ${words}`
}

/** True when the 401/403 means "the token ran out or is no good" rather than "not allowed". */
function isTokenProblem(answer: Answer): boolean {
  if (answer.status === 401) return true
  const code = textField(answer.body, 'code')
  const message = (textField(answer.body, 'message') ?? '').toLowerCase()
  return code === 'PGRST301' || code === 'PGRST303' || message.includes('jwt expired')
}

const num = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

function readSummary(value: unknown): SaveSummary {
  return {
    gameClockMs: num(field(value, 'gameClockMs')) ?? 0,
    characters: num(field(value, 'characters')) ?? 0,
    totalBaseLevels: num(field(value, 'totalBaseLevels')) ?? 0,
    zeny: num(field(value, 'zeny')) ?? 0
  }
}

/** The columns `readMeta` reads: everything that describes the save, never the save itself. */
const META_COLUMNS = 'revision,updated_at,device,app_version,save_version,summary'

/** What a row says about its save, checked field by field; null when it is not such a row. */
function readMeta(row: unknown): OnlineMeta | null {
  const saveVersion = num(field(row, 'save_version'))
  const revision = num(field(row, 'revision'))
  const updatedAt = textField(row, 'updated_at')
  if (saveVersion === null || revision === null || updatedAt === null) return null
  return {
    revision,
    updatedAt,
    device: textField(row, 'device') ?? 'unknown',
    appVersion: textField(row, 'app_version') ?? 'unknown',
    saveVersion,
    summary: readSummary(field(row, 'summary'))
  }
}

/** One row of `ragnarok_get_save()`, checked field by field; null when it is not one. */
function readRow(row: unknown): { save: RemoteSave; serverNow: string } | null {
  const save = textField(row, 'save')
  const gameClockMs = num(field(row, 'game_clock_ms'))
  const serverNow = textField(row, 'server_now')
  const meta = readMeta(row)
  if (save === null || gameClockMs === null || meta === null || serverNow === null) return null
  return { save: { save, gameClockMs, meta }, serverNow }
}

function readStored(text: string | null): StoredSession | null {
  if (text === null) return null
  try {
    const raw: unknown = JSON.parse(text)
    const accessToken = textField(raw, 'accessToken')
    const refreshToken = textField(raw, 'refreshToken')
    const expiresAtMs = num(field(raw, 'expiresAtMs'))
    const email = textField(raw, 'email')
    const userId = textField(raw, 'userId')
    if (accessToken === null || refreshToken === null || expiresAtMs === null || email === null || userId === null) return null
    return { accessToken, refreshToken, expiresAtMs, email, userId }
  } catch {
    return null
  }
}

export function createSupabaseBackend(deps: SupabaseBackendDeps): OnlineBackend {
  const base = deps.url.replace(/\/+$/, '')
  const timeoutMs = deps.timeoutMs ?? 30_000
  let current: StoredSession | null = null
  let loaded = false
  // One renewal at a time: two calls that both find the token old share the same refresh.
  let refreshing: Promise<OnlineResult<StoredSession>> | null = null

  async function load(): Promise<StoredSession | null> {
    if (!loaded) {
      loaded = true
      current = readStored(await deps.sessionStore.read().catch(() => null))
    }
    return current
  }

  async function keep(session: StoredSession | null): Promise<void> {
    current = session
    loaded = true
    try {
      if (session === null) await deps.sessionStore.remove()
      else await deps.sessionStore.write(JSON.stringify(session))
    } catch {
      // The session still works for this run; it will be asked for again next time.
    }
  }

  /** One request. Resolves with the status and the parsed body, or with `offline` when no answer came. */
  async function request(path: string, init: { body?: unknown; token?: string; method?: 'GET' | 'POST' }): Promise<OnlineResult<Answer>> {
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timer = controller === null ? null : setTimeout(() => controller.abort(), timeoutMs)
    try {
      const headers: Record<string, string> = { apikey: deps.anonKey, Accept: 'application/json' }
      if (init.method !== 'GET') headers['Content-Type'] = 'application/json'
      headers.Authorization = `Bearer ${init.token ?? deps.anonKey}`
      const response = await deps.fetch(`${base}${path}`, {
        method: init.method ?? 'POST',
        headers,
        ...(init.method !== 'GET' && { body: JSON.stringify(init.body ?? {}) }),
        ...(controller !== null && { signal: controller.signal })
      })
      const text = await response.text()
      let body: unknown = text
      try {
        body = text.length > 0 ? JSON.parse(text) : null
      } catch {
        // Not JSON (a proxy's error page): kept as text for the message.
      }
      return { ok: true, value: { status: response.status, body } }
    } catch (thrown) {
      return err('offline', thrown instanceof Error ? thrown.message : String(thrown))
    } finally {
      if (timer !== null) clearTimeout(timer)
    }
  }

  /** The session from a GoTrue token answer. */
  function sessionFrom(body: unknown, fallbackEmail: string, fallbackUserId: string | null): StoredSession | null {
    const accessToken = textField(body, 'access_token')
    const refreshToken = textField(body, 'refresh_token')
    const userId = textField(field(body, 'user'), 'id') ?? fallbackUserId
    if (accessToken === null || refreshToken === null || userId === null) return null
    const expiresAt = num(field(body, 'expires_at'))
    const expiresIn = num(field(body, 'expires_in')) ?? 3600
    const expiresAtMs = expiresAt !== null ? expiresAt * 1000 : deps.nowMs() + expiresIn * 1000
    const email = textField(field(body, 'user'), 'email') ?? fallbackEmail
    return { accessToken, refreshToken, expiresAtMs, email, userId }
  }

  async function refresh(session: StoredSession): Promise<OnlineResult<StoredSession>> {
    const answer = await request('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: session.refreshToken } })
    if (!answer.ok) return answer
    const { status, body } = answer.value
    if (status === 200) {
      const renewed = sessionFrom(body, session.email, session.userId)
      if (renewed === null) return err('other', 'the sign-in server gave an answer this app does not understand')
      await keep(renewed)
      return { ok: true, value: renewed }
    }
    if (isPaused(status)) return err('paused', describe(answer.value))
    if (status === 400 || status === 401 || status === 403) {
      // The refresh token was used up or revoked: the player must sign in again.
      await keep(null)
      return err('expired', describe(answer.value))
    }
    return err('other', describe(answer.value))
  }

  /** A session whose access token is good for at least a minute, renewed if needed. */
  async function freshSession(force = false): Promise<OnlineResult<StoredSession>> {
    const session = await load()
    if (session === null) return err('expired', 'not signed in')
    if (!force && session.expiresAtMs - deps.nowMs() > REFRESH_MARGIN_MS) return { ok: true, value: session }
    refreshing ??= refresh(session).finally(() => {
      refreshing = null
    })
    return refreshing
  }

  /** Calls one database function as the signed-in player. */
  const rpc = (name: 'ragnarok_get_save' | 'ragnarok_upload_save', args: Record<string, unknown>): Promise<OnlineResult<Answer>> => asPlayer(`/rest/v1/rpc/${name}`, { body: args })

  /** One database request as the signed-in player; renews the token once if the server says it ran out. */
  async function asPlayer(path: string, init: { body?: unknown; method?: 'GET' | 'POST' }): Promise<OnlineResult<Answer>> {
    let session = await freshSession()
    if (!session.ok) return session
    let answer = await request(path, { ...init, token: session.value.accessToken })
    if (answer.ok && (answer.value.status === 401 || answer.value.status === 403) && isTokenProblem(answer.value)) {
      session = await freshSession(true)
      if (!session.ok) return session
      answer = await request(path, { ...init, token: session.value.accessToken })
    }
    if (!answer.ok) return answer
    const { status } = answer.value
    if (status >= 200 && status < 300) return answer
    if (isPaused(status)) return err('paused', describe(answer.value))
    if ((status === 401 || status === 403) && isTokenProblem(answer.value)) {
      // Renewed and still refused: the session is no good any more; the player must sign in again.
      await keep(null)
      return err('expired', describe(answer.value))
    }
    // The upload function's own refusals: PostgREST passes the exception text as `message`.
    const message = textField(answer.value.body, 'message')
    if (message === 'conflict') return err('conflict', 'the online save has changed')
    if (message === 'older_format') return err('older_format', 'the online save is in a newer format')
    // 413: refused for its size before it reached the database.
    if (message === 'save_too_large' || status === 413) return err('save_too_large', describe(answer.value))
    if (message === 'too_many_saves') return err('too_many_saves', describe(answer.value))
    if (message === 'upload_too_soon') {
      // The detail is the whole seconds left to wait.
      const seconds = num(field(answer.value.body, 'details'))
      return { ok: false, error: { kind: 'upload_too_soon', message: describe(answer.value), retryAfterMs: seconds !== null && seconds > 0 ? seconds * 1000 : UPLOAD_PAUSE_MS } }
    }
    if (message === 'not_signed_in') {
      await keep(null)
      return err('expired', 'not signed in')
    }
    return err('other', describe(answer.value))
  }

  /** The player's own row of `ragnarok_saves` (row-level security gives no other), read by `read`; null when there is none. */
  async function ownRow<T>(columns: string, read: (row: unknown) => T | null): Promise<OnlineResult<T | null>> {
    const answer = await asPlayer(`/rest/v1/ragnarok_saves?select=${columns}`, { method: 'GET' })
    if (!answer.ok) return answer
    const rows = answer.value.body
    if (!Array.isArray(rows)) return err('other', 'the server gave an answer this app does not understand')
    if (rows.length === 0) return { ok: true, value: null }
    const value = read(rows[0])
    return value === null ? err('other', 'the online save lacks a field') : { ok: true, value }
  }

  return {
    setRememberSession: (keep) => deps.sessionStore.setPersistent?.(keep) ?? Promise.resolve(),
    async signIn(email, password) {
      const answer = await request('/auth/v1/token?grant_type=password', { body: { email, password } })
      if (!answer.ok) return answer
      const { status, body } = answer.value
      if (status === 200) {
        const session = sessionFrom(body, email, null)
        if (session === null) return err('other', 'the sign-in server gave an answer this app does not understand')
        await keep(session)
        return { ok: true, value: { email: session.email, userId: session.userId } }
      }
      if (isPaused(status)) return err('paused', describe(answer.value))
      const code = textField(body, 'error_code') ?? textField(body, 'code') ?? textField(body, 'error')
      if (status === 400 && (code === 'invalid_grant' || code === 'invalid_credentials')) return err('wrongLogin', describe(answer.value))
      if (code === 'email_not_confirmed') return err('refused', 'Confirm your email first: open the link in the email the game sent you.')
      if (status === 429) return err('refused', 'Too many tries. Wait a few minutes and try again.')
      return err('other', describe(answer.value))
    },

    async signUp(email, password) {
      const answer = await request('/auth/v1/signup', { body: { email, password } })
      if (!answer.ok) return answer
      const { status, body } = answer.value
      if (status === 200 || status === 201) {
        // Confirmation off: the answer is a session. Confirmation on: only the user, and an email was sent.
        if (textField(body, 'access_token') === null) return { ok: true, value: { kind: 'confirmEmail' } }
        const session = sessionFrom(body, email, null)
        if (session === null) return err('other', 'the sign-up server gave an answer this app does not understand')
        await keep(session)
        return { ok: true, value: { kind: 'signedIn', session: { email: session.email, userId: session.userId } } }
      }
      if (isPaused(status)) return err('paused', describe(answer.value))
      const code = textField(body, 'error_code') ?? textField(body, 'code') ?? ''
      const words = (textField(body, 'msg') ?? textField(body, 'message') ?? textField(body, 'error_description') ?? '').toLowerCase()
      if (code === 'user_already_exists' || code === 'email_exists' || words.includes('already registered')) {
        return err('refused', 'An account with this email already exists. Sign in instead.')
      }
      if (code === 'weak_password' || words.includes('password should')) {
        return err('refused', 'The password is too weak: use at least 6 characters.')
      }
      if (code === 'email_address_invalid' || code === 'validation_failed' || words.includes('invalid format')) {
        return err('refused', 'That email address does not look right.')
      }
      if (code === 'signup_disabled' || code === 'email_provider_disabled' || words.includes('signups not allowed')) {
        return err('refused', 'New accounts are switched off on the server. Ask the game owner.')
      }
      if (status === 429) return err('refused', 'Too many tries. Wait a few minutes and try again.')
      return err('other', describe(answer.value))
    },

    async getRates() {
      // Public: read with the publishable key, signed in or not (RLS lets anon and authenticated select).
      const answer = await request('/rest/v1/ragnarok_game_settings?select=exp_rate,drop_rate,updated_at&id=eq.1', { method: 'GET' })
      if (!answer.ok) return answer
      const { status, body } = answer.value
      if (isPaused(status)) return err('paused', describe(answer.value))
      if (status < 200 || status >= 300) return err('other', describe(answer.value))
      if (!Array.isArray(body)) return err('other', 'the server gave an answer this app does not understand')
      if (body.length === 0) return { ok: true, value: null }
      const expRate = num(field(body[0], 'exp_rate'))
      const dropRate = num(field(body[0], 'drop_rate'))
      const updatedAt = textField(body[0], 'updated_at')
      if (expRate === null || dropRate === null || updatedAt === null) return err('other', 'the rates row lacks a field')
      return { ok: true, value: { expRate, dropRate, updatedAt } }
    },

    async signOut() {
      const session = await load()
      await keep(null)
      // This device's session only (`local`): without a scope the server ends the sessions of all devices.
      // Best effort: the server forgets the refresh token. A failure changes nothing on this device.
      if (session !== null) await request('/auth/v1/logout?scope=local', { body: {}, token: session.accessToken })
    },

    async session(): Promise<SessionInfo | null> {
      const session = await load()
      return session === null ? null : { email: session.email, userId: session.userId }
    },

    async getSave() {
      const answer = await rpc('ragnarok_get_save', {})
      if (!answer.ok) return answer
      const rows = answer.value.body
      if (!Array.isArray(rows)) return err('other', 'the server gave an answer this app does not understand')
      if (rows.length === 0) return { ok: true, value: { row: null, serverNow: null } satisfies GetSaveResult }
      const read = readRow(rows[0])
      if (read === null) return err('other', 'the online save lacks a field')
      return { ok: true, value: { row: read.save, serverNow: read.serverNow } }
    },

    getRevision: () => ownRow('revision', (row) => num(field(row, 'revision'))),
    getMeta: () => ownRow(META_COLUMNS, readMeta),

    async uploadSave(params: UploadParams, expectedRevision) {
      const answer = await rpc('ragnarok_upload_save', {
        p_save: params.save,
        p_save_version: params.saveVersion,
        p_game_clock_ms: params.gameClockMs,
        p_device: params.device,
        p_app_version: params.appVersion,
        p_summary: params.summary,
        p_expected_revision: expectedRevision
      })
      if (!answer.ok) return answer
      const revision = num(answer.value.body)
      if (revision === null) return err('other', 'the server gave no revision')
      return { ok: true, value: { revision } }
    }
  }
}
