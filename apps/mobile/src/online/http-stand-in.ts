import type { OnlineError, OnlineResult } from './backend.ts'
import { createFakeOnlineServer, type FakeOnlineServer } from './fake-backend.ts'
import type { SaveSummary } from './save-summary.ts'

/**
 * For tests and tries on one PC only: the made-up server of `fake-backend.ts` behind the HTTP the app speaks (GoTrue's
 * `/auth/v1`, PostgREST's `/rest/v1`), with GoTrue's rules for sessions:
 * - An access token is good for an hour, whatever happens to its session meanwhile: the database only reads the token.
 * - A refresh token is good once and only while its session lives. Each sign-in is a session of its own.
 * - `POST /logout` ends every session of the account; with `?scope=local` only the one that asks, with
 *   `?scope=others` all the others. (Supabase: "Signing out", scopes `global` - the default -, `local`, `others`.)
 */
export interface HttpStandIn {
  server: FakeOnlineServer
  /** Every request so far: method, path with its query, and the size of its answer. */
  log: { method: string; path: string; bytes: number }[]
  /** While true no request gets an answer. */
  offline: boolean
  /** One request: its path with the query, the bearer token, the body as read from JSON. */
  answer(method: string, path: string, token: string | null, body: unknown): Promise<HttpAnswer>
  /** The same as the app calls it (`SupabaseBackendDeps.fetch`). */
  fetch: typeof fetch
}

export type HttpAnswer = { status: number; body: unknown }

const ACCESS_MS = 3_600_000

export function createHttpStandIn(options: { accounts: Record<string, string>; nowMs?: number }): HttpStandIn {
  const server = createFakeOnlineServer(options)
  const sessions = new Map<string, { email: string; refresh: string }>()
  let lastSession = 0
  let lastRefresh = 0

  const tokenAnswer = (id: string, email: string): HttpAnswer => {
    const refresh = `refresh-${++lastRefresh}`
    sessions.set(id, { email, refresh })
    const expiresAtMs = server.nowMs + ACCESS_MS
    return {
      status: 200,
      body: { access_token: `access|${id}|${email}|${expiresAtMs}`, refresh_token: refresh, expires_in: ACCESS_MS / 1000, expires_at: Math.floor(expiresAtMs / 1000), user: { id: `user-${email}`, email } }
    }
  }
  const readToken = (token: string | null): { id: string; email: string } | null => {
    const [kind, id, email, until] = (token ?? '').split('|')
    return kind === 'access' && id !== undefined && email !== undefined && Number(until) > server.nowMs ? { id, email } : null
  }
  /** The database's refusals as PostgREST gives them. */
  const refusal = (error: OnlineError): HttpAnswer =>
    error.kind === 'paused' ? { status: 540, body: '' } : { status: 400, body: { message: error.kind, ...(error.retryAfterMs !== undefined && { details: String(error.retryAfterMs / 1000) }) } }

  function auth(path: URL, token: string | null, body: Record<string, unknown>): HttpAnswer {
    if (path.pathname === '/auth/v1/logout') {
      const from = readToken(token)
      if (from === null) return { status: 401, body: { error_code: 'bad_jwt' } }
      const scope = path.searchParams.get('scope') ?? 'global'
      for (const [id, session] of [...sessions]) {
        if (session.email === from.email && (scope === 'global' || (scope === 'local') === (id === from.id))) sessions.delete(id)
      }
      return { status: 204, body: null }
    }
    if (path.pathname === '/auth/v1/signup') {
      const [email, password] = [String(body.email), String(body.password)]
      if (server.accounts.has(email)) return { status: 422, body: { error_code: 'user_already_exists' } }
      server.accounts.set(email, password)
      return tokenAnswer(`s${++lastSession}`, email)
    }
    if (path.searchParams.get('grant_type') === 'refresh_token') {
      const found = [...sessions].find(([, session]) => session.refresh === body.refresh_token)
      return found === undefined ? { status: 400, body: { error_code: 'refresh_token_not_found' } } : tokenAnswer(found[0], found[1].email)
    }
    if (server.accounts.get(String(body.email)) !== body.password) return { status: 400, body: { error_code: 'invalid_credentials' } }
    return tokenAnswer(`s${++lastSession}`, String(body.email))
  }

  async function rest(path: URL, token: string | null, body: Record<string, unknown>): Promise<HttpAnswer> {
    if (path.pathname === '/rest/v1/ragnarok_game_settings') {
      const { rates } = server
      return { status: 200, body: rates === null ? [] : [{ exp_rate: rates.expRate, drop_rate: rates.dropRate, updated_at: rates.updatedAt }] }
    }
    const from = readToken(token)
    if (from === null) return { status: 401, body: { code: 'PGRST303', message: 'JWT expired' } }
    const client = server.client({ signedInAs: from.email })
    const give = <T>(result: OnlineResult<T>, shape: (value: T) => unknown): HttpAnswer => (result.ok ? { status: 200, body: shape(result.value) } : refusal(result.error))
    if (path.pathname === '/rest/v1/ragnarok_saves') {
      const columns = (path.searchParams.get('select') ?? '').split(',')
      return give(await client.getMeta(), (meta) => {
        if (meta === null) return []
        const row: Record<string, unknown> = { revision: meta.revision, updated_at: meta.updatedAt, device: meta.device, app_version: meta.appVersion, save_version: meta.saveVersion, summary: meta.summary }
        return [Object.fromEntries(columns.map((name) => [name, row[name]]))]
      })
    }
    if (path.pathname === '/rest/v1/rpc/ragnarok_get_save') {
      return give(await client.getSave(), ({ row, serverNow }) =>
        row === null
          ? []
          : [{ save: row.save, save_version: row.meta.saveVersion, game_clock_ms: row.gameClockMs, device: row.meta.device, app_version: row.meta.appVersion, summary: row.meta.summary, revision: row.meta.revision, updated_at: row.meta.updatedAt, server_now: serverNow }]
      )
    }
    if (path.pathname === '/rest/v1/rpc/ragnarok_upload_save') {
      const params = {
        save: String(body.p_save),
        saveVersion: Number(body.p_save_version),
        gameClockMs: Number(body.p_game_clock_ms),
        device: String(body.p_device),
        appVersion: String(body.p_app_version),
        summary: body.p_summary as SaveSummary
      }
      return give(await client.uploadSave(params, body.p_expected_revision === null ? null : Number(body.p_expected_revision)), ({ revision }) => revision)
    }
    return { status: 404, body: { message: `no ${path.pathname}` } }
  }

  const standIn: HttpStandIn = {
    server,
    log: [],
    offline: false,
    async answer(method, path, token, body) {
      const url = new URL(path, 'http://stand-in.invalid')
      const fields = (body ?? {}) as Record<string, unknown>
      const answer = url.pathname.startsWith('/auth/') ? auth(url, token, fields) : await rest(url, token, fields)
      standIn.log.push({ method, path, bytes: JSON.stringify(answer.body ?? '').length })
      return answer
    },
    fetch: async (input, init) => {
      if (standIn.offline) throw new TypeError('Failed to fetch')
      const url = new URL(String(input))
      const headers = init?.headers as Record<string, string>
      const token = headers.Authorization?.replace('Bearer ', '') ?? null
      const { status, body } = await standIn.answer(init?.method ?? 'GET', url.pathname + url.search, token, init?.body == null ? null : JSON.parse(String(init.body)))
      return new Response(status === 204 ? null : JSON.stringify(body), { status })
    }
  }
  return standIn
}
