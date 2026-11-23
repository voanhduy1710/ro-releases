import * as fsp from 'node:fs/promises'

export type WindowState = { x?: number; y?: number; width: number; height: number }
export type DisplayBounds = { x: number; y: number; width: number; height: number }

export const MIN_WIDTH = 360
export const MIN_HEIGHT = 640
export const MAX_SIZE = 16384
// Room for the title bar and borders, since the size is the content size.
const FRAME_ALLOWANCE = 48
export const defaultWindowState: WindowState = { width: 450, height: 800 }

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function fitSize(width: number, height: number, display: DisplayBounds | undefined): { width: number; height: number } {
  if (!display) return { width, height }
  const maxH = Math.min(height, display.height - FRAME_ALLOWANCE, Math.floor(((display.width - 16) * 16) / 9))
  let w = Math.floor((maxH * 9) / 16)
  if (w > width) w = width
  const h = Math.round((w * 16) / 9)
  if (w < MIN_WIDTH || h < MIN_HEIGHT) return { width: MIN_WIDTH, height: MIN_HEIGHT }
  return { width: w, height: h }
}

function largest(displays: DisplayBounds[]): DisplayBounds | undefined {
  return displays.reduce<DisplayBounds | undefined>(
    (best, d) => (!best || d.width * d.height > best.width * best.height ? d : best),
    undefined
  )
}

export function restoreWindowState(saved: unknown, displays: DisplayBounds[]): WindowState {
  const fallback = (): WindowState => fitSize(defaultWindowState.width, defaultWindowState.height, largest(displays))
  if (typeof saved !== 'object' || saved === null) return fallback()
  const { width, height, x, y } = saved as Record<string, unknown>
  if (!isNum(width) || !isNum(height)) return fallback()
  if (width < MIN_WIDTH || height < MIN_HEIGHT || width > MAX_SIZE || height > MAX_SIZE) return fallback()
  // 9:16 within rounding.
  if (Math.abs(width * 16 - height * 9) > 16) return fallback()
  if (!isNum(x) || !isNum(y)) return fitSize(width, height, largest(displays))
  const on = displays.find((d) => x >= d.x && y >= d.y && x < d.x + d.width && y < d.y + d.height)
  if (!on) return fitSize(width, height, largest(displays))
  const size = fitSize(width, height, on)
  const inside = x + size.width <= on.x + on.width && y + size.height <= on.y + on.height
  return inside ? { x, y, ...size } : size
}

export async function loadWindowState(file: string, displays: DisplayBounds[]): Promise<WindowState> {
  try {
    return restoreWindowState(JSON.parse(await fsp.readFile(file, 'utf8')), displays)
  } catch {
    return restoreWindowState(null, displays)
  }
}

export async function saveWindowState(file: string, state: WindowState): Promise<void> {
  await fsp.writeFile(file, JSON.stringify(state), 'utf8')
}

export type Size = { width: number; height: number }

/**
 * Ratio to pass to `BrowserWindow.setAspectRatio` so that the CONTENT area keeps 9:16.
 * Measured on the first real run (Windows 11, Electron 45): Windows applies the ratio to the OUTER window (frame and
 * title bar included) and ignores `extraSize` (macOS only), so `setAspectRatio(9 / 16)` turned a 450 x 800 content
 * area into 456 x 800 (or 471 x 800 while the menu bar was still there), which `restoreWindowState` then refused as
 * not 9:16 - the window never remembered its place. So on Windows the ratio is that of content + frame.
 * `frame` = outer size minus content size, measured after the menu bar is removed.
 *
 * The ratio is exact only at the size it was measured at: the frame is a fixed number of pixels, so at any other
 * size the content drifts from 9:16. With a 16 x 39 frame the content is off by about 1.4 px at height 1000 and
 * about 5.7 px at height 1600. That is why the saved state is forced to exactly 9:16 by `portraitSize`.
 */
export function windowAspectRatio(platform: string, frame: Size, content: Size): number {
  if (platform !== 'win32') return 9 / 16
  const fw = Math.max(0, frame.width)
  const fh = Math.max(0, frame.height)
  return (content.width + fw) / (content.height + fh)
}

/**
 * The size to remember: the content height, with the width forced to 9:16. With an outer-window ratio the content
 * can drift a pixel or two from 9:16 at other sizes; this keeps the saved state acceptable to `restoreWindowState`.
 */
export function portraitSize(content: Size): Size {
  return { width: Math.round((content.height * 9) / 16), height: content.height }
}
