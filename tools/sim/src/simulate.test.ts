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
    const { fightingMs, searchingMs, hours } = run().numbers
    expect(fightingMs + searchingMs).toBe(hours * 3_600_000)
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
