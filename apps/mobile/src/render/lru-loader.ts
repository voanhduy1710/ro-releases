export type LoadState = 'loading' | 'ready' | 'failed'

export interface LruLoaderOptions<K, V> {
  /** How many loaded values to keep. Values still in use are kept even beyond this. */
  max: number
  /** Loads one value; null or a rejection means it cannot be loaded. */
  load: (key: K) => Promise<V | null>
  /** Frees a value that was pushed out. */
  dispose: (value: V) => void
}

export interface LruLoader<K, V> {
  /** The loaded value, or null while it loads or after it failed. Starts the load on first ask. */
  get(key: K): V | null
  state(key: K): LoadState
  /** Marks a value as in use (a screen is drawing it), so it is not pushed out; `release` undoes one `retain`. */
  retain(key: K): void
  release(key: K): void
  /** Calls back whenever a load finishes. Returns the function that stops it. */
  subscribe(listener: () => void): () => void
  /** Counts finished loads; changes exactly when `subscribe` listeners are called. */
  version(): number
  loadedCount(): number
}

interface Entry<V> {
  state: LoadState
  value: V | null
  users: number
}

/**
 * Loads each value once, shares it between everyone who asks, and keeps the most recently used ones. When more
 * than `max` are loaded, the ones unused for longest and not in use by anyone are freed. Freeing happens when a load
 * finishes, never on `release`: a screen that swaps its list of sheets releases and retains the ones it keeps.
 */
export function createLruLoader<K, V>(options: LruLoaderOptions<K, V>): LruLoader<K, V> {
  /** Insertion order is the age order: an entry is moved to the end whenever it is used. */
  const entries = new Map<K, Entry<V>>()
  const listeners = new Set<() => void>()
  let version = 0

  function touch(key: K, entry: Entry<V>): void {
    entries.delete(key)
    entries.set(key, entry)
  }

  function loadedCount(): number {
    let loaded = 0
    for (const entry of entries.values()) if (entry.state === 'ready') loaded += 1
    return loaded
  }

  /** Frees unused values, oldest first, until at most `max` are loaded. `fresh` is the one that just arrived and is kept. */
  function evict(fresh: Entry<V>): void {
    let loaded = loadedCount()
    for (const [key, entry] of entries) {
      if (loaded <= options.max) return
      if (entry === fresh || entry.state !== 'ready' || entry.users > 0 || entry.value === null) continue
      options.dispose(entry.value)
      entries.delete(key)
      loaded -= 1
    }
  }

  function finish(entry: Entry<V>, value: V | null): void {
    entry.value = value
    entry.state = value === null ? 'failed' : 'ready'
    evict(entry)
    version += 1
    for (const listener of [...listeners]) listener()
  }

  function entryFor(key: K): Entry<V> {
    const existing = entries.get(key)
    if (existing) {
      touch(key, existing)
      return existing
    }
    const entry: Entry<V> = { state: 'loading', value: null, users: 0 }
    entries.set(key, entry)
    options.load(key).then(
      (value) => finish(entry, value),
      () => finish(entry, null)
    )
    return entry
  }

  return {
    get: (key) => entryFor(key).value,
    state: (key) => entryFor(key).state,
    retain(key) {
      entryFor(key).users += 1
    },
    release(key) {
      const entry = entries.get(key)
      if (!entry || entry.users === 0) return
      entry.users -= 1
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    version: () => version,
    loadedCount
  }
}
