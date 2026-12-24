import fs from 'node:fs'
import { expect, it } from 'vitest'
import { homunculusRow, newHomunculus } from '../companions/homunculus.ts'
import { withCharacter, withPet, withStorage } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import * as released from './released-save-check.js'
import { shapeProblem } from './validate.ts'

/**
 * A player updates one device and still has the last release on the other. That release tells a save it cannot open
 * from a damaged one by the save version alone, so a save it would refuse needs a higher number: `migrate.ts`.
 * `released-save-check.js` is the save check of the last release, unchanged (tools/release/freeze-save-check.mjs).
 */
const data = loadTestData()
type Check = (save: unknown) => string | null
type Json = Record<string, unknown>

/** Saves as this build writes them, with everything in them that has a check of its own. */
function samples(): GameState[] {
  let state = debugGame(5)
  for (const name of ['K1', 'K2', 'K3']) state = addCharacter(state, data, { ...KNIGHT, name }).state
  state = withPet(withStorage(state, { 501: 50 }, 50_000_000), 'c3', { id: 'pet1', mobId: 1002 })
  state = withCharacter(state, 'c1', { homunculus: newHomunculus(homunculusRow(data, 'Lif')!, 0) })
  state = play(state, data, { kind: 'hireMercenary', characterId: 'c2', type: 'Swordman', grade: 1, autoRenew: true },
    { kind: 'saveLoadout', characterId: 'c1', name: 'A', includeRules: true }, { kind: 'saveParty', partyId: 'p1', name: 'P' })
  state = farmAt(farmAt(farmAt(state, data, 'pay_dun00'), data, 'pay_dun00', 'p2'), data, 'moc_fild17', 'p3')
  const farming = advance(state, data, 540_000, [], { collectEvents: false }).state
  const roaming = play(farming, data, { kind: 'setRoam', partyId: 'p1', maps: ['prt_fild08', 'prt_fild07'], mode: 'minutes', every: 5 },
    { kind: 'setBossQueue', partyId: 'p3', list: { name: 'Q', loop: true, entries: [{ key: 'moc_fild17:1159', repeats: 1 }] } })
  return [farming, advance(roaming, data, 60_000, ['p1'], { collectEvents: false }).state]
}

/** A check that throws refuses the save too. */
const problemOf = (check: Check, save: unknown): string | null => {
  try {
    return check(save)
  } catch (thrown) {
    return String(thrown)
  }
}

const isBranch = (value: unknown): value is Json => typeof value === 'object' && value !== null
/** Ids and list places left out: `characters.c1` and `characters.c2` are one place to try. */
const placeOf = (path: string[]): string => path.map((key) => (/^([a-z]*\d+|.*:\d+)$/.test(key) ? '*' : key)).join('.')

/**
 * Changes a save in one place at a time and gives back the changes `now` accepts and `before` refuses. A limit is
 * often another number of the same save, so the numbers beside and above a value are tried too, one higher.
 */
function newlyAccepted(save: unknown, now: Check, before: Check): string[] {
  const root = structuredClone(save) as Json
  const found = new Map<string, string>()
  const tried = new Set<string>()
  const compare = (place: string, value: unknown): void => {
    if (found.has(place) || problemOf(now, root) !== null) return
    const problem = problemOf(before, root)
    if (problem !== null) found.set(place, `${place} = ${JSON.stringify(value)}: ${problem}`)
  }
  const walk = (branch: Json, path: string[], limits: number[]): void => {
    const numbers = [...limits, ...Object.values(branch).filter((value) => typeof value === 'number')]
    for (const [key, value] of Object.entries(branch)) {
      const at = [...path, key]
      const place = placeOf(at)
      if (!tried.has(place)) {
        tried.add(place)
        const others = isBranch(value) ? [null, {}, []] : [null, true, false, '', 'x', -1, 0, 0.5, 1, 1e12, {}, [], ...(typeof value === 'number' ? numbers.map((one) => one + 1) : [])]
        for (const other of others) {
          branch[key] = other
          compare(place, other)
        }
        delete branch[key]
        compare(place, undefined)
        branch[key] = value
      }
      if (isBranch(value)) walk(value, at, numbers)
    }
  }
  compare('(as written)', 'unchanged')
  if (found.size === 0) walk(root, [], [])
  return [...found.values()]
}

it('a save the last release would call damaged has a higher save version than that release writes', () => {
  const refused = samples().flatMap((save) => newlyAccepted(save, shapeProblem, released.shapeProblem))
  // Failed here? Raise CURRENT_SAVE_VERSION by one and add the step to `migrations` (migrate.ts).
  if (CURRENT_SAVE_VERSION <= released.saveVersion) expect(refused).toEqual([])
}, 120_000)

it('finds a limit that was loosened, a kind that was added and a field that may now be missing', () => {
  const save = { sampleMs: 100, sample: { c1: { outMs: 40 } }, mode: 'a', note: 'n' }
  const check = (limit: number, modes: string[], note: boolean): Check => (raw) => {
    const one = raw as Partial<typeof save>
    const out = one.sample?.c1?.outMs
    if (typeof one.sampleMs !== 'number' || typeof out !== 'number' || out > one.sampleMs + limit) return 'outMs'
    return !modes.includes(one.mode as string) ? 'mode' : note && typeof one.note !== 'string' ? 'note' : null
  }
  const old = check(0, ['a'], true)
  expect(newlyAccepted(save, old, old)).toEqual([])
  expect(newlyAccepted(save, check(30, ['a'], true), old).join()).toMatch(/^sample\.\*\.outMs = 101: outMs$/)
  expect(newlyAccepted(save, check(0, ['a', 'x'], true), old).join()).toMatch(/^mode = "x": mode$/)
  expect(newlyAccepted(save, check(0, ['a'], false), old).join()).toMatch(/^note = /)
})

it('is compared with the last release, not with an older one', () => {
  const app = new URL('../../../../apps/mobile/', import.meta.url)
  const read = (file: string): string => fs.readFileSync(new URL(file, app), 'utf8')
  const order = (version: string): number => version.split('.').reduce((sum, part) => sum * 1000 + Number(part), 0)
  const building = JSON.parse(read('app.json')).expo.version as string
  const noted = [...read('src/screens/more/release-notes.ts').matchAll(/version: '([\d.]+)'/g)].map((one) => one[1]!)
  const last = noted.filter((version) => order(version) < order(building)).sort((a, b) => order(b) - order(a))[0]
  // Failed here? Run: node tools/release/freeze-save-check.mjs v<the last release>
  expect(released.release).toBe(last)
})
