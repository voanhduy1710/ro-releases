import { describe, expect, it } from 'vitest'
import { isTrustedSender, validateNotify, validateSaveRead, validateSaveWrite } from './ipc.ts'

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
})
