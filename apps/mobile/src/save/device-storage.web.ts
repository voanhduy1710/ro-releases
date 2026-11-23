import type { SaveStorage } from './save-storage.ts'

/**
 * Save storage in the browser (and, until stage 7 gives it real files, in the exe): `localStorage`, one key per
 * file. Chosen over IndexedDB because it writes at once, inside the call: the save made when the tab is hidden
 * or closed is finished before the page is frozen, where an IndexedDB transaction may never complete. A save is
 * a few kilobytes, far below the browser's limit of about 5 MB; a full store throws, which is a failed save.
 */
const keyOf = (name: string): string => `ro-idle/save/${name}`

export const deviceStorage: SaveStorage = {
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
