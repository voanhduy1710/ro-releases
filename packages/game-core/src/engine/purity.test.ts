import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * game-core must stay pure (contract A2): no clock, no random source of its own, no timers, no files. This
 * reads every source file of the package and fails on the first sign of one. Test files, the test kits and the
 * one loader of real data for tests are let off.
 */
const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

const FORBIDDEN: [string, RegExp][] = [
  ['Math.random', /\bMath\s*\.\s*random\b/],
  ['Date.now', /\bDate\s*\.\s*now\b/],
  ['new Date', /\bnew\s+Date\b/],
  ['setTimeout', /\bsetTimeout\b/],
  ['setInterval', /\bsetInterval\b/],
  ['performance.now', /\bperformance\s*\.\s*now\b/],
  ['an import of node:, fs, path, crypto, os or child_process', /\b(?:from|import)\s*\(?\s*['"](?:node:[^'"]*|fs|fs\/promises|path|crypto|os|child_process)['"]/],
  ['require', /\brequire\s*\(/],
  ['Date()', /\bDate\s*\(/],
  ['globalThis.crypto', /\bglobalThis\s*\.\s*crypto\b/],
  ['crypto.getRandomValues or randomUUID', /\bcrypto\s*\.\s*(?:getRandomValues|randomUUID|subtle)\b/],
  ['queueMicrotask', /\bqueueMicrotask\b/],
  ['Intl', /\bIntl\b/],
  ['an import of react', /\b(?:from|import)\s*\(?\s*['"]react(?:\/[^'"]*)?['"]/]
]

const isExempt = (file: string): boolean =>
  file.endsWith('.test.ts') || file.endsWith('test-kit.ts') || file.endsWith('test-data.ts')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return entry.name.endsWith('.ts') && !isExempt(entry.name) ? [path] : []
  })
}

describe('game-core purity', () => {
  const files = sourceFiles(SRC)

  it('finds the source files', () => {
    const names = files.map((file) => relative(SRC, file).replaceAll('\\', '/'))
    expect(names).toContain('engine/advance.ts')
    expect(names).toContain('rng.ts')
    expect(names).not.toContain('data/test-data.ts')
    expect(names.some((name) => name.endsWith('.test.ts') || name.endsWith('test-kit.ts'))).toBe(false)
  })

  it('uses no clock, no random source, no timers and no files', () => {
    const found: string[] = []
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      for (const [name, pattern] of FORBIDDEN) {
        if (pattern.test(text)) found.push(`${relative(SRC, file)}: ${name}`)
      }
    }
    expect(found).toEqual([])
  })

  it('imports the Node loaders of game-data nowhere outside tests and test-data', () => {
    const found = files.filter((file) => readFileSync(file, 'utf8').includes('@ro-idle/game-data/node'))
    expect(found.map((file) => relative(SRC, file))).toEqual([])
  })

  it('would catch each forbidden thing', () => {
    const samples = [
      'const x = Math.random()',
      'const t = Date.now()',
      'const d = new Date()',
      'setTimeout(run, 5)',
      'setInterval(run, 5)',
      'const t = performance.now()',
      "import { readFileSync } from 'node:fs'",
      "import fs from 'fs'",
      "import { join } from 'path'",
      "const fs = await import('node:fs')",
      "const fs = require('fs')",
      'const s = Date()',
      'const c = globalThis.crypto',
      'const id = crypto.randomUUID()',
      'queueMicrotask(run)',
      "const f = new Intl.NumberFormat('en')",
      "import { useState } from 'react'"
    ]
    for (const sample of samples) {
      expect(FORBIDDEN.some(([, pattern]) => pattern.test(sample)), sample).toBe(true)
    }
    expect(FORBIDDEN.some(([, pattern]) => pattern.test("import type { Rng } from '../rng.ts'"))).toBe(false)
  })
})
