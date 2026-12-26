import type { OnlineMeta } from './sync-decision.ts'
import type { GetSaveResult, OnlineBackend, OnlineError, OnlineResult, RemoteSave, ServerRates, SessionInfo, SignUpResult, UploadParams } from './backend.ts'

/**
 * For tests only: an online save server in memory that behaves like `ragnarok_upload_save` / `ragnarok_get_save` in the migration
 * (revision check, older-format check, one row per account), with knobs to make requests fail.
 *
 * - `failNext(kind)`: the next request of any client fails with that kind and does nothing on the server.
 * - `dropNextResponse(kind?)`: the next request IS carried out on the server but its answer is lost (`offline`), like a
 *   network drop after the server committed; or comes back as `kind` (a 5xx after the commit: `other`, `paused`).
 * - `hangNextResponse()`: the next request IS carried out on the server and never answers (the app was killed while
 *   it waited).
 * - `paused`: every request fails with `paused` while true (the free project went to sleep).
 * - `expireSessions()`: every signed-in client is signed out by the server (the next call says `expired`).
 * - Each sign-in is a session of its own. A client's `signOut` ends that one, as the app asks the real server to;
 *   `signOutEverywhere(email)` ends all of the account, as the app up to 0.3.0 does when it signs out. (The real server
 *   lets an ended session work until its access token runs out, up to an hour: `http-stand-in.ts`.)
 * - `put(email, row)`: sets the online save directly, as another device or an older/newer app would have.
 * - `rates`: the `ragnarok_game_settings` row (null: missing); `setRates` changes it as the owner's dashboard edit would
 *   (a new `updated_at` from the server clock).
 * - `maxSaveBytes`, `maxSaves`: the database's limits (`ragnarok_upload_save`); `maxSaves` counts only against an
 *   account with no online save yet. Tests lower them.
 * - `minMsBetweenUploads`: the database's pause between two uploads of one account, measured by `nowMs`. 0 here (tests
 *   that are not about it upload in a row); the real one is 60 s.
 * - `signUps`: 'open' (sign in at once), 'confirmEmail' (an email must be confirmed first) or 'closed'.
 */
export interface FakeOnlineServer {
  /** The server's clock (ISO text comes from it). */
  nowMs: number
  paused: boolean
  /** Every request so far, by name, in order. */
  requests: string[]
  accounts: Map<string, string>
  rows: Map<string, RemoteSave>
  rates: ServerRates | null
  signUps: 'open' | 'confirmEmail' | 'closed'
  maxSaveBytes: number
  maxSaves: number
  minMsBetweenUploads: number
  setRates(expRate: number, dropRate: number): void
  failNext(kind: OnlineError['kind']): void
  dropNextResponse(kind?: OnlineError['kind']): void
  hangNextResponse(): void
  expireSessions(): void
  signOutEverywhere(email: string): void
  put(email: string, row: { save: string; saveVersion: number; revision: number; updatedAtMs: number; device?: string }): void
  /** A device's view of the server: its own session. `signedInAs` starts it signed in. */
  client(options?: { signedInAs?: string }): OnlineBackend
}

export function createFakeOnlineServer(options: { accounts?: Record<string, string>; nowMs?: number } = {}): FakeOnlineServer {
  let failure: OnlineError['kind'] | 'drop' | 'hang' | null = null
  let dropAs: OnlineError['kind'] = 'offline'
  const sessions = new Map<number, string>()
  let lastSession = 0
  // One revision counter for every row, like the database's `ragnarok_saves_revision_seq`: a revision is never reused.
  let lastRevision = 0
  const userIdOf = (email: string): string => `user-${email}`

  const server: FakeOnlineServer = {
    nowMs: options.nowMs ?? Date.UTC(2026, 10, 20, 14, 0),
    paused: false,
    requests: [],
    accounts: new Map(Object.entries(options.accounts ?? { 'owner@example.com': 'right password' })),
    rows: new Map(),
    rates: { expRate: 100, dropRate: 100, updatedAt: '2026-11-20T00:00:00+00:00' },
    signUps: 'open',
    maxSaveBytes: 2_000_000,
    maxSaves: 10,
    minMsBetweenUploads: 0,
    setRates(expRate, dropRate) {
      server.rates = { expRate, dropRate, updatedAt: new Date(server.nowMs).toISOString() }
    },
    failNext(kind) {
      failure = kind
    },
    dropNextResponse(kind = 'offline') {
      failure = 'drop'
      dropAs = kind
    },
    hangNextResponse() {
      failure = 'hang'
    },
    expireSessions() {
      sessions.clear()
    },
    signOutEverywhere(email) {
      for (const [id, owner] of [...sessions]) if (owner === email) sessions.delete(id)
    },
    put(email, row) {
      lastRevision = Math.max(lastRevision, row.revision)
      server.rows.set(email, {
        save: row.save,
        gameClockMs: 0,
        meta: {
          revision: row.revision,
          updatedAt: new Date(row.updatedAtMs).toISOString(),
          device: row.device ?? 'exe',
          appVersion: '1.0.0',
          saveVersion: row.saveVersion,
          summary: { gameClockMs: 0, characters: 0, totalBaseLevels: 0, zeny: 0 }
        }
      })
    },
    client(clientOptions = {}) {
      const begin = (email: string): { email: string; id: number } => {
        sessions.set(++lastSession, email)
        return { email, id: lastSession }
      }
      let session = clientOptions.signedInAs === undefined ? null : begin(clientOptions.signedInAs)

      /** Runs one request through the knobs. `work` is the server's side; it runs unless the request fails first. */
      async function call<T>(name: string, needsSession: boolean, work: (email: string | null) => OnlineResult<T>): Promise<OnlineResult<T>> {
        server.requests.push(name)
        const failing = failure
        failure = null
        if (server.paused) return { ok: false, error: { kind: 'paused', message: 'HTTP 540' } }
        if (failing !== null && failing !== 'drop' && failing !== 'hang') return { ok: false, error: { kind: failing, message: `fake ${failing}` } }
        if (needsSession && (session === null || !sessions.has(session.id))) {
          session = null
          return { ok: false, error: { kind: 'expired', message: 'JWT expired' } }
        }
        const result = work(session?.email ?? null)
        if (failing === 'drop') return { ok: false, error: { kind: dropAs, message: dropAs === 'offline' ? 'the connection dropped' : `fake ${dropAs} after the commit` } }
        if (failing === 'hang') return new Promise<OnlineResult<T>>(() => {})
        return result
      }

      return {
        signIn: (email, password) =>
          call<SessionInfo>('signIn', false, () => {
            if (server.accounts.get(email) !== password) return { ok: false, error: { kind: 'wrongLogin', message: 'Invalid login credentials' } }
            session = begin(email)
            return { ok: true, value: { email, userId: userIdOf(email) } }
          }),
        signUp: (email, password) =>
          call<SignUpResult>('signUp', false, () => {
            const refused = (message: string): OnlineResult<SignUpResult> => ({ ok: false, error: { kind: 'refused', message } })
            if (server.signUps === 'closed') return refused('New accounts are switched off on the server. Ask the game owner.')
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return refused('That email address does not look right.')
            if (password.length < 6) return refused('The password is too weak: use at least 6 characters.')
            if (server.accounts.has(email)) return refused('An account with this email already exists. Sign in instead.')
            server.accounts.set(email, password)
            if (server.signUps === 'confirmEmail') return { ok: true, value: { kind: 'confirmEmail' } }
            session = begin(email)
            return { ok: true, value: { kind: 'signedIn', session: { email, userId: userIdOf(email) } } }
          }),
        getRates: () => call<ServerRates | null>('getRates', false, () => ({ ok: true, value: server.rates === null ? null : { ...server.rates } })),
        async signOut() {
          if (session !== null) sessions.delete(session.id)
          session = null
        },
        async session() {
          return session === null || !sessions.has(session.id) ? null : { email: session.email, userId: userIdOf(session.email) }
        },
        getSave: () =>
          call<GetSaveResult>('getSave', true, (email) => {
            const row = server.rows.get(email!)
            const serverNow = new Date(server.nowMs).toISOString()
            return { ok: true, value: row === undefined ? { row: null, serverNow: null } : { row: structuredClone(row), serverNow } }
          }),
        getRevision: () => call<number | null>('getRevision', true, (email) => ({ ok: true, value: server.rows.get(email!)?.meta.revision ?? null })),
        getMeta: () => call<OnlineMeta | null>('getMeta', true, (email) => ({ ok: true, value: structuredClone(server.rows.get(email!)?.meta ?? null) })),
        uploadSave: (params: UploadParams, expected) =>
          call<{ revision: number }>('uploadSave', true, (email) => {
            if (new TextEncoder().encode(params.save).length > server.maxSaveBytes) return { ok: false, error: { kind: 'save_too_large', message: 'save_too_large' } }
            const stored = server.rows.get(email!)
            if (stored === undefined) {
              if (expected !== null) return { ok: false, error: { kind: 'conflict', message: 'conflict' } }
              if (server.rows.size >= server.maxSaves) return { ok: false, error: { kind: 'too_many_saves', message: 'too_many_saves' } }
            } else {
              if (params.saveVersion < stored.meta.saveVersion) return { ok: false, error: { kind: 'older_format', message: 'older_format' } }
              if (expected !== stored.meta.revision) return { ok: false, error: { kind: 'conflict', message: 'conflict' } }
              const ageMs = server.nowMs - Date.parse(stored.meta.updatedAt)
              const waitMs = server.minMsBetweenUploads - ageMs
              if (ageMs >= 0 && waitMs > 0) return { ok: false, error: { kind: 'upload_too_soon', message: 'upload_too_soon', retryAfterMs: Math.ceil(waitMs / 1000) * 1000 } }
            }
            lastRevision += 1
            const revision = lastRevision
            server.rows.set(email!, {
              save: params.save,
              gameClockMs: params.gameClockMs,
              meta: {
                revision,
                updatedAt: new Date(server.nowMs).toISOString(),
                device: params.device,
                appVersion: params.appVersion,
                saveVersion: params.saveVersion,
                summary: params.summary
              }
            })
            return { ok: true, value: { revision } }
          })
      }
    }
  }
  return server
}
