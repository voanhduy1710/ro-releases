import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { runBenchmark } from '@ro-idle/game-core'
import { loadGameData } from './load-data.ts'
import { parseOptions, parsePartyFile, SimError } from './options.ts'
import { formatReport, summarize } from './report.ts'
import { simulate } from './simulate.ts'

const data = loadGameData()
const ARGS = '--job Swordman --level 30 --stats str=30,agi=20,dex=15 --weapon Blade_ --map pay_dun00 --hours 2 --seed 7'
/** The Swordman of `ARGS` at level 40, strong enough to farm pay_dun00 with the monsters that join its fights. */
const STRONGER = ARGS.replace('--level 30', '--level 40')
/** Wall-clock checks run only in `pnpm bench` (serial, vitest.bench.config.ts); the parallel suite skips them. */
const BENCH = process.env.RO_IDLE_BENCH === '1'
const run = (args = ARGS) => simulate(data, parseOptions(args.split(' ')), () => performance.now())

describe('simulator report', () => {
  it('has the same numbers for the same seed, and different ones for another', () => {
    const first = run().numbers
    expect(run().numbers).toEqual(first)
    expect(first.kills).toBeGreaterThan(0)
    expect(run(ARGS.replace('--seed 7', '--seed 8')).numbers).not.toEqual(first)
  })

  it('reports time that adds up to the hours played', () => {
    const { fightingMs, restingMs, searchingMs, travellingMs, inTownMs, hours } = run().numbers
    expect(fightingMs + restingMs + searchingMs + travellingMs + inTownMs).toBe(hours * 3_600_000)
    // Served in Prontera for 10 seconds, then the walk to Payon Cave.
    expect(inTownMs).toBeGreaterThanOrEqual(10_000)
    expect(travellingMs).toBeGreaterThanOrEqual(6 * 120_000)
  })

  it('gives the character skills, a rule list, potions and arrows from the command line', () => {
    // Level 40: with the monsters that join fights on pay_dun00 (stage 4 Task 3) a level 30 Swordman wipes three
    // times in a row and is held in town for most of the run (stage 4 Task 4).
    const skilled = `${STRONGER} --skills SM_BASH=10,SM_RECOVERY=5 --carry Red_Potion=30 --rules hp<40:item=Red_Potion;sp<15:sit;always:skill=SM_BASH`
    const { numbers } = run(skilled)
    expect(numbers.skills).toEqual([{ name: 'Bash', uses: expect.any(Number) }])
    expect(numbers.skills[0]?.uses).toBeGreaterThan(100)
    expect(numbers.rests).toBeGreaterThan(10)
    expect(numbers.restingMs).toBeGreaterThan(0)
    const potions = numbers.items.find((item) => item.name === 'Red Potion')
    expect((potions?.used ?? 0) + (potions?.left ?? 0)).toBe(30)
    expect(numbers.fightingMs + numbers.restingMs + numbers.searchingMs + numbers.travellingMs + numbers.inTownMs).toBe(2 * 3_600_000)

    const archer = '--job Archer --level 20 --stats agi=20,dex=30 --weapon Bow --armor Arrow --map prt_fild08 --hours 1 --skills AC_DOUBLE=5 --rules sp>=50:skill=AC_DOUBLE'
    expect(run(archer).numbers.skills[0]).toMatchObject({ name: 'Double Strafe' })
  })
})

describe('simulator: a party (--party)', () => {
  const file = JSON.stringify({
    members: [
      { job: 'Swordman', level: 30, stats: 'str=30,agi=20,dex=15', weapon: 'Blade_' },
      { job: 'Acolyte', level: 30, stats: 'int=30,dex=20', weapon: 'Mace', skills: 'AL_HEAL=5,AL_BLESSING=5', rules: 'ally<50:skill=AL_HEAL@5;allyno=Blessing:skill=AL_BLESSING@5' }
    ]
  })

  it('plays every member and reports each one\'s exp; the levels are close, so the exp is shared evenly', () => {
    const options = parseOptions('--party party.json --map prt_fild08 --hours 2 --seed 7'.split(' '))
    const members = parsePartyFile(file, options)
    expect(members.map((m) => m.job)).toEqual(['Swordman', 'Acolyte'])
    const { numbers } = simulate(data, options, () => performance.now(), members)
    expect(numbers.members?.map((m) => m.id)).toEqual(['c1', 'c2'])
    const [sword, acolyte] = numbers.members ?? []
    expect(sword?.baseExp).toBeGreaterThan(0)
    expect(acolyte?.baseExp).toBe(sword?.baseExp)
    expect(numbers.skills.map((s) => s.name)).toEqual(expect.arrayContaining(['Blessing']))
    expect(formatReport(numbers, 0)).toMatch(/Members \(exp per hour/)
  })

  it('counts one rest per party rest, not one per member who sat', () => {
    const sat = (characterId: string, atMs: number) => ({ kind: 'sat' as const, atMs, partyId: 'p1', characterId, hp: 1, sp: 1 })
    const stood = (characterId: string, atMs: number) => ({ kind: 'stood' as const, atMs, partyId: 'p1', characterId, hp: 1, sp: 1 })
    const numbers = summarize({
      data,
      startsInTown: false,
      endsAs: 'fighting',
      zenyAtStart: 0,
      zenyAtEnd: 0,
      lootZeny: 0,
      map: 'prt_fild08',
      hours: 1,
      events: [sat('c1', 1_000), sat('c2', 1_000), sat('c3', 1_000), stood('c1', 5_000), stood('c2', 5_000), stood('c3', 5_000), sat('c1', 9_000), sat('c2', 9_000), stood('c1', 10_000), stood('c2', 10_000)],
      characterId: 'c1',
      derived: { maxHp: 1, baseAtk: 1, weaponAtk: 1, hit: 1, flee: 1, aspd: 1, def: 1, def2: 1 },
      baseLevelsGained: 0,
      jobLevelsGained: 0,
      baseExpMissing: null,
      carried: {},
      members: ['c1', 'c2', 'c3'].map((id) => ({ id, job: 'Knight', levelAtStart: 1, levelAtEnd: 1 }))
    })
    expect(numbers.rests).toBe(2)
    expect(numbers.restingMs).toBe(5_000)
  })

  it('counts every monster of a fight once: a fight begun by a rest ambush lists its joiners in encounterStart and in monsterJoined', () => {
    const joined = (combatantId: string, atMs: number) => ({ kind: 'monsterJoined' as const, atMs, partyId: 'p1', combatantId, mobId: 1015, arrivesAtMs: atMs + 3_000, why: 'aggressive' as const })
    const events = [
      // A rest ambush: the joiner m1 starts the fight; it is listed in encounterStart and reported as joined.
      { kind: 'encounterStart' as const, atMs: 1_000, partyId: 'p1', map: 'pay_dun00', monsters: [{ id: 'm1', mobId: 1015 }] },
      joined('m1', 1_000),
      // A normal fight: one monster, then one that joined later.
      { kind: 'encounterStart' as const, atMs: 50_000, partyId: 'p1', map: 'pay_dun00', monsters: [{ id: 'm1', mobId: 1015 }] },
      joined('m2', 60_000)
    ]
    const numbers = summarize({
      data,
      startsInTown: false,
      endsAs: 'fighting',
      zenyAtStart: 0,
      zenyAtEnd: 0,
      lootZeny: 0,
      map: 'pay_dun00',
      hours: 1,
      events,
      characterId: 'c1',
      derived: { maxHp: 1, baseAtk: 1, weaponAtk: 1, hit: 1, flee: 1, aspd: 1, def: 1, def2: 1 },
      baseLevelsGained: 0,
      jobLevelsGained: 0,
      baseExpMissing: null,
      carried: {}
    })
    expect(numbers.monstersPerFight).toBe(1.5)
    expect(numbers.joined).toBe(2)
  })

  it('reports what every member still carries at the end, as it sums what every member used', () => {
    const carrying = JSON.stringify({
      members: [
        { job: 'Swordman', level: 30, stats: 'str=30,agi=20,dex=15', weapon: 'Blade_', carry: 'Red_Potion=10' },
        { job: 'Swordman', level: 30, stats: 'str=30,agi=20,dex=15', weapon: 'Blade_', carry: 'Red_Potion=7' }
      ]
    })
    const options = parseOptions('--party party.json --map prt_fild08 --hours 1 --seed 7'.split(' '))
    const { numbers } = simulate(data, options, () => performance.now(), parsePartyFile(carrying, options))
    // Nobody has a rule to drink them: all 17 are still carried.
    expect(numbers.items.find((item) => item.name === 'Red Potion')).toEqual({ name: 'Red Potion', used: 0, left: 17 })
  })

  it('refuses a party file that is not one', () => {
    const options = parseOptions('--party x --map pay_dun00'.split(' '))
    expect(() => parsePartyFile('nope', options)).toThrow(SimError)
    expect(() => parsePartyFile('{"members": []}', options)).toThrow(/members/)
    expect(() => parsePartyFile('{"members": [{"job": "Knight", "level": 60, "map": "x"}]}', options)).toThrow(/map/)
  })
})

describe('simulator: the trip to town', () => {
  it('starts in town with zeny and a restock list, runs out, restocks and comes back', () => {
    // Level 40, as above: a level 30 Swordman is held after three wipes before it runs out twice.
    const looping = `${STRONGER} --hours 4 --zeny 5000 --restock Red_Potion=15 --rules hp<50:item=Red_Potion`
    const { numbers } = run(looping)
    expect(numbers.tripsToRestock).toBeGreaterThan(1)
    expect(numbers.zenySpent).toBeGreaterThan(15 * 50)
    expect(numbers.zenyAtStart).toBe(5_000)
    expect(numbers.zenyAtStart - numbers.zenyAtEnd).toBe(numbers.zenySpent + numbers.zenyOnKafra)
    expect(numbers.boughtFromShops * 50).toBe(numbers.zenySpent)
    expect(numbers.lootZeny).toBeGreaterThan(0)
    const potions = numbers.items.find((item) => item.name === 'Red Potion')
    expect(potions?.used).toBeGreaterThan(15)
  })
})

describe('simulator refusals', () => {
  const refusal = (args: string): string => {
    try {
      run(args)
    } catch (error) {
      if (error instanceof SimError) return error.message
      throw error
    }
    throw new Error('was not refused')
  }

  it('names the engine reason for each bad request', () => {
    expect(refusal(ARGS.replace('Swordman', 'Wizzard'))).toMatch(/Wizzard/)
    expect(refusal(ARGS.replace('Blade_', 'No_Such_Sword'))).toMatch(/No_Such_Sword/)
    expect(refusal(ARGS.replace('pay_dun00', 'nowhere'))).toMatch(/nowhere|map/i)
    expect(refusal(ARGS.replace('str=30', 'str=99'))).toMatch(/point/i)
    expect(refusal(ARGS.replace('Blade_', 'Bow'))).toMatch(/./)
    expect(refusal(`${ARGS} --skills SM_SMASH=10`)).toMatch(/SM_SMASH/)
    expect(refusal(`${ARGS} --rules hp<40=sit`)).toMatch(/":"/)
    expect(refusal(`${ARGS} --rules sometimes:sit`)).toMatch(/sometimes/)
    expect(refusal(`${ARGS} --carry Red_Potion=5000`)).toMatch(/carry/i)
    expect(refusal(ARGS.replace('pay_dun00', 'prontera'))).toMatch(/town/i)
    expect(refusal(ARGS.replace('pay_dun00', 'iz_dun00'))).toMatch(/route/i)
    expect(refusal(`${ARGS} --restock Blade_=1`)).toMatch(/plain item/i)
  })
})

describe('speed benchmark', () => {
  it.skipIf(!BENCH)('plays 8 hours on prt_fild08 in under 2 seconds', () => {
    const { fights, ms } = runBenchmark(data, () => performance.now())
    console.log(`Benchmark: ${fights} fights in 8 game hours took ${Math.round(ms)} ms`)
    expect(fights).toBeGreaterThan(1000)
    expect(ms).toBeLessThan(2000)
  })
})
