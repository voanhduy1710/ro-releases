import path from 'node:path'

export type AppResolution =
  | { status: 200; filePath: string; contentType: string }
  | { status: 403 | 404 }

export const APP_SCHEME = 'app'
export const APP_HOST = 'game'

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf'
}

export function contentTypeFor(filePath: string): string {
  return contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

export function resolveAppRequest(
  url: string,
  distDir: string,
  exists: (absPath: string) => boolean
): AppResolution {
  // The URL parser may collapse "/../" silently, so look at the raw text first.
  let rawDecoded: string
  try {
    rawDecoded = decodeURIComponent(url)
  } catch {
    return { status: 403 }
  }
  if (rawDecoded.split(/[/\\?#]/).some((part) => part === '..')) return { status: 403 }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { status: 403 }
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.hostname !== APP_HOST) return { status: 403 }

  // URL parsing already collapses a literal "/../"; encoded forms survive until decoded here.
  let pathname: string
  try {
    pathname = decodeURIComponent(parsed.pathname)
  } catch {
    return { status: 403 }
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return { status: 403 }
  if (pathname.split('/').some((part) => part === '..')) return { status: 403 }

  const root = path.resolve(distDir)
  const index = path.join(root, 'index.html')
  const relative = pathname.replace(/^\/+/, '')
  if (relative === '') return exists(index) ? serve(index) : { status: 404 }

  const target = path.resolve(root, relative)
  if (target !== root && !target.startsWith(root + path.sep)) return { status: 403 }

  if (path.extname(target) === '') {
    // Single-page fallback, unless a file really sits there.
    if (exists(target)) return serve(target)
    return exists(index) ? serve(index) : { status: 404 }
  }
  return exists(target) ? serve(target) : { status: 404 }
}

function serve(filePath: string): AppResolution {
  return { status: 200, filePath, contentType: contentTypeFor(filePath) }
}

// Minimal local shapes so this file never imports 'electron'.
export type ProtocolLike = {
  handle(scheme: string, handler: (request: { url: string }) => Promise<Response> | Response): void
}
export type NetLike = { fetch(url: string): Promise<Response> }

/**
 * Call after `app.whenReady()`. `protocol.registerSchemesAsPrivileged` has to run before ready (see main.ts).
 */
export function registerAppProtocol(
  protocol: ProtocolLike,
  net: NetLike,
  distDir: string,
  exists: (absPath: string) => boolean,
  toFileUrl: (absPath: string) => string
): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const result = resolveAppRequest(request.url, distDir, exists)
    if (result.status !== 200) return new Response(null, { status: result.status })
    const upstream = await net.fetch(toFileUrl(result.filePath))
    const headers = new Headers(upstream.headers)
    headers.set('content-type', result.contentType)
    return new Response(upstream.body, { status: 200, headers })
  })
}
