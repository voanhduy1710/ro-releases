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
/** More rows than this and the list is not limited any more: the 12 of the start stay, and 5 windows of 600 hold 39. */
const LIMIT = 60
/** Height of a button that is no map row; the tests change it, as a narrower window does when the chips need another line. */
let button = 44
const isRow = (el: Element): boolean => el.getAttribute('role') === 'button' && / · Lv /.test(el.textContent ?? '')
const boxes = new WeakMap<Element, boolean>()
function scrolls(el: Element): boolean {
  const known = boxes.get(el)
  if (known !== undefined) return known
  const box = /auto|scroll/.test(getComputedStyle(el).overflowY)
  if (el.isConnected) boxes.set(el, box)
  return box
}
let heights = new Map<Element, number>()
function heightOf(el: Element, inBox = scrolledIn(el)): number {
  const known = heights.get(el)
  if (known !== undefined) return known
  const set = (el as HTMLElement).style?.height
  let height = 0
  if (isRow(el)) height = ROW
  else if (el.getAttribute('role') === 'button') height = button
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
/** The height of what is in a scroll box. */
const contentOf = (el: Element): number => Array.from(el.children).reduce((sum, child) => sum + heightOf(child, true), 0)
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
  put(HTMLElement.prototype, 'scrollHeight', { get(this: Element) { return contentOf(this) } })
  put(HTMLElement.prototype, 'offsetLeft', { get: () => 0 })
  put(Element.prototype, 'getBoundingClientRect', { value(this: Element) { const y = topOf(this), height = heightOf(this); return { x: 0, y, left: 0, top: y, width: 400, height, right: 400, bottom: y + height } } })
})
afterAll(() => { for (const [on, name, old] of saved.reverse()) if (old === undefined) Reflect.deleteProperty(on, name); else Object.defineProperty(on, name, old) })
afterEach(() => { cleanup(); button = 44 })

import { getGameData } from '../../data/game-data.ts'
import { createGameStore } from '../../store/game-store.ts'
import { MapSheet } from './MapSheet.tsx'

/** Lets the list measure itself and draw its next rows until nothing changes any more; the most rows ever drawn. */
async function settle(): Promise<number> {
  const rows = () => screen.queryAllByRole('button').filter(isRow).length
  let most = 0, still = 0, before = -1
  for (let i = 0; i < 80 && still < 4 && most < LIMIT; i++) {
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

/** One use of the picker. A name is a button; the others are named after what the player does. */
const steps: Record<string, () => void> = {
  ...Object.fromEntries(['Suited', 'By area', 'Field', 'Dungeon', 'All', 'Roam…', 'Close roam editor'].map((name) => [name, () => press(name)])),
  'an area': () => { press(/^Area: /); press('Prontera') },
  'all areas': () => { press(/^Area: /); press('All areas') },
  'type por': () => search('por'),
  'clear the search': () => search(''),
  'more lines of chips': () => { button = 70 },
  'fewer lines of chips': () => { button = 44 },
  'scroll to the middle': () => scrollTo(0.5),
  'scroll to the end': () => scrollTo(1),
  'scroll to the top': () => scrollTo(0)
}
const press = (name: string | RegExp): void => { fireEvent.click(screen.getByRole('button', { name })) }
const search = (text: string): void => { fireEvent.change(screen.getByTestId('map-search'), { target: { value: text } }) }
function scrollTo(part: number): void {
  heights = new Map()
  const list = screen.getByTestId('map-list')
  list.scrollTop = part * Math.max(0, list.scrollHeight - BOX)
  fireEvent.scroll(list)
}

/** Does the steps one after the other and looks after each one: few rows in the page, and no hole in the window. */
async function walk(names: string[]): Promise<void> {
  for (const [i, name] of names.entries()) {
    steps[name]!()
    const most = await settle(), after = names.slice(0, i + 1).join(' > ')
    expect(most, after).toBeLessThan(LIMIT)
    expect(hole(), `empty place in the window after ${after}`).toBeNull()
  }
}
/** The first empty blank space inside the window, or null. A browser moves a list back that became too short for its place. */
function hole(): string | null {
  heights = new Map()
  const list = screen.getByTestId('map-list')
  const from = Math.min(list.scrollTop, Math.max(0, list.scrollHeight - BOX)), top = topOf(list)
  for (const el of Array.from(list.querySelectorAll<HTMLElement>('div'))) {
    if (el.children.length > 0 || !el.style.height.endsWith('px') || heightOf(el) < ROW) continue
    const y = topOf(el) - top
    if (y < from + BOX && y + heightOf(el) > from) return `${y} to ${y + heightOf(el)}, window from ${from}`
  }
  return null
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

it('the map picker draws the rows near the window when it opens', async () => {
  openAt(45)
  const flat = await settle()
  // More than the 12 rows of the start: the list has measured itself. Two windows above and below, no more.
  expect(flat).toBeGreaterThan(12)
  expect(flat).toBeLessThan(LIMIT)
})

// Each order starts from a fresh picker. The first ones are every control alone.
it.each([
  [['Suited', 'Suited']],
  [['By area', 'By area']],
  [['Field', 'Dungeon', 'All']],
  [['an area', 'all areas']],
  [['type por', 'clear the search']],
  [['Roam…', 'Close roam editor']],
  [['By area', 'Suited', 'By area', 'Suited']],
  [['Dungeon', 'Field', 'All', 'Suited']],
  [['an area', 'Suited', 'all areas', 'type por', 'clear the search']],
  [['Roam…', 'Suited', 'By area', 'Close roam editor', 'Dungeon', 'All']],
  [['Suited', 'more lines of chips', 'scroll to the middle', 'fewer lines of chips', 'scroll to the end', 'Suited', 'scroll to the top']],
  [['Suited', 'scroll to the middle', 'Roam…', 'By area', 'scroll to the end', 'Close roam editor', 'scroll to the top']]
])('and after every single step: %j', async (names) => {
  openAt(45)
  await settle()
  await walk(names)
})

it.each([[15, 1], [30, 2], [80, 4]])('and in 15 random steps, at level %i', async (level, seed) => {
  openAt(level)
  await settle()
  let at = seed
  const names: string[] = []
  for (let i = 0, open = false; i < 15; i++) {
    const usable = Object.keys(steps).filter((name) => name !== (open ? 'Roam…' : 'Close roam editor'))
    at = (at * 48271) % 2147483647
    const name = usable[at % usable.length]!
    if (name === 'Roam…' || name === 'Close roam editor') open = !open
    names.push(name)
  }
  await walk(names)
})

it.each([['closed', false], ['open', true]])('after a jump the row in view stays where it is, with the roam editor %s', async (_, roam) => {
  openAt(45)
  press('Suited')
  if (roam) press('Roam…')
  await settle()
  const list = screen.getByTestId('map-list'), inView = (el: Element) => topOf(el) - topOf(list) - list.scrollTop
  const rows = () => screen.queryAllByRole('button').filter(isRow)
  scrollTo(0.5)
  let row: HTMLElement | undefined
  let first = 0
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      for (const watcher of watchers) { heights = new Map(); watcher.check() }
      await new Promise((done) => setTimeout(done, 60))
    })
    heights = new Map()
    if (row === undefined) {
      row = rows().find((el) => inView(el) >= 0 && inView(el) < BOX)
      if (row !== undefined) first = inView(row)
    } else expect(inView(row), `the row after ${i} looks`).toBe(first)
  }
  expect(row).toBeDefined()
})
