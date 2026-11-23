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

  it("rejects non-finite and absurd sizes", () => {
    expect(restoreWindowState({ width: Infinity, height: Infinity }, screens)).toEqual(defaultWindowState)
    expect(restoreWindowState({ width: NaN, height: 800 }, screens)).toEqual(defaultWindowState)
    expect(restoreWindowState({ width: 9e8, height: 1.6e9 }, screens)).toEqual(defaultWindowState)
  })

  it("clamps default and saved sizes to a 1366x768 display (work area 728 high), 9:16, not under 360x640", () => {
    const small = [{ x: 0, y: 0, width: 1366, height: 728 }]
    for (const saved of [null, { width: 450, height: 800 }, { x: 0, y: 0, width: 450, height: 800 }, { width: 9e8, height: 1.6e9 }]) {
      const r = restoreWindowState(saved, small)
      expect(r.height).toBeLessThanOrEqual(728)
      expect(r.height).toBeGreaterThanOrEqual(640)
      expect(r.width).toBeGreaterThanOrEqual(360)
      expect(Math.abs(r.width * 16 - r.height * 9)).toBeLessThanOrEqual(16)
    }
  })

  it("never goes under 360x640 even on a tiny display", () => {
    expect(restoreWindowState(null, [{ x: 0, y: 0, width: 800, height: 500 }])).toMatchObject({ width: 360, height: 640 })
  })
})
