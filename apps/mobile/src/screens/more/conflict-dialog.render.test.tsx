// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CURRENT_SAVE_VERSION, createNewGame, serializeSave } from '@ro-idle/game-core'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFakeOnlineServer } from '../../online/fake-backend.ts'
import { createOnlineSave, createOnlineStatus, type OnlineSave } from '../../online/online-save.ts'
import { createMemorySessionStore } from '../../online/session-store.ts'
import type { OnlineLink } from '../../save/envelope.ts'

vi.mock('../../ui/art.tsx', async () => ({ ...(await vi.importActual('../../ui/art.tsx')), useBoxSize: () => ({ size: { width: 200, height: 20 }, onLayout: () => {} }) }))
// react-native-web's Modal keeps a closed popup on screen until a CSS fade ends, which happy-dom never ends: a popup
// here is its title, text and buttons while visible, nothing when not.
vi.mock('../../ui/Popup.tsx', async () => {
  const { createElement: h } = await import('react')
  type Button = { label: string; onPress: () => void; disabled?: boolean }
  return {
    Popup: (props: { visible: boolean; title?: string; buttons?: Button[]; children?: unknown }) =>
      props.visible
        ? h(
            'div',
            null,
            h('div', null, props.title),
            props.children as never,
            ...(props.buttons ?? []).map((b) => h('button', { key: b.label, disabled: b.disabled, onClick: b.onPress }, b.label))
          )
        : null
  }
})

const opened = vi.hoisted(() => [] as string[])
vi.mock('../../ui/more-target.ts', () => ({ useOpenMore: () => (section: string) => void opened.push(section) }))

import { useToastLayer } from '../../ui/toast-store.ts'
import { OnlineOfferDialog } from './ConflictDialog.tsx'
import { OnlineSaveSection } from './OnlineSaveSection.tsx'
import { OnlineStopDialog } from './OnlineStopDialog.tsx'

afterEach(cleanup)

const EMAIL = 'owner@example.com'
const ACCOUNT = `user-${EMAIL}`

/**
 * A signed-in device that descends from revision 2, while the server holds revision 5 made on the exe: the
 * situation both dialogs are for (review M8).
 */
async function twoDevices(): Promise<{ online: OnlineSave; server: ReturnType<typeof createFakeOnlineServer>; replaced: OnlineLink[] }> {
  const server = createFakeOnlineServer()
  server.put(EMAIL, { save: serializeSave(createNewGame(2)), saveVersion: CURRENT_SAVE_VERSION, revision: 5, updatedAtMs: server.nowMs - 60_000, device: 'exe' })
  const state = createNewGame(1)
  let link: OnlineLink | null = { account: ACCOUNT, baseRevision: 2, unanswered: null }
  const replaced: OnlineLink[] = []
  const online = createOnlineSave({
    backend: server.client({ signedInAs: EMAIL }),
    local: {
      onlineLink: () => link,
      setOnlineLink: async (next) => void (link = next),
      replaceWithOnline: async (_state, next) => {
        link = next
        replaced.push(next)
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
    status: createOnlineStatus(true),
    log: () => {}
  })
  await online.init()
  return { online, server, replaced }
}

describe('Replace dialog (Save online over another device’s save)', () => {
  it('asks first; Cancel uploads nothing; Replace uploads over the revision shown', async () => {
    const { online, server } = await twoDevices()
    online.dismissOffer()
    render(<OnlineSaveSection online={online} />)
    expect(screen.queryByText('Replace the online save?')).toBeNull()

    await act(async () => {
      fireEvent.click(screen.getByTestId('online-keep-device'))
    })
    expect(screen.getByText('Replace the online save?')).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByText('Cancel'))
    })
    expect(screen.queryByText('Replace the online save?')).toBeNull()
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(5)
    expect(server.rows.get(EMAIL)!.meta.device).toBe('exe')

    await act(async () => {
      fireEvent.click(screen.getByTestId('online-keep-device'))
    })
    await act(async () => {
      fireEvent.click(screen.getByText('Replace'))
    })
    expect(screen.queryByText('Replace the online save?')).toBeNull()
    expect(server.rows.get(EMAIL)!.meta.revision).toBeGreaterThan(5)
    expect(server.rows.get(EMAIL)!.meta.device).toBe('phone')
  })
})

/** Another question on screen: every sheet and popup of the kit holds such a layer while it is open. */
function OtherQuestion({ open }: { open: boolean }) {
  useToastLayer(open)
  return null
}

describe('Offer dialog at the start (a newer online save)', () => {
  it('waits while another window is open, comes up when it closes, and stays when a new one opens over it', async () => {
    const { online } = await twoDevices()
    const page = (open: boolean) => (
      <>
        <OtherQuestion open={open} />
        <OnlineOfferDialog online={online} />
      </>
    )
    const { rerender } = render(page(true))
    expect(screen.queryByText('Load online save')).toBeNull()
    rerender(page(false))
    expect(screen.getByText('Load online save')).toBeTruthy()
    rerender(page(true))
    expect(screen.getByText('Load online save')).toBeTruthy()
  })

  it("“Keep this device's” closes it and uploads nothing", async () => {
    const { online, server } = await twoDevices()
    render(<OnlineOfferDialog online={online} />)
    expect(screen.getByText('Online save')).toBeTruthy()
    const uploadsBefore = server.requests.filter((name) => name === 'uploadSave').length
    await act(async () => {
      fireEvent.click(screen.getByText("Keep this device's"))
    })
    expect(screen.queryByText("Keep this device's")).toBeNull()
    expect(server.requests.filter((name) => name === 'uploadSave').length).toBe(uploadsBefore)
    expect(server.rows.get(EMAIL)!.meta.revision).toBe(5)
  })

  it('“Load online save” replaces this device’s game with revision 5 and closes', async () => {
    const { online, replaced } = await twoDevices()
    render(<OnlineOfferDialog online={online} />)
    await act(async () => {
      fireEvent.click(screen.getByText('Load online save'))
    })
    expect(replaced).toEqual([{ account: ACCOUNT, baseRevision: 5, unanswered: null }])
    expect(screen.queryByText('Load online save')).toBeNull()
  })
})

describe('OnlineStopDialog', () => {
  const Sheet = () => (useToastLayer(true), null)
  const title = 'Online saving has stopped'

  it('waits for a free moment, says it once, and leads to More', async () => {
    const { online, server } = await twoDevices()
    act(() => online.dismissOffer())
    const { rerender } = render(<><OnlineStopDialog online={online} /><Sheet /></>)
    // Another device has uploaded: its own window asks, this one says nothing.
    expect(online.status.getState().stop?.kind).toBe('otherDevice')
    expect(screen.queryByText(title)).toBeNull()
    server.expireSessions()
    await act(async () => void (await online.lookAgain()))
    expect(screen.queryByText(title)).toBeNull()
    rerender(<OnlineStopDialog online={online} />)
    expect(screen.getByText(title)).toBeTruthy()
    expect(screen.getByText(/You were signed out/)).toBeTruthy()
    fireEvent.click(screen.getByText('Open More'))
    expect(opened).toEqual(['online'])
    expect(screen.queryByText(title)).toBeNull()
    await act(async () => void (await online.lookAgain()))
    expect(screen.queryByText(title)).toBeNull()
    expect(online.status.getState().stop).toEqual({ kind: 'signedOut', told: true })
  })
})
