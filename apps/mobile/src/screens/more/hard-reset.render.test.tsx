// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const runtime = vi.hoisted(() => ({ reset: vi.fn(), replace: vi.fn() }))
vi.mock('expo-router', () => ({ useRouter: () => ({ replace: runtime.replace }) }))
vi.mock('../../online/app-online.ts', () => ({ onlineSave: { hardResetLocal: runtime.reset }, useOnlineStatus: (selector: (state: { busy: boolean }) => unknown) => selector({ busy: false }) }))
vi.mock('../../save/app-save.ts', () => ({ useSaveStatus: (selector: (state: { phase: string; resetting: boolean }) => unknown) => selector({ phase: 'ready', resetting: false }) }))
vi.mock('../../data/asset-index.ts', () => ({ assetIndex: { uiPiece: () => null } }))
import { HardResetSection } from './HardResetSection.tsx'

beforeEach(() => { runtime.reset.mockReset().mockResolvedValue({ ok: true }); runtime.replace.mockReset() })
afterEach(cleanup)

describe('Hard reset confirmation', () => {
  it('focuses Cancel by default, requires exact RESET, and starts creation only after backup/reset succeeds', async () => {
    render(<HardResetSection />)
    fireEvent.click(screen.getByTestId('hard-reset'))
    expect(document.activeElement).toBe(screen.getByTestId('hard-reset-cancel'))
    expect(screen.getByText(/Your online save is not touched/)).toBeTruthy()
    const confirm = screen.getByTestId('hard-reset-confirm')
    fireEvent.click(confirm)
    expect(runtime.reset).not.toHaveBeenCalled()
    fireEvent.change(screen.getByTestId('hard-reset-text'), { target: { value: 'reset' } })
    fireEvent.click(confirm)
    expect(runtime.reset).not.toHaveBeenCalled()
    fireEvent.change(screen.getByTestId('hard-reset-text'), { target: { value: 'RESET' } })
    fireEvent.click(confirm)
    await waitFor(() => expect(runtime.replace).toHaveBeenCalledWith('/create'))
    expect(runtime.reset).toHaveBeenCalledTimes(1)
  })

  it('Cancel performs no reset, and a backup failure keeps the dialog and current screen', async () => {
    runtime.reset.mockResolvedValue({ ok: false, message: 'The backup could not be saved.' })
    render(<HardResetSection />)
    fireEvent.click(screen.getByTestId('hard-reset'))
    fireEvent.click(screen.getByTestId('hard-reset-cancel'))
    expect(runtime.reset).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('hard-reset'))
    fireEvent.change(screen.getByTestId('hard-reset-text'), { target: { value: 'RESET' } })
    fireEvent.click(screen.getByTestId('hard-reset-confirm'))
    await screen.findByText('The backup could not be saved.')
    expect(runtime.replace).not.toHaveBeenCalled()
  })
})
