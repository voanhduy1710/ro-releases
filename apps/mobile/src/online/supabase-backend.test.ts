import { describe, expect, it } from 'vitest'
import { readOnlineConfig } from './online-config.ts'
import { createMemorySessionStore, rememberingSessionStore } from './session-store.ts'
import { createSupabaseBackend } from './supabase-backend.ts'

const URL_ = 'https://abcdefghijklmnopqrst.supabase.co'
const KEY = 'publishable-test-key'
const NOW = Date.UTC(2026, 10, 20, 14, 0)

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown }
type Reply = { status: number; body?: unknown } | 'network-error'

/** A fetch that never touches the network: answers from `replies` in order and records every call. */
function mockFetch(replies: Reply[]) {
  const calls: Call[] = []
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers: { ...(init?.headers as Record<string, string>) },
      body: init?.body === undefined ? undefined : JSON.parse(String(init.body))
    })
    const reply = replies.shift()
    if (reply === undefined) throw new Error('unexpected request')
    if (reply === 'network-error') throw new TypeError('Failed to fetch')
    const text = reply.body === undefined ? '' : typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body)
    return new Response(text, { status: reply.status })
  }) as typeof fetch
  return { calls, fetchFn }
}

const session = (overrides: Partial<{ accessToken: string; refreshToken: string; expiresAtMs: number; email: string; userId: string }> = {}) =>
  JSON.stringify({ accessToken: 'access-1', refreshToken: 'refresh-1', expiresAtMs: NOW + 3_600_000, email: 'owner@example.com', userId: 'user-1', ...overrides })

function backend(replies: Reply[], stored: string | null = session()) {
  const { calls, fetchFn } = mockFetch(replies)
  const store = createMemorySessionStore(stored)
  const api = createSupabaseBackend({ url: `${URL_}/`, anonKey: KEY, fetch: fetchFn, sessionStore: store, nowMs: () => NOW })
  return { api, calls, store }
}

const tokenAnswer = { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600, expires_at: NOW / 1000 + 3600, user: { id: 'user-1', email: 'owner@example.com' } }

it('an unchecked keep box keeps a working session in memory through refresh without storing it', async () => {
  let now = NOW
  const disk = createMemorySessionStore()
  const { fetchFn } = mockFetch([{ status: 200, body: tokenAnswer }, { status: 200, body: { ...tokenAnswer, expires_at: NOW / 1000 + 7200 } }])
  const api = createSupabaseBackend({ url: URL_, anonKey: KEY, fetch: fetchFn, sessionStore: rememberingSessionStore(disk), nowMs: () => now })
  await api.setRememberSession!(false)
  expect((await api.signIn('owner@example.com', 'test-only')).ok).toBe(true)
  expect(disk.text).toBeNull()
  now += 3_600_000
  expect(await api.session()).toEqual({ email: 'owner@example.com', userId: 'user-1' })
  expect(disk.text).toBeNull()
  const restarted = createSupabaseBackend({ url: URL_, anonKey: KEY, fetch: fetchFn, sessionStore: rememberingSessionStore(disk), nowMs: () => now })
  expect(await restarted.session()).toBeNull()
})
const row = {
  save: 'SAVE-TEXT',
  save_version: 3,
  game_clock_ms: 1234,
  device: 'exe',
  app_version: '1.0.0',
  summary: { gameClockMs: 1234, characters: 2, totalBaseLevels: 30, zeny: 50 },
  revision: 4,
  updated_at: '2026-11-20T13:00:00+00:00',
  server_now: '2026-11-20T14:00:00+00:00'
}
const params = { save: 'S', saveVersion: 3, gameClockMs: 9, device: 'phone', appVersion: '1.0.0', summary: { gameClockMs: 9, characters: 1, totalBaseLevels: 1, zeny: 0 } }

describe('Supabase adapter: request shapes', () => {
  it('signs in with GoTrue password grant and keeps the session', async () => {
    const { api, calls, store } = backend([{ status: 200, body: tokenAnswer }], null)
    expect(await api.signIn('owner@example.com', 'pw')).toEqual({ ok: true, value: { email: 'owner@example.com', userId: 'user-1' } })
    expect(calls[0]).toMatchObject({
      url: `${URL_}/auth/v1/token?grant_type=password`,
      method: 'POST',
      headers: { apikey: KEY, 'Content-Type': 'application/json' },
      body: { email: 'owner@example.com', password: 'pw' }
    })
    expect(JSON.parse(store.text!)).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2', email: 'owner@example.com', userId: 'user-1' })
    expect(await api.session()).toEqual({ email: 'owner@example.com', userId: 'user-1' })
  })

  it('calls ragnarok_get_save with the session token and reads the row', async () => {
    const { api, calls } = backend([{ status: 200, body: [row] }])
    const result = await api.getSave()
    expect(calls[0]).toMatchObject({ url: `${URL_}/rest/v1/rpc/ragnarok_get_save`, method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer access-1' }, body: {} })
    expect(result).toEqual({
      ok: true,
      value: {
        serverNow: row.server_now,
        row: {
          save: 'SAVE-TEXT',
          gameClockMs: 1234,
          meta: { revision: 4, updatedAt: row.updated_at, device: 'exe', appVersion: '1.0.0', saveVersion: 3, summary: row.summary }
        }
      }
    })
  })

  it('ragnarok_get_save with no rows is "no online save"', async () => {
    const { api } = backend([{ status: 200, body: [] }])
    expect(await api.getSave()).toEqual({ ok: true, value: { row: null, serverNow: null } })
  })

  it('asks for the revision alone, and for what describes the save, with a GET on the own row and never the save', async () => {
    const { save: _save, game_clock_ms: _clock, server_now: _now, ...described } = row
    const { api, calls } = backend([{ status: 200, body: [{ revision: 4 }] }, { status: 200, body: [described] }, { status: 200, body: [] }, { status: 200, body: [] }])
    expect(await api.getRevision()).toEqual({ ok: true, value: 4 })
    expect(calls[0]).toMatchObject({ url: `${URL_}/rest/v1/ragnarok_saves?select=revision`, method: 'GET', headers: { apikey: KEY, Authorization: 'Bearer access-1' } })
    expect(calls[0]!.body).toBeUndefined()
    expect(await api.getMeta()).toEqual({
      ok: true,
      value: { revision: 4, updatedAt: row.updated_at, device: 'exe', appVersion: '1.0.0', saveVersion: 3, summary: row.summary }
    })
    const columns = new URL(calls[1]!.url).searchParams.get('select')!.split(',')
    expect(columns).not.toContain('save')
    expect(new Set(columns)).toEqual(new Set(Object.keys(described)))
    expect(await api.getRevision()).toEqual({ ok: true, value: null })
    expect(await api.getMeta()).toEqual({ ok: true, value: null })
  })

  it('a look whose token ran out renews it once; an ended session is expired; a broken answer is no "none"', async () => {
    const renewed = backend([{ status: 401, body: { code: 'PGRST301', message: 'JWT expired' } }, { status: 200, body: tokenAnswer }, { status: 200, body: [{ revision: 4 }] }])
    expect(await renewed.api.getRevision()).toEqual({ ok: true, value: 4 })
    expect(renewed.calls[2]!.headers.Authorization).toBe('Bearer access-2')
    const ended = backend([{ status: 401, body: { message: 'JWT expired' } }, { status: 400, body: { error_code: 'refresh_token_not_found' } }])
    expect(await ended.api.getRevision()).toMatchObject({ ok: false, error: { kind: 'expired' } })
    expect(ended.store.text).toBeNull()
    expect(await backend([{ status: 200, body: [{}] }]).api.getRevision()).toMatchObject({ ok: false, error: { kind: 'other' } })
    expect(await backend([{ status: 200, body: 'hello' }]).api.getMeta()).toMatchObject({ ok: false, error: { kind: 'other' } })
    expect(await backend(['network-error']).api.getRevision()).toMatchObject({ ok: false, error: { kind: 'offline' } })
  })

  it('calls ragnarok_upload_save with every parameter and the expected revision, and reads the new revision', async () => {
    const { api, calls } = backend([{ status: 200, body: 5 }])
    expect(await api.uploadSave(params, 4)).toEqual({ ok: true, value: { revision: 5 } })
    expect(calls[0]).toMatchObject({
      url: `${URL_}/rest/v1/rpc/ragnarok_upload_save`,
      headers: { Authorization: 'Bearer access-1' },
      body: { p_save: 'S', p_save_version: 3, p_game_clock_ms: 9, p_device: 'phone', p_app_version: '1.0.0', p_summary: params.summary, p_expected_revision: 4 }
    })
  })

  it('sends a null expected revision for the first upload', async () => {
    const { api, calls } = backend([{ status: 200, body: '1' }])
    expect(await api.uploadSave(params, null)).toEqual({ ok: true, value: { revision: 1 } })
    expect((calls[0]!.body as Record<string, unknown>).p_expected_revision).toBeNull()
  })

  it('renews an access token about to run out before the call', async () => {
    const { api, calls, store } = backend([{ status: 200, body: tokenAnswer }, { status: 200, body: [] }], session({ expiresAtMs: NOW + 30_000 }))
    expect(await api.getSave()).toMatchObject({ ok: true })
    expect(calls[0]).toMatchObject({ url: `${URL_}/auth/v1/token?grant_type=refresh_token`, body: { refresh_token: 'refresh-1' } })
    expect(calls[1]!.headers.Authorization).toBe('Bearer access-2')
    expect(JSON.parse(store.text!).refreshToken).toBe('refresh-2')
  })

  it('renews once and retries when the server says the JWT expired', async () => {
    const { api, calls } = backend([
      { status: 401, body: { code: 'PGRST303', message: 'JWT expired' } },
      { status: 200, body: tokenAnswer },
      { status: 200, body: 7 }
    ])
    expect(await api.uploadSave(params, 6)).toEqual({ ok: true, value: { revision: 7 } })
    expect(calls.map((call) => call.url.replace(URL_, ''))).toEqual(['/rest/v1/rpc/ragnarok_upload_save', '/auth/v1/token?grant_type=refresh_token', '/rest/v1/rpc/ragnarok_upload_save'])
  })

  it('signs out: forgets the session and tells the server', async () => {
    const { api, calls, store } = backend([{ status: 204 }])
    await api.signOut()
    expect(store.text).toBeNull()
    expect(await api.session()).toBeNull()
    expect(calls[0]).toMatchObject({ url: `${URL_}/auth/v1/logout?scope=local`, headers: { Authorization: 'Bearer access-1' } })
  })

  it('signing out offline still forgets the session on this device', async () => {
    const { api, store } = backend(['network-error'])
    await api.signOut()
    expect(store.text).toBeNull()
  })
})

describe('Supabase adapter: status codes → error kinds', () => {
  const kindOf = async (reply: Reply, call: 'getSave' | 'upload' | 'signIn' = 'getSave') => {
    const { api } = backend([reply, { status: 401, body: { message: 'JWT expired' } }, { status: 401, body: {} }])
    const result = call === 'signIn' ? await api.signIn('a@b.c', 'x') : call === 'upload' ? await api.uploadSave(params, 1) : await api.getSave()
    return result.ok ? 'ok' : result.error.kind
  }

  it('540 and 503 are a paused project', async () => {
    expect(await kindOf({ status: 540, body: 'Project paused' })).toBe('paused')
    expect(await kindOf({ status: 503, body: { message: 'Service Unavailable' } })).toBe('paused')
    expect(await kindOf({ status: 540 }, 'signIn')).toBe('paused')
  })

  it('no answer at all is offline', async () => {
    expect(await kindOf('network-error')).toBe('offline')
    expect(await kindOf('network-error', 'signIn')).toBe('offline')
    expect(await kindOf('network-error', 'upload')).toBe('offline')
  })

  it('400 invalid_grant / invalid_credentials on sign-in is a wrong login', async () => {
    expect(await kindOf({ status: 400, body: { error: 'invalid_grant', error_description: 'Invalid login credentials' } }, 'signIn')).toBe('wrongLogin')
    expect(await kindOf({ status: 400, body: { code: 'invalid_credentials', msg: 'Invalid login credentials' } }, 'signIn')).toBe('wrongLogin')
    expect(await kindOf({ status: 400, body: { error_code: 'invalid_credentials' } }, 'signIn')).toBe('wrongLogin')
    expect(await kindOf({ status: 422, body: { msg: 'something else' } }, 'signIn')).toBe('other')
  })

  it('401 that renewing cannot cure is expired', async () => {
    const { api, store } = backend([
      { status: 401, body: { code: 'PGRST301', message: 'JWT expired' } },
      { status: 400, body: { error: 'invalid_grant', error_description: 'Refresh Token Not Found' } }
    ])
    const result = await api.getSave()
    expect(result.ok === false && result.error.kind).toBe('expired')
    expect(store.text).toBeNull()
  })

  it('a 401 still there after renewing forgets the session (L5)', async () => {
    const { api, store } = backend([
      { status: 401, body: { code: 'PGRST301', message: 'JWT expired' } },
      { status: 200, body: tokenAnswer },
      { status: 401, body: { code: 'PGRST301', message: 'JWT expired' } }
    ])
    const result = await api.getSave()
    expect(result.ok === false && result.error.kind).toBe('expired')
    expect(store.text).toBeNull()
    expect(await api.session()).toBeNull()
  })

  it('with no session at all the call is expired and nothing is sent', async () => {
    const { api, calls } = backend([], null)
    const result = await api.getSave()
    expect(result.ok === false && result.error.kind).toBe('expired')
    expect(calls).toEqual([])
  })

  it('the database refusals conflict and older_format come through by name', async () => {
    expect(await kindOf({ status: 400, body: { code: 'P0001', message: 'conflict', details: null, hint: null } }, 'upload')).toBe('conflict')
    expect(await kindOf({ status: 400, body: { code: 'P0001', message: 'older_format', details: null, hint: null } }, 'upload')).toBe('older_format')
    expect(await kindOf({ status: 500, body: 'oops' }, 'upload')).toBe('other')
  })

  it('the database limits come through by name, and so does a request too big for the server in front of it', async () => {
    expect(await kindOf({ status: 400, body: { code: 'P0001', message: 'save_too_large', details: null, hint: null } }, 'upload')).toBe('save_too_large')
    expect(await kindOf({ status: 413, body: '<html>Request Entity Too Large</html>' }, 'upload')).toBe('save_too_large')
    expect(await kindOf({ status: 400, body: { code: 'P0001', message: 'too_many_saves', details: null, hint: null } }, 'upload')).toBe('too_many_saves')
  })

  it('too soon after the last upload comes through by name with the wait the database gives; without one, a minute', async () => {
    const refusal = async (details: unknown) => {
      const { api } = backend([{ status: 400, body: { code: 'P0001', message: 'upload_too_soon', details, hint: null } }])
      const result = await api.uploadSave(params, 1)
      return result.ok ? null : result.error
    }
    expect(await refusal('37')).toMatchObject({ kind: 'upload_too_soon', retryAfterMs: 37_000 })
    for (const odd of [null, '', 'soon', '-5']) expect(await refusal(odd)).toMatchObject({ kind: 'upload_too_soon', retryAfterMs: 60_000 })
  })

  it('an answer that is not a row is other, never a crash', async () => {
    expect(await kindOf({ status: 200, body: { not: 'an array' } })).toBe('other')
    expect(await kindOf({ status: 200, body: [{ save: 1 }] })).toBe('other')
    expect(await kindOf({ status: 200, body: '<html>' }, 'upload')).toBe('other')
  })
})

describe('online config from app.json extra', () => {
  it('is off while the URL or key is empty (the repository default)', () => {
    expect(readOnlineConfig({ supabaseUrl: '', supabaseAnonKey: '' })).toBeNull()
    expect(readOnlineConfig({ supabaseUrl: URL_, supabaseAnonKey: ' ' })).toBeNull()
    expect(readOnlineConfig(undefined)).toBeNull()
    expect(readOnlineConfig({ supabaseUrl: 'http://insecure.example', supabaseAnonKey: KEY })).toBeNull()
  })

  it('is on with both filled', () => {
    expect(readOnlineConfig({ supabaseUrl: ` ${URL_} `, supabaseAnonKey: KEY })).toEqual({ url: URL_, anonKey: KEY })
  })

  it('app.json carries both fields (empty until the owner fills them in)', async () => {
    const { readFile } = await import('node:fs/promises')
    const { resolve } = await import('node:path')
    const appJson = JSON.parse(await readFile(resolve(import.meta.dirname, '../../app.json'), 'utf8')) as { expo: { extra: Record<string, unknown> } }
    expect(typeof appJson.expo.extra.supabaseUrl).toBe('string')
    expect(typeof appJson.expo.extra.supabaseAnonKey).toBe('string')
  })
})

describe('Supabase adapter: sign-up and the owner rates', () => {
  it('signs up with GoTrue /signup and is signed in at once when no confirmation is asked', async () => {
    const { api, calls, store } = backend([{ status: 200, body: tokenAnswer }], null)
    expect(await api.signUp('owner@example.com', 'secret1')).toEqual({ ok: true, value: { kind: 'signedIn', session: { email: 'owner@example.com', userId: 'user-1' } } })
    expect(calls[0]).toMatchObject({ url: `${URL_}/auth/v1/signup`, method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${KEY}` }, body: { email: 'owner@example.com', password: 'secret1' } })
    expect(JSON.parse(store.text!)).toMatchObject({ accessToken: 'access-2', userId: 'user-1' })
  })

  it('a project that asks for email confirmation: no session, "confirm your email"', async () => {
    const { api, store } = backend([{ status: 200, body: { id: 'user-9', email: 'new@example.com', confirmation_sent_at: '2026-12-01T00:00:00Z' } }], null)
    expect(await api.signUp('new@example.com', 'secret1')).toEqual({ ok: true, value: { kind: 'confirmEmail' } })
    expect(store.text).toBeNull()
  })

  it('says in plain words why a sign-up was refused', async () => {
    const cases: [Reply, string][] = [
      [{ status: 422, body: { code: 422, error_code: 'user_already_exists', msg: 'User already registered' } }, 'already exists'],
      [{ status: 422, body: { code: 422, error_code: 'weak_password', msg: 'Password should be at least 6 characters.' } }, 'too weak'],
      [{ status: 400, body: { code: 400, error_code: 'validation_failed', msg: 'Unable to validate email address: invalid format' } }, 'does not look right'],
      [{ status: 422, body: { code: 422, error_code: 'signup_disabled', msg: 'Signups not allowed for this instance' } }, 'switched off'],
      [{ status: 429, body: { code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' } }, 'Too many tries']
    ]
    for (const [reply, words] of cases) {
      const result = await backend([reply], null).api.signUp('a@example.com', 'secret1')
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.error.kind).toBe('refused')
        expect(result.error.message).toContain(words)
      }
    }
    expect(await backend(['network-error'], null).api.signUp('a@example.com', 'secret1')).toMatchObject({ ok: false, error: { kind: 'offline' } })
    expect(await backend([{ status: 540 }], null).api.signUp('a@example.com', 'secret1')).toMatchObject({ ok: false, error: { kind: 'paused' } })
  })

  it('an unconfirmed account signing in is told to confirm', async () => {
    const result = await backend([{ status: 400, body: { error_code: 'email_not_confirmed', msg: 'Email not confirmed' } }], null).api.signIn('a@example.com', 'pw')
    expect(result).toMatchObject({ ok: false, error: { kind: 'refused', message: expect.stringContaining('Confirm your email') } })
  })

  it('reads ragnarok_game_settings with a GET and the publishable key only, signed in or not', async () => {
    const { api, calls } = backend([{ status: 200, body: [{ exp_rate: 300, drop_rate: 150, updated_at: '2026-12-01T09:00:00.123+00:00' }] }], null)
    expect(await api.getRates()).toEqual({ ok: true, value: { expRate: 300, dropRate: 150, updatedAt: '2026-12-01T09:00:00.123+00:00' } })
    expect(calls[0]).toMatchObject({
      url: `${URL_}/rest/v1/ragnarok_game_settings?select=exp_rate,drop_rate,updated_at&id=eq.1`,
      method: 'GET',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
      body: undefined
    })
  })

  it('rates: no row, a broken row, a paused or unreachable server', async () => {
    expect(await backend([{ status: 200, body: [] }]).api.getRates()).toEqual({ ok: true, value: null })
    expect(await backend([{ status: 200, body: [{ exp_rate: 'x' }] }]).api.getRates()).toMatchObject({ ok: false, error: { kind: 'other' } })
    expect(await backend([{ status: 503 }]).api.getRates()).toMatchObject({ ok: false, error: { kind: 'paused' } })
    expect(await backend(['network-error']).api.getRates()).toMatchObject({ ok: false, error: { kind: 'offline' } })
    expect(await backend([{ status: 404, body: { message: 'relation does not exist' } }]).api.getRates()).toMatchObject({ ok: false, error: { kind: 'other' } })
  })
})
