import { Directory, File, Paths } from 'expo-file-system'
import type { SessionStore } from './session-store.ts'

/**
 * The online session on the phone: one file in the folder `online` of the app's private documents (no other app
 * can read it). The browser and the exe get `session-storage.web.ts`; import this module without the file
 * extension so that the bundler picks the right one. Follow-up: move to expo-secure-store when a native rebuild
 * is due (see `session-store.ts`).
 */
const folder = new Directory(Paths.document, 'online')
const file = (): File => new File(folder, 'session.json')

export const onlineSessionStore: SessionStore = {
  async read() {
    const f = file()
    return f.exists ? f.text() : null
  },
  async write(text) {
    folder.create({ intermediates: true, idempotent: true })
    await file().write(text)
  },
  async remove() {
    const f = file()
    if (f.exists) f.delete()
  }
}
