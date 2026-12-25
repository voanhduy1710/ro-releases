// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import type { StoreApi } from 'zustand/vanilla'
import type { GameStore } from '../../store/game-store.ts'

/**
 * The map list draws only the rows near the window. The other tests cannot see that: without a layout every height is 0
 * and a list keeps its first 12 rows. Here a tiny layout gives sizes: a map row is 77 high, a button 44, a scroll box is
 * as high as the sheet leaves it (600), and everything else is as high as what is in it. As in a browser, a scroll box
 * inside another scroll box has no limit of its own, so its list believes that every row is in view.
 */
const runtime = vi.hoisted(() => ({ store: null as StoreApi<GameStore> | null }))
vi.mock('../../store/use-game.ts', async () => {
  const { useStore } = await import('zustand')
  return {
    gameStore: { getState: () => runtime.store!.getState() },
    useGame: <T,>(selector: (store: GameStore) => T): T => useStore(runtime.store!, selector),
    dispatch: () => null
  }
})
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: true, damageNumbers: true }) }))
vi.mock('../../data/asset-index.ts', () => ({
  assetIndex: { uiPiece: () => null, itemIcon: () => null, monsterSheet: () => null, minimap: () => null, mapDisplayName: (map: string) => map }
}))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ SpriteCanvas: () => null, spriteNowMs: () => 0 }))

const ROW = 77, BOX = 600
const isRow = (el: Element): boolean => el.getAttribute('role') === 'button' && / · Lv /.test(el.textContent ?? '')
const scrolls = (el: Element): boolean => /auto|scroll/.test(getComputedStyle(el).overflowY)
let heights = new Map<Element, number>()
function heightOf(el: Element, inBox = scrolledIn(el)): number {
  const known = heights.get(el)
  if (known !== undefined) return known
  const set = (el as HTMLElement).style?.height
  let height = 0
  if (isRow(el)) height = ROW
  else if (el.getAttribute('role') === 'button') height = 44
  else if (set?.endsWith('px')) height = parseFloat(set)
  else {
    const box = scrolls(el)
    for (const child of Array.from(el.children)) height += heightOf(child, inBox || box)
    if (box && !inBox) height = BOX
  }
  heights.set(el, height)
  return height
}
function scrolledIn(el: Element): boolean {
  for (let at = el.parentElement; at !== null; at = at.parentElement) if (scrolls(at)) return true
  return false
}
function topOf(el: Element): number {
  let top = 0
  for (let at: Element = el; at.parentElement !== null; at = at.parentElement) {
    for (let before = at.previousElementSibling; before !== null; before = before.previousElementSibling) top += heightOf(before)
  }
  return top
}
const watchers = new Set<{ check: () => void }>()
class LayoutWatcher {
  private readonly last = new Map<Element, number | null>()
  constructor(private readonly tell: (entries: { target: Element }[]) => void) { watchers.add(this) }
  observe(el: Element): void { this.last.set(el, null) }
  unobserve(el: Element): void { this.last.delete(el) }
  disconnect(): void { this.last.clear() }
  check(): void {
    const changed = [...this.last.keys()].filter((el) => el.isConnected && heightOf(el) !== this.last.get(el))
    for (const el of changed) this.last.set(el, heightOf(el))
    if (changed.length > 0) this.tell(changed.map((target) => ({ target })))
  }
}

const saved: [object, string, PropertyDescriptor | undefined][] = []
function put(on: object, name: string, what: PropertyDescriptor): void {
  saved.push([on, name, Object.getOwnPropertyDescriptor(on, name)])
  Object.defineProperty(on, name, { configurable: true, ...what })
}
beforeAll(() => {
  put(window, 'ResizeObserver', { value: LayoutWatcher, writable: true })
  put(HTMLElement.prototype, 'offsetHeight', { get(this: Element) { return heightOf(this) } })
  put(HTMLElement.prototype, 'offsetWidth', { get: () => 400 })
  put(HTMLElement.prototype, 'offsetTop', { get(this: Element) { return topOf(this) } })
  put(HTMLElement.prototype, 'offsetLeft', { get: () => 0 })
  put(Element.prototype, 'getBoundingClientRect', { value(this: Element) { const y = topOf(this), height = heightOf(this); return { x: 0, y, left: 0, top: y, width: 400, height, right: 400, bottom: y + height } } })
})
afterAll(() => { for (const [on, name, old] of saved.reverse()) if (old === undefined) Reflect.deleteProperty(on, name); else Object.defineProperty(on, name, old) })
afterEach(cleanup)

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { MapSheet } from './MapSheet.tsx'

/** Lets the list measure itself and draw its next rows until nothing changes any more; the most rows ever drawn. */
async function settle(): Promise<number> {
  const rows = () => screen.queryAllByRole('button').filter(isRow).length
  let most = 0, still = 0, before = -1
  for (let i = 0; i < 80 && still < 4; i++) {
    await act(async () => {
      heights = new Map()
      for (const watcher of watchers) watcher.check()
      await new Promise((done) => setTimeout(done, 60))
    })
    most = Math.max(most, rows())
    still = rows() === before ? still + 1 : 0
    before = rows()
  }
  return most
}

function openAt(level: number): void {
  runtime.store = createGameStore(getGameData(), 7)
  const { dispatch } = runtime.store.getState()
  expect(dispatch({ kind: 'setDebug', on: true })).toBeNull()
  expect(dispatch({ kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } })).toBeNull()
  expect(dispatch({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: level, jobLevel: 40, job: 'Swordman' })).toBeNull()
  const { state } = runtime.store.getState()
  runtime.store.getState().replaceState({ ...state, parties: { ...state.parties, p1: { ...state.parties.p1!, location: 'prontera', town: 'prontera', targetMap: null, activity: { kind: 'idle' }, encounter: null } } })
  render(<MapSheet visible partyId="p1" onClose={() => {}} />)
}

it('the map picker draws the rows near the window, not all of them: flat, by area and with the roam editor open', async () => {
  openAt(45)
  const flat = await settle()
  // More than the 12 rows of the start: the list has measured itself. Three windows above and below, no more.
  expect(flat).toBeGreaterThan(12)
  expect(flat).toBeLessThan(60)
  fireEvent.click(screen.getByRole('button', { name: 'Suited' }))
  fireEvent.click(screen.getByRole('button', { name: 'By area' }))
  expect(await settle()).toBeLessThan(60)
  fireEvent.click(screen.getByRole('button', { name: 'Roam…' }))
  expect(await settle()).toBeLessThan(60)
})
