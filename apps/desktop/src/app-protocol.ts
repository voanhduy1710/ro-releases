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
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.otf': 'font/otf',
  '.ico': 'image/x-icon',
  '.gif': 'image/gif',
  '.map': 'application/json',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8'
}

export function contentTypeFor(filePath: string): string {
  return contentTypes[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

/** `isFile` must mean "a regular file exists at this path" (not a directory). */
export function resolveAppRequest(
  url: string,
  distDir: string,
  isFile: (absPath: string) => boolean
): AppResolution {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { status: 403 }
  }
  if (parsed.protocol !== `${APP_SCHEME}:` || parsed.hostname !== APP_HOST) return { status: 403 }
  if (parsed.port !== '' || parsed.username !== '' || parsed.password !== '') return { status: 403 }

  // Take the path from the raw text: the URL parser silently collapses "/../", and the query must not count.
  const raw = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*([^?#]*)/i.exec(url)?.[1] ?? ''
  let pathname: string
  try {
    pathname = decodeURIComponent(raw)
  } catch {
    return { status: 404 }
  }
  // ':' blocks NTFS streams (index.html::$DATA) and drive letters.
  if (pathname.includes('\0') || pathname.includes('\\') || pathname.includes(':')) return { status: 403 }
  // A second layer of escapes is never legitimate here (%252e%252e).
  if (/%[0-9a-f]{2}/i.test(pathname)) return { status: 404 }

  const root = path.resolve(distDir)
  const index = path.join(root, 'index.html')
  const target = path.resolve(root, '.' + (pathname.startsWith('/') ? pathname : '/' + pathname))
  const rel = path.relative(root, target)
  if (rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel)) return { status: 403 }

  if (rel === '') return isFile(index) ? serve(index) : { status: 404 }
  if (path.extname(target) === '') {
    // Single-page fallback, unless a file really sits there.
    if (isFile(target)) return serve(target)
    return isFile(index) ? serve(index) : { status: 404 }
  }
  return isFile(target) ? serve(target) : { status: 404 }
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
  isFile: (absPath: string) => boolean,
  toFileUrl: (absPath: string) => string
): void {
  protocol.handle(APP_SCHEME, async (request) => {
    const result = resolveAppRequest(request.url, distDir, isFile)
    if (result.status !== 200) return new Response(null, { status: result.status })
    const upstream = await net.fetch(toFileUrl(result.filePath))
    const headers = new Headers(upstream.headers)
    headers.set('content-type', result.contentType)
    return new Response(upstream.body, { status: 200, headers })
  })
}
