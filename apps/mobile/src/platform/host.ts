// The bridge's types are defined once, by the Electron shell that provides it (type-only import: nothing of
// apps/desktop is bundled into the app).
import type { DesktopUpdateState, RoidleBridge } from '../../../desktop/src/bridge-types.ts'

export type { DesktopUpdateState, RoidleBridge }

export type HostKind = 'android' | 'electron' | 'browser'

/**
 * Where the app runs: the one place it learns that. On Electron (the Windows exe) `bridge` is the `window.roidle`
 * object the shell's preload exposes (save files on disk, self-update, notifications, the flush before quitting);
 * everywhere else it is null.
 */
export type Host = { kind: 'electron'; bridge: RoidleBridge } | { kind: 'android' | 'browser'; bridge: null }

/** True when `value` has the shape of the bridge (the shell's preload made it; nothing else should). */
function isBridge(value: unknown): value is RoidleBridge {
  if (typeof value !== 'object' || value === null) return false
  const bridge = value as Partial<Record<keyof RoidleBridge, unknown>>
  return (
    typeof bridge.appVersion === 'string' &&
    typeof bridge.save === 'object' &&
    bridge.save !== null &&
    typeof bridge.update === 'object' &&
    bridge.update !== null &&
    typeof bridge.notify === 'function' &&
    typeof bridge.onBeforeQuit === 'function'
  )
}

/**
 * Works out the host from the global object. React Native has no `document`; the exe's page has `roidle`.
 * Pure, for tests: the app calls it once with `globalThis`.
 */
export function detectHost(global: { document?: unknown; roidle?: unknown }): Host {
  if (typeof global.document === 'undefined') return { kind: 'android', bridge: null }
  if (isBridge(global.roidle)) return { kind: 'electron', bridge: global.roidle }
  return { kind: 'browser', bridge: null }
}

export const host: Host = detectHost(globalThis as { document?: unknown; roidle?: unknown })
