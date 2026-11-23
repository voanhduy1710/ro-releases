import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { appVersionReply, channels, isTrustedSender, MAX_SAVE_TEXT, validateNoArgs, validateSaveRemove, validateNotify, validateSaveRead, validateSaveWrite } from './ipc.ts'

describe('ipc validators', () => {
  it('accepts well-formed arguments', () => {
    expect(validateSaveRead(['current'])).toEqual({ name: 'current' })
    expect(validateSaveWrite(['a-1', 'text'])).toEqual({ name: 'a-1', text: 'text' })
    expect(validateNotify(['t', 'b'])).toEqual({ title: 't', body: 'b' })
  })

  it('throws on wrong types or names', () => {
    expect(() => validateSaveRead(['../x'])).toThrow()
    expect(() => validateSaveRead([])).toThrow()
    expect(() => validateSaveWrite(['a', 5])).toThrow()
    expect(() => validateNotify(['t'])).toThrow()
  })

  it('trusts only origin app://game', () => {
    expect(isTrustedSender('app://game/')).toBe(true)
    expect(isTrustedSender('app://game/some/page')).toBe(true)
    expect(isTrustedSender('app://other/')).toBe(false)
    expect(isTrustedSender('https://game/')).toBe(false)
    expect(isTrustedSender('')).toBe(false)
  })

  it("rejects extra arguments", () => {
    expect(() => validateSaveRead(["a", "b"])).toThrow()
    expect(() => validateSaveWrite(["a", "t", 1])).toThrow()
    expect(() => validateSaveRemove(["a", 1])).toThrow()
    expect(() => validateNotify(["t", "b", "c"])).toThrow()
    expect(() => validateNoArgs([1])).toThrow()
  })

  it("caps save text at 16,000,000 characters", () => {
    expect(MAX_SAVE_TEXT).toBe(16_000_000)
    expect(() => validateSaveWrite(["a", "x".repeat(16_000_001)])).toThrow()
    expect(validateSaveWrite(["a", "x".repeat(16_000_000)]).name).toBe("a")
  })

  it("preload.ts repeats every channel literal exactly as in channels", () => {
    const preload = readFileSync(new URL("./preload.ts", import.meta.url), "utf8")
    for (const value of Object.values(channels)) expect(preload).toContain("'" + value + "'")
  })
})

describe('appVersionReply', () => {
  it('gives the version to the app page only', () => {
    expect(appVersionReply('app://game/', () => '1.2.3')).toBe('1.2.3')
    expect(appVersionReply('https://evil.example/', () => '1.2.3')).toBe('')
    expect(appVersionReply('', () => '1.2.3')).toBe('')
  })

  it('never throws (a sync reply must always be sent)', () => {
    expect(
      appVersionReply('app://game/', () => {
        throw new Error('x')
      })
    ).toBe('')
  })

  it('main assigns event.returnValue exactly once (Electron replies on the first assignment)', () => {
    const main = readFileSync(new URL('./main.ts', import.meta.url), 'utf8')
    expect(main.match(/event\.returnValue\s*=/g)?.length).toBe(1)
  })
})
