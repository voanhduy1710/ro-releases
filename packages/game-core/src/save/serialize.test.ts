import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { createNewGame } from '../engine/new-game.ts'
import { addCharacter, characterIn, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import { deepFreeze } from '../fight/test-kit.ts'
import { createRng } from '../rng.ts'
import type { GameState } from '../state/types.ts'
import { decodeBase64, encodeBase64 } from './base64.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import type { Migrations } from './migrate.ts'
import { packText } from './pack.ts'
import { parseSave, serializeSave } from './serialize.ts'

const data = loadTestData()
const HOUR = 3_600_000
const QUIET = { collectEvents: false }

/** Two Knights with Vietnamese and Korean names, each farming alone, after one hour and stopped in mid-fight. */
function playedState(): GameState {
  let state = addCharacter(debugGame(1), data, { ...KNIGHT, name: 'Ánh Tuyết' }).state
  state = addCharacter(state, data, { ...KNIGHT, name: '김민수' }).state
  state = farmAt(farmAt(state, data, 'prt_fild08', 'p1'), data, 'pay_dun00', 'p2')
  state = advance(state, data, HOUR, undefined, QUIET).state
  while (state.parties.p1?.encounter == null) state = advance(state, data, 50, undefined, QUIET).state
  return deepFreeze(state)
}

/** A new game with one character: the smallest save a player has. */
function smallState(): GameState {
  return play(createNewGame(1), data, { kind: 'createCharacter', name: 'Tuyết 🗡️ 민수', gender: 'Female', hair: { style: 2, color: 3 } })
}

const stateOf = (text: string, table?: Migrations): GameState => {
  const result = parseSave(text, table)
  if ('error' in result) throw new Error(`${result.error}: ${result.detail}`)
  return result.state
}

/** The save text of any value, for fixtures that `serializeSave` would never write. */
const saveTextOf = (value: unknown): string => packText(JSON.stringify(value))

describe('save: round trip of a played state', () => {
  const played = playedState()
  const text = serializeSave(played)

  it('is captured in the middle of a fight', () => {
    const fight = played.parties.p1?.encounter
    expect(fight?.players[0]?.bonuses).toBeTypeOf('object')
    expect(fight?.monsters).toHaveLength(1)
    expect(played.clockMs).toBeGreaterThanOrEqual(HOUR)
  })

  it('writes only base64 characters', () => {
    expect(text).toMatch(/^[A-Za-z0-9+/]+={0,2}$/)
  })

  it('reads back a deeply equal state, names included', () => {
    const parsed = stateOf(text)
    expect(parsed).toStrictEqual(played)
    expect(characterIn(parsed, 'c1').name).toBe('Ánh Tuyết')
    expect(characterIn(parsed, 'c2').name).toBe('김민수')
  })

  it('plays on from the parsed state exactly as from the original', () => {
    const parsed = stateOf(text)
    for (const dt of [1, 777, 600_000]) {
      const fromOriginal = advance(played, data, dt)
      const fromParsed = advance(parsed, data, dt)
      expect(fromParsed.state).toEqual(fromOriginal.state)
      expect(fromParsed.events).toEqual(fromOriginal.events)
    }
    expect(advance(parsed, data, 600_000).events.length).toBeGreaterThan(100)
  })

  it('stays small: the hour of two characters fits in 4,000 characters', () => {
    expect(text.length).toBeLessThan(4_000)
  })
})

describe('save: the text', () => {
  const small = smallState()
  const text = serializeSave(small)

  it('keeps names outside ASCII, emoji included', () => {
    expect(characterIn(stateOf(text), 'c1').name).toBe('Tuyết 🗡️ 민수')
    expect(stateOf(text)).toStrictEqual(small)
  })

  it('is the same every time, and the same again after a round trip', () => {
    expect(serializeSave(small)).toBe(text)
    expect(serializeSave(structuredClone(small))).toBe(text)
    expect(serializeSave(stateOf(text))).toBe(text)
  })

  it('carries no timestamp in the gzip header', () => {
    const bytes = decodeBase64(text) as Uint8Array
    expect([...bytes.subarray(0, 2)]).toEqual([0x1f, 0x8b])
    expect([...bytes.subarray(4, 8)]).toEqual([0, 0, 0, 0])
  })

  it('accepts line breaks, spaces and invisible characters a chat app may add', () => {
    const wrapped = (text.match(/.{1,40}/g) ?? []).join('\r\n')
    expect(stateOf(`  \n\t${wrapped}\n\n `)).toStrictEqual(small)
    expect(stateOf(`﻿${text.slice(0, 10)} ​${text.slice(10)} `)).toStrictEqual(small)
  })
})

describe('save: text that cannot be read (Review Focus 5)', () => {
  const small = smallState()
  const text = serializeSave(small)

  it('says notBase64 for garbage, for nothing and for something that is not text', () => {
    expect(parseSave('this is not a save!')).toMatchObject({ error: 'notBase64' })
    expect(parseSave('')).toMatchObject({ error: 'notBase64' })
    expect(parseSave('  \n ')).toMatchObject({ error: 'notBase64' })
    expect(parseSave(undefined as unknown as string)).toMatchObject({ error: 'notBase64' })
    expect(parseSave({} as unknown as string)).toMatchObject({ error: 'notBase64' })
  })

  it('never returns a state for a text cut short at any length', () => {
    const kinds = new Set<string>()
    for (let length = 0; length < text.length; length++) {
      const result = parseSave(text.slice(0, length))
      expect('state' in result, `cut to ${length}`).toBe(false)
      if ('error' in result) kinds.add(result.error)
    }
    expect(kinds).toEqual(new Set(['notBase64', 'notGzip']))
  })

  it('says notGzip for base64 of something else and for a damaged save', () => {
    expect(parseSave(encodeBase64(Uint8Array.from([1, 2, 3, 4])))).toMatchObject({ error: 'notGzip' })
    expect(parseSave(Buffer.from('{"version":1}').toString('base64'))).toMatchObject({ error: 'notGzip' })

    const bytes = decodeBase64(text) as Uint8Array
    for (let at = 0; at < bytes.length; at++) {
      const damaged = Uint8Array.from(bytes)
      damaged[at] = (damaged[at] as number) ^ 0x10
      const result = parseSave(encodeBase64(damaged))
      // Header bytes that gzip readers ignore (flags aside) may change without harm; nothing else may.
      if ('state' in result) expect(result.state, `byte ${at}`).toStrictEqual(small)
      else expect(result.error, `byte ${at}`).toBe('notGzip')
    }
    const lastData = Uint8Array.from(bytes)
    lastData[bytes.length - 12] = (lastData[bytes.length - 12] as number) ^ 0x01
    expect(parseSave(encodeBase64(lastData))).toMatchObject({ error: 'notGzip' })
  })

  it('refuses a size field that promises far more than the text could hold', () => {
    const bytes = Uint8Array.from(decodeBase64(text) as Uint8Array)
    bytes.set([0xff, 0xff, 0xff, 0xff], bytes.length - 4)
    expect(parseSave(encodeBase64(bytes))).toMatchObject({ error: 'notGzip' })
  })

  it('says notJson when the packed text is not JSON', () => {
    expect(parseSave(packText('{"version":1,'))).toMatchObject({ error: 'notJson' })
    expect(parseSave(packText(''))).toMatchObject({ error: 'notJson' })
  })

  it('says newerVersion for a save written by a later build', () => {
    const newer = CURRENT_SAVE_VERSION + 1
    const result = parseSave(saveTextOf({ ...small, version: newer, somethingNew: [] }))
    expect(result).toEqual({ error: 'newerVersion', detail: expect.stringContaining(`version ${newer}`) })
  })

  it('says invalid, naming the first problem, when the shape is wrong', () => {
    const broken = (change: (save: GameState) => unknown): unknown => parseSave(saveTextOf(change(structuredClone(small))))
    const invalid = (path: string) => ({ error: 'invalid', detail: expect.stringContaining(path) })
    const edit = (change: (save: any) => void) => (save: GameState) => (change(save), save)

    for (const value of [null, 5, 'text', [], {}]) expect(parseSave(saveTextOf(value))).toMatchObject({ error: 'invalid' })
    expect(broken(edit((s) => delete s.version))).toEqual(invalid('version'))
    expect(broken(edit((s) => (s.clockMs = '5')))).toEqual(invalid('clockMs'))
    // A fraction or a negative clock would stall `advance` (it steps whole milliseconds).
    expect(broken(edit((s) => (s.clockMs = 1000.5)))).toEqual(invalid('clockMs'))
    expect(broken(edit((s) => (s.clockMs = -1)))).toEqual(invalid('clockMs'))
    expect(broken(edit((s) => (s.rngState = null)))).toEqual(invalid('rngState'))
    expect(broken(edit((s) => delete s.nextIds.piece))).toEqual(invalid('nextIds.piece'))
    expect(broken(edit((s) => (s.settings.debug = 1)))).toEqual(invalid('settings.debug'))
    expect(broken(edit((s) => delete s.account))).toEqual(invalid('account'))
    expect(broken(edit((s) => (s.account.storage.pieces = [])))).toEqual(invalid('account.storage.pieces'))
    expect(broken(edit((s) => (s.characters = [])))).toEqual(invalid('characters'))
    expect(broken(edit((s) => (s.characters.c1.baseLevel = 'ten')))).toEqual(invalid('characters.c1.baseLevel'))
    expect(broken(edit((s) => delete s.characters.c1.name))).toEqual(invalid('characters.c1.name'))
    expect(broken(edit((s) => (s.characters.c1.partyId = 7)))).toEqual(invalid('characters.c1.partyId'))
    expect(broken(edit((s) => (s.characters.c1.id = 'c9')))).toEqual(invalid('characters.c1.id'))
    expect(broken(edit((s) => (s.characters.c2 = null)))).toEqual(invalid('characters.c2'))
    expect(broken(edit((s) => delete s.parties.p1.members))).toEqual(invalid('parties.p1.members'))
    expect(broken(edit((s) => (s.parties.p1.members = [1])))).toEqual(invalid('parties.p1.members[0]'))
    expect(broken(edit((s) => (s.parties.p1.wipeStreak = null)))).toEqual(invalid('parties.p1.wipeStreak'))
    expect(broken(edit((s) => (s.parties.p1.wipeStreak = 1.5)))).toEqual(invalid('parties.p1.wipeStreak'))
    expect(broken(edit((s) => (s.parties.p1.wipeStreak = -1)))).toEqual(invalid('parties.p1.wipeStreak'))
    expect(broken(edit((s) => (s.parties.p1.wipeFreeFightMs = 1.5)))).toEqual(invalid('parties.p1.wipeFreeFightMs'))
    expect(broken(edit((s) => (s.parties.p1.wipeFreeFightMs = -5)))).toEqual(invalid('parties.p1.wipeFreeFightMs'))
    expect(broken(edit((s) => (s.parties.p1.activity = {})))).toEqual(invalid('parties.p1.activity.kind'))
    expect(broken(edit((s) => (s.parties.p1.encounter = { players: [] })))).toEqual(invalid('parties.p1.encounter.startedAtMs'))
    expect(broken(edit((s) => delete s.bosses))).toEqual(invalid('bosses'))
  })

  it('checks the fighters of a fight in progress', () => {
    const played = structuredClone(playedState()) as any
    played.parties.p1.encounter.monsters[0].hp = 'full'
    expect(parseSave(saveTextOf(played))).toEqual({
      error: 'invalid',
      detail: expect.stringContaining('parties.p1.encounter.monsters[0].hp')
    })
  })

  it('never throws and never returns a changed state, whatever is done to the text', () => {
    const rng = createRng(3)
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=!? \n'
    for (let round = 0; round < 2_000; round++) {
      const at = rng.int(0, text.length - 1)
      const letter = alphabet[rng.int(0, alphabet.length - 1)] as string
      const edits = [text.slice(0, at) + letter + text.slice(at + 1), text.slice(0, at) + text.slice(at + 1), text.slice(0, at) + letter + text.slice(at)]
      const result = parseSave(edits[round % 3] as string)
      if ('state' in result) expect(result.state).toStrictEqual(small)
      else expect(result.detail.length).toBeGreaterThan(0)
    }
  })
})

describe('save: migration of an old save', () => {
  /**
   * Test-only: pretend version 0 kept zeny at the top level and had no boss timers, and that nothing changed
   * from version 1 on (the real steps have their own tests, migrate-v1.test.ts and migrate-v2.test.ts).
   */
  const fromVersion0: Migrations = {
    0: (old) => {
      const { zeny, ...rest } = old as { zeny: number; account: object }
      return { ...rest, account: { ...rest.account, zeny }, bosses: {} }
    },
    1: (old) => old,
    2: (old) => old,
    3: (old) => old,
    4: (old) => old
  }
  const current = play(smallState(), data, { kind: 'setRates', expRate: 300, dropRate: 200 })
  const { bosses: _bosses, ...withoutBosses } = current
  const { zeny, ...oldAccount } = current.account
  const version0 = { ...withoutBosses, version: 0, zeny, account: oldAccount }

  it('brings a version 0 save up to the current version through the sample migrations', () => {
    expect(stateOf(saveTextOf(version0), fromVersion0)).toStrictEqual(current)
  })

  it('refuses the same save when the step is missing: the real table has none', () => {
    expect(parseSave(saveTextOf(version0))).toEqual({ error: 'invalid', detail: expect.stringMatching(/no migration from version 0/) })
  })

  it('reads a v4 save without settings.ratesFrom (never got server rates) and keeps one that has it', () => {
    expect(stateOf(serializeSave(current)).settings).toEqual({ expRate: 300, dropRate: 200, debug: false })
    const served = play(current, data, { kind: 'setRates', expRate: 400, dropRate: 100, from: '2026-12-01T10:00:00Z' })
    expect(stateOf(serializeSave(served))).toStrictEqual(served)
    const bad = { ...served, settings: { ...served.settings, ratesFrom: 7 } }
    expect(parseSave(saveTextOf(bad))).toEqual({ error: 'invalid', detail: expect.stringContaining('settings.ratesFrom') })
  })

  it('checks the shape after migrating, so a bad migration cannot hand out a broken state', () => {
    const forgetful: Migrations = { 0: (old) => old, 1: (old) => old, 2: (old) => old, 3: (old) => old, 4: (old) => old }
    expect(parseSave(saveTextOf(version0), forgetful)).toEqual({ error: 'invalid', detail: expect.stringContaining('bosses') })
  })
})
