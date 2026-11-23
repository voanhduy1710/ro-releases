// Not run yet: needs the web export of stage 7 Task 1.
// Sandboxed preloads cannot require local modules, so channel names are repeated here as literals
// (they must match `channels` in ipc.ts; bundle the preload in Task 3 if this becomes a burden).
import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopUpdateState, RoidleBridge } from './bridge-types.ts'

let flushHandler: (() => Promise<void>) | null = null

ipcRenderer.on('app:flush', () => {
  const done = (): void => ipcRenderer.send('app:flushed')
  if (!flushHandler) return done()
  flushHandler().then(done, done)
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
