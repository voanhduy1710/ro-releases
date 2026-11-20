import type { EquipJob, Job } from '@ro-idle/game-data'

/** What the importer knows about a job before reading its numbers from the reference. */
export type JobOutline = Pick<Job, 'id' | 'name' | 'stage' | 'tier' | 'previousJob' | 'baseJob' | 'equipJob'>

const job = (
  id: number,
  name: string,
  stage: Job['stage'],
  previousJob: string | null,
  equipJob: EquipJob,
  /** For transcendent jobs: the normal job they are the reborn form of. */
  rebornFrom?: string
): JobOutline => ({
  id,
  name,
  stage,
  tier: rebornFrom === undefined ? 'normal' : 'transcendent',
  previousJob,
  baseJob: rebornFrom ?? name,
  equipJob
})

/**
 * The jobs of this game: Novice through transcendent, plus the expanded jobs. Ids are rAthena's job numbers
 * (enum e_job in src/common/mmo.hpp). Baby jobs and the mounted look-alikes (Knight2 and so on) are left out.
 */
export const JOB_OUTLINES: JobOutline[] = [
  job(0, 'Novice', 'novice', null, 'Novice'),
  job(1, 'Swordman', 'first', 'Novice', 'Swordman'),
  job(2, 'Mage', 'first', 'Novice', 'Mage'),
  job(3, 'Archer', 'first', 'Novice', 'Archer'),
  job(4, 'Acolyte', 'first', 'Novice', 'Acolyte'),
  job(5, 'Merchant', 'first', 'Novice', 'Merchant'),
  job(6, 'Thief', 'first', 'Novice', 'Thief'),
  job(7, 'Knight', 'second', 'Swordman', 'Knight'),
  job(8, 'Priest', 'second', 'Acolyte', 'Priest'),
  job(9, 'Wizard', 'second', 'Mage', 'Wizard'),
  job(10, 'Blacksmith', 'second', 'Merchant', 'Blacksmith'),
  job(11, 'Hunter', 'second', 'Archer', 'Hunter'),
  job(12, 'Assassin', 'second', 'Thief', 'Assassin'),
  job(14, 'Crusader', 'second', 'Swordman', 'Crusader'),
  job(15, 'Monk', 'second', 'Acolyte', 'Monk'),
  job(16, 'Sage', 'second', 'Mage', 'Sage'),
  job(17, 'Rogue', 'second', 'Thief', 'Rogue'),
  job(18, 'Alchemist', 'second', 'Merchant', 'Alchemist'),
  job(19, 'Bard', 'second', 'Archer', 'BardDancer'),
  job(20, 'Dancer', 'second', 'Archer', 'BardDancer'),
  job(23, 'Super_Novice', 'expanded', 'Novice', 'SuperNovice'),
  job(24, 'Gunslinger', 'expanded', 'Novice', 'Gunslinger'),
  job(25, 'Ninja', 'expanded', 'Novice', 'Ninja'),
  job(4046, 'Taekwon', 'expanded', 'Novice', 'Taekwon'),
  job(4047, 'Star_Gladiator', 'expanded', 'Taekwon', 'StarGladiator'),
  job(4049, 'Soul_Linker', 'expanded', 'Taekwon', 'SoulLinker'),
  job(4001, 'Novice_High', 'novice', null, 'Novice', 'Novice'),
  job(4002, 'Swordman_High', 'first', 'Novice_High', 'Swordman', 'Swordman'),
  job(4003, 'Mage_High', 'first', 'Novice_High', 'Mage', 'Mage'),
  job(4004, 'Archer_High', 'first', 'Novice_High', 'Archer', 'Archer'),
  job(4005, 'Acolyte_High', 'first', 'Novice_High', 'Acolyte', 'Acolyte'),
  job(4006, 'Merchant_High', 'first', 'Novice_High', 'Merchant', 'Merchant'),
  job(4007, 'Thief_High', 'first', 'Novice_High', 'Thief', 'Thief'),
  job(4008, 'Lord_Knight', 'second', 'Swordman_High', 'Knight', 'Knight'),
  job(4009, 'High_Priest', 'second', 'Acolyte_High', 'Priest', 'Priest'),
  job(4010, 'High_Wizard', 'second', 'Mage_High', 'Wizard', 'Wizard'),
  job(4011, 'Whitesmith', 'second', 'Merchant_High', 'Blacksmith', 'Blacksmith'),
  job(4012, 'Sniper', 'second', 'Archer_High', 'Hunter', 'Hunter'),
  job(4013, 'Assassin_Cross', 'second', 'Thief_High', 'Assassin', 'Assassin'),
  job(4015, 'Paladin', 'second', 'Swordman_High', 'Crusader', 'Crusader'),
  job(4016, 'Champion', 'second', 'Acolyte_High', 'Monk', 'Monk'),
  job(4017, 'Professor', 'second', 'Mage_High', 'Sage', 'Sage'),
  job(4018, 'Stalker', 'second', 'Thief_High', 'Rogue', 'Rogue'),
  job(4019, 'Creator', 'second', 'Merchant_High', 'Alchemist', 'Alchemist'),
  job(4020, 'Clown', 'second', 'Archer_High', 'BardDancer', 'Bard'),
  job(4021, 'Gypsy', 'second', 'Archer_High', 'BardDancer', 'Dancer')
]

/** The reference spells some job names in more than one way (`Supernovice`, `Super_Novice`, `SuperNovice`). */
export const jobKey = (name: string): string => name.replace(/_/g, '').toLowerCase()

const byKey = new Map(JOB_OUTLINES.map((j) => [jobKey(j.name), j]))

/** The outline for a job name as the reference writes it; undefined for jobs this game leaves out. */
export const findJob = (referenceName: string): JobOutline | undefined => byKey.get(jobKey(referenceName))

/** The first-job line of a job: Lord Knight to Swordman. Novice, High Novice and Super Novice stay Novice. */
export function firstJobOf(outline: JobOutline): string {
  const base = findJob(outline.baseJob) ?? outline
  if (base.stage === 'novice' || base.previousJob === null) return base.name
  if (base.stage === 'first') return base.name
  const previous = findJob(base.previousJob)
  // Expanded jobs that come straight from Novice (Gunslinger, Ninja, Taekwon) are lines of their own.
  if (previous === undefined || previous.stage === 'novice') return base.name === 'Super_Novice' ? 'Novice' : base.name
  return firstJobOf(previous)
}
