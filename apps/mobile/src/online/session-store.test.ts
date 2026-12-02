import { expect, it } from 'vitest'
import { createMemorySessionStore, rememberingSessionStore } from './session-store.ts'

it('keep off removes the disk session and prevents later token refreshes from persisting it', async () => {
  const disk = createMemorySessionStore('old-session')
  const store = rememberingSessionStore(disk)
  await store.setPersistent!(false)
  expect(disk.text).toBeNull()
  await store.write('new-session')
  await store.write('refreshed-session')
  expect(disk.text).toBeNull()
  await store.setPersistent!(true)
  await store.write('remembered-session')
  expect(await rememberingSessionStore(disk).read()).toBe('remembered-session')
  await store.remove()
  expect(disk.text).toBeNull()
})
