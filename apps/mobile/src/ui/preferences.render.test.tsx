// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => { cleanup(); vi.resetModules(); vi.doUnmock('../save/device-storage') })

describe('visual preferences loaded flag', () => {
  it('is false until the stored value is read, then true with the stored value', async () => {
    let resolve: (text: string | null) => void = () => {}
    vi.doMock('../save/device-storage', () => ({ deviceStorage: { read: () => new Promise<string | null>((r) => { resolve = r }), write: async () => {} } }))
    const { useVisualPreferences } = await import('./preferences.ts')
    const seen: Array<{ loaded: boolean; reduceAnimations: boolean }> = []
    function Probe() { const p = useVisualPreferences(); seen.push({ loaded: p.loaded, reduceAnimations: p.reduceAnimations }); return null }
    render(<Probe />)
    expect(seen[seen.length - 1]).toEqual({ loaded: false, reduceAnimations: false })
    await act(async () => { resolve('{"reduceAnimations":true}') })
    expect(seen[seen.length - 1]).toEqual({ loaded: true, reduceAnimations: true })
  })
  it('becomes loaded even when the read fails', async () => {
    vi.doMock('../save/device-storage', () => ({ deviceStorage: { read: () => Promise.reject(new Error('x')), write: async () => {} } }))
    const { useVisualPreferences } = await import('./preferences.ts')
    let last = false
    function Probe() { last = useVisualPreferences().loaded; return null }
    render(<Probe />)
    await act(async () => {})
    expect(last).toBe(true)
  })
})
