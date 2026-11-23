import * as fsp from 'node:fs/promises'

export type WindowState = { x?: number; y?: number; width: number; height: number }
export type DisplayBounds = { x: number; y: number; width: number; height: number }

export const MIN_WIDTH = 360
export const MIN_HEIGHT = 640
export const defaultWindowState: WindowState = { width: 450, height: 800 }

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

export function restoreWindowState(saved: unknown, displays: DisplayBounds[]): WindowState {
  if (typeof saved !== 'object' || saved === null) return { ...defaultWindowState }
  const { width, height, x, y } = saved as Record<string, unknown>
  if (!isNum(width) || !isNum(height)) return { ...defaultWindowState }
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return { ...defaultWindowState }
  // 9:16 within rounding.
  if (Math.abs(width * 16 - height * 9) > 16) return { ...defaultWindowState }
  const size = { width, height }
  if (!isNum(x) || !isNum(y)) return size
  const inside = displays.some(
    (d) => x >= d.x && y >= d.y && x + width <= d.x + d.width && y + height <= d.y + d.height
  )
  return inside ? { x, y, ...size } : size
}

export async function loadWindowState(file: string, displays: DisplayBounds[]): Promise<WindowState> {
  try {
    return restoreWindowState(JSON.parse(await fsp.readFile(file, 'utf8')), displays)
  } catch {
    return { ...defaultWindowState }
  }
}

export async function saveWindowState(file: string, state: WindowState): Promise<void> {
  await fsp.writeFile(file, JSON.stringify(state), 'utf8')
}
