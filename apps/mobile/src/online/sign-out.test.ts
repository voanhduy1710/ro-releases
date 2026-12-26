import { describe, expect, it } from 'vitest'
import type { OnlineBackend } from './backend.ts'
import { createHttpStandIn } from './http-stand-in.ts'
import { createMemorySessionStore } from './session-store.ts'
import { createSupabaseBackend } from './supabase-backend.ts'

const EMAIL = 'owner@example.com'
const PASSWORD = 'secret1'
const MINUTE = 60_000
const params = { save: 'S', saveVersion: 5, gameClockMs: 9, device: 'phone', appVersion: '1.0.0', summary: { gameClockMs: 9, characters: 1, totalBaseLevels: 1, zeny: 0 } }

/** Two devices signed in to one account, each with the app's real server code. */
async function twoDevices() {
  const standIn = createHttpStandIn({ accounts: { [EMAIL]: PASSWORD } })
  const device = async (): Promise<OnlineBackend> => {
    const api = createSupabaseBackend({ url: 'http://stand-in.invalid', anonKey: 'key', fetch: standIn.fetch, sessionStore: createMemorySessionStore(), nowMs: () => standIn.server.nowMs })
    expect((await api.signIn(EMAIL, PASSWORD)).ok).toBe(true)
    return api
  }
  return { standIn, phone: await device(), exe: await device() }
}

describe('signing out, against a server with the real rules for sessions', () => {
  it('ends the session of this device only: the other one still saves online hours later', async () => {
    const { standIn, phone, exe } = await twoDevices()
    await exe.signOut()
    expect(await exe.session()).toBeNull()
    for (let hour = 0; hour < 5; hour++) {
      standIn.server.nowMs += 70 * MINUTE
      expect(await phone.getRevision()).toMatchObject({ ok: true })
    }
    expect(await phone.uploadSave(params, null)).toEqual({ ok: true, value: { revision: 1 } })
  })

  it('the session of the device that signed out is ended on the server too', async () => {
    const { standIn, exe } = await twoDevices()
    const store = createMemorySessionStore()
    const third = createSupabaseBackend({ url: 'http://stand-in.invalid', anonKey: 'key', fetch: standIn.fetch, sessionStore: store, nowMs: () => standIn.server.nowMs })
    await third.signIn(EMAIL, PASSWORD)
    const kept = store.text
    await third.signOut()
    const thief = createSupabaseBackend({ url: 'http://stand-in.invalid', anonKey: 'key', fetch: standIn.fetch, sessionStore: createMemorySessionStore(kept), nowMs: () => standIn.server.nowMs })
    standIn.server.nowMs += 70 * MINUTE
    expect(await thief.getRevision()).toMatchObject({ ok: false, error: { kind: 'expired' } })
    expect(await exe.getRevision()).toMatchObject({ ok: true })
  })

  it('an older version of the app signs out everywhere: this device works for up to an hour, then it is signed out', async () => {
    const { standIn, phone, exe } = await twoDevices()
    const store = createMemorySessionStore()
    const old = createSupabaseBackend({ url: 'http://stand-in.invalid', anonKey: 'key', fetch: standIn.fetch, sessionStore: store, nowMs: () => standIn.server.nowMs })
    await old.signIn(EMAIL, PASSWORD)
    const token = (JSON.parse(store.text!) as { accessToken: string }).accessToken
    expect((await standIn.answer('POST', '/auth/v1/logout', token, {})).status).toBe(204)
    expect(await phone.getRevision()).toMatchObject({ ok: true })
    standIn.server.nowMs += 70 * MINUTE
    expect(await phone.getRevision()).toMatchObject({ ok: false, error: { kind: 'expired' } })
    expect(await phone.session()).toBeNull()
    expect(await exe.getRevision()).toMatchObject({ ok: false, error: { kind: 'expired' } })
  })
})
