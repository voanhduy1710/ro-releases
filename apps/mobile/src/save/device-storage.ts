import { Directory, File, Paths } from 'expo-file-system'
import type { SaveStorage } from './save-storage.ts'

/**
 * Save storage on the phone: plain files in the folder `save` of the app's own documents, which Android keeps
 * until the app is uninstalled and no other app can read. The browser and the exe get `device-storage.web.ts`
 * instead; import this module without the file extension so that the bundler picks the right one.
 *
 * A move here is not all-or-nothing (Android deletes the destination, then renames), which `save-file.ts`
 * allows for.
 */
const folder = new Directory(Paths.document, 'save')
const fileOf = (name: string): File => new File(folder, name)

export const deviceStorage: SaveStorage = {
  async read(name) {
    const file = fileOf(name)
    return file.exists ? file.text() : null
  },
  async write(name, text) {
    folder.create({ intermediates: true, idempotent: true })
    await fileOf(name).write(text)
  },
  async move(from, to) {
    const source = fileOf(from)
    if (source.exists) await source.move(fileOf(to), { overwrite: true })
  },
  async remove(name) {
    const file = fileOf(name)
    if (file.exists) file.delete()
  }
}
