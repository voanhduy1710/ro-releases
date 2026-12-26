import { CURRENT_SAVE_VERSION, serializeSave } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { createFakeStorage } from '../save/fake-storage.ts'
import type { FakeOnlineServer } from './fake-backend.ts'
import type { LookResult } from './online-save.ts'
import { device, EMAIL, serverAt } from './test-kit.ts'

const revision = (server: FakeOnlineServer): number => server.rows.get(EMAIL)!.meta.revision
/** The requests since `from`, by name. */
const since = (server: FakeOnlineServer, from: number): string[] => server.requests.slice(from)

/** Phone and exe on one account, both in step with revision 3 (the tests let them play differently long: two games). */
async function inStep() {
  const server = serverAt(3)
  const fakes = [createFakeStorage(), createFakeStorage()]
  for (const fake of fakes) await (await device(server, 'any', { fake })).setBase(3)
  const phone = await device(server, 'phone', { fake: fakes[0]! })
  const exe = await device(server, 'exe', { fake: fakes[1]! })
  expect(phone.status()).toMatchObject({ conflict: null, offer: null })
  return { server, phone, exe }
}

describe('the app looks at the online save again when it comes back', () => {
  it('another device uploaded meanwhile: the window of the start opens, and nothing is loaded, sent or overwritten', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    expect(await exe.online.uploadNow()).toMatchObject({ kind: 'uploaded', revision: 4 })
    phone.play()
    const before = phone.state()
    const row = structuredClone(server.rows.get(EMAIL))
    const files = new Map(phone.fake.files)
    expect(await phone.online.lookAgain()).toBe('answered')
    expect(phone.status().offer?.remote).toMatchObject({ revision: 4, device: 'exe' })
    expect(phone.status().conflict).toMatchObject({ revision: 4 })
    expect(phone.state()).toBe(before)
    expect(phone.fake.files).toEqual(files)
    expect(server.rows.get(EMAIL)).toEqual(row)
  })

  it('nothing new: one request for the revision alone, and no window', async () => {
    const { server, phone } = await inStep()
    const from = server.requests.length
    for (let n = 0; n < 3; n++) await phone.online.lookAgain()
    expect(since(server, from)).toEqual(['getRevision', 'getRevision', 'getRevision'])
    expect(phone.status()).toMatchObject({ offer: null, conflict: null, autoPaused: null })
  })

  it('the save itself is never asked for by a look, not at the start either, while no upload is unanswered', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    await phone.online.lookAgain()
    await device(server, 'browser')
    expect(server.requests).not.toContain('getSave')
  })

  it('the same revision opens one window only; a newer one opens it again', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    await phone.online.lookAgain()
    phone.online.dismissOffer()
    const from = server.requests.length
    await phone.online.lookAgain()
    expect(phone.status().offer).toBeNull()
    expect(since(server, from)).toEqual(['getRevision'])
    exe.play(7_000)
    await exe.online.uploadNow()
    await phone.online.lookAgain()
    expect(phone.status().offer?.remote.revision).toBe(5)
  })

  it('the player replaces the other save and the answer is lost: once that upload is recognised, automatic upload goes on', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    phone.play()
    await phone.online.autoUpload()
    expect(phone.status()).toMatchObject({ autoPaused: expect.any(String) as string, offer: { remote: { revision: 4 } }, stop: { kind: 'otherDevice' } })
    server.dropNextResponse()
    expect(await phone.online.uploadNow({ overwriteRevision: 4 })).toMatchObject({ kind: 'failed' })
    expect(revision(server)).toBe(5)
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ conflict: null, offer: null, stop: null, autoPaused: null })
    phone.play()
    await phone.online.autoUpload()
    expect(revision(server)).toBe(6)
  })

  it('asked in More already ("Save online" over the other save): no second window for that revision', async () => {
    const { phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    phone.play()
    expect(await phone.online.uploadNow()).toMatchObject({ kind: 'confirmOverwrite' })
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ offer: null, conflict: { revision: 4 } })
  })

  it('an automatic upload refused because another device uploaded opens the window too, once', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    phone.play()
    await phone.online.autoUpload()
    expect(revision(server)).toBe(4)
    expect(phone.status().offer?.remote.revision).toBe(4)
    expect(phone.status().autoPaused).toMatch(/changed on exe/)
    phone.online.dismissOffer()
    await phone.online.autoUpload()
    await phone.online.lookAgain()
    expect(phone.status().offer).toBeNull()
  })

  it('known to be another device’s: the automatic upload sends nothing, whole games are not sent to be refused', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    await phone.online.lookAgain()
    phone.online.dismissOffer()
    phone.play()
    const from = server.requests.length
    await phone.online.autoUpload()
    expect(since(server, from)).toEqual([])
    expect(phone.status().autoPaused).toMatch(/changed on exe/)
  })

  it.each(['load', 'replace'] as const)('the choice ends it (%s): uploads go on and coming back asks nothing', async (choice) => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    phone.play()
    await phone.online.lookAgain()
    if (choice === 'load') expect(await phone.online.downloadNow()).toMatchObject({ kind: 'loaded' })
    else expect(await phone.online.uploadNow({ overwriteRevision: 4 })).toMatchObject({ kind: 'uploaded', revision: 5 })
    phone.play()
    await phone.online.autoUpload()
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ offer: null, conflict: null, autoPaused: null })
    expect(server.rows.get(EMAIL)!.save).toBe(serializeSave(phone.state()))
  })

  it('an own upload whose answer was lost is known as its own, with no window', async () => {
    const { server, phone } = await inStep()
    phone.play()
    server.dropNextResponse()
    await phone.online.autoUpload()
    expect(revision(server)).toBe(4)
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ offer: null, conflict: null })
    expect(phone.base()).toBe(4)
  })

  it('a save of a newer version of the game: no window that offers to load it', async () => {
    const { server, phone } = await inStep()
    server.put(EMAIL, { save: 'x', saveVersion: CURRENT_SAVE_VERSION + 1, revision: 9, updatedAtMs: server.nowMs })
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ offer: null, conflict: null })
    expect(phone.status().autoPaused).toMatch(/update this app first/)
  })

  it('the online save was removed while the player still had to choose: nothing is left to choose', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    await phone.online.lookAgain()
    server.rows.delete(EMAIL)
    await phone.online.lookAgain()
    expect(phone.status()).toMatchObject({ offer: null, conflict: null, autoPaused: null, remote: null })
  })

  it('signed out: nothing is asked', async () => {
    const { server, phone } = await inStep()
    await phone.online.signOut()
    const from = server.requests.length
    expect(await phone.online.lookAgain()).toBe('notNow')
    expect(since(server, from).filter((name) => name !== 'signOut')).toEqual([])
  })

  it('the start without network: the look says so, and the next one opens the window the start would have opened', async () => {
    const { server, phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    server.failNext('offline')
    const looks: LookResult[] = []
    const again = await device(server, 'phone', { fake: phone.fake, looked: (result) => void looks.push(result) })
    expect(looks).toEqual(['noAnswer'])
    expect(again.status().offer).toBeNull()
    expect(again.online.answeredAtMs()).toBeNull()
    await again.online.lookAgain()
    expect(looks).toEqual(['noAnswer', 'answered'])
    expect(again.status().offer?.remote.revision).toBe(4)
    expect(again.online.answeredAtMs()).not.toBeNull()
  })

  it('the window compares with this device’s game as it is when the window opens, not when the answer came', async () => {
    const { phone, exe } = await inStep()
    exe.play(7_000)
    await exe.online.uploadNow()
    await phone.online.lookAgain()
    phone.play(60_000)
    phone.online.offerOpened()
    expect(phone.status().offer?.local.gameClockMs).toBe(phone.state().clockMs)
  })
})
