import { tuning } from '../tuning.ts'

/**
 * Job change quests reduced to "hand in the items, pay the fee, wait" (design 6.9, stage 5 plan Task 14). The owner
 * edits this table. `source: 'reference'` rows take their items and fee from the real quest script in the
 * reference (`npc/...`, cited in `note`); where the real quest has several random lists, the first is used. Rows
 * marked `chosen` replace a quest that is only a test (an obstacle course, a pilgrimage, a quiz) with items that fit
 * the job and level (builder's call). Waiting times are the owner's rule (`tuning.jobChangeWaitMs`); changes on the
 * transcendent path have no items and no wait of their own, the 8 hours of Rebirth cover them (builder's call).
 */
export type JobChangeRow = {
  /** Job name as in `jobs.json`. */
  toJob: string
  /** The job changed from, or `ANY_SECOND_JOB` for Rebirth. */
  fromJob: string
  minJobLevel: number
  /** 0 for none. */
  minBaseLevel: number
  gender?: 'Male' | 'Female'
  zeny: number
  /** Taken from the shared storage when the change starts. */
  items: { itemId: number; amount: number }[]
  waitMs: number
  source: 'reference' | 'chosen'
  note: string
}

/** `fromJob` of the Rebirth row: any normal 2nd job (valkyrie.txt:57, `Class >= Job_Knight && Class <= Job_Crusader2`). */
export const ANY_SECOND_JOB = 'any 2nd job'
/** The job Rebirth leads to. */
export const HIGH_NOVICE = 'Novice_High'

const items = (...pairs: [itemId: number, amount: number][]): JobChangeRow['items'] => pairs.map(([itemId, amount]) => ({ itemId, amount }))

const FIRST = tuning.jobChangeWaitMs.first
const SECOND = tuning.jobChangeWaitMs.second
const PRE = 'npc/pre-re/jobs/1-1'
const J21 = 'npc/jobs/2-1'
const J22 = 'npc/jobs/2-2'

/** A Novice at job level 10 (F_CanChangeJob, npc/other/Global_Functions.txt:626-628: Basic Skill 9). */
function first(toJob: string, zeny: number, list: JobChangeRow['items'], source: JobChangeRow['source'], note: string): JobChangeRow {
  return { toJob, fromJob: 'Novice', minJobLevel: 10, minBaseLevel: 0, zeny, items: list, waitMs: FIRST, source, note }
}

function second(toJob: string, fromJob: string, zeny: number, list: JobChangeRow['items'], source: JobChangeRow['source'], note: string, gender?: 'Male' | 'Female'): JobChangeRow {
  const row: JobChangeRow = { toJob, fromJob, minJobLevel: 40, minBaseLevel: 0, zeny, items: list, waitMs: SECOND, source, note }
  return gender === undefined ? row : { ...row, gender }
}

/** A reborn High Novice at job level 10 takes the 1st job of the line its old 2nd job belonged to (instant in RO). */
function highFirst(toJob: string, cite: string): JobChangeRow {
  return { toJob, fromJob: HIGH_NOVICE, minJobLevel: 10, minBaseLevel: 0, zeny: 0, items: [], waitMs: 0, source: 'reference', note: `${PRE}/${cite} (ADVJOB check; instant in RO, covered by the Rebirth wait)` }
}

/** The transcendent 2nd job is fixed by the old 2nd job (ADVJOB); job level 40 of the High 1st job. */
function transcendent(toJob: string, fromJob: string, cite: string): JobChangeRow {
  return { toJob, fromJob, minJobLevel: 40, minBaseLevel: 0, zeny: 0, items: [], waitMs: 0, source: 'reference', note: `${cite} (ADVJOB == this job, JobLevel > 39; instant in RO)` }
}

export const jobChangeTable: readonly JobChangeRow[] = [
  // 1st jobs: 1 hour.
  first('Swordman', 0, items([1101, 1], [501, 5]), 'chosen', `Sword and 5 Red Potion; the real quest is an obstacle course (${PRE}/swordman.txt:294)`),
  first('Mage', 0, items([909, 2], [914, 3], [519, 1]), 'reference', `${PRE}/mage.txt:558, 379-381 (solution 1 of 4; the Payon Solution solvent is left out)`),
  first('Archer', 0, items([1068, 13]), 'reference', `${PRE}/archer.txt:139-164 (Barren Trunk counts 2: 26 points, 25 needed)`),
  first('Acolyte', 0, items([511, 10], [507, 5]), 'chosen', `10 Green Herb, 5 Red Herb; the real quest is a pilgrimage (${PRE}/acolyte.txt:107-122)`),
  first('Merchant', 1000, [], 'reference', `${PRE}/merchant.txt:329-331 (the 1,000 zeny fee; the delivery is the wait)`),
  first('Thief', 0, items([1069, 9]), 'reference', `${PRE}/thief.txt:390-392, 414-422 (Orange Net Mushroom counts 3: 27 points, 25 needed)`),
  // 2nd jobs: 4 hours.
  second('Knight', 'Swordman', 0, items([1040, 5], [7006, 5], [931, 5], [1057, 5], [903, 5], [1028, 5]), 'reference', `${J21}/knight.txt:578, 619-628 (set 1 of 2)`),
  second('Crusader', 'Swordman', 0, items([957, 10], [959, 10], [1099, 10], [901, 10], [523, 1]), 'reference', `${J22}/crusader.txt:219-238 (set 1 of 3), 902, 912 (Holy Water)`),
  second('Wizard', 'Mage', 0, items([716, 10], [717, 10], [715, 10]), 'reference', `${J21}/wizard.txt:197-204 (set 1 of 2)`),
  second('Sage', 'Mage', 30000, items([916, 50], [914, 50], [1002, 25]), 'reference', `${J22}/sage.txt:528-550 (set 1 of 3, with the 30,000 zeny fee; or 70,000 zeny alone, :519-520). The script's loop (:544) stops one item short and never takes the Iron Ore; the 3 items it asks for (:573-575) are used`),
  second('Hunter', 'Archer', 0, items([7030, 5], [1019, 5], [509, 3]), 'reference', `${J21}/hunter.txt:481-484 (set 1 of 7, pre-renewal Claw of Desert Wolf)`),
  second('Bard', 'Archer', 0, items([703, 1], [1019, 60]), 'reference', `${J22}/bard.txt:268-272 (Hinalle, one of 12 flowers), 866, 926 (60 Trunk)`, 'Male'),
  second('Dancer', 'Archer', 10000, items([938, 20], [909, 3], [501, 5], [2403, 1]), 'reference', `${J22}/dancer.txt:291-293, 310, 321 (set 1 of 3, 10,000 zeny)`, 'Female'),
  second('Priest', 'Acolyte', 0, items([2608, 1], [717, 5]), 'chosen', `Rosary and 5 Blue Gemstone; the real quest is a pilgrimage and a zombie test (${J21}/priest.txt:92)`),
  second('Monk', 'Acolyte', 0, items([938, 5], [1055, 10], [511, 20]), 'reference', `${J22}/monk.txt:382-383 (set 1 of 7)`),
  second('Blacksmith', 'Merchant', 0, items([999, 1], [930, 1], [717, 2], [1610, 1]), 'reference', `${J21}/blacksmith.txt:584-586 (set 1 of 5)`),
  second('Alchemist', 'Merchant', 50000, items([657, 7], [7134, 3], [713, 3], [507, 1], [508, 1], [509, 1]), 'reference', `${J22}/alchemist.txt:174-181 (50,000 zeny), 257 (set 1 of 3), 1100, 1115-1119`),
  second('Assassin', 'Thief', 0, items([1250, 1], [937, 10], [7033, 5]), 'chosen', `Jur, 10 Venom Canine, 5 Poison Spore; the real quest is a quiz and a maze (${J21}/assassin.txt:84)`),
  second('Rogue', 'Thief', 10000, items([510, 6], [932, 10], [957, 10], [958, 10]), 'reference', `${J22}/rogue.txt:655, 980-987 (set 1 of 3, 10,000 zeny)`),
  // Rebirth: 8 hours.
  {
    toJob: HIGH_NOVICE,
    fromJob: ANY_SECOND_JOB,
    minJobLevel: 50,
    minBaseLevel: 99,
    zeny: 1285000,
    items: [],
    waitMs: tuning.jobChangeWaitMs.rebirth,
    source: 'reference',
    note: 'npc/jobs/valkyrie.txt:57 (base 99, job 50, a 2nd job), 98 (no skill points left), 147-152, 235-236 (1,285,000 zeny donation)'
  },
  // The transcendent path: no items, no wait of its own.
  highFirst('Swordman_High', 'swordman.txt:42'),
  highFirst('Mage_High', 'mage.txt:30'),
  highFirst('Archer_High', 'archer.txt:29'),
  highFirst('Acolyte_High', 'acolyte.txt:35'),
  highFirst('Merchant_High', 'merchant.txt:36'),
  highFirst('Thief_High', 'thief.txt:27'),
  transcendent('Lord_Knight', 'Swordman_High', 'npc/jobs/2-1a/LordKnight.txt:39'),
  transcendent('Paladin', 'Swordman_High', 'npc/jobs/2-2a/Paladin.txt:36'),
  transcendent('High_Wizard', 'Mage_High', 'npc/jobs/2-1a/HighWizard.txt:41'),
  transcendent('Professor', 'Mage_High', 'npc/jobs/2-2a/Professor.txt:43'),
  transcendent('Sniper', 'Archer_High', 'npc/jobs/2-1a/Sniper.txt:36'),
  transcendent('Clown', 'Archer_High', 'npc/jobs/2-2a/Clown.txt:35'),
  transcendent('Gypsy', 'Archer_High', 'npc/jobs/2-2a/Gypsy.txt:36'),
  transcendent('High_Priest', 'Acolyte_High', 'npc/jobs/2-1a/HighPriest.txt:35'),
  transcendent('Champion', 'Acolyte_High', 'npc/jobs/2-2a/Champion.txt:41'),
  transcendent('Whitesmith', 'Merchant_High', 'npc/jobs/2-1a/WhiteSmith.txt:43'),
  transcendent('Creator', 'Merchant_High', 'npc/jobs/2-2a/Creator.txt:89'),
  transcendent('Assassin_Cross', 'Thief_High', 'npc/jobs/2-1a/AssassinCross.txt:46'),
  transcendent('Stalker', 'Thief_High', 'npc/jobs/2-2a/Stalker.txt:44')
]

/** The row that leads to `toJob`; undefined for a job no quest leads to. */
export function jobChangeRow(toJob: string): JobChangeRow | undefined {
  return jobChangeTable.find((row) => row.toJob === toJob)
}
