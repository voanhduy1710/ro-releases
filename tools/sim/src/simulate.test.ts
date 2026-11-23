import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { runBenchmark } from '@ro-idle/game-core'
import { loadGameData } from './load-data.ts'
import { parseOptions, SimError } from './options.ts'
import { simulate } from './simulate.ts'

const data = loadGameData()
const ARGS = '--job Swordman --level 30 --stats str=30,agi=20,dex=15 --weapon Blade_ --map pay_dun00 --hours 2 --seed 7'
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
    const skilled = `${ARGS} --skills SM_BASH=10,SM_RECOVERY=5 --carry Red_Potion=30 --rules hp<40:item=Red_Potion;sp<15:sit;always:skill=SM_BASH`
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

describe('simulator: the trip to town', () => {
  it('starts in town with zeny and a restock list, runs out, restocks and comes back', () => {
    const looping = `${ARGS} --hours 4 --zeny 5000 --restock Red_Potion=15 --rules hp<50:item=Red_Potion`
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
  it('plays 8 hours on prt_fild08 in under 2 seconds', () => {
    const { fights, ms } = runBenchmark(data, () => performance.now())
    console.log(`Benchmark: ${fights} fights in 8 game hours took ${Math.round(ms)} ms`)
    expect(fights).toBeGreaterThan(1000)
    expect(ms).toBeLessThan(2000)
  })
})
