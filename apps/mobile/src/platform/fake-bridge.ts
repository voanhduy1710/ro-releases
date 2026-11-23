import type { DesktopUpdateState, RoidleBridge } from './host.ts'

/** For tests only: the exe's `window.roidle` bridge in memory, with every call recorded. */
export function createFakeBridge() {
  const files = new Map<string, string>()
  const calls: { kind: 'read' | 'write' | 'remove' | 'rename'; name: string }[] = []
  const notes: { title: string; body: string }[] = []
  const stateListeners = new Set<(state: DesktopUpdateState) => void>()
  let flush: (() => Promise<void>) | null = null
  let checkResult: DesktopUpdateState = { kind: 'current' }
  let installs = 0
  const bridge: RoidleBridge = {
    appVersion: '0.1.0',
    save: {
      async read(name) {
        calls.push({ kind: 'read', name })
        return files.get(name) ?? null
      },
      async write(name, text) {
        if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`invalid ipc argument: name`)
        calls.push({ kind: 'write', name })
        files.set(name, text)
      },
      async remove(name) {
        calls.push({ kind: 'remove', name })
        files.delete(name)
      },
      async rename(from, to) {
        if (!/^[a-z0-9-]+$/.test(from) || !/^[a-z0-9-]+$/.test(to)) throw new Error(`invalid ipc argument: name`)
        calls.push({ kind: 'rename', name: `${from}>${to}` })
        const text = files.get(from)
        if (text === undefined) return
        files.set(to, text)
        files.delete(from)
      }
    },
    update: {
      check: async () => checkResult,
      install: async () => {
        installs++
      },
      onState(listener) {
        stateListeners.add(listener)
        return () => void stateListeners.delete(listener)
      }
    },
    notify: (title, body) => void notes.push({ title, body }),
    onBeforeQuit: (handler) => {
      flush = handler
    }
  }
  return {
    bridge,
    files,
    calls,
    notes,
    installs: () => installs,
    setCheckResult: (state: DesktopUpdateState) => void (checkResult = state),
    /** What the shell does on quit: runs the page's flush. */
    quit: () => flush?.(),
    hasFlush: () => flush !== null,
    sendState: (state: DesktopUpdateState) => {
      for (const listener of stateListeners) listener(state)
    }
  }
}
