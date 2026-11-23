import { describe, expect, it } from 'vitest'
import { defaultWindowState, portraitSize, restoreWindowState, windowAspectRatio } from './window-state.ts'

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

describe('windowAspectRatio', () => {
  // Measured on the first real run: a 450 x 800 content area sits in a 466 x 839 window once the menu is removed.
  const frame = { width: 16, height: 39 }

  it('on Windows is the ratio of content + frame, so the content (not the outer window) stays 9:16', () => {
    const r = windowAspectRatio('win32', frame, { width: 450, height: 800 })
    expect(r).toBeCloseTo(466 / 839, 10)
    // Windows keeps outer width = r * outer height; the content at 800 high is then exactly 450 wide.
    expect(Math.round(r * (800 + 39)) - 16).toBe(450)
    // Resized by the user to the largest size a 1080p screen allows, the content drifts under 2 px from 9:16
    // (the frame is a fixed size, not a ratio); main saves portraitSize() of it, which restoreWindowState accepts.
    const h = 1032
    const w = Math.round(r * (h + 39)) - 16
    expect(Math.abs(w - (h * 9) / 16)).toBeLessThan(2)
    const restored = restoreWindowState({ x: 0, y: 0, ...portraitSize({ width: w, height: h }) }, [{ x: 0, y: 0, width: 1920, height: 1200 }])
    expect(restored).toMatchObject({ x: 0, y: 0 }) // kept, not the centred fallback
    expect(Math.abs(restored.height - h)).toBeLessThanOrEqual(1)
  })

  it('is 9/16 elsewhere, and ignores a negative frame', () => {
    expect(windowAspectRatio('darwin', frame, { width: 450, height: 800 })).toBe(9 / 16)
    expect(windowAspectRatio('win32', { width: -5, height: -5 }, { width: 450, height: 800 })).toBe(9 / 16)
  })
})

describe('portraitSize', () => {
  it('keeps the height and forces the width to 9:16', () => {
    expect(portraitSize({ width: 456, height: 800 })).toEqual({ width: 450, height: 800 })
    expect(portraitSize({ width: 539, height: 960 })).toEqual({ width: 540, height: 960 })
    expect(portraitSize({ width: 360, height: 640 })).toEqual({ width: 360, height: 640 })
  })

  it('a 456 x 800 state (what the plain 9/16 ratio saved) is refused; its portraitSize is kept', () => {
    expect(restoreWindowState({ x: 10, y: 10, width: 456, height: 800 }, screens)).toEqual(restoreWindowState(null, screens))
    expect(restoreWindowState({ x: 10, y: 10, ...portraitSize({ width: 456, height: 800 }) }, screens)).toEqual({
      x: 10,
      y: 10,
      width: 450,
      height: 800
    })
  })
})
