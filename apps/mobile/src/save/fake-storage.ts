import type { SaveStorage } from './save-storage.ts'

/**
 * How a call of the fake storage goes wrong:
 * - `refuse`: an error, and nothing changed.
 * - `torn`: an error after half the work: a write leaves the first half of the text; a move has deleted the
 *   destination and not yet renamed the source (what Android's file move does when it stops in between).
 * - `silent`: no error, but the work is wrong: a write or a move leaves half the text (and a move loses the
 *   source), a read gives back the first half.
 */
export type Fault = 'refuse' | 'torn' | 'silent'

export type StorageCall = { index: number; kind: 'read' | 'write' | 'move' | 'remove'; name: string }

export interface FakeStorage {
  storage: SaveStorage
  files: Map<string, string>
  /** Every call so far, in order. */
  calls: StorageCall[]
  /** Decides for each call whether it goes wrong; returning null lets it work. */
  setFaults(decide: (call: StorageCall) => Fault | null): void
}

/** For tests only: save storage in memory whose calls can be made to fail, one by one. */
export function createFakeStorage(): FakeStorage {
  const files = new Map<string, string>()
  const calls: StorageCall[] = []
  let decide: (call: StorageCall) => Fault | null = () => null

  const begin = (kind: StorageCall['kind'], name: string): Fault | null => {
    const call = { index: calls.length, kind, name }
    calls.push(call)
    return decide(call)
  }
  const half = (text: string): string => text.slice(0, Math.floor(text.length / 2))
  const failed = (call: string): Error => new Error(`fake storage: ${call} failed`)

  const storage: SaveStorage = {
    async read(name) {
      const fault = begin('read', name)
      if (fault === 'refuse' || fault === 'torn') throw failed(`read ${name}`)
      const text = files.get(name) ?? null
      return fault === 'silent' && text !== null ? half(text) : text
    },
    async write(name, text) {
      const fault = begin('write', name)
      if (fault === 'refuse') throw failed(`write ${name}`)
      files.set(name, fault === null ? text : half(text))
      if (fault === 'torn') throw failed(`write ${name}`)
    },
    async move(from, to) {
      const fault = begin('move', from)
      if (fault === 'refuse') throw failed(`move ${from}`)
      const text = files.get(from)
      if (text === undefined) return
      files.delete(to)
      if (fault === 'torn') throw failed(`move ${from}`)
      files.delete(from)
      files.set(to, fault === 'silent' ? half(text) : text)
    },
    async remove(name) {
      if (begin('remove', name) !== null) throw failed(`remove ${name}`)
      files.delete(name)
    }
  }
  return {
    storage,
    files,
    calls,
    setFaults(next) {
      decide = next
    }
  }
}
