/**
 * Where the online session (access and refresh tokens) is kept between runs of the app. One small seam so that
 * the phone (a private file, `session-storage.ts`), the browser and exe (`localStorage`, `session-storage.web.ts`)
 * and the tests (memory) are interchangeable.
 *
 * Follow-up: on the phone the plan wants expo-secure-store (Android Keystore). It is not installed and would need a
 * native rebuild, so the session lives in the app's private documents folder, which no other app can read.
 */
export interface SessionStore {
  setPersistent?(keep: boolean): Promise<void>
  read(): Promise<string | null>
  write(text: string): Promise<void>
  remove(): Promise<void>
}

/** A non-kept session remains in the backend's memory, never on disk (including token refreshes). */
export function rememberingSessionStore(disk: SessionStore): SessionStore {
  let persistent = true
  return {
    async setPersistent(keep) {
      persistent = keep
      if (!keep) await disk.remove()
    },
    read: () => disk.read(),
    write: (text) => persistent ? disk.write(text) : disk.remove(),
    remove: () => disk.remove()
  }
}

/** For tests, and for a build with no storage: the session lasts as long as the app runs. */
export function createMemorySessionStore(initial: string | null = null): SessionStore & { text: string | null } {
  const store = {
    text: initial,
    async read() {
      return store.text
    },
    async write(text: string) {
      store.text = text
    },
    async remove() {
      store.text = null
    }
  }
  return store
}
