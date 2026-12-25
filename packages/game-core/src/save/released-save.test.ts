import fs from 'node:fs'
import { expect, it } from 'vitest'
import { homunculusRow, newHomunculus } from '../companions/homunculus.ts'
import { withCharacter, withPet, withStorage } from '../companions/test-kit.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play, yieldToWorker } from '../engine/test-kit.ts'
import type { GameState } from '../state/types.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'
import * as released from './released-save-check.js'
import { shapeProblem } from './validate.ts'

/**
 * A player updates one device and still has the last release on the other. That release tells a save it cannot open
 * from a damaged one by the save version alone, so a save it would refuse needs a higher number: `migrate.ts`.
 * `released-save-check.js` is the save check of the last release, unchanged (tools/release/freeze-save-check.mjs).
 *
 * The two checks are compared at every place of the saves below: the highest and the lowest number, the longest and the
 * shortest list and text, every word the code of this build's check knows (written as a text or as the name of a field),
 * another kind of value, and nothing at all.
 * Not found: a limit on how deep condition groups nest, a new form of a record's keys (`map:mobId`, a skill id), and a
 * change that needs two values changed together.
 */
const data = loadTestData()
type Check = (save: unknown) => string | null
type Json = Record<string, unknown>

/** Saves as this build writes them: one while everybody is away, one with a party watched, in the middle of a fight. */
function samples(): GameState[] {
  let state = debugGame(5)
  for (const name of ['K1', 'K2', 'K3']) state = addCharacter(state, data, { ...KNIGHT, name }).state
  state = withPet(withStorage(state, { 501: 50 }, 50_000_000), 'c3', { id: 'pet1', mobId: 1002 })
  state = withCharacter(state, 'c1', { homunculus: newHomunculus(homunculusRow(data, 'Lif')!, 0) })
  state = play(state, data, { kind: 'hireMercenary', characterId: 'c2', type: 'Swordman', grade: 1, autoRenew: true },
    { kind: 'saveLoadout', characterId: 'c1', name: 'A', includeRules: true }, { kind: 'saveParty', partyId: 'p1', name: 'P' })
  state = farmAt(farmAt(farmAt(state, data, 'pay_dun00'), data, 'pay_dun00', 'p2'), data, 'moc_fild17', 'p3')
  const farming = advance(state, data, 540_000, [], { collectEvents: false }).state
  let fighting = play(farming, data, { kind: 'setBossQueue', partyId: 'p3', list: { name: 'Q', loop: true, entries: [{ key: 'moc_fild17:1159', repeats: 1 }] } })
  for (let second = 0; second < 600 && !fighting.parties.p2?.encounter?.monsters.length; second++) fighting = advance(fighting, data, 1_000, ['p2'], { collectEvents: false }).state
  return [farming, fighting]
}

/**
 * The watched save with every field filled that a check looks at and that the game had left out or empty, and every
 * kind of activity, rule and zone. A new field belongs in here: "the full sample ..." below names the ones missing.
 */
function fullSample(from: GameState): Json {
  const save = structuredClone(from) as unknown as Json
  const at = (path: string): Json => path.split('.').reduce((branch, key) => branch[key] as Json, save)
  const fill = (path: string, fields: Json): void => void Object.assign(at(path), fields)
  const times = { startMs: 5, endMs: 9, paidToMs: 6 }
  const pool = { c1: { hp: 1, sp: 1 } }
  const life = { onMapMs: 1, fightMs: 1, deaths: 1, zeny: -1, exp: { c1: { base: 1, job: 1 } }, homunculusExp: { c1: 1 }, kills: { 1002: 1 }, used: { c1: { 501: 1 } }, stolen: { 1002: { 909: 1 } }, stolenZeny: 1 }
  const lives = [{ ms: 1, wiped: true }]
  const status = { endsAtMs: 9, level: 1, hitsLeft: 1, sourceId: 'c1', nextTickAtMs: 1, vals: [1] }
  const roam = { maps: ['prt_fild08', 'prt_fild07'], mode: 'minutes', every: 5, index: 0, kills: 0, nextAtMs: 1, active: true, note: 'n' }
  const queue = { name: 'Q', loop: true, entries: [{ key: 'moc_fild17:1159', repeats: 1 }], index: 0, remaining: 1, active: true, returnMap: 'moc_fild17', waitUntilMs: 1, note: 'n' }
  const skill = { kind: 'skill', skillId: 28, level: 1, selectedSkillId: 1 }
  const rules = [
    { when: { kind: 'all', conditions: [{ kind: 'always' }] }, then: { ...skill, target: 'ally', pick: 'backRow' } },
    { when: { kind: 'targetRaceIs', race: 'Undead' }, then: { kind: 'item', itemId: 501, target: 'ally' } },
    { when: { kind: 'targetElementIs', element: 'Water' }, then: { kind: 'sit' } },
    { when: { kind: 'targetSizeIs', size: 'Small' }, then: { kind: 'attack' } },
    { when: { kind: 'selfLacksStatus', status: 'Blessing' }, then: { kind: 'attack' } },
    { when: { kind: 'selfHpBelow', percent: 30 }, then: { kind: 'attack' } },
    { when: { kind: 'monstersAtLeast', count: 1 }, then: { kind: 'attack' } },
    { when: { kind: 'zoneAbsent', skillId: 1 }, then: { kind: 'attack' } }
  ].map((rule, index) => ({ id: `r${index + 1}`, enabled: true, ...rule }))

  fill('settings', { ratesFrom: '2026' })
  fill('account', { bossLists: [{ name: 'L', loop: true, entries: queue.entries }], autoSellRules: [{ itemId: 909, keep: 1 }], tameOrders: [{ mobId: 1002, characterId: 'c1' }], unlockedArrows: [1750] })
  fill('account.savedParties.0', { members: [{ characterId: 'c1', loadout: 'A' }] })
  fill('account.pets.pet1', { upkeepStopped: 'noFood' })
  fill('bosses', { 'moc_fild17:1159': { map: 'moc_fild17', mobId: 1159, respawnAtMs: 1, lastKilledAtMs: 1, lastMvp: 'K1', watched: true } })
  fill('characters.c1', {
    carried: { 501: 1 }, ammo: 1750, statuses: { Blessing: status }, restock: [{ itemId: 501, amount: 1 }], skillRules: rules, clothesColor: 1, rebornFrom: 'Knight', jobGoal: 'Knight',
    buildPlan: { stats: [{ stat: 'str', upTo: 9 }], skills: [{ skillId: 1, upTo: 1 }] }, copiedSkill: { skillId: 1, level: 1 }, mercenaryLoyalty: { Archer: 1, Lancer: 1, Swordman: 1 },
    jobChange: { toJob: 'Knight', readyAtMs: 1, partyId: 'p9', party: { id: 'p9', name: 'K', targetMap: 'prt_fild08', town: 'izlude', location: 'izlude', useKafra: true, roam, bossQueue: queue } }
  })
  fill('characters.c1.homunculus', { unlockedSkills: [8001], skills: { 8001: 1 }, upkeepStopped: 'noFood' })
  fill('characters.c2.mercenaryOrder', { retryAtMs: 1, upkeepStopped: 'noZeny' })
  fill('characters.c1.loadouts.0', { ammo: 1750, rules: structuredClone(rules) })
  fill('characters.c1.loadouts.0.equipment.armor', { cards: [4001] })
  fill('characters.c1.loadouts.0.equipment.rightHand', { cards: [4001] })

  const party = at('parties.p2')
  const { players, monsters } = party.encounter as { players: Json[]; monsters: Json[] }
  // Every change is checked on the whole save, so what is there twice only takes time.
  players.splice(1)
  monsters.splice(1)
  delete (save.parties as Json).p1
  delete (save.parties as Json).p3
  for (const fighter of [...players, ...monsters]) Object.assign(fighter, {
    targetId: 'c2', provokedBy: 'c2', masterId: 'm1', lastSkillId: 1, skillDelays: { 0: 1 }, skillCheckAtMs: 1, approach: { fromMs: 1, cells: 1 }, arrivesAtMs: 1,
    statuses: { Blessing: status }, soulChanged: true, skillReadyAtMs: 1, companionSkillDelayUntilMs: 1, stormGustHits: 1, unitHitAt: { 1: 1 },
    lastDance: { skillId: 1, level: 1 }, expBonusPercent: 1, stolen: 1, job: 'Knight', spheres: 1, sphereEndsAtMs: [1],
    casting: { skillId: 1, level: 1, targetId: 'm1', startedAtMs: 1, endsAtMs: 2, selectedSkillId: 1, defenseReduction: 1, interruptible: true, line: 1 }
  })
  Object.assign(party.encounter as Json, {
    livingAtKill: { m1: ['c2'] }, joinCheck: { atMs: 1, map: 'pay_dun00' }, boss: { key: 'moc_fild17:1159', monsterId: 'm1' }, disabledSkills: [1], zoneSerial: 1, damageBy: { m1: { c2: 1 } }, tankedBy: { m1: { c2: 1 } },
    zones: [{ id: 'z1', skillId: 1, level: 1, ownerId: 'c2', side: 'both', covers: 'row', targetId: 'm1', row: 'front', endsAtMs: 1, tickMs: 1, nextTickAtMs: 1, hitsLeft: 1, vals: [1], enteredIds: ['m1'] }]
  })
  Object.assign(party, {
    roam, bossQueue: queue, bossOrder: { key: 'moc_fild17:1159', thenMap: 'moc_fild17', auto: true }, wipeFreeFightMs: 1,
    background: {
      stale: false, seed: 1, measures: 1, anchorMs: 1, bagScale: 1, lastFight: { share: 0.5, members: ['c2'] }, unrolledKills: { 1002: 1 },
      wipeEvidence: { sampledFightMs: 1, wipes: 1, runOuts: 1, runOutWipes: 1, wholeCycles: true },
      carry: { zeny: 0.5, deaths: 0.5, exp: { c2: { base: 0.5, job: 0.5 } }, homunculusExp: { c2: 0.5 }, kills: { 1002: 0.5 }, used: { c2: { 501: 0.5 } }, stolen: { 1002: { 909: 0.5 } } },
      homunculusEvidence: { c2: { outMs: 1, deaths: 1 } }, mercenaryEvidence: { c2: { outMs: 1, deaths: 1 } },
      chunk: { ...times, wipeAtMs: times.endMs, homunculusDeath: { ownerId: 'c2', atMs: times.endMs }, mercenaryDeath: { ownerId: 'c2', atMs: times.endMs } },
      rates: {
        measuredAtMs: 1, sampleMs: 9, zenyPerHour: -1, deathsPerHour: 1, tripsPerHour: 1, fightShare: 0.5, wipes: 1, runOuts: 1, runOutWipes: 1, fightMs: 1, standsAfterMs: 1, bagMs: [1], cutBagMs: [1],
        killsPerHour: { 1002: 1 }, expPerHour: { c2: { base: 1, job: 1 } }, homunculusExpPerHour: { c2: 1 }, usedPerHour: { c2: { 501: 1 } }, stolenPerHour: { 1002: { 909: 1 } }, stolenZenyPerHour: 1,
        homunculusSample: { c2: { outMs: 1, deaths: 1 } }, mercenarySample: { c2: { outMs: 1, deaths: 1 } },
        stretch: { untilMs: 1, wipe: true, downs: ['c2'], poolsPerHour: pool, statuses: { c2: { Blessing: status } }, life, seen: { lives, sum: life, lost: pool }, whole: { ms: 1, lives, lost: pool } }
      }
    }
  })
  // One more party for each kind of activity the first three are not in.
  const activities = [{ kind: 'idle' }, { kind: 'fighting', nextEncounterAtMs: 1 }, { kind: 'resting', sinceMs: 1, nextTickAtMs: 1 }, { kind: 'travelling', route: ['izlude'], arriveAtMs: 1, to: 'map' }, { kind: 'restocking', doneAtMs: 1 }, { kind: 'held', reason: 'wipes' }]
  const plain = Object.fromEntries(['name', 'members', 'targetMap', 'town', 'location', 'wipeStreak', 'useKafra'].map((key) => [key, party[key]]))
  for (const [index, activity] of activities.entries()) (save.parties as Json)[`p${index + 4}`] = { ...plain, id: `p${index + 4}`, encounter: null, activity }
  return save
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
const isEmpty = (value: unknown): boolean => value === undefined || value === null || (isBranch(value) && Object.keys(value).length === 0)
/**
 * Ids and list places left out: `characters.c1` and `characters.c2` are one place to try. The kind of a condition, an
 * action or an activity stays in, as each kind has checks of its own.
 */
const placeOf = (path: string[]): string => path.map((key) => (/^([a-z]*\d+|.*:\d+)$/.test(key) ? '*' : key)).join('.')
const stepOf = (key: string, value: unknown): string => (/^(when|then|activity)$/.test(key) && isBranch(value) ? `${key}(${String(value.kind)})` : key)

/** The furthest whole number from `from` towards `to` that is accepted, given that `from` is; then a fraction further, if one is. */
function furthest(accepts: (value: number) => boolean, from: number, to: number, fractions = true): number {
  if (accepts(to)) return to
  let good = from
  let bad = to
  while (Math.abs(bad - good) > 1) {
    const middle = Math.trunc((good + bad) / 2)
    if (middle === good || middle === bad) break
    if (accepts(middle)) good = middle
    else bad = middle
  }
  for (let step = 0; fractions && step < 12; step++) {
    const middle = (good + bad) / 2
    if (accepts(middle)) good = middle
    else bad = middle
  }
  return good
}

/** Longer than any list or text a check limits today (10,000 entries). */
const LONGEST = 10_001
const NO_WORD = '~no word~'
const IDS = /^(id|itemId|skillId|mobId|characterId)$/
/** `count` entries like the first one: all the same, or each with an id of its own (some lists want distinct ones). */
const longer = (first: unknown, count: number, distinct: boolean): unknown[] =>
  Array.from({ length: count }, (_, index) => {
    if (!distinct || index === 0) return first
    if (!isBranch(first)) return typeof first === 'number' ? first + index : `${String(first)}${index}`
    return { ...first, ...Object.fromEntries(Object.entries(first).filter(([key]) => IDS.test(key)).map(([key, id]) => [key, typeof id === 'number' ? id + index : `${String(id)}${index}`])) }
  })

/** The texts and the names of object fields written in a check's code: the words of its lists and its kinds are among them. */
const wordsIn = (code: string): string[] => [...new Set([...code.matchAll(/"([A-Za-z][\w ]*)"|[{,]([A-Za-z]\w*):/g)].map((one) => (one[1] ?? one[2])!))]

/**
 * Changes saves in one place at a time and gives back, for each check of `before`, the changes `now` accepts and it
 * refuses. `words` are the texts to try where a check takes only certain ones.
 */
async function newlyAccepted(saves: unknown[], now: Check, before: Check[], words: string[]): Promise<string[][]> {
  const found = before.map(() => new Map<string, string>())
  const tried = new Set<string>()
  const short = (value: unknown): string => {
    const text = JSON.stringify(value) ?? 'left out'
    return text.length > 60 ? `${text.slice(0, 40)}… (${Array.isArray(value) ? `${value.length} entries` : `${text.length} characters`})` : text
  }
  const visit = (root: Json, branch: Json, key: string, place: string): void => {
    const value = branch[key]
    const refusal = (check: Check, other: unknown): string | null => {
      if (other === undefined) delete branch[key]
      else branch[key] = other
      return problemOf(check, root)
    }
    const accepts = (other: unknown): boolean => refusal(now, other) === null
    const compare = (other: unknown): void => {
      if (!accepts(other)) return
      for (const [index, check] of before.entries()) {
        const problem = found[index]!.has(place) ? null : problemOf(check, root)
        if (problem !== null) found[index]!.set(place, `${place} = ${short(other)}: ${problem}`)
      }
    }
    for (const other of isBranch(value) ? [null, {}, []] : [null, true, false, '', NO_WORD, -1, 0, 0.5, 1, 1e300, -1e300, {}, []]) compare(other)
    if (typeof value === 'number') {
      compare(value + 0.5)
      for (const end of [Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) compare(furthest(accepts, value, end))
    } else if (typeof value === 'string') {
      const padded = (length: number): string => value.padEnd(length, 'x')
      if (accepts(padded(value.length + 1))) compare(padded(furthest((length) => accepts(padded(length)), value.length, LONGEST, false)))
      if (value !== '') compare(value.slice(0, furthest((length) => accepts(value.slice(0, length)), value.length, 0, false)))
      if (!accepts(NO_WORD)) {
        // A word a check knows but wants more fields for is refused for another reason than a word it does not know.
        const reason = (check: Check, word: string): string => refusal(check, word)?.replaceAll(word, NO_WORD) ?? 'accepted'
        const unknown = reason(now, NO_WORD)
        for (const word of words.filter((one) => reason(now, one) !== unknown)) {
          for (const [index, check] of before.entries()) {
            const same = reason(check, word)
            if (!found[index]!.has(place) && same !== 'accepted' && same === reason(check, NO_WORD)) found[index]!.set(place, `${place} = "${word}": ${same.replaceAll(NO_WORD, word)}`)
          }
        }
      }
    } else if (Array.isArray(value) && value.length > 0) {
      for (const distinct of [false, true]) {
        const most = furthest((count) => accepts(longer(value[0], count, distinct)), 1, LONGEST, false)
        compare(longer(value[0], most, distinct))
        if (most === LONGEST) break
      }
      compare(value.slice(0, furthest((count) => accepts(value.slice(0, count)), value.length, 0, false)))
    } else if (isBranch(value) && Object.keys(value).length > 0) {
      const first = Object.values(value)[0]
      const free = accepts({ ...value, [NO_WORD]: first })
      for (const word of free ? [NO_WORD] : words) if (!Object.hasOwn(value, word)) compare({ ...value, [word]: first })
    }
    compare(undefined)
    branch[key] = value
  }
  const walk = async (root: Json, branch: Json, path: string[]): Promise<void> => {
    for (const [key, value] of Object.entries(branch)) {
      const at = [...path, stepOf(key, value)]
      const place = placeOf(at)
      // A place that is empty in one save is tried again in one where it is not.
      const known = isEmpty(value) ? `${place} (empty)` : place
      if (!tried.has(place) && !tried.has(known)) {
        tried.add(known)
        visit(root, branch, key, place)
        await yieldToWorker()
      }
      if (isBranch(value)) await walk(root, value, at)
    }
  }
  for (const save of saves) {
    const root = structuredClone(save) as Json
    expect(problemOf(now, root)).toBeNull()
    for (const [index, check] of before.entries()) {
      const problem = problemOf(check, root)
      if (problem !== null) found[index]!.set('as written', `as written: ${problem}`)
    }
    await walk(root, root, [])
  }
  return found.map((one) => [...one.values()])
}

/** The places a check looks at that are empty or missing in every one of these saves. */
function emptyPlaces(saves: unknown[], check: Check): string[] {
  const empty = new Map<string, boolean>()
  const watch = (value: unknown, path: string[]): unknown =>
    !isBranch(value) ? value : new Proxy(value, {
      get(target, key) {
        const inner: unknown = Reflect.get(target, key, target)
        if (typeof key !== 'string' || typeof inner === 'function' || (Array.isArray(target) && key === 'length')) return inner
        const at = [...path, stepOf(key, inner)]
        empty.set(placeOf(at), (empty.get(placeOf(at)) ?? true) && isEmpty(inner))
        return watch(inner, at)
      }
    })
  for (const save of saves) check(watch(save, []))
  return [...empty].filter(([, always]) => always).map(([place]) => place)
}

const repo = new URL('../../../../', import.meta.url)
type Change = { file: string; written: string; changed: string }
type Bundler = { bundleSaveCheck: (read: (file: string) => string) => Promise<string> }
/** The code of this build's save check, with `written` replaced by `changed` in the files named. */
async function checkCode(...changes: Change[]): Promise<string> {
  const { bundleSaveCheck } = (await import(new URL('tools/release/freeze-save-check.mjs', repo).href)) as Bundler
  const open = new Set(changes)
  const code = await bundleSaveCheck((file) => {
    let source = fs.readFileSync(new URL(file, repo), 'utf8')
    for (const change of changes.filter((one) => file.endsWith(`game-core/src/${one.file}`) && source.includes(one.written))) {
      open.delete(change)
      source = source.replaceAll(change.written, change.changed)
    }
    return source
  })
  for (const change of open) throw new Error(`"${change.written}" is not in ${change.file} any more: bring this case up to date`)
  return code
}
const checkIn = async (code: string): Promise<Check> => ((await import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(code)}`)) as { shapeProblem: Check }).shapeProblem

it('the full sample is a good save and holds every field the check looks at', () => {
  const full = fullSample(samples()[1]!)
  expect(shapeProblem(full)).toBeNull()
  // Failed here? Give the field a value in `fullSample`, or a limit on it cannot be compared.
  expect(emptyPlaces([full], shapeProblem)).toEqual([])
})

// The review of save version 5 (2026-12-25) made the last release stricter in the first nine ways; seven went unnoticed.
const STRICTER = [
  ['companions/shape.ts', 'intimacy: whole(0, 1000)', 'intimacy: whole(0, 900)', /^account\.pets\.\*\.intimacy = 1000:/m],
  ['companions/shape.ts', 'intimacy: whole(0, 100_000)', 'intimacy: whole(0, 90_000)', /homunculus\.intimacy = 100000:/],
  ['tuning.ts', 'maxSkillRules: 30', 'maxSkillRules: 20', /skillRules = .*\(30 entries\):/],
  ['tuning.ts', 'maxPartyMembers: 12', 'maxPartyMembers: 1', /lastFight\.members = /],
  ['save/validate.ts', '(gust as number)>250', '(gust as number)>200', /stormGustHits = 250:/],
  ['save/validate.ts', '(spheres as number)>5', '(spheres as number)>3', /spheres = 5:/],
  ['rules/conditions.ts', "'targetCasting', 'fightStart']", "'targetCasting']", /when\(\w+\)\.kind = "fightStart":/],
  ['companions/shape.ts', "'baseLevelTooLow', 'loyaltyTooLow']", "'baseLevelTooLow']", /mercenaryOrder\.upkeepStopped = "loyaltyTooLow":/],
  ['roam.ts', "['kills', 'minutes'].includes(r.mode)", "['minutes'].includes(r.mode)", /roam\.mode = "kills":/],
  // Of the review after 0.3.0: the shortest text.
  ['save/validate.ts', 'value.length >= 1 && value.length <= 64', 'value.length >= 2 && value.length <= 64', /^settings\.ratesFrom = "2":/m]
] as const

// The three cases of the review after 0.3.0: a kind this build adds where the kinds are the names of an object's fields.
const HELD = "  held: { reason: 'string' }"
const RACE = "  targetRaceIs: { field: 'race', values: RACES },"
const ADDED: [string, Change[], RegExp[]][] = [
  ['an activity without fields and a rule condition', [
    { file: 'save/validate.ts', written: HELD, changed: `${HELD},\n  camping: {}` },
    { file: 'rules/conditions.ts', written: RACE, changed: `${RACE}\n  targetClassIs: { field: 'class', values: ['Boss'] },` }
  ], [/activity\(\w+\)\.kind = "camping":/, /when\(\w+\)\.kind = "targetClassIs":/]],
  ['an activity with a field', [{ file: 'save/validate.ts', written: HELD, changed: `${HELD},\n  camping: { untilMs: 'number' }` }], [/activity\(\w+\)\.kind = "camping":/]]
]

it('a save the last release would call damaged has a higher save version, and the loosened checks of the reviews are found', async () => {
  const saves = samples()
  const stricter = await Promise.all(STRICTER.map(async ([file, written, changed]) => checkIn(await checkCode({ file, written, changed }))))
  const [refused, ...loosened] = await newlyAccepted([...saves, fullSample(saves[1]!)], shapeProblem, [released.shapeProblem, ...stricter], wordsIn(await checkCode()))
  for (const [index, [, , , expected]] of STRICTER.entries()) expect(loosened[index]!.join('\n')).toMatch(expected)
  // Failed here? Raise CURRENT_SAVE_VERSION by one and add the step to `migrations` (migrate.ts).
  if (CURRENT_SAVE_VERSION <= released.saveVersion) expect(refused).toEqual([])
}, 120_000)

it.each(ADDED)('finds %s that this build adds and the last release does not know', async (_, changes, expected) => {
  const code = await checkCode(...changes)
  const [added] = await newlyAccepted([fullSample(samples()[1]!)], await checkIn(code), [shapeProblem], wordsIn(code))
  for (const one of expected) expect(added!.join('\n')).toMatch(one)
  // Nothing else: this build accepts what it accepts without the change.
  expect(added!.filter((one) => !/"(camping|targetClassIs)"/.test(one))).toEqual([])
}, 120_000)

it('finds a limit that was loosened, a kind that was added and a field that may now be missing', async () => {
  const save = { sampleMs: 100, sample: { c1: { outMs: 40 } }, mode: 'a', note: 'n', share: 0.5 }
  const check = (limit: number, modes: string[], note: boolean, share = 1): Check => (raw) => {
    const one = raw as Partial<typeof save>
    const out = one.sample?.c1?.outMs
    if (typeof one.sampleMs !== 'number' || typeof out !== 'number' || out > one.sampleMs + limit) return 'outMs'
    if (typeof one.share !== 'number' || one.share > share) return 'share'
    return !modes.includes(one.mode as string) ? 'mode' : note && typeof one.note !== 'string' ? 'note' : null
  }
  const old = check(0, ['a'], true)
  const changes = async (now: Check): Promise<string> => (await newlyAccepted([save], now, [old], ['a', 'b']))[0]!.join()
  expect(await changes(old)).toBe('')
  expect(await changes(check(30, ['a'], true))).toMatch(/^sampleMs = 10:.*sample\.\*\.outMs = 130: outMs$/)
  expect(await changes(check(0, ['a', 'b'], true))).toMatch(/^mode = "b": mode$/)
  expect(await changes(check(0, ['a'], false))).toMatch(/^note = /)
  expect(await changes(check(0, ['a'], true, 1.5))).toMatch(/^share = 1\.[45]\d*: share$/)
})

it('is compared with the last release, not with an older one', () => {
  const read = (file: string): string => fs.readFileSync(new URL(`apps/mobile/${file}`, repo), 'utf8')
  const order = (version: string): number => version.split('.').reduce((sum, part) => sum * 1000 + Number(part), 0)
  const building = JSON.parse(read('app.json')).expo.version as string
  const noted = [...read('src/screens/more/release-notes.ts').matchAll(/version: '([\d.]+)'/g)].map((one) => one[1]!)
  const last = noted.filter((version) => order(version) < order(building)).sort((a, b) => order(b) - order(a))[0]
  // Right after a release app.json still holds its version, and the frozen copy is of that release.
  // Failed here? Run: node tools/release/freeze-save-check.mjs v<the last release>
  expect([last, building]).toContain(released.release)
})
