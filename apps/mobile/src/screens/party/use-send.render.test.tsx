// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Command } from '@ro-idle/game-core'

const runtime = vi.hoisted(() => ({ error: null as { message: string } | null }))
vi.mock('../../store/use-game.ts', () => ({ dispatch: (_command: Command) => runtime.error }))

import { hideToast, toastStore } from '../../ui/toast-store.ts'
import { useSend } from './use-send.tsx'

const command: Command = { kind: 'stopRoam', partyId: 'p1' }

beforeEach(() => {
  runtime.error = null
  hideToast()
})
afterEach(cleanup)

describe('useSend (Task 8.1)', () => {
  it('a success text goes to a good toast, not to the message line', () => {
    const { result } = renderHook(() => useSend())
    let ok = false
    act(() => { ok = result.current.send(command, "Mira's party is on its way to Prontera") })
    expect(ok).toBe(true)
    expect(toastStore.getState().current).toMatchObject({ text: "Mira's party is on its way to Prontera", tone: 'good' })
    expect(result.current.note).toBeNull()
  })

  it('no success text, no toast', () => {
    const { result } = renderHook(() => useSend())
    act(() => { result.current.send(command) })
    expect(toastStore.getState().current).toBeNull()
  })

  it('a refusal stays inline in red and raises no toast', () => {
    runtime.error = { message: 'No route.' }
    const { result } = renderHook(() => useSend())
    let ok = true
    act(() => { ok = result.current.send(command, 'Done') })
    expect(ok).toBe(false)
    expect(result.current.note).toEqual({ text: 'No route.', good: false })
    expect(toastStore.getState().current).toBeNull()
  })
})
