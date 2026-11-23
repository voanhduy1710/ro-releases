export const channels = {
  saveRead: 'save:read',
  saveWrite: 'save:write',
  saveRemove: 'save:remove',
  updateCheck: 'update:check',
  updateInstall: 'update:install',
  notify: 'notify'
} as const

const NAME = /^[a-z0-9-]+$/
const MAX_TEXT = 64 * 1024 * 1024

function fail(what: string): never {
  throw new Error(`invalid ipc argument: ${what}`)
}

export function validateName(value: unknown): string {
  if (typeof value !== 'string' || !NAME.test(value)) fail('name')
  return value
}

export function validateSaveRead(args: unknown[]): { name: string } {
  return { name: validateName(args[0]) }
}

export function validateSaveWrite(args: unknown[]): { name: string; text: string } {
  const text = args[1]
  if (typeof text !== 'string' || text.length > MAX_TEXT) fail('text')
  return { name: validateName(args[0]), text }
}

export function validateSaveRemove(args: unknown[]): { name: string } {
  return { name: validateName(args[0]) }
}

export function validateNoArgs(args: unknown[]): void {
  if (args.length > 0) fail('no arguments expected')
}

export function validateNotify(args: unknown[]): { title: string; body: string } {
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
