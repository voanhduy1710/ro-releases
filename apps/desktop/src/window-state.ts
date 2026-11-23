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
