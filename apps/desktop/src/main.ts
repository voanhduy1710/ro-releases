// Built by scripts/build.mjs to dist/main.js (ESM), next to dist/preload.js (one CommonJS file, required by
// `sandbox: true`). See "How to build and run" in apps/desktop/README.md.
import { app, BrowserWindow, ipcMain, net, Notification, protocol, screen, shell } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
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
  validateSaveWrite
} from './ipc.ts'
import { createQuitFlow } from './quit-flow.ts'
import { readSave, removeSave, writeSave } from './save-files.ts'
import {
  loadWindowState,
  MIN_HEIGHT,
  MIN_WIDTH,
  portraitSize,
  saveWindowState,
  windowAspectRatio
} from './window-state.ts'
import type { DesktopUpdateState } from './bridge-types.ts'
import type { Smoke } from './smoke.ts'

const FLUSH_LIMIT_MS = 3000

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

// Development flags (--web-dist, --user-data-dir, --smoke) exist only when not packaged; a packaged build never
// parses argv or env (see resolveOptions).
const options = resolveOptions({ isPackaged: app.isPackaged, argv: process.argv, env: process.env, cwd: process.cwd() })
// The single-instance lock lives in the userData folder, so the folder must be set before taking it.
if (options.userDataDir) app.setPath('userData', options.userDataDir)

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

  const trusted = (event: IpcMainEvent | IpcMainInvokeEvent): void => {
    if (!isTrustedSender(event.senderFrame?.url ?? '')) throw new Error('untrusted sender')
  }

  // Assign returnValue exactly once: Electron replies on the first assignment (an untrusted sender gets '').
  ipcMain.on(channels.appVersion, (event) => {
    event.returnValue = appVersionReply(event.senderFrame?.url ?? '', () => app.getVersion())
  })
  ipcMain.handle(channels.saveRead, (e, ...a) => (trusted(e), readSave(saveDir, validateSaveRead(a).name)))
  ipcMain.handle(channels.saveWrite, (e, ...a) => {
    trusted(e)
    const { name, text } = validateSaveWrite(a)
    return writeSave(saveDir, name, text)
  })
  ipcMain.handle(channels.saveRemove, (e, ...a) => (trusted(e), removeSave(saveDir, validateSaveRemove(a).name)))
  // Task 3 replaces these two with the updater.
  ipcMain.handle(channels.updateCheck, (e, ...a): DesktopUpdateState => {
    trusted(e)
    validateNoArgs(a)
    return { kind: 'failed', message: 'updates are not set up in this build' }
  })
  ipcMain.handle(channels.updateInstall, (e) => trusted(e))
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
      nodeIntegration: false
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
    requestFlush: () =>
      new Promise<void>((resolve) => {
        const target = win
        if (!target || target.isDestroyed()) return resolve()
        onFlushed = resolve
        target.webContents.send(channels.appFlush)
      }),
    timeoutMs: FLUSH_LIMIT_MS,
    quit: () => {
      remember()
      app.quit()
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
