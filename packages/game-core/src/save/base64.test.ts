import { describe, expect, it } from 'vitest'
import { createRng } from '../rng.ts'
import { decodeBase64, encodeBase64 } from './base64.ts'

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values)

describe('base64', () => {
  it('encodes the textbook cases, with padding', () => {
    expect(encodeBase64(bytes())).toBe('')
    expect(encodeBase64(bytes(77))).toBe('TQ==')
    expect(encodeBase64(bytes(77, 97))).toBe('TWE=')
    expect(encodeBase64(bytes(77, 97, 110))).toBe('TWFu')
    expect(encodeBase64(bytes(0xff, 0xfe, 0xfd))).toBe('//79')
    expect(encodeBase64(bytes(0xfb, 0xff, 0xbf))).toBe('+/+/')
  })

  it('round-trips every byte value at every length up to 300', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => 255 - i)
    expect(decodeBase64(encodeBase64(all))).toEqual(all)
    for (let length = 0; length <= 300; length++) {
      const part = Uint8Array.from({ length }, (_, i) => (i * 37 + 200) & 0xff)
      expect(decodeBase64(encodeBase64(part))).toEqual(part)
    }
  })

  it("agrees with Node's own base64 on random bytes, both ways", () => {
    const rng = createRng(7)
    for (let round = 0; round < 50; round++) {
      const random = Uint8Array.from({ length: rng.int(0, 5_000) }, () => rng.int(0, 255))
      const expected = Buffer.from(random).toString('base64')
      expect(encodeBase64(random)).toBe(expected)
      expect(decodeBase64(expected)).toEqual(random)
    }
  })

  it('refuses text that is not base64, saying why', () => {
    expect(decodeBase64('TWFu!A==')).toMatch(/character 5/)
    expect(decodeBase64('TWF')).toMatch(/cut short/)
    expect(decodeBase64('TQ=a')).toMatch(/character 3/)
    expect(decodeBase64('=TWF')).toMatch(/character 1/)
    expect(decodeBase64('TQ==TWFu')).toMatch(/character 3/)
    expect(decodeBase64('TWFu====')).toMatch(/character/)
    expect(decodeBase64('TWFuệA==')).toMatch(/character 5/)
    expect(decodeBase64('T===')).toMatch(/character 2/)
  })
})
