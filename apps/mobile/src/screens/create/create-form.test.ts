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
  cycleHairColor,
  changeStartingStat,
  hairOnPage,
  hexagonCorner,
  hexagonRim,
  HEXAGON_ORDER,
  startingStats,
  statShape,
  nameProblem,
  nextFacing,
  pageOfHair,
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
    expect([0, 3, 4, 5].map((facing) => nextFacing(facing))).toEqual([3, 4, 5, 0])
    expect([0, 3, 4, 5].map((facing) => nextFacing(facing, -1))).toEqual([5, 0, 3, 4])
  })
})

describe('preview', () => {
  it("draws the Novice body for the gender with the chosen style's head", () => {
    const asked: string[] = []
    const sheet = (label: string): SheetRef => ({ label }) as unknown as SheetRef
    const lookup = {
      bodySheet: (job: string, gender: Gender) => (asked.push(`body ${job} ${gender}`), sheet('body')),
      headSheet: (style: number, gender: Gender, color?: number) => (asked.push(`head ${style} ${gender} ${color}`), sheet('head'))
    }
    previewSheets(lookup, 'Female', 7)
    expect(asked).toEqual(['body Novice Female', 'head 7 Female 0'])
    previewSheets(lookup, 'Female', 7, 4)
    expect(asked.at(-1)).toBe('head 7 Female 4')
  })
})

describe('the Make Your Character window', () => {
  const data = getGameData()

  it('pays and refunds exact raise costs, stops at 1 and never overspends', () => {
    const store = createGameStore(data, 1)
    let start = startingStats()
    expect(changeStartingStat(start, 'str', -1)).toBe(start)
    for (let n = 0; n < 11; n++) start = changeStartingStat(start, 'str', 1)
    expect(start.stats.str).toBe(12)
    expect(start.pointsLeft).toBe(25) // ten raises at 2, then one at 3.
    const lowered = changeStartingStat(start, 'str', -1)
    expect(lowered.pointsLeft).toBe(28)
    expect(changeStartingStat(lowered, 'str', 1)).toEqual(start)
    for (let n = 0; n < 100; n++) start = changeStartingStat(start, 'agi', 1)
    expect(start.pointsLeft).toBeGreaterThanOrEqual(0)
    expect(changeStartingStat(start, 'agi', 1)).toBe(start)
  })

  it('cycles the dyes the style has, coming round, and starts from 0 when the dye is not there', () => {
    expect(cycleHairColor([0, 3, 5], 0, 1)).toBe(3)
    expect(cycleHairColor([0, 3, 5], 5, 1)).toBe(0)
    expect(cycleHairColor([0, 3, 5], 0, -1)).toBe(5)
    expect(cycleHairColor([0, 3, 5], 9, 1)).toBe(3)
    expect(cycleHairColor([], 0, 1)).toBe(0)
  })

  it('asks the engine for the starting stats without changing the game', () => {
    const store = createGameStore(data, 1)
    const before = store.getState().state
    const fresh = startingStats()
    expect(fresh.stats).toEqual({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })
    expect(fresh.pointsLeft).toBe(48)
    const mage = startingStats()
    expect(mage).toEqual(fresh)
    expect(store.getState().state).toBe(before)
    expect(Object.keys(before.characters)).toHaveLength(0)
    // What Create then makes is the same.
    submitCharacter(store, 'Mage', 'Male', 1)
    expect(store.getState().state.characters.c1?.stats).toEqual(mage.stats)
  })

  it('places STR at the top and the stats clockwise, each corner as far out as its stat is of the rim', () => {
    expect(HEXAGON_ORDER).toEqual(['str', 'vit', 'luk', 'int', 'dex', 'agi'])
    const top = hexagonCorner(0, 1, { x: 100, y: 100 }, 50)
    expect(top.x).toBeCloseTo(100)
    expect(top.y).toBeCloseTo(50)
    const shape = statShape({ str: 9, agi: 1, vit: 1, int: 9, dex: 1, luk: 1 }, 9, { x: 0, y: 0 }, 90)
    expect(shape[0]!.y).toBeCloseTo(-90)
    expect(shape[3]!.y).toBeCloseTo(90)
    expect(Math.hypot(shape[1]!.x, shape[1]!.y)).toBeCloseTo(10)
    expect(hexagonRim({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })).toBe(9)
    expect(hexagonRim({ str: 1, agi: 1, vit: 1, int: 14, dex: 1, luk: 1 })).toBe(14)
  })
})

describe('command and routes', () => {
  it('sends a picked dye', () => {
    expect(createCommand('Aya', 'Female', 3, 5)).toEqual({ kind: 'createCharacter', name: 'Aya', gender: 'Female', hair: { style: 3, color: 5 }, start: 'trainingGround' })
  })
  it('sends the cleaned name, the style, colour 0 and the training grounds start', () => {
    expect(createCommand('  Aya ', 'Female', 3)).toEqual({ kind: 'createCharacter', name: 'Aya', gender: 'Female', hair: { style: 3, color: HAIR_COLOR }, start: 'trainingGround' })
  })
  it('opens Fight after creation, including before a map is chosen', () => {
    expect(routeAfterCreate(null)).toBe('/fight')
    expect(routeAfterCreate('prt_fild08')).toBe('/fight')
    expect(routeAfterCreate('prt_fild08', { characterId: 'c2', at: '5' })).toBe('/fight')
    expect(routeAfterCreate('prt_fild08', { from: 'party', characterId: 'c2', at: '5' })).toBe('/fight')
  })
  it('opens the new character on the Character tab when creation began from its switcher (Task 4.1)', () => {
    expect(routeAfterCreate('prt_fild08', { from: 'character', characterId: 'c2', at: '5' })).toBe('/character?id=c2&at=5')
    expect(routeAfterCreate(null, { from: 'character', characterId: 'c7', at: '9' })).toBe('/character?id=c7&at=9')
  })
  it('knows when the slots are used', () => {
    expect(slotsFull(11, 12)).toBe(false)
    expect(slotsFull(12, 12)).toBe(true)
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
    store.getState().dispatch({ kind: 'setDebug', on: true })
    store.getState().dispatch({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 30, jobLevel: 1 })
    submitCharacter(store, 'Two', 'Male', 2)
    expect(store.getState().watchPartyId).toBe('p2')
  })

  it('from the Character switcher points at the new character on the Character tab, with a fresh nonce', () => {
    const store = createGameStore(data, 1)
    submitCharacter(store, 'One', 'Male', 1)
    store.getState().dispatch({ kind: 'setDebug', on: true })
    store.getState().dispatch({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 30, jobLevel: 1 })
    const outcome = submitCharacter(store, 'Two', 'Male', 2, undefined, undefined, 'character')
    expect(outcome.ok && outcome.route).toMatch(/^\/character\?id=c2&at=\d+$/)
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
    for (let i = 0; i < store.getState().state.account.slots; i++) {
      expect(submitCharacter(store, `C${i}`, 'Male', 1).ok).toBe(true)
      if (i === 0) {
        store.getState().dispatch({ kind: 'setDebug', on: true })
        store.getState().dispatch({ kind: 'debugSetLevel', characterId: 'c1', baseLevel: 30, jobLevel: 1 })
      }
    }
    const outcome = submitCharacter(store, 'Extra', 'Male', 1)
    expect(outcome.ok).toBe(false)
    if (!outcome.ok) expect(refusalPlace(outcome.error)).toBe('form')
  })
})
