import { describe, expect, it } from 'vitest'
import { backgroundFor } from './scene-layout.ts'

describe('scene layout', () => {
  it('colours the background by kind of map', () => {
    expect(backgroundFor('prt_fild08', false)).toBe('#6fa84a')
    expect(backgroundFor('pay_dun00', false)).toBe('#7d8088')
    expect(backgroundFor('prontera', true)).toBe('#cdb98a')
  })
})
