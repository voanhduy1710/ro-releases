import type { SessionStore } from './session-store.ts'

/** The online session in the browser and the exe: the page's own `localStorage` (the exe's page is private). */
const inPage = (key: string): SessionStore => ({
  async read() {
    return localStorage.getItem(key)
  },
  async write(text) {
    localStorage.setItem(key, text)
  },
  async remove() {
    localStorage.removeItem(key)
  }
})

export const onlineSessionStore = inPage('ro-idle/online/session')
/** Not secret: the account's id and whether online saving has stopped (`stop-store.ts`). */
export const onlineMemoryStore = inPage('ro-idle/online/state')
