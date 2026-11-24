// Built by scripts/build.mjs to dist/main.js (ESM), next to dist/preload.js (one CommonJS file, required by
// `sandbox: true`). See "How to build and run" in apps/desktop/README.md.
import { app, BrowserWindow, ipcMain, net, Notification, protocol, screen, session, shell } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import electronUpdater from 'electron-updater'
import { statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_SCHEME, registerAppProtocol } from './app-protocol.ts'
import { resolveOptions } from './cli-options.ts'
import {
  appVersionReply,
  channels,
  isTrustedSender,
  validateNoArgs,
  validateNotify,
  validateSaveRead,
  validateSaveRemove,
  validateSaveRename,
  validateSaveWrite
} from './ipc.ts'
import { devtoolsAllowed, devtoolsDecision } from './devtools-guard.ts'
import { createQuitFlow } from './quit-flow.ts'
import { readSave, removeSave, removeStaleTemps, renameSave, writeSave } from './save-files.ts'
import {
  loadWindowState,
  MIN_HEIGHT,
  MIN_WIDTH,
  portraitSize,
  saveWindowState,
  windowAspectRatio
} from './window-state.ts'
import type { Smoke } from './smoke.ts'
import { createUpdater, type AutoUpdaterLike } from './updater.ts'

const FLUSH_LIMIT_MS = 3000

// The read-only release token, put in by scripts/build.mjs from secrets/update-token.txt at build time ('' when
// that file is missing). It is in the packaged app only, never in git.
declare const __RO_IDLE_UPDATE_TOKEN__: string
const UPDATE_TOKEN = typeof __RO_IDLE_UPDATE_TOKEN__ === 'string' ? __RO_IDLE_UPDATE_TOKEN__ : ''

// True only in a build made with RO_IDLE_ALLOW_DEVTOOLS=1 (scripts/build.mjs). A normal packaged exe refuses every
// remote-debugging / devtools switch and has devtools off (devtools-guard.ts).
declare const __RO_IDLE_ALLOW_DEVTOOLS__: boolean
const BUILT_WITH_DEVTOOLS = typeof __RO_IDLE_ALLOW_DEVTOOLS__ === 'boolean' ? __RO_IDLE_ALLOW_DEVTOOLS__ : false
const DEVTOOLS = devtoolsAllowed({ isPackaged: app.isPackaged, builtWithDevtools: BUILT_WITH_DEVTOOLS })
const devtoolsStart = devtoolsDecision({ isPackaged: app.isPackaged, builtWithDevtools: BUILT_WITH_DEVTOOLS, argv: process.argv })
if (devtoolsStart.kind === 'refuse') {
  // Chromium may already listen on the debugging port; leave at once, before any window or save is touched.
  console.error(`[ro-idle] refusing to start: ${devtoolsStart.switches.map((name) => `--${name}`).join(', ')} is not allowed in this build`)
  for (const name of devtoolsStart.switches) app.commandLine.removeSwitch(name)
  app.exit(3)
  // app.exit returns; stop here so no later top-level code (paths, the single-instance lock, start) runs.
  process.exit(3)
}

// The page plays on once a second while the window is minimised (apps/mobile hidden-ticker.ts). Chromium would
// slow a long-hidden page's timers to once a minute; the game copes, but every second keeps it smooth.
app.commandLine.appendSwitch('disable-features', 'IntensiveWakeUpThrottling')

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

// Development flags (--web-dist, --user-data-dir, --smoke) exist only when not packaged; a packaged build never
// parses argv or env (see resolveOptions).
const options = resolveOptions({ isPackaged: app.isPackaged, argv: process.argv, env: process.env, cwd: process.cwd() })
// The single-instance lock lives in the userData folder, so the folder must be set before taking it.
if (options.userDataDir) app.setPath('userData', options.userDataDir)
// The installed exe keeps its save in %APPDATA%\RO Idle (not the package name's @ro-idle\desktop).
else if (app.isPackaged) app.setPath('userData', path.join(app.getPath('appData'), 'RO Idle'))

if (!app.requestSingleInstanceLock()) {
  console.log('[ro-idle] another instance is running (single-instance lock refused); focusing it and exiting')
  app.quit()
} else {
  void start()
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile()
  } catch {
    return false
  }
}

async function start(): Promise<void> {
  let win: BrowserWindow | null = null
  let smoke: Smoke | null = null

  app.on('second-instance', () => {
    console.log('[ro-idle] second instance started; focusing this window')
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
    smoke?.noteSecondInstance(win.isFocused())
  })

  await app.whenReady()

  const saveDir = path.join(app.getPath('userData'), 'save')
  const stateFile = path.join(app.getPath('userData'), 'window-state.json')
  // --web-dist / RO_IDLE_WEB_DIST, else packaged: resources/dist (extraResources, Task 3), else the web export of
  // apps/mobile.
  const distDir =
    options.webDist ??
    (app.isPackaged ? path.join(process.resourcesPath, 'dist') : path.resolve(import.meta.dirname, '../../mobile/dist'))

  registerAppProtocol(protocol, net, distDir, isFile, (p) => pathToFileURL(p).toString())

  // The game asks for nothing (camera, microphone, notifications go through the bridge): refuse every permission.
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  // Temp files of writes cut off by a kill or a crash (older than a minute; a younger one may be a write under way).
  void removeStaleTemps(saveDir, Date.now()).then((removed) => {
    if (removed.length > 0) console.log(`[ro-idle] removed stale temp files: ${removed.join(', ')}`)
  })

  const trusted = (event: IpcMainEvent | IpcMainInvokeEvent): void => {
    if (!isTrustedSender(event.senderFrame?.url ?? '')) throw new Error('untrusted sender')
  }

  // Assign returnValue exactly once: Electron replies on the first assignment (an untrusted sender gets '').
  ipcMain.on(channels.appVersion, (event) => {
    event.returnValue = appVersionReply(event.senderFrame?.url ?? '', () => app.getVersion())
  })
  // Save writes and renames under way: quitting waits for them (a save the page starts while the window closes must
  // not be cut off half-written).
  const pending = new Set<Promise<unknown>>()
  const track = <T>(work: Promise<T>): Promise<T> => {
    pending.add(work)
    void work.then(
      () => pending.delete(work),
      () => pending.delete(work)
    )
    return work
  }
  /** Resolves once no save call has run for `quietMs` (a save is several calls in a row), or after `limitMs`. */
  const savesQuiet = async (quietMs: number, limitMs: number): Promise<void> => {
    const until = Date.now() + limitMs
    let lastBusy = Date.now()
    while (Date.now() < until) {
      if (pending.size > 0) {
        await Promise.race([Promise.allSettled([...pending]), new Promise((r) => setTimeout(r, until - Date.now()))])
        lastBusy = Date.now()
      } else if (Date.now() - lastBusy >= quietMs) return
      else await new Promise((r) => setTimeout(r, 25))
    }
  }
  ipcMain.handle(channels.saveRead, (e, ...a) => (trusted(e), readSave(saveDir, validateSaveRead(a).name)))
  ipcMain.handle(channels.saveWrite, (e, ...a) => {
    trusted(e)
    const { name, text } = validateSaveWrite(a)
    return track(writeSave(saveDir, name, text))
  })
  ipcMain.handle(channels.saveRemove, (e, ...a) => (trusted(e), removeSave(saveDir, validateSaveRemove(a).name)))
  ipcMain.handle(channels.saveRename, (e, ...a) => {
    trusted(e)
    const { from, to } = validateSaveRename(a)
    return track(renameSave(saveDir, from, to))
  })
  // Self-update (stage 7 Task 3): the page asks for the first check when it has loaded, then every 6 hours.
  const updater = createUpdater({
    autoUpdater: () => electronUpdater.autoUpdater as unknown as AutoUpdaterLike,
    token: UPDATE_TOKEN,
    isPackaged: app.isPackaged,
    feed: { owner: 'voanhduy1710', repo: 'ro-idle-releases' },
    // Saves, then lets the coming quit (quitAndInstall's) through at once: no second flush racing the installer.
    flush: async () => {
      await flushPage()
      flow.markFlushed()
    },
    send: (state) => {
      if (win && !win.isDestroyed()) win.webContents.send(channels.updateState, state)
    },
    setInterval: (fn, ms) => setInterval(fn, ms),
    log: (line) => console.log(`[ro-idle] ${line}`)
  })
  updater.start()
  ipcMain.handle(channels.updateCheck, (e, ...a) => {
    trusted(e)
    validateNoArgs(a)
    return updater.check()
  })
  ipcMain.handle(channels.updateInstall, (e, ...a) => {
    trusted(e)
    validateNoArgs(a)
    return updater.install()
  })
  ipcMain.on(channels.notify, (e, ...a) => {
    try {
      trusted(e)
      const { title, body } = validateNotify(a)
      if (win && !win.isDestroyed() && (win.isMinimized() || !win.isFocused())) {
        new Notification({ title, body }).show()
      }
    } catch {
      // invalid call: dropped
    }
  })

  // The page tells us it has saved. Only the flush in progress listens.
  let onFlushed: (() => void) | null = null
  let flushing: Promise<void> | null = null
  /**
   * Asks the page to save (and run its other quit steps); resolves when it says so, or after 3 s. Callers during
   * a flush share it (the updater's and the quit flow's), so no answer goes to the wrong one.
   */
  const flushPage = (): Promise<void> =>
    (flushing ??= new Promise<void>((resolve) => {
      const target = win
      if (!target || target.isDestroyed()) return resolve()
      const timer = setTimeout(resolve, FLUSH_LIMIT_MS)
      onFlushed = () => {
        clearTimeout(timer)
        resolve()
      }
      target.webContents.send(channels.appFlush)
    }).finally(() => {
      onFlushed = null
      flushing = null
    }))
  ipcMain.on(channels.appFlushed, (e) => {
    try {
      trusted(e)
      onFlushed?.()
    } catch {
      // untrusted sender: dropped
    }
  })

  const displays = screen.getAllDisplays().map((d) => d.workArea)
  const state = await loadWindowState(stateFile, displays)
  win = new BrowserWindow({
    ...state,
    useContentSize: true,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: 'RO Idle',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      devTools: DEVTOOLS
    }
  })
  // Order matters (see windowAspectRatio): remove the menu, set the content size, measure the frame, set the ratio,
  // then set the content size again (removing the menu resizes the window asynchronously on Windows).
  win.setMenu(null)
  win.setContentSize(state.width, state.height)
  {
    const outer = win.getBounds()
    const content = win.getContentBounds()
    const frame = { width: outer.width - content.width, height: outer.height - content.height }
    win.setAspectRatio(windowAspectRatio(process.platform, frame, state))
  }
  win.setContentSize(state.width, state.height)
  // The window title stays "RO Idle" whatever the page's <title> says.
  win.on('page-title-updated', (event) => event.preventDefault())

  const isOurs = (url: string): boolean => isTrustedSender(url)
  win.webContents.on('will-navigate', (event, url) => {
    if (!isOurs(url)) event.preventDefault()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const remember = (): void => {
    if (!win || win.isDestroyed() || win.isMinimized() || win.isMaximized()) return
    const b = win.getContentBounds()
    const [x, y] = win.getPosition()
    void saveWindowState(stateFile, { x: x ?? b.x, y: y ?? b.y, ...portraitSize(b) })
  }
  win.on('resized', remember)
  win.on('moved', remember)
  // Quit or close first gives the page up to 3 s to save; the flow cancels every quit/close until then.
  const flow = createQuitFlow({
    requestFlush: flushPage,
    timeoutMs: FLUSH_LIMIT_MS,
    quit: () => {
      remember()
      // Give writes the page started while closing (the hidden page's save) a moment to land.
      void savesQuiet(150, 1500).then(() => app.quit())
    },
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>)
  })
  app.on('before-quit', (event) => {
    if (flow.onBeforeQuit() === 'prevent') event.preventDefault()
  })
  win.on('close', (event) => {
    remember()
    if (flow.onWindowClose() === 'prevent') event.preventDefault()
  })
  win.on('closed', () => {
    win = null
    app.quit()
  })

  if (!app.isPackaged && options.smoke) {
    const { createSmoke } = await import('./smoke.ts')
    smoke = createSmoke(win, options.smoke, app.getPath('userData'), () => isFile(path.join(saveDir, 'smoke-flushed.json')))
  }
  let loadError: unknown = null
  try {
    await win.loadURL('app://game/')
  } catch (error) {
    loadError = error
    console.error('[ro-idle] page failed to load:', error)
  }
  if (smoke) await smoke.run(loadError)
}
