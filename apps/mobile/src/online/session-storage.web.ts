import type { SessionStore } from './session-store.ts'

/** The online session in the browser and the exe: the page's own `localStorage` (the exe's page is private). */
const key = 'ro-idle/online/session'

export const onlineSessionStore: SessionStore = {
  async read() {
    return localStorage.getItem(key)
  },
  async write(text) {
    localStorage.setItem(key, text)
  },
  async remove() {
    localStorage.removeItem(key)
  }
}
