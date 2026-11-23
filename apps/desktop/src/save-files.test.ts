import * as fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readSave, removeSave, writeSave } from './save-files.ts'

let dir: string
beforeEach(async () => {
  dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'roidle-save-'))
})
afterEach(async () => {
  await fsp.rm(dir, { recursive: true, force: true })
})

describe('save files', () => {
  it('returns null for a missing save', async () => {
    expect(await readSave(dir, 'current')).toBeNull()
  })

  it('round-trips 2 MB of text and removes it', async () => {
    const text = 'xé中'.repeat(700_000)
    await writeSave(dir, 'current', text)
    expect(await readSave(dir, 'current')).toBe(text)
    await removeSave(dir, 'current')
    expect(await readSave(dir, 'current')).toBeNull()
  })

  it('leaves the old file readable when the step after the temp write fails', async () => {
    await writeSave(dir, 'current', 'old')
    const failing = { ...fsp, rename: async () => { throw new Error('disk gone') } }
    await expect(writeSave(dir, 'current', 'new', failing)).rejects.toThrow('disk gone')
    expect(await readSave(dir, 'current')).toBe('old')
    expect((await fsp.readdir(dir)).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  it('rejects names outside [a-z0-9-]+', async () => {
    await expect(writeSave(dir, '../x', 'a')).rejects.toThrow()
    await expect(readSave(dir, 'A')).rejects.toThrow()
    await expect(removeSave(dir, 'a/b')).rejects.toThrow()
    await expect(writeSave(dir, '', 'a')).rejects.toThrow()
  })

  it("serializes concurrent writes of the same name; the later one wins", async () => {
    const a = "a".repeat(5_000_000)
    const b = "b".repeat(5_000_000)
    await Promise.all([writeSave(dir, "current", a), writeSave(dir, "current", b)])
    expect(await readSave(dir, "current")).toBe(b)
    expect((await fsp.readdir(dir)).filter((f) => f.endsWith(".tmp"))).toEqual([])
  })

  it("retries rename once on EPERM", async () => {
    let calls = 0
    const flaky = {
      ...fsp,
      rename: async (from: Parameters<typeof fsp.rename>[0], to: Parameters<typeof fsp.rename>[1]) => {
        calls += 1
        if (calls === 1) throw Object.assign(new Error("locked"), { code: "EPERM" })
        return fsp.rename(from, to)
      }
    }
    await writeSave(dir, "current", "x", flaky)
    expect(calls).toBe(2)
    expect(await readSave(dir, "current")).toBe("x")
  })

  it("gives up after the one retry", async () => {
    const stuck = { ...fsp, rename: async () => { throw Object.assign(new Error("busy"), { code: "EBUSY" }) } }
    await expect(writeSave(dir, "current", "x", stuck)).rejects.toThrow("busy")
  })

  it("never reads a leftover temp file", async () => {
    await fsp.writeFile(path.join(dir, "current.json.123.tmp"), "half", "utf8")
    expect(await readSave(dir, "current")).toBeNull()
  })
})
