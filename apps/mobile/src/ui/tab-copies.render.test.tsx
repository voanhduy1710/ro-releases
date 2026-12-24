// @vitest-environment happy-dom
import { createRequire } from 'node:module'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

/**
 * A page over the tabs that opens a tab with `push` or `replace` puts a second set of the five tabs on the stack. The
 * copies stay until the app restarts and all of them keep drawing: after six visits to the carried items the Fight
 * page fell from 60 to 3 pictures a second. This runs the real router and route files; only what the pages show is
 * replaced by bare buttons. The router's packages are written for a bundler, so esbuild (the desktop app's) packs them.
 */
const mobile = path.join(import.meta.dirname, '../..')
const { build } = createRequire(path.join(mobile, '../desktop/package.json'))('esbuild') as { build(options: object): Promise<{ outputFiles: { text: string }[] }> }

/** The part of esbuild's plugin interface used here; the app itself does not depend on esbuild. */
interface Packer {
  onLoad(where: { filter: RegExp }, load: (file: { path: string }) => object): void
}

/** The page the tests drive: the router, React's `act`, and a start at a route. */
const PAGE = `
import { act, createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import { ExpoRoot } from 'expo-router/build/ExpoRoot'
import { Stack, router } from 'expo-router'
import * as tabs from './app/(tabs)/_layout.tsx'
import * as storage from './app/(tabs)/storage.tsx'
import * as items from './app/items.tsx'
import { useOpenTab } from './src/ui/open-tab.ts'
const page = (name) => ({ default: () => h('div', { 'data-testid': name }) })
const files = {
  './_layout.tsx': { default: () => { globalThis.tabCopies.openTab = useOpenTab(); return h(Stack, { screenOptions: { headerShown: false } }) } },
  './(tabs)/_layout.tsx': tabs, './(tabs)/storage.tsx': storage, './items.tsx': items,
  './(tabs)/fight.tsx': page('fight'), './(tabs)/party.tsx': page('party'), './(tabs)/character.tsx': page('character'),
  './(tabs)/more.tsx': page('more'), './create.tsx': page('create'), './refine.tsx': page('refine')
}
const context = Object.assign((id) => files[id], { keys: () => Object.keys(files), resolve: (id) => id, id: '0' })
let root
globalThis.tabCopies = {
  router,
  act: (work) => act(async () => { await work() }),
  start: async (location) => {
    if (root) await act(async () => root.unmount())
    document.body.innerHTML = '<div></div>'
    root = createRoot(document.body.firstChild)
    await act(async () => root.render(h(ExpoRoot, { context, location })))
  }
}`

const STUBS: Record<string, string> = {
  'StorageScreen.tsx': `import { createElement as h } from 'react'
    export const StorageScreen = ({ inventory, onOpenRoute }) => h('button', { 'data-testid': inventory ? 'to-storage' : 'to-carried', onClick: () => onOpenRoute(inventory ? '/storage' : '/items') })`,
  'ShellTabBar.tsx': `import { createElement as h } from 'react'
    export const ShellTabBar = ({ state }) => h('div', { 'data-testid': 'tab-bar' }, state.routes[state.index].name)`,
  'look.tsx': 'export const ThemeProvider = ({ children }) => children; export const LookScope = ThemeProvider'
}

interface Driver {
  router: { push(route: string): void; back(): void }
  /** What `useOpenTab` gives in the root layout, where the Welcome back window is. */
  openTab(route: string): void
  act(work: () => void): Promise<void>
  start(location: string): Promise<void>
}
const driver = (): Driver => (globalThis as unknown as { tabCopies: Driver }).tabCopies
const tabBars = (): (string | null)[] => Array.from(document.querySelectorAll('[data-testid=tab-bar]'), (bar) => bar.textContent)
const tap = (id: string): Promise<void> => driver().act(() => Array.from(document.querySelectorAll<HTMLElement>(`[data-testid=${id}]`)).at(-1)!.click())

/** The router leaves short timers behind; one that fires after the last test would find no page. */
const timers: ReturnType<typeof setTimeout>[] = []
afterAll(() => timers.forEach((timer) => clearTimeout(timer)))

beforeAll(async () => {
  const packed = await build({
    stdin: { contents: PAGE, resolveDir: mobile, loader: 'tsx' },
    absWorkingDir: mobile,
    bundle: true,
    write: false,
    format: 'iife',
    platform: 'browser',
    jsx: 'automatic',
    logLevel: 'silent',
    alias: { 'react-native': 'react-native-web' },
    mainFields: ['browser', 'module', 'main'],
    resolveExtensions: ['.web.tsx', '.web.ts', '.web.js', '.tsx', '.ts', '.js', '.json'],
    loader: { '.js': 'jsx', '.png': 'dataurl', '.ttf': 'dataurl' },
    define: { __DEV__: 'false', 'process.env.NODE_ENV': '"development"', 'process.env.EXPO_OS': '"web"' },
    plugins: [
      {
        name: 'bare-pages',
        setup(packer: Packer) {
          packer.onLoad({ filter: /[\\/]src[\\/].*(StorageScreen|ShellTabBar|look)\.tsx$/ }, (file) => ({ contents: STUBS[path.basename(file.path)]!, loader: 'tsx', resolveDir: mobile }))
          // Types only, but published as JavaScript that imports them.
          packer.onLoad({ filter: /ts-declarations[\\/]global\.js$/ }, () => ({ contents: '' }))
        }
      }
    ]
  })
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  const later = (run: () => void, ms?: number): ReturnType<typeof setTimeout> => {
    const timer = setTimeout(run, ms)
    timers.push(timer)
    return timer
  }
  new Function('setTimeout', packed.outputFiles[0]!.text)(later)
})

describe('copies of the tab screens', () => {
  beforeEach(() => driver().start('/storage'))

  it('Carried and back to Storage keeps the one set of tabs, however often', async () => {
    for (let round = 0; round < 3; round++) {
      await tap('to-carried')
      await tap('to-storage')
      expect(tabBars()).toEqual(['storage'])
    }
  })

  it('Carried opened from a link, with no tabs under it, still leads to Storage', async () => {
    await driver().start('/items')
    await tap('to-storage')
    expect(tabBars()).toEqual(['storage'])
  })

  // Welcome back can come up over any page, and a new character is made on a page over the tabs.
  it.each(['/refine', '/items', '/create?from=character'])('a tab opened over %s closes that page', async (over) => {
    await driver().act(() => driver().router.push(over))
    await driver().act(() => driver().openTab('/character?tab=status&id=c1&at=5'))
    expect(tabBars()).toEqual(['character'])
    expect(location.search).toBe('?tab=status&id=c1&at=5')
  })

  it('a tab opened from another tab opens, and Back leaves it', async () => {
    await driver().start('/fight')
    await driver().act(() => driver().openTab('/character?tab=status&id=c1&at=5'))
    expect(tabBars()).toEqual(['character'])
    await driver().act(() => driver().router.back())
    expect(tabBars()).toEqual(['fight'])
  })

  it('the first character, with no tabs yet, leads to the tabs', async () => {
    await driver().start('/create')
    await driver().act(() => driver().openTab('/fight'))
    expect(tabBars()).toEqual(['fight'])
  })
})
