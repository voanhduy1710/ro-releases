import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { advance } from './advance.ts'
import { SELF_TEST_EXPECTED, SELF_TEST_MS, selfTest, selfTestStart, textChecksum } from './self-test.ts'

const data = loadTestData()

describe('selfTest', () => {
  const text = selfTest(data)

  it('gives the pinned text (when the rules change on purpose, put the values printed here into SELF_TEST_EXPECTED)', () => {
    expect({ length: text.length, checksum: textChecksum(text) }).toEqual(SELF_TEST_EXPECTED)
  })

  it('gives the same text again', () => {
    expect(selfTest(data)).toBe(text)
  })

  it('gives the same text when the hour is played as 3,600 calls of one second', () => {
    let state = selfTestStart(data)
    for (let second = 0; second < SELF_TEST_MS / 1_000; second++) state = advance(state, data, 1_000).state
    expect(serializeSave(state)).toBe(text)
  })

  it('played a real hour: the character reached the map, fought and brought drops home', () => {
    const parsed = parseSave(text)
    if ('error' in parsed) throw new Error(parsed.detail)
    expect(parsed.state.clockMs).toBe(SELF_TEST_MS)
    expect(parsed.state.parties.p1?.targetMap).toBe('pay_dun00')
    expect(Object.keys(parsed.state.account.storage.stacks).length).toBeGreaterThan(0)
  })
})

describe('textChecksum', () => {
  it('is the 32-bit FNV-1a value', () => {
    expect(textChecksum('')).toBe(0x811c9dc5)
    expect(textChecksum('a')).toBe(0xe40c292c)
    expect(textChecksum('foobar')).toBe(0xbf9cf968)
  })
})
