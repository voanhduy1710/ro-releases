import { describe, expect, it } from 'vitest'
import { defaultWindowState, restoreWindowState } from './window-state.ts'

const screens = [{ x: 0, y: 0, width: 1920, height: 1080 }]

describe('restoreWindowState', () => {
  it('keeps a valid saved state', () => {
    expect(restoreWindowState({ x: 100, y: 50, width: 450, height: 800 }, screens)).toEqual({
      x: 100,
      y: 50,
      width: 450,
      height: 800
    })
  })

  it('falls back to centred when the position is outside every screen', () => {
    expect(restoreWindowState({ x: 5000, y: 50, width: 450, height: 800 }, screens)).toEqual({
      width: 450,
      height: 800
    })
  })

  it('falls back to the default for bad shapes, tiny sizes and non-9:16', () => {
    expect(restoreWindowState('nope', screens)).toEqual(defaultWindowState)
    expect(restoreWindowState({ width: '450', height: 800 }, screens)).toEqual(defaultWindowState)
    expect(restoreWindowState({ width: 300, height: 533 }, screens)).toEqual(defaultWindowState)
    expect(restoreWindowState({ width: 800, height: 450 }, screens)).toEqual(defaultWindowState)
  })
})
