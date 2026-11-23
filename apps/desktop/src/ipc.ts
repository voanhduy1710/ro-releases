import { isSaveName } from './save-files.ts'

export const channels = {
  saveRead: 'save:read',
  saveWrite: 'save:write',
  saveRemove: 'save:remove',
  saveRename: 'save:rename',
  updateCheck: 'update:check',
  updateInstall: 'update:install',
  updateState: 'update:state',
  notify: 'notify',
  appVersion: 'app:version',
  appFlush: 'app:flush',
  appFlushed: 'app:flushed'
} as const

// The online save table caps a save at 8,000,000 characters; allow twice that locally.
export const MAX_SAVE_TEXT = 16_000_000

function fail(what: string): never {
  throw new Error(`invalid ipc argument: ${what}`)
}

export function validateName(value: unknown): string {
  if (!isSaveName(value)) fail('name')
  return value
}

export function validateSaveRename(args: unknown[]): { from: string; to: string } {
  if (args.length !== 2) fail('argument count')
  return { from: validateName(args[0]), to: validateName(args[1]) }
}

export function validateSaveRead(args: unknown[]): { name: string } {
  if (args.length !== 1) fail('argument count')
  return { name: validateName(args[0]) }
}

export function validateSaveWrite(args: unknown[]): { name: string; text: string } {
  if (args.length !== 2) fail('argument count')
  const text = args[1]
  if (typeof text !== 'string' || text.length > MAX_SAVE_TEXT) fail('text')
  return { name: validateName(args[0]), text }
}

export function validateSaveRemove(args: unknown[]): { name: string } {
  if (args.length !== 1) fail('argument count')
  return { name: validateName(args[0]) }
}

export function validateNoArgs(args: unknown[]): void {
  if (args.length > 0) fail('no arguments expected')
}

export function validateNotify(args: unknown[]): { title: string; body: string } {
  if (args.length !== 2) fail('argument count')
  const [title, body] = args
  if (typeof title !== 'string' || title.length > 200) fail('title')
  if (typeof body !== 'string' || body.length > 1000) fail('body')
  return { title, body }
}

export function isTrustedSender(url: string): boolean {
  try {
    // Node reports origin "null" for custom schemes, so compare scheme and host (origin app://game).
    const u = new URL(url)
    return u.protocol === 'app:' && u.hostname === 'game' && u.port === '' && u.username === ''
  } catch {
    return false
  }
}

/**
 * Reply for the synchronous `app:version` call. Electron sends a sync reply on the FIRST assignment to
 * `event.returnValue`, so main must compute the value first and assign it exactly once (assigning '' as a
 * default and then the version sent '' every time).
 */
export function appVersionReply(senderUrl: string, getVersion: () => string): string {
  if (!isTrustedSender(senderUrl)) return ''
  try {
    return getVersion()
  } catch {
    return ''
  }
}
