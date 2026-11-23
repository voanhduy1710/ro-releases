import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { contentTypeFor, resolveAppRequest } from './app-protocol.ts'

const dist = path.resolve('/fake/dist')
const files = new Set(['index.html', 'a%b.png', 'assets/x.woff2', 'canvaskit.wasm', 'assets/a1.js'].map((f) => path.join(dist, f)))
const isFile = (p: string): boolean => files.has(p)

describe('resolveAppRequest', () => {
  it('maps app://game/ to index.html', () => {
    expect(resolveAppRequest('app://game/', dist, isFile)).toEqual({
      status: 200,
      filePath: path.join(dist, 'index.html'),
      contentType: 'text/html; charset=utf-8'
    })
  })

  it('serves canvaskit.wasm as application/wasm', () => {
    const r = resolveAppRequest('app://game/canvaskit.wasm', dist, isFile)
    expect(r).toMatchObject({ status: 200, contentType: 'application/wasm' })
  })

  it('refuses path traversal, plain and encoded', () => {
    expect(resolveAppRequest('app://game/../secrets/x', dist, isFile).status).toBe(403)
    expect(resolveAppRequest('app://game/%2e%2e/secrets/x', dist, isFile).status).toBe(403)
    expect(resolveAppRequest('app://game/%2E%2e%2fsecrets/x', dist, isFile).status).toBe(403)
    expect(resolveAppRequest('app://game/assets/..%5c..%5cx', dist, isFile).status).toBe(403)
  })

  it('refuses other hosts and schemes', () => {
    expect(resolveAppRequest('app://evil/', dist, isFile).status).toBe(403)
    expect(resolveAppRequest('https://game/', dist, isFile).status).toBe(403)
    expect(resolveAppRequest('not a url', dist, isFile).status).toBe(403)
  })

  it('falls back to index.html without an extension, 404s missing assets', () => {
    expect(resolveAppRequest('app://game/some/route', dist, isFile)).toMatchObject({
      status: 200,
      filePath: path.join(dist, 'index.html')
    })
    expect(resolveAppRequest('app://game/assets/missing.js', dist, isFile).status).toBe(404)
    expect(resolveAppRequest('app://game/assets/a1.js', dist, isFile)).toMatchObject({ status: 200 })
  })

  it("does not serve directories", () => {
    expect(resolveAppRequest("app://game/assets.js", dist, isFile).status).toBe(404)
    expect(resolveAppRequest("app://game/assets", dist, isFile)).toMatchObject({ filePath: path.join(dist, "index.html") })
  })

  it("rejects colons in the path (NTFS streams)", () => {
    expect(resolveAppRequest("app://game/index.html::$DATA", dist, isFile).status).toBe(403)
    expect(resolveAppRequest("app://game/index.html%3a%3a$DATA", dist, isFile).status).toBe(403)
  })

  it("requires an empty port and no credentials", () => {
    expect(resolveAppRequest("app://game:80/", dist, isFile).status).toBe(403)
    expect(resolveAppRequest("app://u:p@game/", dist, isFile).status).toBe(403)
    expect(resolveAppRequest("app://u@game/", dist, isFile).status).toBe(403)
  })

  it("serves when only the query contains /../", () => {
    expect(resolveAppRequest("app://game/assets/a1.js?x=/../b", dist, isFile)).toMatchObject({ status: 200 })
    expect(resolveAppRequest("app://game/#/../b", dist, isFile)).toMatchObject({ status: 200 })
  })

  it("serves a file name with a literal percent sign, 404s a malformed escape", () => {
    expect(resolveAppRequest("app://game/a%25b.png", dist, isFile)).toMatchObject({ status: 200 })
    expect(resolveAppRequest("app://game/a%b.png", dist, isFile).status).toBe(404)
  })

  it("double-encoded dots are a 404, not an escape", () => {
    expect(resolveAppRequest("app://game/%252e%252e/secrets/x", dist, isFile).status).toBe(404)
    expect(resolveAppRequest("app://game/%252e%252e%252fx.js", dist, isFile).status).toBe(404)
  })

  it("refuses NUL, backslash, drive letters and UNC", () => {
    expect(resolveAppRequest("app://game/a%00b", dist, isFile).status).toBe(403)
    expect(resolveAppRequest("app://game/C:/x", dist, isFile).status).toBe(403)
    expect(resolveAppRequest("app://game//server/share/x", dist, isFile)).toMatchObject({ filePath: path.join(dist, "index.html") })
  })

  it("knows more content types", () => {
    const types: Record<string, string> = {
      woff: "font/woff", woff2: "font/woff2", otf: "font/otf", ico: "image/x-icon", gif: "image/gif",
      map: "application/json", mp3: "audio/mpeg", ogg: "audio/ogg", txt: "text/plain; charset=utf-8"
    }
    for (const [ext, type] of Object.entries(types)) expect(contentTypeFor("x." + ext)).toBe(type)
  })
})
