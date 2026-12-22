// @ts-nocheck -- release helpers are JavaScript.
import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { checkWebExport } from '../../../apps/mobile/scripts/check-web-export.mjs'

describe('embedded production Expo configuration', () => {
  it('rejects a stale cached version before desktop packaging', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'ro-web-config-'))
    try {
      writeFileSync(path.join(dir, 'index.html'), '<html><script src="/bundle.js"></script></html>')
      writeFileSync(path.join(dir, 'canvaskit.wasm'), Buffer.from([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]))
      const bundle = version => `const constants={get manifest(){return${JSON.stringify(JSON.stringify({ version }))}}};`
      writeFileSync(path.join(dir, 'bundle.js'), bundle('0.2.1'))
      expect(checkWebExport(dir, '0.2.1')).toEqual([])
      writeFileSync(path.join(dir, 'bundle.js'), bundle('0.2.2'))
      expect(checkWebExport(dir, '0.2.1')).toContain('Embedded Expo manifest version does not match 0.2.1')
      writeFileSync(path.join(dir, 'bundle.js'), 'const x=1')
      expect(checkWebExport(dir, '0.2.1')).toContain('Embedded Expo manifest version does not match 0.2.1')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
