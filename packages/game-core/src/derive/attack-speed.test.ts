import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { attackSpeed } from './attack-speed.ts'
import type { AttackSpeedInput } from './attack-speed.ts'

const data = loadTestData()
const delaysOf = (job: string) => data.job(job)?.baseAttackDelay

function speed(job: string, changes: Partial<AttackSpeedInput>) {
  return attackSpeed({
    delays: delaysOf(job),
    weaponType: 'Fist',
    dual: null,
    agi: 1,
    dex: 1,
    aspdPoints: 0,
    rateChange: 0,
    ...changes
  })
}

describe('attackSpeed', () => {
  it('reads the job table as the motion in ms: 500 is one attack per second, shown as ASPD 150', () => {
    expect(delaysOf('Novice')?.Fist).toBe(500)
    // No AGI or DEX: 500 - 500 x 0 / 1000 = 500; delay 2 x 500; shown (2000 - 500) / 10.
    expect(speed('Novice', { agi: 0, dex: 0 })).toEqual({ attackMotionMs: 500, attackDelayMs: 1000, aspd: 150 })
  })

  it('takes the AGI and DEX share off the motion, cutting the share (not the result) to a whole number', () => {
    expect(delaysOf('Swordman')?.['1hSword']).toBe(550)
    // 550 x (4 x 1 + 1) / 1000 = 2.75 -> 2; 550 - 2 = 548; delay 1096; (2000 - 548) / 10 = 145.2 -> 145.
    expect(speed('Swordman', { weaponType: '1hSword' })).toEqual({ attackMotionMs: 548, attackDelayMs: 1096, aspd: 145 })
    // AGI 90, DEX 40: 550 x 400 / 1000 = 220; 550 - 220 = 330; delay 660; ASPD 167.
    expect(speed('Swordman', { weaponType: '1hSword', agi: 90, dex: 40 })).toEqual({
      attackMotionMs: 330,
      attackDelayMs: 660,
      aspd: 167
    })
  })

  it('never attacks faster than every 200 ms (ASPD 190)', () => {
    // Assassin with a dagger, AGI 200, DEX 150: 500 - 500 x 950 / 1000 = 25, raised to the limit of 100.
    expect(speed('Assassin', { weaponType: 'Dagger', agi: 200, dex: 150 })).toEqual({
      attackMotionMs: 100,
      attackDelayMs: 200,
      aspd: 190
    })
    expect(speed('Assassin', { weaponType: 'Dagger', agi: 99, dex: 99, rateChange: -900 }).attackDelayMs).toBe(200)
  })

  it('never attacks slower than every 8000 ms', () => {
    expect(speed('Novice', { agi: 0, dex: 0, rateChange: 30000 })).toEqual({
      attackMotionMs: 4000,
      attackDelayMs: 8000,
      aspd: -200
    })
  })

  it('applies flat ASPD points before the percentage, and the percentage once', () => {
    // Swordman, two-handed sword 600: 600 - 600 x 5 / 1000 (= 3) = 597; +2 ASPD = -20 -> 577.
    expect(speed('Swordman', { weaponType: '2hSword', aspdPoints: 2 }).attackMotionMs).toBe(577)
    // 10% faster: rate 900. 548 x 900 / 1000 = 493.2 -> 493.
    expect(speed('Swordman', { weaponType: '1hSword', rateChange: -100 }).attackMotionMs).toBe(493)
    // Two 10% bonuses add up to rate 800 (not 0.9 x 0.9): 548 x 800 / 1000 = 438.4 -> 438.
    expect(speed('Swordman', { weaponType: '1hSword', rateChange: -200 }).attackMotionMs).toBe(438)
  })

  it('adds both weapons and takes 7/10 when dual wielding', () => {
    expect(delaysOf('Assassin')).toMatchObject({ Dagger: 500, '1hSword': 650 })
    // (500 + 650) x 7 / 10 = 805; 805 x 5 / 1000 = 4.025 -> 4; 801.
    expect(speed('Assassin', { weaponType: 'Dagger', dual: ['Dagger', '1hSword'] }).attackMotionMs).toBe(801)
  })

  it('uses motion 2000 for a weapon the job has no entry for, and for an unknown job', () => {
    expect(delaysOf('Mage')?.Bow).toBeUndefined()
    // 2000 - 2000 x 5 / 1000 = 1990 -> ASPD 1.
    expect(speed('Mage', { weaponType: 'Bow' })).toEqual({ attackMotionMs: 1990, attackDelayMs: 3980, aspd: 1 })
    // No job: the reference returns 2000 as it is, without the stat share.
    expect(speed('No_Such_Job', { agi: 99, dex: 99 })).toEqual({ attackMotionMs: 2000, attackDelayMs: 4000, aspd: 0 })
  })
})
