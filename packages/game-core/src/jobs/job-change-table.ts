import type { GameData } from '../data/game-data.ts'
import { tuning } from '../tuning.ts'

/**
 * The job change table (stage 5 Task 14): what each job change asks, and how long it takes. It is the plan's draft
 * table (docs/superpowers/plans/2026-11-20-stage-5-all-jobs.md, Task 14), checked line by line against the
 * reference's quest scripts; `note` says where each row comes from and where it differs from the quest.
 *
 * "Set 1 of n" means the real quest picks one of n lists at random; this game always asks the first list a player
 * can bring (for Mage the first solution that needs no quest-only solvent).
 */
export type JobChangeRow = {
  /** Job name as in `jobs.json`. */
  toJob: string
  /** Job the character must have; `ANY_SECOND_JOB` for Rebirth. */
  fromJob: string
  minJobLevel: number
  minBaseLevel: number
  /** Left out: either gender. */
  gender?: 'Male' | 'Female'
  zeny: number
  items: { itemId: number; amount: number }[]
  waitMs: number
  /** `reference`: the quest's own items and fee. `chosen`: the quest is not about items, so the list was chosen. */
  source: 'reference' | 'chosen'
  /** Where the row comes from (reference file and lines) and how it differs from the quest. */
  note: string
}

/** `fromJob` of the Rebirth row: any normal 2nd job (Knight to Dancer; valkyrie.txt:57 `Class >= Job_Knight && Class <= Job_Crusader2`). */
export const ANY_SECOND_JOB = 'any 2nd job'

/** The job Rebirth leads to. */
export const REBIRTH_JOB = 'Novice_High'

type RowSpec = Omit<JobChangeRow, 'items' | 'waitMs'> & {
  /** Hand-in items by internal (Aegis) name, resolved through `items.json`. */
  items: [aegisName: string, amount: number][]
  wait: keyof typeof tuning.jobChangeWaitMs | 'none'
}

const PRE = 'npc/pre-re/jobs/1-1'
const J21 = 'npc/jobs/2-1'
const J22 = 'npc/jobs/2-2'

const first = (toJob: string, items: RowSpec['items'], zeny: number, source: RowSpec['source'], note: string): RowSpec => ({
  toJob,
  fromJob: 'Novice',
  minJobLevel: 10,
  minBaseLevel: 1,
  zeny,
  items,
  wait: 'firstJob',
  source,
  note
})

const second = (
  toJob: string,
  fromJob: string,
  items: RowSpec['items'],
  zeny: number,
  source: RowSpec['source'],
  note: string,
  gender?: 'Male' | 'Female'
): RowSpec => ({
  toJob,
  fromJob,
  minJobLevel: 40,
  minBaseLevel: 1,
  ...(gender === undefined ? {} : { gender }),
  zeny,
  items,
  wait: 'secondJob',
  source,
  note
})

/** High 1st job: Novice High at job level 10 with Basic Skill 9 (F_CanChangeJob, npc/other/Global_Functions.txt:627). */
const highFirst = (toJob: string, file: string, line: number): RowSpec => ({
  toJob,
  fromJob: REBIRTH_JOB,
  minJobLevel: 10,
  minBaseLevel: 1,
  zeny: 0,
  items: [],
  wait: 'none',
  source: 'reference',
  note: `${PRE}/${file}:${line} (jobchange at once in the reference; only the 1st job of the reborn path, ADVJOB)`
})

/** Transcendent 2nd job: the matching High 1st job at job level 40 (`JobLevel > 39`) and no unspent skill point. */
const trans = (toJob: string, fromJob: string, file: string, line: number, gender?: 'Male' | 'Female'): RowSpec => ({
  toJob,
  fromJob,
  minJobLevel: 40,
  minBaseLevel: 1,
  ...(gender === undefined ? {} : { gender }),
  zeny: 0,
  items: [],
  wait: 'none',
  source: 'reference',
  note: `npc/jobs/${file}:${line} (JobLevel > 39, no items; only the job fixed by Rebirth, ADVJOB)`
})

const SPECS: readonly RowSpec[] = [
  // Owner 2026-12-01: these four test quests ask 20 each of 2–3 simple training-ground drops instead.
  // new_1-3 spawns: npc/pre-re/jobs/novice/novice.txt:4278-4281,4298. Poring Jellopy: db/pre-re/mob_db.yml:161;
  // Lunatic Clover:2943; special training Fabre (1184, not 1007) Fluff:8632 and Clover:8642.
  first('Swordman', [['Jellopy', 20], ['Clover', 20]], 0, 'chosen', `Owner 2026-12-01: 20 Jellopy and Clover (new_1-3 Poring/Lunatic; db/pre-re/mob_db.yml:161,2943). ${PRE}/swordman.txt:279-320 is a course; the wait replaces it`),
  first(
    'Mage',
    [['Jellopy', 3], ['Fluff', 1], ['Milk', 1]],
    0,
    'reference',
    `${PRE}/mage.txt:564 (solution 2 of 4). The plan's draft named solution 1 (mage.txt:558: 2 Jellopy, 3 Fluff, 1 Milk), which also needs a Payon Solution (item 1089, mage.txt:307, 382) that only a quest NPC gives; solution 2 needs no solvent`
  ),
  first('Archer', [['Tree_Of_Archer_3', 13]], 0, 'reference', `${PRE}/archer.txt:139-164 (Barren Trunk is worth 2 points: 26 of the 25 needed)`),
  first('Acolyte', [['Clover', 20], ['Fluff', 20]], 0, 'chosen', `Owner 2026-12-01: 20 Clover and Fluff (new_1-3 Lunatic/FABRE_; db/pre-re/mob_db.yml:2943,8632). ${PRE}/acolyte.txt:95-119 is a pilgrimage; the wait replaces it`),
  first('Merchant', [], 1_000, 'reference', `${PRE}/merchant.txt:329 (the 1,000 zeny fee; the delivery is the wait)`),
  first(
    'Thief',
    [['Mushroom_Of_Thief_1', 9]],
    0,
    'reference',
    `${PRE}/thief.txt:390-392, 414-419 (Orange Net Mushroom is worth 3 points: 27 of the 25 needed)`
  ),

  second(
    'Knight',
    'Swordman',
    [["Elder_Pixie's_Beard", 5], ['Wing_Of_Red_Bat', 5], ['Orcish_Voucher', 5], ['Moth_Dust', 5], ['Reptile_Tongue', 5], ["Wild_Boar's_Mane", 5]],
    0,
    'reference',
    `${J21}/knight.txt:578 (set 1 of 2); job level knight.txt:125, skill points knight.txt:132`
  ),
  second(
    'Crusader',
    'Swordman',
    [['Decayed_Nail', 10], ['Rotten_Scale', 10], ['Worn_Out_Prison_Uniform', 10], ['Danggie', 10], ['Holy_Water', 1]],
    0,
    'reference',
    `${J22}/crusader.txt:220-238 (set 1 of 3), 902, 912 (Holy Water). The quest also wants a Rosary worn (crusader.txt:892); it is not handed in and is not asked here`
  ),
  second(
    'Wizard',
    'Mage',
    [['Red_Gemstone', 10], ['Blue_Gemstone', 10], ['Yellow_Gemstone', 10]],
    0,
    'reference',
    `${J21}/wizard.txt:197-204 (set 1 of 2)`
  ),
  second(
    'Sage',
    'Mage',
    [['Feather_Of_Birds', 50], ['Fluff', 50]],
    30_000,
    'reference',
    `${J22}/sage.txt:530-531, 544-550 (set 1 of 3, with 30,000 zeny; the reference also lets 70,000 zeny alone replace the book test, sage.txt:519). Set 1 lists 25 Iron Ore too, but \`.@size = getarraysize(.@item) - 1\` (sage.txt:544) makes the check and the delitem loops (545, 548) stop before the last item, so the Iron Ore is never asked for or taken; it is left out here`
  ),
  second(
    'Hunter',
    'Archer',
    [['Claw_Of_Desert_Wolf', 5], ['Wooden_Block', 5], ['White_Herb', 3]],
    0,
    'reference',
    `${J21}/hunter.txt:484 (set 1 of 7; Claw of Desert Wolf is the pre-Renewal item, Insect Feeler the Renewal one)`
  ),
  second(
    'Bard',
    'Archer',
    [['Hinalle', 1], ['Wooden_Block', 60]],
    0,
    'reference',
    `${J22}/bard.txt:268-272 (Hinalle, one of several flowers the quest takes), 866 (60 Trunk); male only, bard.txt:152`,
    'Male'
  ),
  second(
    'Dancer',
    'Archer',
    [['Sticky_Mucus', 20], ['Jellopy', 3], ['Red_Potion', 5], ['Shoes', 1]],
    10_000,
    'reference',
    `${J22}/dancer.txt:292-293, 310, 321 (set 1 of 3, with the 10,000 zeny fee); female only, dancer.txt:136`,
    'Female'
  ),
  second(
    'Priest',
    'Acolyte',
    [['Jellopy', 20], ['Clover', 20], ['Fluff', 20]],
    0,
    'chosen',
    `Owner 2026-12-01: 20 each Jellopy, Clover, Fluff (new_1-3 Poring/Lunatic/FABRE_; db/pre-re/mob_db.yml:161,2943,8632). ${J21}/priest.txt:230 (JobLevel 40); the wait replaces pilgrimage/zombie tests`
  ),
  second(
    'Monk',
    'Acolyte',
    [['Sticky_Mucus', 5], ['Earthworm_Peeling', 10], ['Green_Herb', 20]],
    0,
    'reference',
    `${J22}/monk.txt:383 (set 1 of 7)`
  ),
  second(
    'Blacksmith',
    'Merchant',
    [['Steel', 1], ['Rotten_Bandage', 1], ['Blue_Gemstone', 2], ['Arc_Wand', 1]],
    0,
    'reference',
    `${J21}/blacksmith.txt:586 (set 1 of 5)`
  ),
  second(
    'Alchemist',
    'Merchant',
    [['Berserk_Potion', 7], ['Medicine_Bowl', 3], ['Empty_Bottle', 3], ['Red_Herb', 1], ['Yellow_Herb', 1], ['White_Herb', 1]],
    50_000,
    'reference',
    `${J22}/alchemist.txt:174-181 (50,000 zeny), 257 (set 1 of 3), 1100, 1115-1119`
  ),
  second(
    'Assassin',
    'Thief',
    [['Jellopy', 20], ['Fluff', 20]],
    0,
    'chosen',
    `Owner 2026-12-01: 20 Jellopy and Fluff (new_1-3 Poring/FABRE_; db/pre-re/mob_db.yml:161,8632). ${J21}/assassin.txt:232 (JobLevel > 39); the wait replaces quiz/maze tests`
  ),
  second(
    'Rogue',
    'Thief',
    [['Blue_Herb', 6], ['Skel_Bone', 10], ['Decayed_Nail', 10], ['Horrendous_Mouth', 10]],
    10_000,
    'reference',
    `${J22}/rogue.txt:655, 977-987 (set 1 of 4, with the 10,000 zeny fee)`
  ),

  {
    toJob: REBIRTH_JOB,
    fromJob: ANY_SECOND_JOB,
    minJobLevel: 50,
    minBaseLevel: 99,
    zeny: 1_285_000,
    items: [],
    wait: 'rebirth',
    source: 'reference',
    note: 'npc/jobs/valkyrie.txt:57 (base level 99, job level 50, a normal 2nd job), 235-236 (1,285,000 zeny), 148-152 (Novice High, resetlvl 1)'
  },

  highFirst('Swordman_High', 'swordman.txt', 63),
  highFirst('Mage_High', 'mage.txt', 50),
  highFirst('Archer_High', 'archer.txt', 55),
  highFirst('Acolyte_High', 'acolyte.txt', 60),
  highFirst('Merchant_High', 'merchant.txt', 60),
  highFirst('Thief_High', 'thief.txt', 44),

  trans('Lord_Knight', 'Swordman_High', '2-1a/LordKnight.txt', 39),
  trans('Paladin', 'Swordman_High', '2-2a/Paladin.txt', 36),
  trans('High_Wizard', 'Mage_High', '2-1a/HighWizard.txt', 41),
  trans('Professor', 'Mage_High', '2-2a/Professor.txt', 43),
  trans('Sniper', 'Archer_High', '2-1a/Sniper.txt', 36),
  trans('Clown', 'Archer_High', '2-2a/Clown.txt', 35, 'Male'),
  trans('Gypsy', 'Archer_High', '2-2a/Gypsy.txt', 36, 'Female'),
  trans('High_Priest', 'Acolyte_High', '2-1a/HighPriest.txt', 35),
  trans('Champion', 'Acolyte_High', '2-2a/Champion.txt', 41),
  trans('Whitesmith', 'Merchant_High', '2-1a/WhiteSmith.txt', 43),
  trans('Creator', 'Merchant_High', '2-2a/Creator.txt', 89),
  trans('Assassin_Cross', 'Thief_High', '2-1a/AssassinCross.txt', 46),
  trans('Stalker', 'Thief_High', '2-2a/Stalker.txt', 44)
]

/** Item id of an unknown Aegis name: no storage holds it, so a row asking for it can never be started. */
export const UNKNOWN_ITEM = -1

const tables = new WeakMap<GameData, readonly JobChangeRow[]>()

/** The 39 rows, with item ids looked up by internal name in the game data. Built once per `GameData`. */
export function jobChangeTable(data: GameData): readonly JobChangeRow[] {
  let table = tables.get(data)
  if (table === undefined) {
    table = SPECS.map(({ items, wait, ...row }) => ({
      ...row,
      items: items.map(([name, amount]) => ({ itemId: data.itemByName(name)?.id ?? UNKNOWN_ITEM, amount })),
      waitMs: wait === 'none' ? 0 : tuning.jobChangeWaitMs[wait]
    }))
    tables.set(data, table)
  }
  return table
}

/** The internal item names the table asks for, in table order, for tests and reports. */
export function jobChangeItemNames(): readonly string[] {
  return [...new Set(SPECS.flatMap((spec) => spec.items.map(([name]) => name)))]
}
