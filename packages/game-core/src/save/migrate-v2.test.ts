import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { applyCommand } from '../engine/commands.ts'
import { createNewGame } from '../engine/new-game.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import { fromVersion2 } from './migrate-v2.ts'
import { packText } from './pack.ts'
import { parseSave } from './serialize.ts'
import { shapeProblem } from './validate.ts'
import { emptyBackground, partyHash } from '../background/rates.ts'
import { mixSeed } from '../rng.ts'

const data = loadTestData()

/** A version 2 save as stage 3 wrote it: two parties, neither with a `useKafra` field. */
function version2Save(): string {
  let state = createNewGame(5)
  for (const name of ['Robin', 'Bjorn']) {
    const made = applyCommand(state, data, { kind: 'createCharacter', name, gender: 'Male', hair: { style: 1, color: 0 } })
    if (made.error !== null) throw new Error(made.error.message)
    state = made.state
  }
  const old: any = structuredClone(state)
  old.version = 2
  for (const party of Object.values<any>(old.parties)) delete party.useKafra
  return packText(JSON.stringify(old))
}

describe('a version 2 save from stage 3', () => {
  const loaded = parseSave(version2Save())
  if ('error' in loaded) throw new Error(`${loaded.error}: ${loaded.detail}`)
  const state = loaded.state

  it('loads as the current version with every party using Kafra', () => {
    expect(CURRENT_SAVE_VERSION).toBe(4)
    expect(state.version).toBe(4)
    expect(Object.keys(state.parties)).toEqual(['p1', 'p2'])
    expect(Object.values(state.parties).map((party) => party.useKafra)).toEqual([true, true])
    expect(shapeProblem(state)).toBeNull()
  })

  it('is refused by the shape check when a party lacks the field or has a wrong one', () => {
    const broken = (value: unknown): string | null => {
      const copy: any = structuredClone(state)
      if (value === undefined) delete copy.parties.p1.useKafra
      else copy.parties.p1.useKafra = value
      return shapeProblem(copy)
    }
    expect(broken(undefined)).toBe('parties.p1.useKafra: expected true or false, found nothing')
    expect(broken('yes')).toMatch(/^parties\.p1\.useKafra: expected true or false/)
  })
})

describe('fromVersion2', () => {
  it('adds useKafra: true, wipeFreeFightMs: 0, an empty background record and bossOrder: null, keeps a party that already has them, and everything else', () => {
    const kept = { ...emptyBackground(99), measures: 2 }
    const hunt = { key: 'prt_maze03:1039', thenMap: 'prt_fild08', auto: true }
    const old = {
      version: 2,
      clockMs: 7,
      parties: { p1: { id: 'p1' }, p2: { id: 'p2', useKafra: false, wipeFreeFightMs: 5_000, background: kept, bossOrder: hunt } }
    }
    const copy = structuredClone(old)
    expect(fromVersion2(old)).toEqual({
      version: 2,
      clockMs: 7,
      parties: {
        // Stage 4 Task 6: no rates yet; the seed comes from the save's random state (none here: 0) and the party id.
        p1: { id: 'p1', useKafra: true, wipeFreeFightMs: 0, background: emptyBackground(mixSeed(0, partyHash('p1'))), bossOrder: null },
        p2: { id: 'p2', useKafra: false, wipeFreeFightMs: 5_000, background: kept, bossOrder: hunt }
      }
    })
    expect(old).toEqual(copy)
  })

  it('a migrated save passes the shape check with its background records, and a damaged record is refused', () => {
    const loaded = parseSave(version2Save())
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(loaded.state.parties.p1?.background).toEqual(emptyBackground(mixSeed(loaded.state.rngState, partyHash('p1'))))
    const broken: any = structuredClone(loaded.state)
    broken.parties.p1.background.chunk = { startMs: 0, endMs: 10, paidToMs: 0, wipeAtMs: null }
    expect(shapeProblem(broken)).toBe('parties.p1.background.chunk: an open chunk needs rates')
    broken.parties.p1.background = { ...broken.parties.p1.background, chunk: null, carry: { exp: {}, kills: { 1002: 'x' }, used: {}, zeny: 0, deaths: 0 } }
    expect(shapeProblem(broken)).toBe('parties.p1.background.carry.kills.1002: expected a number from 0 to 1')
  })

  it('leaves what is not shaped as expected for the shape check', () => {
    expect(fromVersion2(null)).toBeNull()
    expect(fromVersion2({ version: 2 })).toEqual({ version: 2 })
    expect(fromVersion2({ version: 2, parties: { p1: 5 } })).toEqual({ version: 2, parties: { p1: 5 } })
  })
})
