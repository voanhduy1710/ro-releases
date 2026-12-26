// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CURRENT_SAVE_VERSION, createNewGame } from '@ro-idle/game-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeOnlineServer } from '../../online/fake-backend.ts'
import { createOnlineSave, createOnlineStatus, type OnlineSave } from '../../online/online-save.ts'
import { createMemorySessionStore } from '../../online/session-store.ts'

vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))

import { OnlineSaveSection } from './OnlineSaveSection.tsx'

afterEach(cleanup)

const EMAIL = 'owner@example.com'

function controller(options: { configured: boolean; signedIn?: boolean }): { online: OnlineSave; server: ReturnType<typeof createFakeOnlineServer> } {
  const server = createFakeOnlineServer()
  const state = createNewGame(1)
  let link: import('../../save/envelope.ts').OnlineLink | null = null
  const online = createOnlineSave({
    backend: options.configured ? server.client(options.signedIn === true ? { signedInAs: EMAIL } : {}) : null,
    local: {
      onlineLink: () => link,
      setOnlineLink: async (next) => void (link = next),
      replaceWithOnline: async (_state, next) => {
        link = next
        return { ok: true }
      }
    },
    getState: () => state,
    heldBy: () => null,
    setTimer: () => 0,
    clearTimer: () => {},
    catchUp: () => {},
    appSaveVersion: CURRENT_SAVE_VERSION,
    appVersion: '1.0.0',
    device: 'phone',
    nowMs: () => Date.now(),
    memory: createMemorySessionStore(),
    status: createOnlineStatus(options.configured),
    log: () => {}
  })
  return { online, server }
}

describe('More → Online save', () => {
  it('not set up: says so and offers nothing', async () => {
    const { online } = controller({ configured: false })
    await online.init()
    render(<OnlineSaveSection online={online} />)
    expect(screen.getByTestId('online-not-set-up').textContent).toContain('Online save is not set up in this build.')
    expect(screen.queryByTestId('online-sign-in')).toBeNull()
    expect(screen.queryByTestId('online-save')).toBeNull()
  })

  it('signed out by the server: says so, and "Stay signed out" takes it away', async () => {
    const { online, server } = controller({ configured: true, signedIn: true })
    await online.init()
    server.expireSessions()
    await online.lookAgain()
    render(<OnlineSaveSection online={online} />)
    expect(screen.getByTestId('online-signed-out').textContent).toContain('You were signed out')
    act(() => fireEvent.click(screen.getByTestId('online-stay-out')))
    expect(screen.queryByTestId('online-signed-out')).toBeNull()
    expect(screen.getByTestId('online-sign-in')).toBeTruthy()
  })

  it('signed out: a Sign in row that opens the login dialog; a wrong password is said in the dialog', async () => {
    const { online, server } = controller({ configured: true })
    await online.init()
    render(<OnlineSaveSection online={online} />)
    expect(screen.queryByTestId('online-save')).toBeNull()
    fireEvent.click(screen.getByTestId('online-sign-in'))
    fireEvent.change(screen.getByTestId('login-email'), { target: { value: EMAIL } })
    fireEvent.change(screen.getByTestId('login-password'), { target: { value: 'wrong' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'login' }))
    })
    expect(screen.getByTestId('login-refusal').textContent).toBe('Wrong email or password.')
    expect(server.requests).toEqual(['signIn'])
  })

  it('signed in: account, online save, Save online and Load online, and the status line', async () => {
    const { online, server } = controller({ configured: true, signedIn: true })
    await online.init()
    render(<OnlineSaveSection online={online} />)
    expect(screen.getByTestId('online-account').textContent).toContain(EMAIL)
    expect(screen.getByTestId('online-remote').textContent).toContain('None seen yet')
    await act(async () => {
      fireEvent.click(screen.getByTestId('online-save'))
    })
    expect(server.rows.get(EMAIL)?.meta.revision).toBe(1)
    expect(screen.getByTestId('online-note').textContent).toBe('Saved online.')
    expect(screen.getByTestId('online-status-line').textContent).toMatch(/^Saved online at \d\d:\d\d\.$/)
    expect(screen.getByTestId('online-remote').textContent).toContain('phone, today')

    server.failNext('offline')
    await act(async () => {
      fireEvent.click(screen.getByTestId('online-save'))
    })
    expect(screen.getByTestId('online-status-line').textContent).toMatch(/failed: no network$/)

    await act(async () => {
      fireEvent.click(screen.getByTestId('online-sign-out'))
    })
    expect(screen.getByTestId('online-sign-in')).toBeTruthy()
    expect(screen.getByTestId('online-state').textContent).toBe('Signed out. The game is saved on this device only.')
  })

  it('a save the server has no room for: the banner and the note say why, and Save online stays usable', async () => {
    const { online, server } = controller({ configured: true, signedIn: true })
    server.maxSaves = 0
    await online.init()
    render(<OnlineSaveSection online={online} />)
    await act(async () => {
      fireEvent.click(screen.getByTestId('online-save'))
    })
    expect(screen.getByTestId('online-paused').textContent).toContain('no room for another player')
    expect(screen.getByTestId('online-note').textContent).toContain('no room for another player')
    server.maxSaves = 10
    await act(async () => {
      fireEvent.click(screen.getByTestId('online-save'))
    })
    expect(screen.queryByTestId('online-paused')).toBeNull()
    expect(screen.getByTestId('online-note').textContent).toBe('Saved online.')
  })

  it('Save online twice in a minute: a plain note, not in the colour of an error, and no pause banner', async () => {
    const { online, server } = controller({ configured: true, signedIn: true })
    server.minMsBetweenUploads = 60_000
    await online.init()
    render(<OnlineSaveSection online={online} />)
    const press = () => act(async () => void fireEvent.click(screen.getByTestId('online-save')))
    const colour = () => getComputedStyle(screen.getByTestId('online-note').firstElementChild!).color
    server.failNext('offline')
    await press()
    const bad = colour()
    await press()
    expect(screen.getByTestId('online-note').textContent).toBe('Saved online.')
    await press()
    expect(screen.getByTestId('online-note').textContent).toBe('The online save was made only a moment ago. Try again in a minute.')
    expect(colour()).not.toBe(bad)
    expect(screen.queryByTestId('online-paused')).toBeNull()
    expect(screen.getByTestId('online-status-line').textContent).toMatch(/^Saved online at/)
    // Once a later upload went up by itself, "try again in a minute" is no longer true and goes away.
    server.nowMs += 60_000
    await act(async () => void (await online.uploadNow()))
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(2)
    expect(screen.queryByTestId('online-note')).toBeNull()
  })

  it('create an account: checks the two passwords, then signs in, uploads and says "Synced at"', async () => {
    const { online, server } = controller({ configured: true })
    await online.init()
    render(<OnlineSaveSection online={online} />)
    expect(screen.getByTestId('online-state').textContent).toBe('Signed out. The game is saved on this device only.')
    fireEvent.click(screen.getByTestId('online-sign-up'))
    fireEvent.change(screen.getByTestId('login-email'), { target: { value: 'new@example.com' } })
    fireEvent.change(screen.getByTestId('login-password'), { target: { value: 'secret1' } })
    fireEvent.change(screen.getByTestId('login-repeat'), { target: { value: 'secret2' } })
    await act(async () => {
      fireEvent.click(screen.getByText('Create account'))
    })
    expect(screen.getByTestId('login-refusal').textContent).toBe('The two passwords are not the same.')
    expect(server.requests).toEqual([])
    fireEvent.change(screen.getByTestId('login-repeat'), { target: { value: 'secret1' } })
    await act(async () => {
      fireEvent.click(screen.getByText('Create account'))
    })
    expect(server.requests).toEqual(['signUp', 'getMeta', 'uploadSave'])
    expect(screen.getByTestId('online-account').textContent).toContain('new@example.com')
    expect(screen.getByTestId('online-state').textContent).toMatch(/^Synced at \d\d:\d\d\.$/)
  })

  it('an email already taken is said in the dialog; the switch goes to Sign in', async () => {
    const { online } = controller({ configured: true })
    await online.init()
    render(<OnlineSaveSection online={online} />)
    fireEvent.click(screen.getByTestId('online-sign-up'))
    fireEvent.change(screen.getByTestId('login-email'), { target: { value: EMAIL } })
    fireEvent.change(screen.getByTestId('login-password'), { target: { value: 'secret1' } })
    fireEvent.change(screen.getByTestId('login-repeat'), { target: { value: 'secret1' } })
    await act(async () => {
      fireEvent.click(screen.getByText('Create account'))
    })
    expect(screen.getByTestId('login-refusal').textContent).toBe('An account with this email already exists. Sign in instead.')
    fireEvent.click(screen.getByTestId('login-switch'))
    expect(screen.queryByTestId('login-repeat')).toBeNull()
    expect(screen.queryByTestId('login-refusal')).toBeNull()
  })

  it('conflict: says so, hides Save online, and each choice asks before it acts', async () => {
    const { online, server } = controller({ configured: true, signedIn: true })
    server.put(EMAIL, { save: 'from the exe', saveVersion: CURRENT_SAVE_VERSION, revision: 5, updatedAtMs: Date.now() - 60_000, device: 'exe' })
    await online.init()
    render(<OnlineSaveSection online={online} />)
    expect(screen.getByTestId('online-state').textContent).toMatch(/^Conflict: the online save \(exe, today \d\d:\d\d\) and this device have both changed\. Choose which to keep\.$/)
    expect(screen.queryByTestId('online-save')).toBeNull()
    fireEvent.click(screen.getByTestId('online-keep-device'))
    expect(screen.getByText('Replace the online save?')).toBeTruthy()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(5)
    await act(async () => {
      fireEvent.click(screen.getByText('Replace'))
    })
    expect(server.rows.get(EMAIL)!.meta).toMatchObject({ revision: 6, device: 'phone' })
    expect(screen.getByTestId('online-state').textContent).toMatch(/^Synced at /)
  })
})
