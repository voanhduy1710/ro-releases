import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import type { Gender, SheetRef } from '../../data/asset-lookup.ts'
import { createGameStore } from '../../store/game-store.ts'
import {
  HAIR_COLOR,
  LAST_HAIR_STYLE,
  cleanName,
  createCommand,
  cyclePage,
  cycleHair,
  hairOnPage,
  nameProblem,
  nextFacing,
  pageOfHair,
  presetProblem,
  presetRows,
  previewSheets,
  refusalPlace,
  routeAfterCreate,
  slotsFull
} from './create-form.ts'
import { submitCharacter } from './create-submit.ts'

describe('name', () => {
  it('refuses an empty name and one of only spaces', () => {
    expect(nameProblem('')).not.toBeNull()
    expect(nameProblem('   ')).not.toBeNull()
  })
  it('refuses 24 letters and accepts 23', () => {
    expect(nameProblem('a'.repeat(24))).toContain('24')
    expect(nameProblem('a'.repeat(23))).toBeNull()
  })
  it('does not count outer spaces and counts a composed accented letter once', () => {
    expect(nameProblem(`  ${'a'.repeat(23)}  `)).toBeNull()
    const decomposed = 'Nguyễn Thành'
    expect(cleanName(decomposed)).toBe('Nguyễn Thành')
    expect(nameProblem(decomposed)).toBeNull()
  })
})

describe('hair', () => {
  it('wraps from the last style to the first and back', () => {
    expect(cycleHair(LAST_HAIR_STYLE, 1)).toBe(1)
    expect(cycleHair(1, -1)).toBe(LAST_HAIR_STYLE)
    expect(cycleHair(5, 1)).toBe(6)
  })
  it('pages the grid: 8 styles a page, 7 on the last, wrapping', () => {
    expect(hairOnPage(0)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(hairOnPage(3)).toEqual([25, 26, 27, 28, 29, 30, 31])
    expect(pageOfHair(8)).toBe(0)
    expect(pageOfHair(9)).toBe(1)
    expect(cyclePage(3, 1)).toBe(0)
    expect(cyclePage(0, -1)).toBe(3)
  })
  it('turns the preview through the four facings and round', () => {
    expect([0, 3, 4, 5].map(nextFacing)).toEqual([3, 4, 5, 0])
  })
})

describe('preview', () => {
  it("draws the Novice body for the gender with the chosen style's head", () => {
    const asked: string[] = []
    const sheet = (label: string): SheetRef => ({ label }) as unknown as SheetRef
    const lookup = {
      bodySheet: (job: string, gender: Gender) => (asked.push(`body ${job} ${gender}`), sheet('body')),
      headSheet: (style: number, gender: Gender) => (asked.push(`head ${style} ${gender}`), sheet('head'))
    }
    previewSheets(lookup, 'Female', 7)
    expect(asked).toEqual(['body Novice Female', 'head 7 Female'])
  })
})

describe('command and routes', () => {
  it('sends the cleaned name, the style, colour 0 and the training grounds start', () => {
    expect(createCommand('  Aya ', 'Female', 3)).toEqual({ kind: 'createCharacter', name: 'Aya', gender: 'Female', hair: { style: 3, color: HAIR_COLOR }, start: 'trainingGround' })
  })
  it('opens Fight after creation, including before a map is chosen', () => {
    expect(routeAfterCreate(null)).toBe('/fight')
    expect(routeAfterCreate('prt_fild08')).toBe('/fight')
  })
  it('knows when the slots are used', () => {
    expect(slotsFull(11, 12)).toBe(false)
    expect(slotsFull(12, 12)).toBe(true)
  })
})

describe('build plan presets at creation (owner decision 2026-11-24)', () => {
  it('lists six presets with names, asks for one, and puts the chosen id in the command', () => {
    expect(presetRows().map((row) => row.id)).toEqual(['swordman', 'mage', 'archer', 'acolyte', 'merchant', 'thief'])
    expect(presetRows().every((row) => row.name.length > 0 && row.description.length > 0)).toBe(true)
    expect(presetProblem(null)).toBe('Pick a build plan.')
    expect(presetProblem('archer')).toBeNull()
    expect(createCommand(' Ana ', 'Female', 3, 'archer')).toEqual({
      kind: 'createCharacter', name: 'Ana', gender: 'Female', hair: { style: 3, color: 0 }, start: 'trainingGround', buildPlan: 'archer'
    })
    expect(createCommand('Ana', 'Female', 3)).not.toHaveProperty('buildPlan')
  })
})

describe('submitCharacter on the real engine', () => {
  const data = getGameData()

  it('makes the character, watches its party and points at the Fight tab', () => {
    const store = createGameStore(data, 1)
    const outcome = submitCharacter(store, 'Nguyễn Thành', 'Female', 4)
    expect(outcome).toEqual({ ok: true, route: '/fight' })
    const { state, watchPartyId } = store.getState()
    expect(state.characters.c1?.name).toBe('Nguyễn Thành')
    expect(state.characters.c1?.hair).toEqual({ style: 4, color: 0 })
    expect(watchPartyId).toBe('p1')
  })

  it('watches the second character\'s party', () => {
    const store = createGameStore(data, 1)
    submitCharacter(store, 'One', 'Male', 1)
    submitCharacter(store, 'Two', 'Male', 2)
    expect(store.getState().watchPartyId).toBe('p2')
  })

  it('hands back the engine\'s refusal of an empty name and of a 24-letter name, and changes nothing', () => {
    const store = createGameStore(data, 1)
    for (const name of ['', ' ', 'a'.repeat(24)]) {
      const outcome = submitCharacter(store, name, 'Male', 1)
      expect(outcome.ok).toBe(false)
      if (!outcome.ok) expect(refusalPlace(outcome.error)).toBe('name')
    }
    expect(Object.keys(store.getState().state.characters)).toHaveLength(0)
  })

  it('refuses when every slot is used, as a refusal that is not about the name', () => {
    const store = createGameStore(data, 1)
    for (let i = 0; i < store.getState().state.account.slots; i++) expect(submitCharacter(store, `C${i}`, 'Male', 1).ok).toBe(true)
    const outcome = submitCharacter(store, 'Extra', 'Male', 1)
    expect(outcome.ok).toBe(false)
    if (!outcome.ok) expect(refusalPlace(outcome.error)).toBe('form')
  })
})
