import { describe, expect, it } from 'vitest'
import { createFakeOnlineServer, type FakeOnlineServer } from './fake-backend.ts'
import { STOP_TEXTS } from './online-messages.ts'
import { createMemorySessionStore } from './session-store.ts'
import { readOnlineMemory } from './stop-store.ts'
import { device, EMAIL, serverAt } from './test-kit.ts'

/** A device that has saved online once; the server takes uploads one after the other without a pause. */
async function saved() {
  const server = createFakeOnlineServer({ accounts: { [EMAIL]: 'secret1' } })
  const memory = createMemorySessionStore()
  const phone = await device(server, 'phone', { memory })
  await phone.online.autoUpload()
  expect(phone.status()).toMatchObject({ lastUploadAtMs: expect.any(Number) as number, stop: null })
  phone.play()
  return { server, memory, phone }
}

/** Another device put its game online as revision 9. */
function uploadedByAnother(server: FakeOnlineServer): void {
  const { save, meta } = server.rows.get(EMAIL)!
  server.put(EMAIL, { save, saveVersion: meta.saveVersion, revision: 9, updatedAtMs: server.nowMs })
}

describe('online saving has stopped: signed out by the server', () => {
  it('is said once, not saved over by the next try, and gone after signing in again', async () => {
    const { server, phone } = await saved()
    server.expireSessions()
    await phone.online.autoUpload()
    expect(phone.status()).toMatchObject({ signedIn: null, stop: { kind: 'signedOut', told: false } })
    phone.online.stopTold()
    await phone.online.autoUpload()
    await phone.online.lookAgain()
    expect(phone.status().stop).toEqual({ kind: 'signedOut', told: true })
    await phone.online.signIn(EMAIL, 'secret1')
    expect(phone.status().stop).toBeNull()
  })

  it('is still known after a restart, and not told again', async () => {
    const { server, memory, phone } = await saved()
    server.expireSessions()
    await phone.online.lookAgain()
    phone.online.stopTold()
    const again = await device(server, 'phone', { memory, fake: phone.fake, signedIn: false })
    expect(again.status().stop).toEqual({ kind: 'signedOut', told: true })
  })

  it('is noticed at the start when the session was lost while the app was closed', async () => {
    const { server, memory, phone } = await saved()
    const again = await device(server, 'phone', { memory, fake: phone.fake, signedIn: false })
    expect(again.status().stop).toEqual({ kind: 'signedOut', told: false })
  })

  it('takes away the question about another device: it cannot be answered now', async () => {
    const { server, phone } = await saved()
    uploadedByAnother(server)
    await phone.online.lookAgain()
    expect(phone.status().offer).not.toBeNull()
    server.expireSessions()
    await phone.online.downloadNow()
    // The window with the answer closes, so this one has to be said by itself.
    expect(phone.status()).toMatchObject({ offer: null, conflict: null, stop: { kind: 'signedOut', told: false } })
  })

  it('a failed "Save online" says it on the page: no window on top', async () => {
    const { server, phone } = await saved()
    server.expireSessions()
    expect(await phone.online.uploadNow()).toMatchObject({ kind: 'failed' })
    expect(phone.status().stop).toEqual({ kind: 'signedOut', told: true })
  })

  it('"Stay signed out" takes the mark away for good', async () => {
    const { server, memory, phone } = await saved()
    server.expireSessions()
    await phone.online.lookAgain()
    phone.online.staySignedOut()
    expect(phone.status().stop).toBeNull()
    const again = await device(server, 'phone', { memory, fake: phone.fake, signedIn: false })
    expect(again.status().stop).toBeNull()
  })

  it('never after signing out here, nor after a session the player did not want kept', async () => {
    const { server, memory, phone } = await saved()
    await phone.online.signOut()
    expect(phone.status().stop).toBeNull()
    expect((await device(server, 'phone', { memory, fake: phone.fake, signedIn: false })).status().stop).toBeNull()
    await phone.online.signIn(EMAIL, 'secret1', false)
    expect((await device(server, 'phone', { memory, fake: phone.fake, signedIn: false })).status().stop).toBeNull()
  })

  it('signing out on one device leaves the other signed in; the old way of the app did not', async () => {
    const { server, phone } = await saved()
    const exe = await device(server, 'exe')
    await exe.online.signOut()
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ signedIn: { email: EMAIL }, stop: null })
    server.signOutEverywhere(EMAIL)
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ signedIn: null, stop: { kind: 'signedOut', told: false } })
  })
})

describe('online saving has stopped: a refusal that the same game would meet again', () => {
  it.each(['save_too_large', 'too_many_saves'] as const)('%s: said once, also over a restart, until an upload works', async (reason) => {
    const { server, memory, phone } = await saved()
    server.failNext(reason)
    await phone.online.autoUpload()
    expect(phone.status().stop).toEqual({ kind: reason, told: false })
    phone.online.stopTold()
    await phone.online.lookAgain()
    expect(phone.status().stop?.kind).toBe(reason)

    const again = await device(server, 'phone', { memory, fake: phone.fake })
    expect(again.status().stop).toEqual({ kind: reason, told: true })
    server.failNext(reason)
    // The upload never went through, so the start sets one more try.
    await again.fireTimer()
    expect(again.status().stop).toEqual({ kind: reason, told: true })
    expect(await again.online.uploadNow()).toMatchObject({ kind: 'uploaded' })
    expect(again.status().stop).toBeNull()
    expect((await readOnlineMemory(memory)).stop).toBeNull()
  })

  it('a refused "Save online" says it on the page: no window on top', async () => {
    const { server, phone } = await saved()
    server.failNext('save_too_large')
    await phone.online.uploadNow()
    expect(phone.status().stop).toEqual({ kind: 'save_too_large', told: true })
  })

  it('no network and a server that is down are no stop: the next upload tries again', async () => {
    const { server, phone } = await saved()
    server.failNext('offline')
    await phone.online.autoUpload()
    expect(phone.status().stop).toBeNull()
  })
})

describe('online saving has stopped: another device, a newer version, a reset', () => {
  it('another device: the window that asks is the message, the mark stays until the player chooses', async () => {
    const { server, memory, phone } = await saved()
    uploadedByAnother(server)
    await phone.online.autoUpload()
    expect(phone.status()).toMatchObject({ offer: { remote: { revision: 9 } }, stop: { kind: 'otherDevice', told: true } })
    phone.online.dismissOffer()
    server.failNext('offline')
    const again = await device(server, 'phone', { memory, fake: phone.fake })
    expect(again.status().stop).toEqual({ kind: 'otherDevice', told: true })
    expect(await again.online.uploadNow({ overwriteRevision: 9 })).toMatchObject({ kind: 'uploaded' })
    expect(again.status().stop).toBeNull()
  })

  it('a newer version of the game: said once, over when the online save can be used again', async () => {
    const server = serverAt(3, { saveVersion: 9_999 })
    const phone = await device(server, 'phone')
    expect(phone.status().stop).toEqual({ kind: 'tooOld', told: false })
    phone.online.stopTold()
    await phone.online.autoUpload()
    await phone.online.lookAgain()
    expect(phone.status().stop).toEqual({ kind: 'tooOld', told: true })
    server.rows.delete(EMAIL)
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ stop: null, autoPaused: null })
  })

  it('a reset of this device: marked, no window, also not when the app comes back', async () => {
    const { phone } = await saved()
    expect(await phone.online.hardResetLocal()).toEqual({ ok: true })
    expect(phone.status().stop).toEqual({ kind: 'reset', told: true })
    await phone.online.lookAgain()
    expect(phone.status().offer).toBeNull()
    expect(phone.status().stop).not.toBeNull()
  })
})

describe('what the device keeps about it', () => {
  it('a file that cannot be read counts as nothing kept', async () => {
    for (const text of ['', '{', '7', '{"v":2,"account":"a"}', '{"v":1,"account":7,"stop":{"kind":"toString"}}']) {
      expect(await readOnlineMemory(createMemorySessionStore(text))).toEqual({ account: null, stop: null })
    }
  })

  it('every cause has its text', () => {
    for (const text of Object.values(STOP_TEXTS)) expect(text.length).toBeGreaterThan(20)
  })
})
