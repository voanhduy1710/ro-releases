/**
 * Where save files are kept. One small interface so that the phone (files), the browser and exe (`.web.ts`
 * twin) and the tests (a fake that can fail) are interchangeable. Names are plain file names without folders.
 *
 * None of the calls promises to be all-or-nothing: `save-file.ts` assumes any of them may stop half-way.
 */
export interface SaveStorage {
  /** The file's whole text, or null when there is no such file. */
  read(name: string): Promise<string | null>
  /** Makes or replaces the file. */
  write(name: string, text: string): Promise<void>
  /** Renames `from` to `to`, replacing `to`. Does nothing when there is no `from`. */
  move(from: string, to: string): Promise<void>
  /** Deletes the file; no error when there is none. */
  remove(name: string): Promise<void>
}
