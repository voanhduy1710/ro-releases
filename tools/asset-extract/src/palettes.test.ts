import { existsSync,mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GrfSet } from './grf/grf-set.ts'
import { archiveNames, clientAvailable, clientDir } from './paths.ts'
import { decodePalette, extractPalettes, paletteTarget } from './palettes.ts'

describe('client palette mapping', () => {
  it('reports a malformed supported palette as a gap while preserving valid output',()=>{
    const outDir=mkdtempSync(join(tmpdir(),'ro-palette-gap-'))
    const valid='data/palette/\uBAB8/\uCD08\uBCF4\uC790_\uB0A8_12.pal',bad=valid.replace('_12.pal','_13.pal')
    const bytes=Buffer.alloc(1024,27)
    const grf={list:()=>[valid,bad],read:(name:string)=>name===bad?Buffer.alloc(1023):bytes,source:()=>({path:'data.grf'})}
    try{
      const result=extractPalettes({grf,outDir})
      expect(result.report).toMatchObject({wanted:2,found:1,coverage:'50.0%',gaps:[{name:bad,reason:'palette could not be decoded: palette must contain exactly 1024 bytes, got 1023'}]})
      expect(readFileSync(join(outDir,'palettes/body_Novice_m_12.pal'))).toEqual(bytes)
      expect(existsSync(join(outDir,'palettes/body_Novice_m_13.pal'))).toBe(false)
    }finally{rmSync(outDir,{recursive:true,force:true})}
  })
  it('maps supported jobs, style, gender and color without mixing costume or expanded jobs', () => {
    expect(paletteTarget('data/palette/몸/초보자_남_12.pal')).toEqual({ kind: 'body', target: 'Novice_m', color: 12 })
    expect(paletteTarget('data/palette/몸/하이프리스트_여_12.pal')).toEqual({ kind: 'body', target: 'High_Priest_f', color: 12 })
    expect(paletteTarget('data/palette/몸/어세신크로스_남_12.pal')).toEqual({ kind: 'body', target: 'Assassin_Cross_m', color: 12 })
    expect(paletteTarget('data\\palette\\머리\\머리3_여_8.pal')).toEqual({ kind: 'head', target: 'head_3_f', color: 8 })
    expect(paletteTarget('data/palette/몸/바드_여_1.pal')).toBeNull()
    expect(paletteTarget('data/palette/몸/costume_1/초보자_남_1_1.pal')).toBeNull()
    expect(paletteTarget('data/palette/몸/제네릭_남_2.pal')).toBeNull()
    expect(paletteTarget('data/palette/머리/머리0_남_2.pal')).toBeNull()
    expect(paletteTarget('data/palette/몸/초보자_남_99999999999999999999999.pal')).toBeNull()
  })
  it('preserves exact palette bytes and rejects malformed palette sizes', () => {
    const raw = Buffer.alloc(1024, 27)
    expect(decodePalette(raw)).toEqual(raw)
    for (const length of [0, 1023, 1028, 1048]) expect(() => decodePalette(Buffer.alloc(length))).toThrow(/1024/)
  })
})

it.skipIf(!clientAvailable)('extracts real palette bytes with standard archive provenance and transcendent aliases', () => {
  const grf = GrfSet.open(clientDir, archiveNames)
  const outDir = mkdtempSync(join(tmpdir(), 'ro-palettes-'))
  try {
    const result = extractPalettes({ grf, outDir })
    const manifest = result.manifest as { heads: Record<string, Record<string, { file: string; source: string; archive: string }>>; aliases: Record<string, string> }
    const entry = manifest.heads.head_1_m!['2']!
    expect(entry.archive).toMatch(/^(rdata|data)\.grf$/)
    expect(readFileSync(join(outDir, entry.file))).toEqual(grf.read(entry.source))
    expect(manifest.aliases.Novice_High_m).toBe('Novice_m')
    expect(result.report.found).toBeGreaterThan(100)
    expect(result.report.gaps).toEqual([])
  } finally { grf.close(); rmSync(outDir, { recursive: true, force: true }) }
})
