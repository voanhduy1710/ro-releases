// Not run yet: needs the web export of stage 7 Task 1, and nothing builds dist/preload.js yet.
// Before the first run this file must be bundled to ONE CommonJS file (dist/preload.js): a sandboxed preload
// (sandbox: true) cannot load ES modules or local files, and the `.ts` import above is not resolvable there.
// See "Before the first run" in apps/desktop/README.md (stage 7 Task 3).
// Sandboxed preloads cannot require local modules, so channel names are repeated here as literals
// (they must match `channels` in ipc.ts; ipc.test.ts reads this file and checks each one).
import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopUpdateState, RoidleBridge } from './bridge-types.ts'

let flushHandler: (() => Promise<void>) | null = null

ipcRenderer.on('app:flush', () => {
  const done = (): void => ipcRenderer.send('app:flushed')
  if (!flushHandler) return done()
  let pending: Promise<void>
  try {
    pending = Promise.resolve(flushHandler())
  } catch {
    return done()
  }
  pending.then(done, done)
})

const bridge: RoidleBridge = {
  appVersion: String(ipcRenderer.sendSync('app:version')),
  save: {
    read: (name) => ipcRenderer.invoke('save:read', name),
    write: (name, text) => ipcRenderer.invoke('save:write', name, text),
    remove: (name) => ipcRenderer.invoke('save:remove', name)
  },
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onState: (listener) => {
      const wrapped = (_event: unknown, state: DesktopUpdateState): void => listener(state)
      ipcRenderer.on('update:state', wrapped)
      return () => {
        ipcRenderer.removeListener('update:state', wrapped)
      }
    }
  },
  notify: (title, body) => ipcRenderer.send('notify', title, body),
  onBeforeQuit: (flush) => {
    flushHandler = flush
  }
}

contextBridge.exposeInMainWorld('roidle', bridge)
