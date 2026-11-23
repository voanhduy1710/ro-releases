import { CURRENT_SAVE_VERSION, createNewGame, serializeSave, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { wrapSave } from './envelope.ts'
import { importSave } from './export-import.ts'

const state = createNewGame(7)
const text = serializeSave(state)
const reasonOf = (pasted: string): string => {
  const result = importSave(pasted)
  return result.ok ? 'ok' : result.reason
}

describe('importSave', () => {
  it('reads an export back', () => {
    const result = importSave(text)
    expect(result.ok && result.state).toEqual(state)
  })

  it('does not mind white space, line breaks and invisible characters in and around the text', () => {
    const wrapped = `\n  ${text.slice(0, 40)}\r\n${text.slice(40, 90)} \t${text.slice(90)}​\n\n`
    const result = importSave(wrapped)
    expect(result.ok && result.state).toEqual(state)
  })

  it('calls text that is no save "not a save"', () => {
    for (const pasted of ['hello', '', '   ', 'SGVsbG8gd29ybGQ=', '{"some":"json"}', text.slice(4)]) {
      expect(reasonOf(pasted), pasted.slice(0, 20)).toBe('notASave')
    }
    expect(importSave('hello')).toMatchObject({ message: expect.stringContaining('not a save text') })
  })

  it('calls an export cut at half, and cut one character shorter, damaged (Review Focus 1)', () => {
    const half = text.slice(0, Math.floor(text.length / 2))
    expect(reasonOf(half)).toBe('damaged')
    expect(reasonOf(half.slice(0, -1))).toBe('damaged')
    expect(reasonOf(text.slice(0, -1))).toBe('damaged')
    expect(importSave(half)).toMatchObject({ message: expect.stringMatching(/Copy the whole text again/) })
  })

  it('calls an export with one character changed damaged', () => {
    const at = Math.floor(text.length / 2)
    expect(reasonOf(text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1))).toBe('damaged')
  })

  it('calls a whole text holding something that is no game damaged, in other words', () => {
    const noGame = serializeSave({ ...state, characters: 'none' } as unknown as GameState)
    expect(importSave(noGame)).toMatchObject({ reason: 'damaged', message: expect.stringContaining('not one this version can read') })
  })

  it('recognises a save from a newer version of the game', () => {
    const newer = serializeSave({ ...state, version: CURRENT_SAVE_VERSION + 1 })
    expect(importSave(newer)).toMatchObject({ reason: 'newerVersion', message: expect.stringContaining('newer version') })
  })

  it('takes a whole save file too, and judges a broken one', () => {
    const file = wrapSave(text, 1_000, '0.1.0')
    const result = importSave(`  ${file}\n`)
    expect(result.ok && result.state).toEqual(state)
    expect(reasonOf(file.slice(0, file.length / 2))).toBe('damaged')
    expect(reasonOf('{"format":2}')).toBe('newerVersion')
  })
})
