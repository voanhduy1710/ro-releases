/**
 * Access-rule test of the online save against the REAL Supabase project (stage 7 Task 4). NEEDS THE OWNER'S
 * PROJECT: it is skipped unless all of these are there —
 *   - the environment variable ONLINE_TEST=1 (so an ordinary `pnpm test` never touches the project),
 *   - `secrets/supabase-service-role.txt` (the service role key; git-ignored, never committed), and
 *   - a project URL and publishable key: `extra.supabaseUrl` / `extra.supabaseAnonKey` in apps/mobile/app.json
 *     (or the environment variables SUPABASE_URL / SUPABASE_ANON_KEY).
 * It creates throw-away users with the service key and deletes them at the end. Two of them upload a save, so there
 * must be room for two more online saves (`private.ragnarok_save_limits`, docs/online-save.md).
 *
 * Run: `ONLINE_TEST=1 npx vitest run tools/online-test`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const root = new URL('../../', import.meta.url)
const keyFile = new URL('secrets/supabase-service-role.txt', root)

function projectConfig(): { url: string; anonKey: string; serviceKey: string } | null {
  if (process.env.ONLINE_TEST !== '1' || !existsSync(keyFile)) return null
  const serviceKey = readFileSync(keyFile, 'utf8').trim()
  let extra: Record<string, unknown> = {}
  try {
    const appJson = JSON.parse(readFileSync(new URL('apps/mobile/app.json', root), 'utf8')) as { expo?: { extra?: Record<string, unknown> } }
    extra = appJson.expo?.extra ?? {}
  } catch {
    // No app config: the environment may still name the project.
  }
  const url = String(process.env.SUPABASE_URL ?? extra.supabaseUrl ?? '').trim().replace(/\/+$/, '')
  const anonKey = String(process.env.SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? '').trim()
  if (serviceKey === '' || url === '' || anonKey === '') return null
  return { url, anonKey, serviceKey }
}

const config = projectConfig()

type Answer = { status: number; body: unknown }

async function call(path: string, options: { method?: string; key: string; token?: string; body?: unknown; prefer?: string }): Promise<Answer> {
  const headers: Record<string, string> = { apikey: options.key, Authorization: `Bearer ${options.token ?? options.key}`, 'Content-Type': 'application/json' }
  if (options.prefer !== undefined) headers.Prefer = options.prefer
  const response = await fetch(`${config!.url}${path}`, {
    method: options.method ?? 'POST',
    headers,
    ...(options.body !== undefined && { body: JSON.stringify(options.body) })
  })
  const text = await response.text()
  let body: unknown = text
  try {
    body = text === '' ? null : JSON.parse(text)
  } catch {
    // Kept as text.
  }
  return { status: response.status, body }
}

const fieldOf = (answer: Answer, name: string): unknown =>
  typeof answer.body === 'object' && answer.body !== null ? (answer.body as Record<string, unknown>)[name] : undefined
const message = (answer: Answer): unknown => fieldOf(answer, 'message')
/** Neither a success nor a server crash: a refusal the app can read. */
const refused = (answer: Answer): boolean => answer.status >= 400 && answer.status < 500

describe.skipIf(config === null)('online save access rules (real project)', () => {
  const stamp = Date.now()
  const users: { id: string; email: string; token: string }[] = []
  const password = `throwaway-${stamp}-${Math.random().toString(36).slice(2)}`
  const summary = { gameClockMs: 1, characters: 1, totalBaseLevels: 1, zeny: 0 }
  const upload = (token: string | undefined, expected: number | null, extra: { save?: string; saveVersion?: number } = {}) =>
    call('/rest/v1/rpc/ragnarok_upload_save', {
      key: config!.anonKey,
      ...(token !== undefined && { token }),
      body: {
        p_save: extra.save ?? `save-${Math.random()}`,
        p_save_version: extra.saveVersion ?? 3,
        p_game_clock_ms: 1,
        p_device: 'rls-test',
        p_app_version: '0.0.0',
        p_summary: summary,
        p_expected_revision: expected
      }
    })
  /**
   * Makes a save an hour old (service role), so that the next upload is not `upload_too_soon`. The history trigger
   * keeps a copy of this change too.
   */
  const age = async (userId: string): Promise<void> => {
    const body = { updated_at: new Date(Date.now() - 3_600_000).toISOString() }
    const done = await call(`/rest/v1/ragnarok_saves?user_id=eq.${userId}`, { method: 'PATCH', key: config!.serviceKey, body })
    expect(done.status, JSON.stringify(done.body)).toBeLessThan(300)
  }
  const getSave = (token?: string) => call('/rest/v1/rpc/ragnarok_get_save', { key: config!.anonKey, ...(token !== undefined && { token }), body: {} })

  beforeAll(async () => {
    for (const name of ['a', 'b', 'c']) {
      const email = `rls-${name}-${stamp}@example.com`
      const created = await call('/auth/v1/admin/users', { key: config!.serviceKey, body: { email, password, email_confirm: true } })
      expect(created.status, JSON.stringify(created.body)).toBeLessThan(300)
      const id = (created.body as { id: string }).id
      const signedIn = await call('/auth/v1/token?grant_type=password', { key: config!.anonKey, body: { email, password } })
      expect(signedIn.status, JSON.stringify(signedIn.body)).toBe(200)
      users.push({ id, email, token: (signedIn.body as { access_token: string }).access_token })
    }
  })

  afterAll(async () => {
    // Deleting a user with a save and history must work (the delete trigger must not block the cascade).
    for (const user of users) {
      const deleted = await call(`/auth/v1/admin/users/${user.id}`, { method: 'DELETE', key: config!.serviceKey })
      expect(deleted.status, JSON.stringify(deleted.body)).toBeLessThan(300)
    }
  })

  it('A uploads, reads; B and anonymous see nothing and cannot write; revisions, history, formats and size', async () => {
    const [a, b] = users as [(typeof users)[0], (typeof users)[0]]

    // A uploads with expected revision null → a revision, and reads its row.
    const first = await upload(a.token, null)
    expect(first.status, JSON.stringify(first.body)).toBe(200)
    const r1 = Number(first.body)
    expect(r1).toBeGreaterThanOrEqual(1)
    const own = await getSave(a.token)
    expect((own.body as unknown[]).length).toBe(1)
    expect((own.body as Record<string, unknown>[])[0]).toHaveProperty('server_now')

    // B reads 0 rows, and B's ragnarok_get_save() is empty.
    const bSelect = await call(`/rest/v1/ragnarok_saves?select=*`, { method: 'GET', key: config!.anonKey, token: b.token })
    expect(bSelect.body).toEqual([])
    expect((await getSave(b.token)).body).toEqual([])

    // B's direct update and delete on ragnarok_saves change 0 rows (refused or empty), and A's row is unchanged.
    const before = await call(`/rest/v1/ragnarok_saves?select=save,revision`, { method: 'GET', key: config!.anonKey, token: a.token })
    const bUpdate = await call(`/rest/v1/ragnarok_saves?user_id=eq.${a.id}`, { method: 'PATCH', key: config!.anonKey, token: b.token, body: { save: 'hacked' }, prefer: 'return=representation' })
    expect(bUpdate.status === 200 ? bUpdate.body : []).toEqual([])
    const bDelete = await call(`/rest/v1/ragnarok_saves?user_id=eq.${a.id}`, { method: 'DELETE', key: config!.anonKey, token: b.token, prefer: 'return=representation' })
    expect(bDelete.status === 200 ? bDelete.body : []).toEqual([])
    // A cannot write directly either: writes go through ragnarok_upload_save only.
    const aUpdate = await call(`/rest/v1/ragnarok_saves?user_id=eq.${a.id}`, { method: 'PATCH', key: config!.anonKey, token: a.token, body: { revision: 99 }, prefer: 'return=representation' })
    expect(aUpdate.status === 200 ? aUpdate.body : []).toEqual([])
    const after = await call(`/rest/v1/ragnarok_saves?select=save,revision`, { method: 'GET', key: config!.anonKey, token: a.token })
    expect(after.body).toEqual(before.body)

    // The privileged body in `private` is not reachable through the Data API.
    const direct = await call('/rest/v1/rpc/ragnarok_upload_save_impl', { key: config!.anonKey, token: a.token, body: {} })
    expect(refused(direct)).toBe(true)

    // An anonymous client reads 0 rows and cannot execute ragnarok_upload_save or ragnarok_get_save (permission denied, 42501).
    const anonSelect = await call(`/rest/v1/ragnarok_saves?select=*`, { method: 'GET', key: config!.anonKey })
    expect(anonSelect.status === 200 ? anonSelect.body : []).toEqual([])
    const anonUpload = await upload(undefined, null)
    expect([401, 403]).toContain(anonUpload.status)
    expect(fieldOf(anonUpload, 'code')).toBe('42501')
    const anonGet = await getSave()
    expect([401, 403]).toContain(anonGet.status)
    expect(fieldOf(anonGet, 'code')).toBe('42501')

    // At once again: too soon, with the seconds left, and nothing written.
    const soon = await upload(a.token, r1)
    expect(message(soon)).toBe('upload_too_soon')
    expect(Number(fieldOf(soon, 'details'))).toBeGreaterThan(0)
    expect((await call(`/rest/v1/ragnarok_save_history?select=id`, { method: 'GET', key: config!.anonKey, token: a.token })).body).toEqual([])

    // A uploads with expected r1 → a newer revision, and ragnarok_save_history has 2 rows (the ageing and the upload).
    await age(a.id)
    const r2 = Number((await upload(a.token, r1)).body)
    expect(r2).toBeGreaterThan(r1)
    const history = await call(`/rest/v1/ragnarok_save_history?select=id`, { method: 'GET', key: config!.anonKey, token: a.token })
    expect((history.body as unknown[]).length).toBe(2)
    const bHistory = await call(`/rest/v1/ragnarok_save_history?select=id`, { method: 'GET', key: config!.anonKey, token: b.token })
    expect(bHistory.body).toEqual([])

    // A uploads with expected r1 again → conflict.
    expect(message(await upload(a.token, r1))).toBe('conflict')

    // A save version lower than the stored one → older_format (Review Focus 4).
    expect(message(await upload(a.token, r2, { saveVersion: 2 }))).toBe('older_format')

    // 12 uploads leave 10 history rows.
    let revision = r2
    for (let i = 0; i < 12; i++) {
      await age(a.id)
      const next = await upload(a.token, revision)
      expect(next.status, JSON.stringify(next.body)).toBe(200)
      revision = Number(next.body)
    }
    const kept = await call(`/rest/v1/ragnarok_save_history?select=id`, { method: 'GET', key: config!.anonKey, token: a.token })
    expect((kept.body as unknown[]).length).toBe(10)

    // A save just over 2,000,000 bytes is refused by name, counted in bytes and not characters, and the stored save is unchanged.
    for (const save of ['x'.repeat(2_000_001), 'é'.repeat(1_000_001)]) {
      expect(message(await upload(a.token, revision, { save }))).toBe('save_too_large')
    }
    const last = await getSave(a.token)
    expect(Number((last.body as Record<string, unknown>[])[0]!.revision)).toBe(revision)
  }, 180_000)

  it('ragnarok_game_settings: everyone reads the one row; nobody writes it from the app; the service role can', async () => {
    const a = users[0]!
    const path = '/rest/v1/ragnarok_game_settings?select=exp_rate,drop_rate,updated_at&id=eq.1'
    const anonRead = await call(path, { method: 'GET', key: config!.anonKey })
    expect(anonRead.status, JSON.stringify(anonRead.body)).toBe(200)
    expect((anonRead.body as unknown[]).length).toBe(1)
    const before = (anonRead.body as Record<string, unknown>[])[0]!
    const userRead = await call(path, { method: 'GET', key: config!.anonKey, token: a.token })
    expect(userRead.body).toEqual(anonRead.body)

    // Writes from the app: refused (no privilege) or 0 rows; the row is unchanged.
    for (const token of [undefined, a.token]) {
      const auth = { key: config!.anonKey, ...(token !== undefined && { token }) }
      const patch = await call('/rest/v1/ragnarok_game_settings?id=eq.1', { ...auth, method: 'PATCH', body: { exp_rate: 99_999 }, prefer: 'return=representation' })
      expect(patch.status === 200 ? patch.body : []).toEqual([])
      const insert = await call('/rest/v1/ragnarok_game_settings', { ...auth, body: { id: 1, exp_rate: 5 } })
      expect(refused(insert)).toBe(true)
      const remove = await call('/rest/v1/ragnarok_game_settings?id=eq.1', { ...auth, method: 'DELETE', prefer: 'return=representation' })
      expect(remove.status === 200 ? remove.body : []).toEqual([])
    }
    expect((await call(path, { method: 'GET', key: config!.anonKey })).body).toEqual([before])

    // The owner's way (service role): a write with the same numbers bumps updated_at only.
    const owner = await call('/rest/v1/ragnarok_game_settings?id=eq.1', {
      method: 'PATCH',
      key: config!.serviceKey,
      body: { exp_rate: before.exp_rate, drop_rate: before.drop_rate },
      prefer: 'return=representation'
    })
    expect(owner.status, JSON.stringify(owner.body)).toBe(200)
    const touched = (owner.body as Record<string, unknown>[])[0]!
    expect(touched.exp_rate).toBe(before.exp_rate)
    expect(Date.parse(String(touched.updated_at))).toBeGreaterThan(Date.parse(String(before.updated_at)))
  }, 60_000)

  it('two uploads with the same expected revision at once: one wins, the other is a conflict, never a 500', async () => {
    const a = users[0]!
    await age(a.id)
    const current = Number(((await getSave(a.token)).body as Record<string, unknown>[])[0]!.revision)
    const both = await Promise.all([upload(a.token, current), upload(a.token, current)])
    expect(both.filter((answer) => answer.status === 200).length).toBe(1)
    const loser = both.find((answer) => answer.status !== 200)!
    expect(loser.status).toBeLessThan(500)
    expect(message(loser)).toBe('conflict')
  }, 60_000)

  it('two first uploads of a new account at once: one revision, one conflict, never a 500', async () => {
    const c = users[2]!
    const both = await Promise.all([upload(c.token, null), upload(c.token, null)])
    expect(both.filter((answer) => answer.status === 200).length).toBe(1)
    const loser = both.find((answer) => answer.status !== 200)!
    expect(loser.status).toBeLessThan(500)
    expect(message(loser)).toBe('conflict')
  }, 60_000)
})

describe('online access-rule test setup', () => {
  it(config === null ? 'is skipped: needs ONLINE_TEST=1, the service role key and the project URL (docs/online-save.md)' : 'found the project', () => {
    expect(true).toBe(true)
  })
})
