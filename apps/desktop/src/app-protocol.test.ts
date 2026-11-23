import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveAppRequest } from './app-protocol.ts'

const dist = path.resolve('/fake/dist')
const files = new Set(['index.html', 'canvaskit.wasm', 'assets/a1.js'].map((f) => path.join(dist, f)))
const exists = (p: string): boolean => files.has(p)

describe('resolveAppRequest', () => {
  it('maps app://game/ to index.html', () => {
    expect(resolveAppRequest('app://game/', dist, exists)).toEqual({
      status: 200,
      filePath: path.join(dist, 'index.html'),
      contentType: 'text/html; charset=utf-8'
    })
  })

  it('serves canvaskit.wasm as application/wasm', () => {
    const r = resolveAppRequest('app://game/canvaskit.wasm', dist, exists)
    expect(r).toMatchObject({ status: 200, contentType: 'application/wasm' })
  })

  it('refuses path traversal, plain and encoded', () => {
    expect(resolveAppRequest('app://game/../secrets/x', dist, exists).status).toBe(403)
    expect(resolveAppRequest('app://game/%2e%2e/secrets/x', dist, exists).status).toBe(403)
    expect(resolveAppRequest('app://game/%2E%2e%2fsecrets/x', dist, exists).status).toBe(403)
    expect(resolveAppRequest('app://game/assets/..%5c..%5cx', dist, exists).status).toBe(403)
  })

  it('refuses other hosts and schemes', () => {
    expect(resolveAppRequest('app://evil/', dist, exists).status).toBe(403)
    expect(resolveAppRequest('https://game/', dist, exists).status).toBe(403)
    expect(resolveAppRequest('not a url', dist, exists).status).toBe(403)
  })

  it('falls back to index.html without an extension, 404s missing assets', () => {
    expect(resolveAppRequest('app://game/some/route', dist, exists)).toMatchObject({
      status: 200,
      filePath: path.join(dist, 'index.html')
    })
    expect(resolveAppRequest('app://game/assets/missing.js', dist, exists).status).toBe(404)
    expect(resolveAppRequest('app://game/assets/a1.js', dist, exists)).toMatchObject({ status: 200 })
  })
})
