import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

type PaletteApi = {
  apply(base: Uint8Array, mask: Uint8Array, palette: Uint8Array): Uint8ClampedArray
  file(name: string): { kind: string; target: string; color: number } | null
}
const api = runInNewContext(readFileSync(new URL('../viewer/palette.js', import.meta.url), 'utf8')) as PaletteApi

describe('viewer dye application', () => {
  it('uses original slots even when two indexed pixels share RGB, preserving true-color and transparent pixels', () => {
    const base = new Uint8Array([10,20,30,255,10,20,30,255,10,20,30,128,0,0,0,0])
    const mask = new Uint8Array([1,0,0,255,2,0,0,255,0,0,0,0,0,0,0,255])
    const palette = new Uint8Array(1024)
    palette.set([200,100,50,0], 4)
    palette.set([1,2,3,0], 8)
    palette.set([99,99,99,255], 0)
    expect([...api.apply(base,mask,palette)]).toEqual([200,100,50,255,1,2,3,255,10,20,30,128,0,0,0,0])
    expect([...base]).toEqual([10,20,30,255,10,20,30,255,10,20,30,128,0,0,0,0])
  })
  it('rejects incompatible mask dimensions and malformed palettes', () => {
    expect(() => api.apply(new Uint8Array(4),new Uint8Array(8),new Uint8Array(1024))).toThrow(/dimensions/)
    expect(() => api.apply(new Uint8Array(4),new Uint8Array(4),new Uint8Array(1028))).toThrow(/1024/)
  })
  it('recognizes only extracted palette filenames with a matching head or body target', () => {
    expect(api.file('body_Lord_Knight_m_42.pal')).toEqual({kind:'body',target:'Lord_Knight_m',color:42})
    expect(api.file('head_head_3_f_8.pal')).toEqual({kind:'head',target:'head_3_f',color:8})
    expect(api.file('body_head_3_f_8.pal')).toBeNull()
    expect(api.file('head_Novice_m_1.pal')).toBeNull()
    expect(api.file('unsafe/name.pal')).toBeNull()
  })
})
