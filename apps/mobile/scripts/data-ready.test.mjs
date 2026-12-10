import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { needsDataImport } from './data-ready.mjs'

const dirs = []
const scratch = () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'data-ready-'))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('needsDataImport', () => {
  it('is true while the element table is missing, false once it exists', () => {
    const root = scratch()
    expect(needsDataImport(root)).toBe(true)
    mkdirSync(path.join(root, 'packages', 'game-data', 'data'), { recursive: true })
    expect(needsDataImport(root)).toBe(true)
    writeFileSync(path.join(root, 'packages', 'game-data', 'data', 'element-table.json'), '{}')
    expect(needsDataImport(root)).toBe(false)
  })
})
