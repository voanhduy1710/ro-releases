// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CURRENT_SAVE_VERSION, createNewGame } from '@ro-idle/game-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeOnlineServer } from '../../online/fake-backend.ts'
import { createOnlineSave, createOnlineStatus, type OnlineSave } from '../../online/online-save.ts'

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
    catchUp: () => {},
    appSaveVersion: CURRENT_SAVE_VERSION,
    appVersion: '1.0.0',
    device: 'phone',
    nowMs: () => Date.now(),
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

  it('signed out: a Sign in row that opens the login dialog; a wrong password is said in the dialog', async () => {
    const { online, server } = controller({ configured: true })
    await online.init()
    render(<OnlineSaveSection online={online} />)
    expect(screen.queryByTestId('online-save')).toBeNull()
    fireEvent.click(screen.getByTestId('online-sign-in'))
    fireEvent.change(screen.getByTestId('login-email'), { target: { value: EMAIL } })
    fireEvent.change(screen.getByTestId('login-password'), { target: { value: 'wrong' } })
    await act(async () => {
      fireEvent.click(screen.getAllByText('Sign in').at(-1)!)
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
  })
})
