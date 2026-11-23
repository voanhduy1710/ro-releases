/** Where the online save lives: the Supabase project's URL and its publishable (anon) key. Neither is a secret. */
export type OnlineConfig = { url: string; anonKey: string }

/**
 * Reads `extra.supabaseUrl` and `extra.supabaseAnonKey` from the app config (apps/mobile/app.json). NEEDS THE
 * OWNER'S PROJECT: both are left empty in the repository until the owner creates the project
 * (docs/online-save.md). While either is empty, or the URL is not https, the build has no online save: More says
 * "Online save is not set up in this build" and nothing calls the network.
 */
export function readOnlineConfig(extra: unknown): OnlineConfig | null {
  if (typeof extra !== 'object' || extra === null) return null
  const { supabaseUrl, supabaseAnonKey } = extra as Record<string, unknown>
  if (typeof supabaseUrl !== 'string' || typeof supabaseAnonKey !== 'string') return null
  const url = supabaseUrl.trim()
  const anonKey = supabaseAnonKey.trim()
  if (url === '' || anonKey === '' || !/^https:\/\/[^\s/]+/.test(url)) return null
  return { url, anonKey }
}
