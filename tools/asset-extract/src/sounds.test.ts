import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { GrfSet } from './grf/grf-set.ts'
import { CUE_SOURCES, extractSounds, planSounds, type CueName } from './sounds.ts'

describe('planSounds', () => {
  it('maps the four cues to a client wav each and an Ogg file under sounds/', () => {
    const plan = planSounds()
    expect(plan.map((entry) => entry.cue).sort()).toEqual<CueName[]>(['cardDrop', 'jobDone', 'levelUp', 'wipe'])
    for (const entry of plan) {
      expect(entry.source).toBe(`data\\wav\\${CUE_SOURCES[entry.cue]}`)
      expect(entry.file).toBe(`sounds/${entry.cue}.ogg`)
    }
  })
})

describe('extractSounds', () => {
  it('reports a missing client file as a gap instead of failing, and lists only the cues it wrote', () => {
    const out = mkdtempSync(join(tmpdir(), 'sounds-out-'))
    try {
      const grf = {
        source: () => undefined,
        read: () => {
          throw new Error('not in the archives')
        }
      } as unknown as GrfSet
      const result = extractSounds({ grf, outDir: out, ffmpeg: 'ffmpeg-that-is-never-run' })
      const manifest = result.manifest as { cues: Record<string, string>; bytes: number }
      expect(manifest.cues).toEqual({})
      expect(manifest.bytes).toBe(0)
      expect(result.report.wanted).toBe(4)
      expect(result.report.found).toBe(0)
      expect(result.report.gaps.map((gap) => gap.name).sort()).toEqual(['cardDrop', 'jobDone', 'levelUp', 'wipe'])
      expect(result.report.gaps[0]?.reason).toMatch(/not in the archives/)
      expect(existsSync(join(out, 'sounds', 'levelUp.ogg'))).toBe(false)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  })

  it('warns and writes nothing without ffmpeg', () => {
    const out = mkdtempSync(join(tmpdir(), 'sounds-out-'))
    try {
      const grf = { source: () => ({ path: 'F:/client/rdata.grf' }), read: () => Buffer.alloc(0) } as unknown as GrfSet
      const result = extractSounds({ grf, outDir: out, ffmpeg: null })
      expect((result.manifest as { cues: object }).cues).toEqual({})
      expect(result.report.found).toBe(0)
      expect(result.report.warnings.join(' ')).toMatch(/ffmpeg not found/)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  })
})
