import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { GrfSet } from './grf/grf-set.ts'
import { extractMusic, parseMp3NameTable, planMusic, wantedMusicMaps } from './music.ts'

describe('parseMp3NameTable', () => {
  it('reads map#bgm\\\\track# lines and skips comments and odd lines', () => {
    const text = [
      '//map.rsw#bgm\\\\number#',
      'prontera.rsw#bgm\\\\08.mp3#',
      'Izlude.RSW#bgm\\26.mp3#',
      '//alberta.rsw#bgm\\\\54.mp3#',
      '1@thts.rsw#bgm\\\\108.mp3#',
      'garbage line',
      ''
    ].join('\r\n')
    expect([...parseMp3NameTable(text)]).toEqual([
      ['prontera', '08'],
      ['izlude', '26'],
      ['1@thts', '108']
    ])
  })
})

describe('planMusic', () => {
  it('keeps the login track and the tracks of wanted maps only, each once', () => {
    const table = new Map([['prontera', '08'], ['prt_fild08', '05'], ['prt_in', '08'], ['pay_dun00', '47']])
    expect(planMusic(table, ['prontera', 'prt_fild08', 'new_1-3'])).toEqual({
      tracks: ['01', '05', '08'],
      maps: { prontera: '08', prt_fild08: '05' },
      unlisted: ['new_1-3']
    })
  })
})

describe('wantedMusicMaps', () => {
  const dirs: string[] = []
  afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }) })

  it('is spawn maps, towns and the training grounds; empty without game data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'music-'))
    dirs.push(dir)
    expect(wantedMusicMaps(dir)).toEqual([])
    writeFileSync(join(dir, 'spawns.json'), JSON.stringify([{ map: 'prt_fild08' }, { map: 'prt_fild08' }]))
    writeFileSync(join(dir, 'maps.json'), JSON.stringify([{ name: 'prontera', flags: ['town'] }, { name: 'prt_in', flags: [] }]))
    expect(wantedMusicMaps(dir)).toEqual(['morocc', 'moscovia', 'new_1-1', 'new_1-2', 'new_1-3', 'new_1-4', 'prontera', 'prt_fild08'])
  })
})

describe('extractMusic without a client music folder or ffmpeg', () => {
  it('reports gaps and writes an empty map list instead of failing', () => {
    const out = mkdtempSync(join(tmpdir(), 'music-out-'))
    try {
      mkdirSync(out, { recursive: true })
      const grf = {
        source: () => ({ path: 'F:/client/rdata.grf' }),
        read: () => Buffer.from('prontera.rsw#bgm\\\\08.mp3#\n', 'latin1')
      } as unknown as GrfSet
      const result = extractMusic({ grf, outDir: out, folder: join(out, 'no-such-folder'), ffmpeg: null, wanted: ['prontera', 'new_1-1'] })
      const manifest = result.manifest as { maps: Record<string, string>; tracks: object; login: string | null }
      expect(manifest.maps).toEqual({})
      expect(manifest.tracks).toEqual({})
      expect(manifest.login).toBeNull()
      expect(result.report.found).toBe(0)
      expect(result.report.gaps).toEqual([{ name: 'new_1-1', reason: 'no line in mp3NameTable.txt' }])
      expect(result.report.warnings).toHaveLength(2)
    } finally {
      rmSync(out, { recursive: true, force: true })
    }
  })
})
