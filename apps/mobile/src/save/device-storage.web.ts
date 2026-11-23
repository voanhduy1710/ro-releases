import { host, type Host, type RoidleBridge } from '../platform/host.ts'
import type { SaveStorage } from './save-storage.ts'

/**
 * Save storage on the web build. Two homes:
 *
 * - **The exe (Electron):** real files on disk through the shell's bridge (`%APPDATA%\RO Idle\save\`), each written
 *   to a temp file and renamed by the shell. The shell accepts only names made of `[a-z0-9-]`, so any other
 *   character of a name (the dot of `current.tmp`) is written as `--` and its code in hex (`current--2etmp`).
 *   A move is the shell's one-step file rename (`save:rename`), so a crash never leaves two copies or none.
 * - **A plain browser (development):** `localStorage`, one key per file. Chosen over IndexedDB because it writes at
 *   once, inside the call: the save made when the tab is hidden or closed is finished before the page is frozen,
 *   where an IndexedDB transaction may never complete. A save is a few kilobytes, far below the browser's limit of
 *   about 5 MB; a full store throws, which is a failed save.
 */

/** The bridge's file name for a save name. */
export function bridgeFileName(name: string): string {
  return name.replace(/[^a-z0-9-]/g, (char) => `--${char.charCodeAt(0).toString(16)}`)
}

export function bridgeStorage(bridge: RoidleBridge): SaveStorage {
  const file = bridgeFileName
  return {
    read: (name) => bridge.save.read(file(name)),
    write: (name, text) => bridge.save.write(file(name), text),
    move: (from, to) => bridge.save.rename(file(from), file(to)),
    remove: (name) => bridge.save.remove(file(name))
  }
}

const keyOf = (name: string): string => `ro-idle/save/${name}`

export const browserStorage: SaveStorage = {
  async read(name) {
    return localStorage.getItem(keyOf(name))
  },
  async write(name, text) {
    localStorage.setItem(keyOf(name), text)
  },
  async move(from, to) {
    const text = localStorage.getItem(keyOf(from))
    if (text === null) return
    localStorage.setItem(keyOf(to), text)
    localStorage.removeItem(keyOf(from))
  },
  async remove(name) {
    localStorage.removeItem(keyOf(name))
  }
}

/** The storage for a host: files through the bridge on Electron, `localStorage` otherwise. */
export function storageFor(where: Host): SaveStorage {
  return where.kind === 'electron' ? bridgeStorage(where.bridge) : browserStorage
}

export const deviceStorage: SaveStorage = storageFor(host)
