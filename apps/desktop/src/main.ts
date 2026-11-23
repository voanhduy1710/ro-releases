// Not run yet: needs the web export of stage 7 Task 1, and nothing builds dist/main.js or dist/preload.js yet.
// Before the first run: dist/preload.js must be bundled to ONE CommonJS file, because the window uses
// `sandbox: true` and a sandboxed preload cannot load ES modules or local files. dist/main.js must be built from
// this file and sit next to preload.js. See "Before the first run" in apps/desktop/README.md (stage 7 Task 3).
import { app, BrowserWindow, ipcMain, net, Notification, protocol, screen, shell } from 'electron'
import type { IpcMainEvent, IpcMainInvokeEvent } from 'electron'
import { statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { APP_SCHEME, registerAppProtocol } from './app-protocol.ts'
import {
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
import { loadWindowState, MIN_HEIGHT, MIN_WIDTH, saveWindowState } from './window-state.ts'
import type { DesktopUpdateState } from './bridge-types.ts'

const FLUSH_LIMIT_MS = 3000

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
])

if (!app.requestSingleInstanceLock()) {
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

  app.on('second-instance', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.focus()
  })

  await app.whenReady()

  const saveDir = path.join(app.getPath('userData'), 'save')
  const stateFile = path.join(app.getPath('userData'), 'window-state.json')
  // Packaged: resources/dist (extraResources, Task 3). Dev: the web export of apps/mobile.
  const distDir = app.isPackaged
    ? path.join(process.resourcesPath, 'dist')
    : path.resolve(import.meta.dirname, '../../mobile/dist')

  registerAppProtocol(protocol, net, distDir, isFile, (p) => pathToFileURL(p).toString())

  const trusted = (event: IpcMainEvent | IpcMainInvokeEvent): void => {
    if (!isTrustedSender(event.senderFrame?.url ?? '')) throw new Error('untrusted sender')
  }

  ipcMain.on(channels.appVersion, (event) => {
    event.returnValue = ''
    try {
      trusted(event)
      event.returnValue = app.getVersion()
    } catch {
      // invalid call: dropped, the page gets ''
    }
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
  win.setMenu(null)
  win.setAspectRatio(9 / 16)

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
    void saveWindowState(stateFile, { x: win.getPosition()[0] ?? b.x, y: win.getPosition()[1] ?? b.y, width: b.width, height: b.height })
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

  await win.loadURL('app://game/')
}
