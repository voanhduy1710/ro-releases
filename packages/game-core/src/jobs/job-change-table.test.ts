import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { itemsOnSale } from '../shop/shop.ts'
import { tuning } from '../tuning.ts'
import { hopsBetween } from '../world/map-graph.ts'
import { farmableMaps } from '../world/town.ts'
import { ANY_SECOND_JOB, REBIRTH_JOB, UNKNOWN_ITEM, jobChangeItemNames, jobChangeTable } from './job-change-table.ts'

const data = loadTestData()
const table = jobChangeTable(data)

/** Every job of jobs.json, read through the lookups (GameData has no list of jobs). */
const JOB_NAMES = [
  'Novice', 'Swordman', 'Mage', 'Archer', 'Acolyte', 'Merchant', 'Thief', 'Knight', 'Priest', 'Wizard', 'Blacksmith',
  'Hunter', 'Assassin', 'Crusader', 'Monk', 'Sage', 'Rogue', 'Alchemist', 'Bard', 'Dancer', 'Super_Novice', 'Gunslinger',
  'Ninja', 'Taekwon', 'Star_Gladiator', 'Soul_Linker', 'Novice_High', 'Swordman_High', 'Mage_High', 'Archer_High',
  'Acolyte_High', 'Merchant_High', 'Thief_High', 'Lord_Knight', 'High_Priest', 'High_Wizard', 'Whitesmith', 'Sniper',
  'Assassin_Cross', 'Paladin', 'Champion', 'Professor', 'Stalker', 'Creator', 'Clown', 'Gypsy'
]

/**
 * Hand-in items that cannot be had with today's data, with the reason. The offenders must be exactly these: the
 * test fails on a new offender and on an entry that has become obtainable (then take it out). Holy Water drops
 * from Merman on beach_dun, and Orange Net Mushroom's map job_thief1 is reached from moc_ruins by an `npc` warp. Medicine Bowl is sold by the
 * supply shop (Task 15), so the list is empty.
 */
const KNOWN_UNOBTAINABLE: Record<string, string> = {}

/** Every item some shop or the supply shop (itemsOnSale) sells or some monster drops on a map a party can reach from Prontera. */
function obtainable(): Set<number> {
  const ids = new Set<number>(itemsOnSale(data))
  for (const map of farmableMaps(data)) {
    if (hopsBetween(data, tuning.startingTown, map.name) === null) continue
    for (const spawn of data.spawnsOn(map.name)) {
      const mob = data.mob(spawn.mobId)
      for (const drop of [...(mob?.drops ?? []), ...(mob?.mvpDrops ?? [])]) ids.add(drop.itemId)
    }
  }
  return ids
}

describe('the job change table', () => {
  it('has 39 rows, one for each 1st and 2nd job of both tiers (no expanded job) and Rebirth', () => {
    expect(table).toHaveLength(39)
    const wanted = JOB_NAMES.filter((name) => {
      const job = data.job(name)
      return job !== undefined && (job.stage === 'first' || job.stage === 'second')
    })
    expect(wanted).toHaveLength(38)
    expect(table.map((row) => row.toJob).sort()).toEqual([...wanted, REBIRTH_JOB].sort())
    for (const row of table) {
      const to = data.job(row.toJob)
      expect(to?.stage, row.toJob).not.toBe('expanded')
      if (row.fromJob === ANY_SECOND_JOB) continue
      // Each row starts from the job's own previous job in jobs.json.
      expect(to?.previousJob, row.toJob).toBe(row.fromJob)
    }
  })

  it('waits 1, 4 and 8 hours, and nothing on the transcendent path after Rebirth', () => {
    const wait = (toJob: string) => table.find((row) => row.toJob === toJob)?.waitMs
    expect([wait('Swordman'), wait('Knight'), wait(REBIRTH_JOB)]).toEqual([3_600_000, 14_400_000, 28_800_000])
    for (const row of table) {
      const job = data.job(row.toJob)
      if (job?.tier === 'transcendent' && job.stage !== 'novice') {
        expect(row.waitMs, row.toJob).toBe(0)
        expect(row.items, row.toJob).toEqual([])
      }
    }
  })

  it('keeps the plan\'s numbers checked against the reference', () => {
    const row = (toJob: string) => table.find((r) => r.toJob === toJob)
    expect(row(REBIRTH_JOB)).toMatchObject({ minBaseLevel: 99, minJobLevel: 50, zeny: 1_285_000 })
    expect(row('Merchant')?.zeny).toBe(1_000)
    expect(row('Sage')?.zeny).toBe(30_000)
    expect(row('Dancer')).toMatchObject({ zeny: 10_000, gender: 'Female' })
    expect(row('Bard')?.gender).toBe('Male')
    expect(row('Knight')?.items).toEqual([1040, 7006, 931, 1057, 903, 1028].map((itemId) => ({ itemId, amount: 5 })))
    for (const r of table) expect(r.note, r.toJob).not.toBe('')
  })

  it('resolves every item name in items.json', () => {
    for (const r of table) for (const item of r.items) expect(item.itemId, r.toJob).not.toBe(UNKNOWN_ITEM)
  })

  it('asks only for items that can be had, apart from exactly the known ones', () => {
    const can = obtainable()
    const offenders = jobChangeItemNames().filter((name) => !can.has(data.itemByName(name)?.id ?? UNKNOWN_ITEM))
    expect([...new Set(offenders)].sort()).toEqual(Object.keys(KNOWN_UNOBTAINABLE).sort())
  })

  it('asks a Sage for no Iron Ore: the reference never checks or takes the last item of a set (sage.txt:544-549)', () => {
    expect(table.find((r) => r.toJob === 'Sage')?.items).toEqual([
      { itemId: data.itemByName('Feather_Of_Birds')?.id, amount: 50 },
      { itemId: data.itemByName('Fluff')?.id, amount: 50 }
    ])
  })
})
